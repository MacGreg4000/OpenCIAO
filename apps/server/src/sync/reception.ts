import { ENTITES_ENTRANTES, enveloppeSchema, type EntiteEntrante } from '@pointage/shared';
import { Prisma, type Connecteur } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { appliquerChangement, EntreeInvalide, type ChangementEntrant } from './entrant.js';

/**
 * Inbound processing shared by the webhook, the catch-up pull and the admin "retry".
 * An inbound SynchroEvenement stores `{ majLe, donnees }` with the NISS removed:
 * the NISS is only kept encrypted on the Intervenant.
 */
export type StatutReception = 'OK' | 'IGNORE' | 'DEJA_TRAITE' | 'ERREUR';

export interface PayloadEntrant {
  majLe: string;
  donnees: Record<string, unknown> | null;
}

export function sansNiss(donnees: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!donnees) return null;
  const { numeroNational: _n, niss: _m, ...reste } = donnees;
  return reste;
}

export const estEntiteEntrante = (e: string): e is EntiteEntrante => (ENTITES_ENTRANTES as readonly string[]).includes(e);

export async function traiterEntrant(
  connecteur: Connecteur,
  c: ChangementEntrant,
  evenementId: string,
  opts: { tracerSucces: boolean },
): Promise<StatutReception> {
  const deja = await prisma.synchroEvenement.findUnique({ where: { evenementId } });
  if (deja?.statut === 'OK') return 'DEJA_TRAITE';
  const payload: PayloadEntrant = { majLe: c.majLe.toISOString(), donnees: sansNiss(c.donnees) };
  const base = {
    connecteurId: connecteur.id,
    evenementId,
    sens: 'ENTRANT',
    entite: c.entite,
    idEntite: c.id,
    operation: c.operation,
    payload: payload as unknown as Prisma.InputJsonValue,
  };
  const now = new Date();
  try {
    const resultat = await prisma.$transaction(async (tx) => {
      const r = await appliquerChangement(tx, c);
      if (opts.tracerSucces || deja) {
        await tx.synchroEvenement.upsert({
          where: { evenementId },
          create: { ...base, statut: 'OK', tentatives: 1, traiteLe: now },
          update: { statut: 'OK', erreur: null, traiteLe: now, tentatives: { increment: 1 } },
        });
      }
      return r;
    });
    await prisma.connecteur.update({ where: { id: connecteur.id }, data: { derniereSynchroReussie: now } });
    return resultat === 'APPLIQUE' ? 'OK' : 'IGNORE';
  } catch (e) {
    // Same event delivered twice at the same time: the other delivery won.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return 'DEJA_TRAITE';
    if (!(e instanceof EntreeInvalide)) throw e;
    await prisma.synchroEvenement.upsert({
      where: { evenementId },
      create: { ...base, statut: 'ERREUR', erreur: e.message, tentatives: 1 },
      update: { statut: 'ERREUR', erreur: e.message, tentatives: { increment: 1 } },
    });
    return 'ERREUR';
  }
}

/** Parses a raw webhook body into a change for this connector's organisation. */
export function lireEnveloppe(connecteur: Connecteur, rawBody: string) {
  const env = enveloppeSchema.parse(JSON.parse(rawBody));
  if (!estEntiteEntrante(env.entite)) return { env, changement: null };
  const changement: ChangementEntrant = {
    organisationId: connecteur.organisationId,
    entite: env.entite,
    operation: env.operation,
    id: env.id,
    majLe: new Date(env.majLe),
    donnees: env.donnees,
  };
  return { env, changement };
}

/** Admin retry of an inbound event in ERREUR (the NISS is not stored, so an ouvrier is retried without it). */
export async function rejouerEntrant(connecteur: Connecteur, evenementId: string): Promise<StatutReception> {
  const ev = await prisma.synchroEvenement.findUniqueOrThrow({ where: { evenementId } });
  if (!estEntiteEntrante(ev.entite)) throw new Error(`entité inconnue: ${ev.entite}`);
  const p = ev.payload as unknown as PayloadEntrant;
  return traiterEntrant(
    connecteur,
    { organisationId: connecteur.organisationId, entite: ev.entite, operation: ev.operation as 'UPSERT' | 'DELETE', id: ev.idEntite, majLe: new Date(p.majLe), donnees: p.donnees },
    evenementId,
    { tracerSucces: true },
  );
}
