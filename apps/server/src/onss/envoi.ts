import { REGLES } from '@pointage/shared';
import type { Organisation, Prisma } from '@prisma/client';
import { journaliser } from '../lib/journal.js';
import { emettrePointage } from '../sync/outbox.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import type { OnssCiaoClient, OnssEnvironment } from './client.js';
import { OnssAuthError, OnssRequestError, OnssTransientError } from './errors.js';
import { MappingError, toPresenceRegistration, type PointageAEnvoyer } from './mapping.js';
import { onssClientFor } from './registry.js';
import type { OnssCreationResult, OnssPresenceRegistrationInput, OnssProblem } from './types.js';

/** Retry delays after a transient failure (SPEC §11): 5 s, 15 s, 30 s, 60 s, then every 60 s. */
const BACKOFF_S = [5, 15, 30, 60];
/** After 9 min past the real time, alert once and slow down to every 5 min. */
const ALERTE_RETARD_MS = 9 * 60_000;

export interface EnvoiStats {
  envoyes: number;
  refuses: number;
  reessais: number;
  erreurAuth: boolean;
}

export function prochainEssai(tentatives: number, horodatage: Date, now: Date): Date {
  if (now.getTime() - horodatage.getTime() > ALERTE_RETARD_MS) return new Date(now.getTime() + 5 * 60_000);
  const s = BACKOFF_S[Math.min(tentatives - 1, BACKOFF_S.length - 1)] ?? 60;
  return new Date(now.getTime() + s * 1000);
}

/**
 * Sends up to 200 pending clock events of one organisation to ONSS (registerInBulk),
 * oldest first. A_ENVOYER and HORS_DELAI are both sent (SPEC §9.1).
 */
export async function envoyerLotOnss(org: Organisation, now = new Date()): Promise<EnvoiStats> {
  const stats: EnvoiStats = { envoyes: 0, refuses: 0, reessais: 0, erreurAuth: false };
  const env = org.onssEnv as OnssEnvironment;
  const client = await onssClientFor(org, env);
  if (!client) return stats;

  const pointages = await prisma.pointage.findMany({
    where: {
      organisationId: org.id,
      statut: { in: ['A_ENVOYER', 'HORS_DELAI'] },
      onssId: null,
      OR: [{ prochainEssai: null }, { prochainEssai: { lte: now } }],
    },
    orderBy: { horodatage: 'asc' },
    take: REGLES.maxEnvoiOnss,
    include: { chantier: true, intervenant: { include: { employeur: true } } },
  });
  if (pointages.length === 0) return stats;

  // Map; a data problem on our side is a definitive error for that event only.
  const batch: { p: PointageAEnvoyer; item: OnssPresenceRegistrationInput }[] = [];
  for (const p of pointages) {
    try {
      batch.push({ p, item: toPresenceRegistration(p, org) });
    } catch (e) {
      if (!(e instanceof MappingError)) throw e;
      await refuser(p, org, e.motif, [{ errorCode: e.motif, errorDescription: e.message }]);
      stats.refuses++;
    }
  }
  await envoyer(client, org, env, batch, now, stats, 0);
  return stats;
}

async function envoyer(
  client: OnssCiaoClient,
  org: Organisation,
  env: OnssEnvironment,
  batch: { p: PointageAEnvoyer; item: OnssPresenceRegistrationInput }[],
  now: Date,
  stats: EnvoiStats,
  depth: number,
): Promise<void> {
  if (batch.length === 0) return;
  let results: OnssCreationResult[];
  try {
    results = await client.registerInBulk(batch.map((b) => b.item));
  } catch (e) {
    if (e instanceof OnssAuthError) {
      stats.erreurAuth = true;
      await alerteAuth(org, e.message, now);
      // Not the events' fault: retry in 1 min without counting an attempt.
      await prisma.pointage.updateMany({
        where: { id: { in: batch.map((b) => b.p.id) } },
        data: { prochainEssai: new Date(now.getTime() + 60_000) },
      });
      return;
    }
    if (e instanceof OnssRequestError && e.status === 400 && depth < 2) {
      return gererRefusGlobal(client, org, env, batch, e.problem, now, stats, depth);
    }
    if (e instanceof OnssRequestError && batch.length === 1) {
      await refuser(batch[0]!.p, org, 'REFUS_ONSS', [{ errorCode: `HTTP_${e.status}`, errorDescription: problemSummary(e.problem) }]);
      stats.refuses++;
      return;
    }
    // Transient (network, 5xx, timeout) or unexpected: retry with backoff.
    logger.warn({ organisationId: org.id, err: (e as Error).message, nb: batch.length }, 'ONSS send failed, will retry');
    for (const { p } of batch) await reessayer(p, org, now);
    stats.reessais += batch.length;
    return;
  }

  // One result per item, same order; customReference (our id) double-checks the pairing.
  for (let i = 0; i < batch.length; i++) {
    const { p } = batch[i]!;
    const r = results[i]!;
    const created = r.createdPresenceRegistration;
    if (created && created.id != null && (!created.customReference || created.customReference === p.id)) {
      await prisma.$transaction(async (tx) => {
        await tx.pointage.update({
          where: { id: p.id },
          data: {
            statut: 'ENVOYE',
            onssId: String(created.id),
            onssEnv: env,
            onssEnvoyeLe: now,
            onssValidite: (created.validity ?? 'pending').toUpperCase(),
            onssErreurs: undefined,
            prochainEssai: null,
            prochainControleOnss: new Date(now.getTime() + 5_000),
            tentatives: { increment: 1 },
          },
        });
        await emettrePointage(tx, p.id, false);
      });
      stats.envoyes++;
    } else {
      const errors = (r.notCreatedPresenceRegistration?.errorList ?? []).map((er) => ({
        errorCode: er.errorCode ?? 'INCONNU',
        errorDescription: er.errorDescription ?? '',
      }));
      await refuser(p, org, 'REFUS_ONSS', errors.length ? errors : [{ errorCode: 'INCONNU', errorDescription: 'Réponse ONSS sans détail' }]);
      stats.refuses++;
    }
  }
}

/**
 * HTTP 400 for the whole request (OpenAPI non-conformity). Issues name the faulty item
 * ("/items/3/ssin"): refuse those, resend the others. Without usable paths, resend one by one.
 */
async function gererRefusGlobal(
  client: OnssCiaoClient,
  org: Organisation,
  env: OnssEnvironment,
  batch: { p: PointageAEnvoyer; item: OnssPresenceRegistrationInput }[],
  problem: OnssProblem | null,
  now: Date,
  stats: EnvoiStats,
  depth: number,
) {
  const fautifs = new Map<number, { errorCode: string; errorDescription: string }[]>();
  for (const issue of problem?.issues ?? []) {
    const m = /^\/items\/(\d+)(\/.*)?$/.exec(issue.name ?? '');
    if (!m) continue;
    const idx = Number(m[1]);
    const list = fautifs.get(idx) ?? [];
    // Never keep issue.value: it may be a NISS.
    list.push({ errorCode: `FORMAT${m[2] ?? ''}`, errorDescription: (issue.detail ?? '').replace(/input string \\?"[^"]*\\?"/g, 'input string "…"') });
    fautifs.set(idx, list);
  }
  if (fautifs.size === 0) {
    if (batch.length === 1) {
      await refuser(batch[0]!.p, org, 'REFUS_ONSS', [{ errorCode: 'HTTP_400', errorDescription: problemSummary(problem) }]);
      stats.refuses++;
      return;
    }
    for (const b of batch) await envoyer(client, org, env, [b], now, stats, depth + 1);
    return;
  }
  const restants: typeof batch = [];
  for (let i = 0; i < batch.length; i++) {
    const errs = fautifs.get(i);
    if (errs) {
      await refuser(batch[i]!.p, org, 'REFUS_ONSS', errs);
      stats.refuses++;
    } else restants.push(batch[i]!);
  }
  await envoyer(client, org, env, restants, now, stats, depth + 1);
}

function problemSummary(p: OnssProblem | null): string {
  return [p?.title, p?.detail].filter(Boolean).join(' — ').slice(0, 500) || 'Requête refusée';
}

async function refuser(p: { id: string; organisationId: string }, org: Organisation, motif: string, erreurs: Prisma.InputJsonValue[]) {
  await prisma.$transaction(async (tx) => {
    await tx.pointage.update({
      where: { id: p.id },
      data: { statut: 'ERREUR_DEFINITIVE', motifStatut: motif, onssErreurs: erreurs, prochainEssai: null, tentatives: { increment: 1 } },
    });
    await journaliser(tx, {
      organisationId: org.id,
      acteur: 'systeme',
      action: 'onss.envoi_refuse',
      cible: p.id,
      alerte: true,
      details: { motif, erreurs },
    });
    await emettrePointage(tx, p.id, false);
  });
}

async function reessayer(p: PointageAEnvoyer, org: Organisation, now: Date) {
  const tentatives = p.tentatives + 1;
  const retard = now.getTime() - p.horodatage.getTime() > ALERTE_RETARD_MS;
  await prisma.pointage.update({
    where: { id: p.id },
    data: {
      tentatives,
      prochainEssai: prochainEssai(tentatives, p.horodatage, now),
      ...(retard && !p.alerteRetardLe ? { alerteRetardLe: now } : {}),
    },
  });
  if (retard && !p.alerteRetardLe) {
    await journaliser(prisma, {
      organisationId: org.id,
      acteur: 'systeme',
      action: 'onss.envoi_en_retard',
      cible: p.id,
      alerte: true,
      details: { tentatives },
    });
  }
}

/** 401/403: one alert per 15 minutes per organisation. */
async function alerteAuth(org: Organisation, message: string, now: Date) {
  const recent = await prisma.journal.findFirst({
    where: { organisationId: org.id, action: 'onss.erreur_acces', createdAt: { gte: new Date(now.getTime() - 15 * 60_000) } },
  });
  if (recent) return;
  logger.error({ organisationId: org.id, message }, 'ONSS access refused');
  await journaliser(prisma, {
    organisationId: org.id,
    acteur: 'systeme',
    action: 'onss.erreur_acces',
    alerte: true,
    details: { message: message.slice(0, 500), conseil: 'Vérifier le certificat, le Client ID et les droits « Check In And Out @ Work » dans Chaman.' },
  });
}

export { OnssTransientError };
