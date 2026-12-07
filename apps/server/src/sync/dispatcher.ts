import type { Connecteur, SynchroEvenement } from '@prisma/client';
import { journaliser } from '../lib/journal.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { ouvrir } from './connecteur.js';
import { signer } from './signature.js';

/** Retries (SPEC §7.2): 5 s -> 1 min -> 5 min -> 30 min, until 24 h, then ERREUR + alert. */
const BACKOFF_S = [5, 60, 300, 1800];
const ABANDON_MS = 24 * 3_600_000;
const LOT = 50;

export const delaiRelance = (tentatives: number) => BACKOFF_S[Math.min(tentatives - 1, BACKOFF_S.length - 1)]! * 1000;

/** The OpenBTP id when known, else the Pointage id. */
function idDestination(ev: SynchroEvenement): string {
  const p = ev.payload as { idOpenbtp?: string | null; chantierIdOpenbtp?: string | null } | null;
  if (ev.entite === 'chantier' || ev.entite === 'intervenant') return p?.idOpenbtp ?? ev.idEntite;
  return ev.idEntite;
}

export function enveloppeSortante(ev: SynchroEvenement) {
  return {
    evenementId: ev.evenementId,
    entite: ev.entite,
    operation: ev.operation,
    id: idDestination(ev),
    majLe: ev.createdAt.toISOString(),
    donnees: ev.payload,
  };
}

/**
 * Sends pending outbound events of one connector, oldest first. Stops at the first
 * failure so that events stay in order (e.g. a presence never overtakes its clock event).
 */
export async function envoyerSortants(connecteur: Connecteur, fetchImpl: typeof fetch = fetch, now = new Date()) {
  const { secretWebhook } = ouvrir(connecteur);
  const events = await prisma.synchroEvenement.findMany({
    where: { connecteurId: connecteur.id, sens: 'SORTANT', statut: 'A_TRAITER' },
    orderBy: { createdAt: 'asc' },
    take: LOT,
  });
  let envoyes = 0;
  for (const ev of events) {
    if (ev.prochainEssai && ev.prochainEssai > now) break;
    const body = JSON.stringify(enveloppeSortante(ev));
    const ts = Math.floor(now.getTime() / 1000);
    let erreur: string | null = null;
    try {
      const res = await fetchImpl(`${connecteur.urlBase}/api/pointage-sync/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Timestamp': String(ts), 'X-Signature': signer(secretWebhook, ts, body) },
        body,
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) erreur = `HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`;
    } catch (e) {
      erreur = (e as Error).message;
    }
    if (!erreur) {
      await prisma.synchroEvenement.update({ where: { id: ev.id }, data: { statut: 'OK', traiteLe: now, erreur: null, tentatives: { increment: 1 } } });
      envoyes++;
      continue;
    }
    const tentatives = ev.tentatives + 1;
    const abandon = now.getTime() - ev.createdAt.getTime() > ABANDON_MS;
    await prisma.synchroEvenement.update({
      where: { id: ev.id },
      data: abandon
        ? { statut: 'ERREUR', tentatives, erreur }
        : { tentatives, erreur, prochainEssai: new Date(now.getTime() + delaiRelance(tentatives)) },
    });
    if (abandon) {
      await journaliser(prisma, {
        organisationId: connecteur.organisationId,
        acteur: 'systeme',
        action: 'synchro.envoi_abandonne',
        cible: ev.id,
        alerte: true,
        details: { entite: ev.entite, erreur: erreur.slice(0, 300) },
      });
      continue; // a dead event must not block the queue
    }
    logger.warn({ connecteurId: connecteur.id, entite: ev.entite, tentatives }, 'OpenBTP webhook failed, will retry');
    break;
  }
  if (envoyes > 0) await prisma.connecteur.update({ where: { id: connecteur.id }, data: { derniereSynchroReussie: now } });
  return envoyes;
}
