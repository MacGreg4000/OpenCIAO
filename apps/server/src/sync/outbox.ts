import { randomUUID } from 'node:crypto';
import {
  REGLES,
  type ChantierSortant,
  type EntiteSortante,
  type IntervenantSortant,
  type PointageSortant,
  type PresenceSortante,
} from '@pointage/shared';
import type { Chantier, Employeur, Intervenant, Pointage, Prisma } from '@prisma/client';
import { config } from '../lib/config.js';
import type { Tx } from '../lib/prisma.js';
import { connecteurActif } from './connecteur.js';
import { SOURCES } from './sources.js';

/**
 * Outbox (SPEC §7.2): the outbound event is written in the same transaction as the
 * data change, then sent by the dispatcher. No-op when the organisation has no
 * active OpenBTP connector.
 */
export async function emettre(
  tx: Tx,
  organisationId: string,
  entite: EntiteSortante,
  idEntite: string,
  payload: object,
  operation: 'UPSERT' | 'DELETE' = 'UPSERT',
): Promise<void> {
  const connecteur = await connecteurActif(tx, organisationId);
  if (!connecteur) return;
  await tx.synchroEvenement.create({
    data: {
      connecteurId: connecteur.id,
      evenementId: randomUUID(),
      sens: 'SORTANT',
      entite,
      idEntite,
      operation,
      payload: payload as Prisma.InputJsonValue,
      statut: 'A_TRAITER',
    },
  });
}

const idOpenbtp = (e: { sourceExterne: string | null; idExterne: string | null }, source: string) =>
  e.sourceExterne === source ? e.idExterne : null;

export function chantierSortant(c: Chantier): ChantierSortant {
  return {
    pointageId: c.id,
    idOpenbtp: idOpenbtp(c, SOURCES.chantier),
    ciaoActif: c.ciaoActif,
    envoiOnss: c.envoiOnss,
    referenceCatena: c.referenceCatena,
    geoLatitude: c.geoLatitude,
    geoLongitude: c.geoLongitude,
    geoRayonMetres: c.geoRayonMetres,
    ciaoDebut: c.ciaoDebut?.toISOString() ?? null,
    ciaoFin: c.ciaoFin?.toISOString() ?? null,
    lienGestion: `${config.PUBLIC_URL}/chantiers/${c.id}`,
  };
}

/** Never includes the NISS (SPEC §7.1). */
export function intervenantSortant(i: Intervenant & { employeur: Employeur }): IntervenantSortant {
  const type =
    i.sourceExterne === SOURCES.ouvrier ? 'ouvrier' : i.sourceExterne === SOURCES.ouvrierInterne ? 'ouvrier-interne' : null;
  return {
    pointageId: i.id,
    idOpenbtp: type ? i.idExterne : null,
    typeOpenbtp: type,
    sousTraitantIdOpenbtp: idOpenbtp(i.employeur, SOURCES.sousTraitant),
    nom: i.nom,
    prenom: i.prenom,
    qualite: i.qualite,
    langue: i.langue,
    limosaReference: i.limosaReference,
    limosaDebut: i.limosaDebut?.toISOString() ?? null,
    limosaFin: i.limosaFin?.toISOString() ?? null,
    actif: i.actif,
  };
}

export function pointageSortant(
  p: Pointage,
  intervenant: Intervenant & { employeur: Employeur },
  chantier: Chantier,
): PointageSortant {
  return {
    pointageId: p.id,
    chantierIdOpenbtp: idOpenbtp(chantier, SOURCES.chantier),
    intervenant: {
      pointageId: intervenant.id,
      idOpenbtp: idOpenbtp(intervenant, SOURCES.ouvrier) ?? idOpenbtp(intervenant, SOURCES.ouvrierInterne),
      nom: intervenant.nom,
      prenom: intervenant.prenom,
    },
    employeur: { idOpenbtp: idOpenbtp(intervenant.employeur, SOURCES.sousTraitant), raisonSociale: intervenant.employeur.raisonSociale },
    type: p.type as 'IN' | 'OUT',
    horodatage: p.horodatage.toISOString(),
    statut: p.statut,
    onssValidite: p.onssValidite,
  };
}

/** Who is IN on this site now: last event within 24 h is an IN on this site. */
export async function presenceSortante(tx: Tx, chantier: Chantier, now = new Date()): Promise<PresenceSortante> {
  const depuis = new Date(now.getTime() - REGLES.fenetreSequenceMs);
  const candidats = await tx.pointage.findMany({
    where: { chantierId: chantier.id, horodatage: { gte: depuis } },
    distinct: ['intervenantId'],
    select: { intervenantId: true },
  });
  const presents: PresenceSortante['presents'] = [];
  for (const { intervenantId } of candidats) {
    const dernier = await tx.pointage.findFirst({
      where: { intervenantId, horodatage: { gte: depuis } },
      orderBy: { horodatage: 'desc' },
      include: { intervenant: { include: { employeur: true } } },
    });
    if (dernier?.type === 'IN' && dernier.chantierId === chantier.id) {
      presents.push({
        intervenantPointageId: intervenantId,
        nom: dernier.intervenant.nom,
        prenom: dernier.intervenant.prenom,
        employeur: dernier.intervenant.employeur.raisonSociale,
        depuis: dernier.horodatage.toISOString(),
      });
    }
  }
  return { chantierPointageId: chantier.id, chantierIdOpenbtp: idOpenbtp(chantier, SOURCES.chantier), presents };
}

/** Pointage + presence snapshot, after a clock event is stored or its ONSS status changes. */
export async function emettrePointage(tx: Tx, pointageId: string, avecPresence: boolean) {
  const p = await tx.pointage.findUniqueOrThrow({
    where: { id: pointageId },
    include: { chantier: true, intervenant: { include: { employeur: true } } },
  });
  if (!(await connecteurActif(tx, p.organisationId))) return;
  await emettre(tx, p.organisationId, 'pointage', p.id, pointageSortant(p, p.intervenant, p.chantier));
  if (avecPresence) await emettre(tx, p.organisationId, 'presence', p.chantier.id, await presenceSortante(tx, p.chantier));
}
