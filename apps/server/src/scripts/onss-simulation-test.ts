/**
 * Lot 2 deliverable: send pending clock events to the ONSS **Simulation** and follow
 * their validity for ~70 s, printing the result with translated remarks.
 *   npm run onss:test -- --token-only     check OAuth / Chaman access only
 *   npm run onss:test                     send pending events (A_ENVOYER / HORS_DELAI)
 * Refuses to run when the organisation is in PRODUCTION.
 */
import { parseArgs } from 'node:util';
import { config } from '../lib/config.js';
import { prisma } from '../lib/prisma.js';
import { loadPrivateKey, OnssTokenProvider } from '../onss/auth.js';
import { envoyerLotOnss } from '../onss/envoi.js';
import { traduireRemarque } from '../onss/remarques.js';
import { rafraichirRemarquesOnss, suivreValiditeOnss } from '../onss/suivi.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { values } = parseArgs({ options: { 'token-only': { type: 'boolean' }, organisation: { type: 'string' } } });
  const org = values.organisation
    ? await prisma.organisation.findUniqueOrThrow({ where: { id: values.organisation } })
    : await prisma.organisation.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
  if (org.onssEnv !== 'SIMULATION') throw new Error(`${org.nom} is in ${org.onssEnv}: this script only runs in SIMULATION.`);
  if (!org.onssClientId || !org.certificatRef) throw new Error('ONSS not configured: run npm run onss:configure first (docs/ONSS_SETUP.md).');

  const tokens = new OnssTokenProvider({ clientId: org.onssClientId, privateKey: await loadPrivateKey(org.certificatRef) }, config.ONSS_TOKEN_URL);
  await tokens.getToken();
  console.log('✔ OAuth token obtained (Chaman account and certificate OK).');
  if (values['token-only']) return;

  console.log(`✔ ${await rafraichirRemarquesOnss(org)} remark codes loaded from /refData/remarks.`);
  const stats = await envoyerLotOnss(org);
  console.log(`Sent: ${stats.envoyes}, refused: ${stats.refuses}, to retry: ${stats.reessais}${stats.erreurAuth ? ' — ACCESS REFUSED (see Journal)' : ''}`);

  for (let i = 0; i < 14; i++) {
    await sleep(5_000);
    await suivreValiditeOnss(org);
  }
  const recent = await prisma.pointage.findMany({
    where: { organisationId: org.id, onssEnv: 'SIMULATION', onssEnvoyeLe: { gte: new Date(Date.now() - 10 * 60_000) } },
    orderBy: { horodatage: 'asc' },
  });
  const refused = await prisma.pointage.findMany({
    where: { organisationId: org.id, statut: 'ERREUR_DEFINITIVE', recuServeurLe: { gte: new Date(Date.now() - 60 * 60_000) } },
  });
  for (const p of recent) {
    console.log(`\n${p.type} ${p.horodatage.toISOString()} → ONSS id ${p.onssId}, validity ${p.onssValidite}`);
    for (const r of (p.onssRemarques as { code: string; labels?: { fr?: string } }[] | null) ?? []) {
      const t = traduireRemarque(r.code, r.labels?.fr ?? null);
      console.log(`  ⚠ ${t.code}: ${t.explication}\n    → ${t.action}`);
    }
  }
  for (const p of refused) console.log(`\n✘ ${p.type} ${p.horodatage.toISOString()} refused: ${JSON.stringify(p.onssErreurs)}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
