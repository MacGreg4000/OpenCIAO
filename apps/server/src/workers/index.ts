import { config } from '../lib/config.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { envoyerLotOnss } from '../onss/envoi.js';
import { onssConfigured } from '../onss/registry.js';
import { rafraichirRemarquesOnss, suivreValiditeOnss } from '../onss/suivi.js';

/**
 * In-process workers (single server instance). Every 5 s: send pending clock events
 * and follow ONSS validity. Every 24 h: refresh ONSS remark labels.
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

export function startWorkers() {
  if (!config.WORKERS_ENABLED || timer) return;
  timer = setInterval(() => {
    if (running) return;
    running = true;
    tickOnss()
      .catch((e) => logger.error({ err: (e as Error).message }, 'ONSS tick failed'))
      .finally(() => {
        running = false;
      });
  }, TICK_MS);
  logger.info('ONSS workers started');
}

export function stopWorkers() {
  if (timer) clearInterval(timer);
  timer = null;
}
