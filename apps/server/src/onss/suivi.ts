import type { Organisation, Pointage } from '@prisma/client';
import { journaliser } from '../lib/journal.js';
import { emettrePointage } from '../sync/outbox.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import type { OnssEnvironment } from './client.js';
import { OnssAuthError, OnssRequestError } from './errors.js';
import { onssClientFor } from './registry.js';
import { normaliserCodeRemarque } from './remarques.js';

/**
 * Validity follow-up (manual v1.4, "Délais de traitement"):
 *  - first minute: every 5 s while pending;
 *  - failed: ONSS recomputes at D+1, D+7, D+30, D+90 — check once after each.
 * Still pending after 1 min (not covered by the manual): every 5 min for 1 h, then D+1.
 */
const JALONS_JOURS = [1, 7, 30, 90];
const LOT_SUIVI = 50;

/** Next D+n check after `now`, at 12:00 UTC (after the ONSS nightly batch). */
export function prochainJalon(horodatage: Date, now: Date): Date | null {
  const jour0 = Date.UTC(horodatage.getUTCFullYear(), horodatage.getUTCMonth(), horodatage.getUTCDate());
  for (const n of JALONS_JOURS) {
    const t = new Date(jour0 + n * 86_400_000 + 12 * 3_600_000);
    if (t > now) return t;
  }
  return null;
}

export function prochainControlePending(envoyeLe: Date, horodatage: Date, now: Date): Date | null {
  const age = now.getTime() - envoyeLe.getTime();
  if (age < 60_000) return new Date(now.getTime() + 5_000);
  if (age < 3_600_000) return new Date(now.getTime() + 5 * 60_000);
  return prochainJalon(horodatage, now);
}

export interface SuiviStats {
  controles: number;
  erreurAuth: boolean;
}

export async function suivreValiditeOnss(org: Organisation, now = new Date()): Promise<SuiviStats> {
  const stats: SuiviStats = { controles: 0, erreurAuth: false };
  const pointages = await prisma.pointage.findMany({
    where: { organisationId: org.id, statut: 'ENVOYE', onssId: { not: null }, prochainControleOnss: { lte: now } },
    orderBy: { prochainControleOnss: 'asc' },
    take: LOT_SUIVI,
  });
  for (const p of pointages) {
    // Read from the environment the event was sent to.
    const client = await onssClientFor(org, (p.onssEnv ?? org.onssEnv) as OnssEnvironment);
    if (!client) return stats;
    try {
      const reg = await client.getById(p.onssId!);
      await appliquerValidite(org, p, (reg.validity ?? 'pending').toUpperCase(), reg.remarks ?? [], now);
      stats.controles++;
    } catch (e) {
      if (e instanceof OnssAuthError) {
        stats.erreurAuth = true;
        return stats; // the send worker raises the access alert
      }
      if (e instanceof OnssRequestError && e.status === 404) {
        await prisma.pointage.update({ where: { id: p.id }, data: { prochainControleOnss: null } });
        await journaliser(prisma, {
          organisationId: org.id,
          acteur: 'systeme',
          action: 'onss.introuvable',
          cible: p.id,
          alerte: true,
          details: { onssId: p.onssId, conseil: "Le certificat utilisé n'a peut-être pas accès à cet enregistrement." },
        });
        continue;
      }
      logger.warn({ organisationId: org.id, pointageId: p.id, err: (e as Error).message }, 'ONSS validity check failed');
      await prisma.pointage.update({ where: { id: p.id }, data: { prochainControleOnss: new Date(now.getTime() + 60_000) } });
    }
  }
  return stats;
}

async function appliquerValidite(
  org: Organisation,
  p: Pointage,
  validite: string,
  remarques: { code?: string; labels?: Record<string, string | undefined> }[],
  now: Date,
) {
  const codes = remarques.map((r) => normaliserCodeRemarque(r.code ?? '')).filter(Boolean).sort();
  const anciens = Array.isArray(p.onssRemarques)
    ? (p.onssRemarques as { code?: string }[]).map((r) => r.code ?? '').sort()
    : [];
  let prochain: Date | null = null;
  if (validite === 'PENDING') prochain = prochainControlePending(p.onssEnvoyeLe ?? p.recuServeurLe, p.horodatage, now);
  else if (validite === 'FAILED') prochain = prochainJalon(p.horodatage, now);

  await prisma.$transaction(async (tx) => {
    await tx.pointage.update({
      where: { id: p.id },
      data: {
        onssValidite: validite,
        onssRemarques: remarques.map((r) => ({ code: normaliserCodeRemarque(r.code ?? ''), labels: r.labels ?? {} })),
        prochainControleOnss: prochain,
      },
    });
    if (validite !== p.onssValidite) await emettrePointage(tx, p.id, false);
  });
  if (validite === 'FAILED' && codes.join() !== anciens.join()) {
    await journaliser(prisma, {
      organisationId: org.id,
      acteur: 'systeme',
      action: 'onss.remarques',
      cible: p.id,
      alerte: true,
      details: { codes },
    });
  }
}

/** Refreshes the ONSS remark labels (GET /refData/remarks). */
export async function rafraichirRemarquesOnss(org: Organisation): Promise<number> {
  const client = await onssClientFor(org, org.onssEnv as OnssEnvironment);
  if (!client) return 0;
  const items = await client.remarks();
  for (const r of items) {
    if (!r.code) continue;
    const code = normaliserCodeRemarque(r.code);
    await prisma.remarqueOnss.upsert({
      where: { code },
      create: { code, labels: r.labels ?? {} },
      update: { labels: r.labels ?? {} },
    });
  }
  return items.length;
}
