import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { alerterInOuverts } from '../services/alertes.js';
import { envoyerLotOnss } from '../onss/envoi.js';
import { onssConfigured } from '../onss/registry.js';
import { rafraichirRemarquesOnss, suivreValiditeOnss } from '../onss/suivi.js';
import { TYPE_OPENBTP } from '../sync/connecteur.js';
import { envoyerSortants } from '../sync/dispatcher.js';
import { OpenbtpIndisponible, rattraper, resynchroniserTout } from '../sync/pull.js';

/**
 * In-process workers (single server instance). Every 5 s: send pending clock events,
 * follow ONSS validity, push the OpenBTP outbox. Every 5 min: OpenBTP catch-up.
 * Every night: full OpenBTP resync. Every 24 h: refresh ONSS remark labels. Every 5 min: admin alerts.
 */
const TICK_MS = 5_000;
const REFDATA_MS = 24 * 3_600_000;

let running = false;
let timer: NodeJS.Timeout | null = null;
let lastRefData = 0;

export async function tickOnss(now = new Date()) {
  const orgs = await prisma.organisation.findMany({ where: { actif: true } });
  for (const org of orgs.filter(onssConfigured)) {
    try {
      const envoi = await envoyerLotOnss(org, now);
      if (!envoi.erreurAuth) await suivreValiditeOnss(org, now);
      if (Date.now() - lastRefData > REFDATA_MS) {
        await rafraichirRemarquesOnss(org).catch((e) => logger.warn({ err: (e as Error).message }, 'refData/remarks failed'));
      }
    } catch (e) {
      logger.error({ organisationId: org.id, err: (e as Error).message }, 'ONSS worker error');
    }
  }
  if (Date.now() - lastRefData > REFDATA_MS) lastRefData = Date.now();
}

const PULL_MS = 5 * 60_000;
const HEURE_RESYNC = 3; // 03:00 Brussels time
const dernierPull = new Map<string, number>();

/** Hour and date in Brussels, to run the nightly resync once a day. */
function heureBruxelles(now: Date) {
  const parts = new Intl.DateTimeFormat('fr-BE', { timeZone: 'Europe/Brussels', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { heure: Number(get('hour')), jour: `${get('year')}-${get('month')}-${get('day')}` };
}

/** OpenBTP sync (SPEC §7.2): outbox every tick, catch-up every 5 min, full resync at night. */
export async function tickSynchro(now = new Date()) {
  const connecteurs = await prisma.connecteur.findMany({ where: { type: TYPE_OPENBTP, actif: true, organisation: { actif: true } } });
  for (const c of connecteurs) {
    try {
      await envoyerSortants(c, fetch, now);
      const { heure, jour } = heureBruxelles(now);
      const dejaFaite = c.derniereSynchroComplete ? heureBruxelles(c.derniereSynchroComplete).jour === jour : false;
      if (heure === HEURE_RESYNC && !dejaFaite) {
        await resynchroniserTout(c, fetch, now);
        dernierPull.set(c.id, now.getTime());
      } else if (now.getTime() - (dernierPull.get(c.id) ?? 0) >= PULL_MS) {
        dernierPull.set(c.id, now.getTime());
        await rattraper(c, fetch, now);
      }
    } catch (e) {
      const msg = (e as Error).message;
      if (e instanceof OpenbtpIndisponible) logger.warn({ connecteurId: c.id, err: msg }, 'OpenBTP unreachable, will catch up later');
      else logger.error({ connecteurId: c.id, err: msg }, 'Sync worker error');
    }
  }
}

const ALERTES_MS = 5 * 60_000;
let dernieresAlertes = 0;

/** Admin alerts (IN open > 14 h), every 5 min. */
export async function tickAlertes(now = new Date()) {
  if (now.getTime() - dernieresAlertes < ALERTES_MS) return;
  dernieresAlertes = now.getTime();
  await alerterInOuverts(now);
}

export function startWorkers() {
  if (!config.WORKERS_ENABLED || timer) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    Promise.allSettled([
      tickOnss().catch((e) => logger.error({ err: (e as Error).message }, 'ONSS tick failed')),
      tickSynchro().catch((e) => logger.error({ err: (e as Error).message }, 'Sync tick failed')),
      tickAlertes().catch((e) => logger.error({ err: (e as Error).message }, 'Alerts tick failed')),
    ])
      .finally(() => {
        running = false;
      });
  }, TICK_MS);
  logger.info('ONSS and sync workers started');
}

export function stopWorkers() {
  if (timer) clearInterval(timer);
  timer = null;
}
