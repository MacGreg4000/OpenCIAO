/**
 * Bout en bout avec un VRAI OpenBTP (branche feat/pointage-sync) sur base jetable.
 * Ignoré sauf si OPENBTP_E2E_URL est défini :
 *   OPENBTP_E2E_URL=http://localhost:3100 OPENBTP_E2E_DIR=~/…/OpenBTP npx vitest run test/openbtp-e2e.test.ts
 * L'OpenBTP de test doit tourner avec la même clé et le même secret que ci-dessous
 * (voir OpenBTP/docs/POINTAGE_SYNC.md, « Tester la liaison »).
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { configurerConnecteur } from '../src/sync/connecteur.js';
import { envoyerSortants } from '../src/sync/dispatcher.js';
import { resynchroniserTout } from '../src/sync/pull.js';
import { createOrganisation, resetDb } from './helpers.js';

const URL_OPENBTP = process.env.OPENBTP_E2E_URL;
const DIR = process.env.OPENBTP_E2E_DIR;
const CLE = 'cle-de-test-0123456789';
const SECRET = 'secret-de-test-0123456789abcdef';

describe.skipIf(!URL_OPENBTP || !DIR)('OpenBTP réel (bout en bout)', () => {
  it('lit OpenBTP, lui envoie les intervenants, puis reçoit ses changements', async () => {
    await resetDb();
    const org = await createOrganisation();
    const c = await configurerConnecteur(org.id, { urlBase: URL_OPENBTP!, cleApi: CLE, secretWebhook: SECRET });

    // 1. OpenBTP → Pointage, par lecture (resynchro complète)
    await resynchroniserTout(c);
    const employeurs = await prisma.employeur.findMany({ where: { organisationId: org.id, sourceExterne: { not: null } } });
    expect(employeurs.map((e) => e.idExterne).sort()).toEqual(['st-be', 'st-ro']);
    const ro = employeurs.find((e) => e.idExterne === 'st-ro')!;
    expect(ro.pays).toBe('RO');
    const chantier = await prisma.chantier.findFirstOrThrow({ where: { organisationId: org.id, idExterne: 'CH-TEST-1' } });
    expect(chantier.nom).toBe('Résidence Test');
    expect(await prisma.intervenant.count({ where: { organisationId: org.id, idExterne: { not: null } } })).toBeGreaterThan(0);

    // 2. Pointage → OpenBTP (webhooks signés)
    const envoyes = await envoyerSortants(await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } }));
    expect(envoyes).toBeGreaterThan(0);
    expect(await prisma.synchroEvenement.count({ where: { connecteurId: c.id, sens: 'SORTANT', statut: { not: 'OK' } } })).toBe(0);

    // 3. OpenBTP → Pointage, en direct : OpenBTP modifie un sous-traitant et pousse vers ce serveur
    const server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    try {
      const port = (server.address() as AddressInfo).port;
      const { stdout: sortie } = await promisify(execFile)('npx', ['tsx', 'scripts/pointage-sync/pousser-test.ts', 'st-be', 'Belge SPRL (renommé)'], {
        cwd: DIR,
        env: {
          ...process.env,
          DATABASE_URL: 'mysql://root:root@localhost:3307/openbtp_sync_test',
          POINTAGE_SYNC_ENABLED: '1',
          POINTAGE_SYNC_WEBHOOK_SECRET: SECRET,
          POINTAGE_SYNC_URL: `http://127.0.0.1:${port}`,
          POINTAGE_SYNC_CONNECTEUR_ID: c.id,
        },
        encoding: 'utf8',
        timeout: 60_000,
      });
      expect(JSON.parse(sortie.trim().split('\n').at(-1)!).restants).toEqual([]);
    } finally {
      server.close();
    }
    const be = await prisma.employeur.findFirstOrThrow({ where: { organisationId: org.id, idExterne: 'st-be' } });
    expect(be.raisonSociale).toBe('Belge SPRL (renommé)');
  }, 120_000);
});
