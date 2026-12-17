import {
  distanceMetres,
  REGLES,
  type PointageRequest,
  type StatutPointage,
  type TypePointage,
} from '@pointage/shared';
import type { Chantier, Pointage } from '@prisma/client';
import { HttpError } from '../lib/errors.js';
import { journaliser, type JournalEntry } from '../lib/journal.js';
import { emettrePointage } from '../sync/outbox.js';
import { prisma } from '../lib/prisma.js';
import { findChantierAutorise, type WorkerContext } from './chantiers.js';

/** Max GPS accuracy accepted (SPEC §8.3). Radius + 100 + 50 = acceptance criterion "radius + 150 m". */
export const PRECISION_MAX_METRES = 100;

export interface PointageContext extends WorkerContext {
  appareilId: string;
  limosaFin: Date | null;
}

export interface PointageResult {
  pointage: Pointage;
  /** false when the idLocal was already stored (idempotent replay). */
  cree: boolean;
}

export function pointageDto(p: Pointage) {
  return {
    id: p.id,
    idLocal: p.idLocal,
    chantierId: p.chantierId,
    type: p.type,
    horodatage: p.horodatage.toISOString(),
    statut: p.statut,
    onssValidite: p.onssValidite,
  };
}

/**
 * Real event time. The phone sends `horodatage` (event time) and `envoyeLe`
 * (its clock when sending). Their difference to the server clock reveals a wrong
 * phone clock; above 2 min we correct with the server clock (SPEC §8.6).
 * A queued offline event keeps its real time: only the clock offset is removed.
 */
export function horodatageRetenu(input: Pick<PointageRequest, 'horodatage' | 'envoyeLe'>, now: Date) {
  const telephone = new Date(input.horodatage);
  let retenu = telephone;
  let ecartMs = 0;
  if (input.envoyeLe) {
    ecartMs = new Date(input.envoyeLe).getTime() - now.getTime();
    if (Math.abs(ecartMs) > REGLES.ecartHorlogeMaxMs) retenu = new Date(telephone.getTime() - ecartMs);
  }
  // An event cannot be in the future.
  if (retenu.getTime() - now.getTime() > REGLES.ecartHorlogeMaxMs) {
    ecartMs = retenu.getTime() - now.getTime();
    retenu = now;
  }
  return { telephone, retenu, corrige: retenu.getTime() !== telephone.getTime(), ecartMs };
}

/** ONSS transmission applies only to sites under the CIAO obligation with sending enabled. */
export function statutInitial(
  chantier: Pick<Chantier, 'ciaoActif' | 'envoiOnss' | 'referenceCatena' | 'ciaoDebut' | 'ciaoFin'>,
  horodatage: Date,
  now: Date,
): { statut: StatutPointage; motif: string | null } {
  if (!chantier.ciaoActif || !chantier.envoiOnss) return { statut: 'NON_TRANSMIS', motif: null };
  if (!chantier.referenceCatena || !REGLES.regexReferenceCatena.test(chantier.referenceCatena)) {
    return { statut: 'ERREUR_DEFINITIVE', motif: 'REFERENCE_CATENA_MANQUANTE' };
  }
  if ((chantier.ciaoDebut && horodatage < chantier.ciaoDebut) || (chantier.ciaoFin && horodatage > chantier.ciaoFin)) {
    return { statut: 'ERREUR_DEFINITIVE', motif: 'HORS_PERIODE_CHANTIER' };
  }
  if (now.getTime() - horodatage.getTime() > REGLES.delaiMaxOnssMs) {
    // Still sent to ONSS (lot 2), which will likely answer CIAO_32.
    return { statut: 'HORS_DELAI', motif: 'DELAI_10_MIN_DEPASSE' };
  }
  return { statut: 'A_ENVOYER', motif: null };
}

/** IN/OUT sequence (SPEC §9.1): no two INs, no OUT without an IN in the last 24 h, no OUT on another site. */
export function verifierSequence(
  dernier: Pick<Pointage, 'type' | 'chantierId' | 'horodatage'> | null,
  type: TypePointage,
  chantierId: string,
  horodatage: Date,
) {
  const recent = dernier && horodatage.getTime() - dernier.horodatage.getTime() <= REGLES.fenetreSequenceMs ? dernier : null;
  if (dernier && horodatage < dernier.horodatage) {
    throw new HttpError(409, 'SEQUENCE_ORDRE', 'Un pointage plus récent existe déjà.');
  }
  if (type === 'IN' && recent?.type === 'IN') {
    throw new HttpError(409, 'SEQUENCE_DOUBLE_IN', 'Tu es déjà pointé IN. Pointe OUT d’abord.', {
      chantierId: recent.chantierId,
    });
  }
  if (type === 'OUT') {
    if (!recent || recent.type !== 'IN') {
      throw new HttpError(409, 'SEQUENCE_OUT_SANS_IN', 'Tu n’es pas pointé IN.');
    }
    if (recent.chantierId !== chantierId) {
      throw new HttpError(409, 'SEQUENCE_AUTRE_CHANTIER', 'Ton pointage IN est sur un autre chantier.', {
        chantierId: recent.chantierId,
      });
    }
  }
}

const REFUS_FENETRE_MS = 60 * 60_000;
const REFUS_SEUIL = 3;

/**
 * Location refusals are journaled; the 3rd within an hour raises one alert per hour
 * (SPEC §12.5 "refus de zone répétés"). The distance is kept, never the position.
 */
async function noterRefus(ctx: PointageContext, motif: string, chantierId: string, now: Date, distanceMetres?: number) {
  const base = { organisationId: ctx.organisationId, acteur: `appareil:${ctx.appareilId}`, cible: ctx.intervenantId };
  await journaliser(prisma, { ...base, action: 'pointage.refuse', details: { motif, chantierId, ...(distanceMetres !== undefined ? { distanceMetres } : {}) } });
  const depuis = new Date(now.getTime() - REFUS_FENETRE_MS);
  const where = { organisationId: ctx.organisationId, cible: ctx.intervenantId, createdAt: { gte: depuis } };
  const [refus, dejaAlerte] = await Promise.all([
    prisma.journal.count({ where: { ...where, action: 'pointage.refuse' } }),
    prisma.journal.count({ where: { ...where, action: 'pointage.refus_repetes' } }),
  ]);
  if (refus >= REFUS_SEUIL && dejaAlerte === 0) {
    await journaliser(prisma, { ...base, action: 'pointage.refus_repetes', alerte: true, details: { refus, dernierMotif: motif, chantierId } });
  }
}

export async function enregistrerPointage(ctx: PointageContext, input: PointageRequest, now = new Date()): Promise<PointageResult> {
  // 1. Idempotency: the same idLocal returns the stored event.
  const existant = await prisma.pointage.findUnique({ where: { idLocal: input.idLocal } });
  if (existant) return replay(existant, ctx);

  // 2. Location checks.
  if (input.positionSimulee) {
    await noterRefus(ctx, 'POSITION_SIMULEE', input.chantierId, now);
    throw new HttpError(422, 'POSITION_SIMULEE', 'Position simulée refusée.');
  }
  if (input.precision > PRECISION_MAX_METRES) {
    throw new HttpError(422, 'PRECISION_INSUFFISANTE', 'Position GPS trop imprécise. Réessaie à l’extérieur.');
  }
  const chantier = await findChantierAutorise(ctx, input.chantierId);
  if (!chantier) throw new HttpError(403, 'CHANTIER_NON_AUTORISE', 'Tu ne peux pas pointer sur ce chantier.');
  const distance = distanceMetres(input.latitude, input.longitude, chantier.geoLatitude!, chantier.geoLongitude!);
  const tolerance = chantier.geoRayonMetres + input.precision + REGLES.margeZoneMetres;
  if (distance > tolerance) {
    await noterRefus(ctx, 'HORS_ZONE', input.chantierId, now, Math.round(distance));
    throw new HttpError(422, 'HORS_ZONE', 'Tu dois être sur le chantier pour pointer.', {
      distanceMetres: Math.round(distance),
    });
  }

  // 3. Time and status.
  const temps = horodatageRetenu(input, now);
  const { statut, motif } = statutInitial(chantier, temps.retenu, now);

  // 4. Sequence + insert, serialised per worker (row lock) so two concurrent INs cannot both pass.
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM Intervenant WHERE id = ${ctx.intervenantId} FOR UPDATE`;
      const dernier = await tx.pointage.findFirst({
        where: { intervenantId: ctx.intervenantId },
        orderBy: { horodatage: 'desc' },
        select: { type: true, chantierId: true, horodatage: true },
      });
      verifierSequence(dernier, input.type, chantier.id, temps.retenu);

      const pointage = await tx.pointage.create({
        data: {
          organisationId: ctx.organisationId,
          idLocal: input.idLocal,
          intervenantId: ctx.intervenantId,
          chantierId: chantier.id,
          appareilId: ctx.appareilId,
          type: input.type,
          horodatage: temps.retenu,
          horodatageTelephone: temps.telephone,
          recuServeurLe: now,
          latitude: input.latitude,
          longitude: input.longitude,
          precisionMetres: input.precision,
          distanceCentreMetres: Math.round(distance * 10) / 10,
          source: input.source,
          statut,
          motifStatut: motif,
        },
      });

      const base = { organisationId: ctx.organisationId, acteur: `appareil:${ctx.appareilId}`, cible: pointage.id };
      const entries: JournalEntry[] = [];
      if (temps.corrige) {
        entries.push({ ...base, action: 'pointage.horloge_corrigee', details: { ecartSecondes: Math.round(temps.ecartMs / 1000) } });
      }
      if (statut === 'ERREUR_DEFINITIVE') entries.push({ ...base, action: 'pointage.erreur_definitive', alerte: true, details: { motif } });
      if (statut === 'HORS_DELAI') entries.push({ ...base, action: 'pointage.hors_delai', alerte: true });
      if (ctx.limosaFin && ctx.limosaFin < temps.retenu) {
        entries.push({ ...base, action: 'pointage.limosa_expiree', alerte: true, details: { limosaFin: ctx.limosaFin.toISOString() } });
      }
      for (const e of entries) await journaliser(tx, e);
      // Outbox: clock event + presence snapshot for OpenBTP, in the same transaction.
      await emettrePointage(tx, pointage.id, true);
      return { pointage, cree: true };
    });
  } catch (e) {
    // Concurrent replay of the same idLocal.
    if ((e as { code?: string }).code === 'P2002') {
      const p = await prisma.pointage.findUnique({ where: { idLocal: input.idLocal } });
      if (p) return replay(p, ctx);
    }
    throw e;
  }
}

function replay(p: Pointage, ctx: PointageContext): PointageResult {
  if (p.intervenantId !== ctx.intervenantId) {
    throw new HttpError(409, 'ID_LOCAL_CONFLIT', 'Identifiant de pointage déjà utilisé.');
  }
  return { pointage: p, cree: false };
}

export async function historique(ctx: WorkerContext, depuis: Date) {
  const rows = await prisma.pointage.findMany({
    where: { intervenantId: ctx.intervenantId, horodatage: { gte: depuis } },
    orderBy: { horodatage: 'desc' },
    take: 500,
    include: { chantier: { select: { nom: true } } },
  });
  return rows.map((p) => ({ ...pointageDto(p), chantierNom: p.chantier.nom }));
}

/** Current state: open IN (within 24 h) or none. */
export async function etatCourant(ctx: WorkerContext, now = new Date()) {
  const dernier = await prisma.pointage.findFirst({
    where: { intervenantId: ctx.intervenantId },
    orderBy: { horodatage: 'desc' },
    include: { chantier: { select: { id: true, nom: true } } },
  });
  if (dernier?.type === 'IN' && now.getTime() - dernier.horodatage.getTime() <= REGLES.fenetreSequenceMs) {
    return { pointeIn: true as const, chantier: dernier.chantier, depuis: dernier.horodatage.toISOString() };
  }
  return { pointeIn: false as const, dernierPointage: dernier ? pointageDto(dernier) : null };
}
