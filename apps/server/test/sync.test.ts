import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { configurerConnecteur } from '../src/sync/connecteur.js';
import { envoyerSortants } from '../src/sync/dispatcher.js';
import { statutChantier } from '../src/sync/entrant.js';
import { rattraper, resynchroniserTout } from '../src/sync/pull.js';
import { signer, verifierSignature } from '../src/sync/signature.js';
import { CLE_API, reset, SECRET, startFakeOpenbtp, type FakeOpenbtp } from './fakeOpenbtp.js';
import { activate, adminAgent, api, createFixture, createOrganisation, pointageBody, resetDb, testNiss } from './helpers.js';

let fake: FakeOpenbtp;
beforeAll(async () => {
  fake = await startFakeOpenbtp();
});
afterAll(() => fake.close());
beforeEach(async () => {
  await resetDb();
  reset(fake);
});

const connecteurPour = (organisationId: string) =>
  configurerConnecteur(organisationId, { urlBase: fake.url, cleApi: CLE_API, secretWebhook: SECRET });

let seq = 0;
function webhook(connecteurId: string, env: Record<string, unknown>, opts: { secret?: string; ts?: number } = {}) {
  const body = JSON.stringify({ evenementId: `evt-${++seq}-xxxxxxxx`, operation: 'UPSERT', majLe: new Date().toISOString(), ...env });
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  return api()
    .post('/api/connecteurs/openbtp/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Connecteur', connecteurId)
    .set('X-Timestamp', String(ts))
    .set('X-Signature', signer(opts.secret ?? SECRET, ts, body))
    .send(body);
}

const st = (id: string, nom = 'Carrelages SRL', majLe = '2026-12-01T10:00:00.000Z') => ({
  id,
  majLe,
  donnees: { nom, tva: 'BE0123456749', email: null, pays: 'BE', actif: true },
});
const ch = (id: string, majLe = '2026-12-01T10:00:00.000Z', extra: Record<string, unknown> = {}) => ({
  id,
  majLe,
  donnees: { code: null, nom: `Chantier ${id}`, client: 'Client', adresse: 'Rue 1', statut: 'EN_COURS', latitude: 50.8, longitude: 4.3, ...extra },
});

describe('signature', () => {
  it('accepts a valid signature, rejects a modified body, a wrong secret and an old timestamp', () => {
    const ts = Math.floor(Date.now() / 1000);
    const sig = signer(SECRET, ts, '{"a":1}');
    expect(verifierSignature(SECRET, { signature: sig, timestamp: String(ts) }, '{"a":1}')).toBe('OK');
    expect(verifierSignature(SECRET, { signature: sig, timestamp: String(ts) }, '{"a":2}')).toBe('SIGNATURE');
    expect(verifierSignature('autre', { signature: sig, timestamp: String(ts) }, '{"a":1}')).toBe('SIGNATURE');
    expect(verifierSignature(SECRET, { signature: sig, timestamp: String(ts - 400) }, '{"a":1}')).toBe('HORODATAGE');
  });

  it('maps the OpenBTP site statuses', () => {
    expect(statutChantier('EN_PREPARATION')).toBe('PREPARATION');
    expect(statutChantier('A_VENIR')).toBe('PREPARATION');
    expect(statutChantier('EN_COURS')).toBe('EN_COURS');
    expect(statutChantier('TERMINE')).toBe('TERMINE');
  });
});

describe('webhook OpenBTP -> Pointage', () => {
  it('refuses unknown connectors, bad signatures and stale timestamps with the same 401', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    await webhook('inconnu', { entite: 'sous-traitant', ...st('st1') }).expect(401);
    await webhook(c.id, { entite: 'sous-traitant', ...st('st1') }, { secret: 'mauvais-secret' }).expect(401);
    await webhook(c.id, { entite: 'sous-traitant', ...st('st1') }, { ts: Math.floor(Date.now() / 1000) - 600 }).expect(401);
    expect(await prisma.employeur.count()).toBe(0);
  });

  it('applies a change once (idempotent on evenementId) and ignores older updates', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    const body = { evenementId: 'evt-idem-0001', entite: 'sous-traitant', ...st('st1', 'Nom v2', '2026-12-02T10:00:00.000Z') };
    expect((await webhook(c.id, body).expect(200)).body.statut).toBe('OK');
    expect((await webhook(c.id, body).expect(200)).body.statut).toBe('DEJA_TRAITE');
    // Older version arriving late: ignored.
    const old = await webhook(c.id, { entite: 'sous-traitant', ...st('st1', 'Nom v1', '2026-12-01T10:00:00.000Z') }).expect(200);
    expect(old.body.statut).toBe('IGNORE');
    const e = await prisma.employeur.findFirstOrThrow({ where: { organisationId: org.id } });
    expect(e).toMatchObject({ raisonSociale: 'Nom v2', numeroBce: '0123456749', type: 'SOUS_TRAITANT_BE', sourceExterne: 'openbtp:sous-traitant' });
    expect(await prisma.synchroEvenement.count({ where: { sens: 'ENTRANT' } })).toBe(2);
  });

  it('never lets OpenBTP change Pointage-owned site fields', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    await webhook(c.id, { entite: 'chantier', ...ch('c1') }).expect(200);
    const site = await prisma.chantier.findFirstOrThrow({ where: { organisationId: org.id } });
    expect(site).toMatchObject({ ciaoActif: false, statut: 'EN_COURS', geoLatitude: 50.8 });
    await prisma.chantier.update({ where: { id: site.id }, data: { geoLatitude: 51, referenceCatena: 'ABCDEFGHJK123' } });
    await webhook(c.id, { entite: 'chantier', ...ch('c1', '2026-12-03T10:00:00.000Z', { latitude: 10, referenceCatena: 'XXXXXXXXXXXXX', ciaoActif: true }) }).expect(200);
    const apres = await prisma.chantier.findUniqueOrThrow({ where: { id: site.id } });
    expect(apres).toMatchObject({ geoLatitude: 51, referenceCatena: 'ABCDEFGHJK123', ciaoActif: false });
    expect(await prisma.journal.count({ where: { action: 'synchro.champ_non_maitre_ignore' } })).toBe(1);
  });

  it('keeps invalid data in ERREUR, without the NISS, and the admin can retry it', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    const niss = testNiss();
    const ouvrier = { entite: 'ouvrier', id: 'o1', donnees: { sousTraitantId: 'st1', nom: 'Popescu', prenom: 'Ion', numeroNational: niss, statut: 'SALARIE', actif: true } };
    const r = await webhook(c.id, { evenementId: 'evt-ouvrier-01', ...ouvrier }).expect(200);
    expect(r.body.statut).toBe('ERREUR');
    const ev = await prisma.synchroEvenement.findUniqueOrThrow({ where: { evenementId: 'evt-ouvrier-01' } });
    expect(ev.statut).toBe('ERREUR');
    expect(JSON.stringify(ev.payload)).not.toContain(niss);

    await webhook(c.id, { entite: 'sous-traitant', ...st('st1') }).expect(200);
    const admin = await adminAgent(org.id);
    const liste = await admin.get('/api/admin/synchro/evenements?statut=ERREUR').expect(200);
    expect(liste.body.evenements).toHaveLength(1);
    const relance = await admin.post(`/api/admin/synchro/evenements/${ev.id}/relancer`).expect(200);
    expect(relance.body.statut).toBe('OK');
    const w = await prisma.intervenant.findFirstOrThrow({ where: { organisationId: org.id } });
    expect(w).toMatchObject({ nom: 'Popescu', sourceExterne: 'openbtp:ouvrier', nissHash: null });
  });

  it('links an OpenBTP worker to the Pointage worker with the same NISS', async () => {
    const { org, intervenant, niss, employeur } = await createFixture();
    await prisma.employeur.update({ where: { id: employeur.id }, data: { sourceExterne: 'openbtp:sous-traitant', idExterne: 'st1' } });
    const c = await connecteurPour(org.id);
    await webhook(c.id, { entite: 'ouvrier', id: 'o9', donnees: { sousTraitantId: 'st1', nom: 'Autre', prenom: 'Nom', numeroNational: niss, statut: null, actif: true } }).expect(200);
    const w = await prisma.intervenant.findUniqueOrThrow({ where: { id: intervenant.id } });
    expect(w).toMatchObject({ idExterne: 'o9', nom: 'Popescu' }); // name stays Pointage's
    expect(await prisma.intervenant.count()).toBe(1);
    const sortant = await prisma.synchroEvenement.findFirstOrThrow({ where: { sens: 'SORTANT', entite: 'intervenant' } });
    expect(JSON.stringify(sortant.payload)).not.toContain(niss);
  });

  it('takes the NISS of internal workers from OpenBTP and links a worker entered by hand', async () => {
    const { org, intervenant, niss } = await createFixture();
    const c = await connecteurPour(org.id);
    // New internal worker with a NISS: created with it, encrypted.
    const nouveau = testNiss();
    await webhook(c.id, { entite: 'ouvrier-interne', id: 'oi1', donnees: { nom: 'Scardina', prenom: 'Jordy', telephone: null, email: null, numeroNational: nouveau, actif: true } }).expect(200);
    const cree = await prisma.intervenant.findFirstOrThrow({ where: { organisationId: org.id, idExterne: 'oi1' } });
    expect(cree.nissHash).toBeTruthy();
    expect(cree.nissChiffre).not.toContain(nouveau);
    // Same NISS as a worker entered by hand in Pointage: linked, no duplicate.
    await webhook(c.id, { entite: 'ouvrier-interne', id: 'oi2', donnees: { nom: 'Popescu', prenom: 'Ion', telephone: null, email: null, numeroNational: niss, actif: true } }).expect(200);
    expect(await prisma.intervenant.findUniqueOrThrow({ where: { id: intervenant.id } })).toMatchObject({ sourceExterne: 'openbtp:ouvrier-interne', idExterne: 'oi2' });
    expect(await prisma.intervenant.count({ where: { organisationId: org.id } })).toBe(2);
    // A NISS already used by another worker is not copied, and is journaled (without the NISS).
    await webhook(c.id, { entite: 'ouvrier-interne', id: 'oi3', donnees: { nom: 'Autre', prenom: 'X', telephone: null, email: null, numeroNational: nouveau, actif: true } }).expect(200);
    expect((await prisma.intervenant.findFirstOrThrow({ where: { organisationId: org.id, idExterne: 'oi3' } })).nissHash).toBeNull();
    const alerte = await prisma.journal.findFirstOrThrow({ where: { organisationId: org.id, action: 'synchro.niss_deja_utilise' } });
    expect(JSON.stringify(alerte)).not.toContain(nouveau);
    for (const e of await prisma.synchroEvenement.findMany({ where: { sens: 'SORTANT' } })) expect(JSON.stringify(e.payload)).not.toMatch(new RegExp(`${nouveau}|${niss}`));
  });

  it('turns planning assignments and orders into authorizations, deactivated on DELETE', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    await webhook(c.id, { entite: 'sous-traitant', ...st('st1') }).expect(200);
    await webhook(c.id, { entite: 'chantier', ...ch('c1') }).expect(200);
    await webhook(c.id, { entite: 'commande', id: 'cmd1', donnees: { chantierId: 'c1', sousTraitantId: 'st1', statut: 'VALIDEE' } }).expect(200);
    const a = await prisma.autorisation.findFirstOrThrow();
    expect(a).toMatchObject({ origine: 'COMMANDE_OPENBTP', actif: true });
    await webhook(c.id, { entite: 'commande', id: 'cmd1', operation: 'DELETE', donnees: null }).expect(200);
    expect((await prisma.autorisation.findFirstOrThrow()).actif).toBe(false);
    expect(await prisma.autorisation.count()).toBe(1);
  });
});

describe('pull (catch-up and nightly resync)', () => {
  it('reads every page in dependency order and resumes from the stored cursor', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    for (let i = 0; i < 250; i++) fake.data.chantier.push(ch(`c${String(i).padStart(3, '0')}`, '2026-12-01T10:00:00.000Z'));
    fake.data['sous-traitant'].push(st('st1'));
    fake.data.commande.push({ id: 'cmd1', majLe: '2026-12-01T11:00:00.000Z', donnees: { chantierId: 'c000', sousTraitantId: 'st1', statut: null } });

    expect(await rattraper(c)).toBe(252);
    expect(await prisma.chantier.count()).toBe(250);
    expect(await prisma.autorisation.count()).toBe(1);
    const ordre = fake.requests.map((r) => r.split('?')[0]);
    expect(ordre.indexOf('GET /api/pointage-sync/sous-traitants')).toBeLessThan(ordre.indexOf('GET /api/pointage-sync/commandes'));

    // Nothing new: nothing applied. One change: only that one.
    const c2 = await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } });
    expect(await rattraper(c2)).toBe(0);
    fake.data.chantier.push(ch('c999', '2026-12-05T10:00:00.000Z'));
    expect(await rattraper(await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } }))).toBe(1);
  });

  it('nightly resync deactivates what disappeared from OpenBTP (never deletes)', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    fake.data['sous-traitant'].push(st('st1'));
    fake.data.chantier.push(ch('c1'), ch('c2'));
    fake.data.commande.push({ id: 'cmd1', majLe: '2026-12-01T11:00:00.000Z', donnees: { chantierId: 'c1', sousTraitantId: 'st1', statut: null } });
    await rattraper(c);
    fake.data.chantier = [ch('c1')];
    fake.data.commande = [];
    const r = await resynchroniserTout(await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } }));
    expect(r.desactives).toMatchObject({ chantiers: 1, commandes: 1, employeurs: 0 });
    expect(await prisma.chantier.count()).toBe(2);
    expect((await prisma.chantier.findFirstOrThrow({ where: { idExterne: 'c2' } })).actif).toBe(false);
    expect((await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } })).derniereSynchroComplete).not.toBeNull();
  });

  it('OpenBTP down: the pull fails without moving the cursor, then catches up without duplicates', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    fake.data.chantier.push(ch('c1'));
    fake.down = true;
    await expect(rattraper(c)).rejects.toThrow();
    fake.down = false;
    await rattraper(await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } }));
    await rattraper(await prisma.connecteur.findUniqueOrThrow({ where: { id: c.id } }));
    expect(await prisma.chantier.count()).toBe(1);
  });
});

describe('outbox Pointage -> OpenBTP', () => {
  it('a clock event emits pointage + presence in order, signed; kept and retried while OpenBTP is down', async () => {
    const { org, intervenant, chantier, niss } = await createFixture();
    await prisma.chantier.update({ where: { id: chantier.id }, data: { sourceExterne: 'openbtp:chantier', idExterne: 'c1' } });
    const c = await connecteurPour(org.id);
    const jeton = await activate(intervenant.id);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id)).expect(201);

    const evs = await prisma.synchroEvenement.findMany({ where: { sens: 'SORTANT' }, orderBy: { createdAt: 'asc' } });
    expect(evs.map((e) => e.entite)).toEqual(['pointage', 'presence']);

    fake.down = true;
    expect(await envoyerSortants(c)).toBe(0);
    const apresEchec = await prisma.synchroEvenement.findMany({ where: { sens: 'SORTANT' } });
    expect(apresEchec.every((e) => e.statut === 'A_TRAITER')).toBe(true);
    expect(apresEchec.find((e) => e.entite === 'pointage')!.tentatives).toBe(1);
    expect(apresEchec.find((e) => e.entite === 'presence')!.tentatives).toBe(0); // order kept: stopped at the first failure

    fake.down = false;
    expect(await envoyerSortants(c, fetch, new Date(Date.now() + 10_000))).toBe(2);
    expect(await envoyerSortants(c, fetch, new Date(Date.now() + 20_000))).toBe(0);
    expect(fake.received.map((r) => r.body.entite)).toEqual(['pointage', 'presence']);
    const [p, presence] = fake.received;
    expect(p!.body.donnees).toMatchObject({ chantierIdOpenbtp: 'c1', type: 'IN', statut: 'A_ENVOYER' });
    expect((presence!.body.donnees as { presents: unknown[] }).presents).toHaveLength(1);
    expect(JSON.stringify(fake.received)).not.toContain(niss);
  });

  it('gives up after 24 h with a journal alert, without blocking the next events', async () => {
    const org = await createOrganisation();
    const c = await connecteurPour(org.id);
    const vieux = new Date(Date.now() - 25 * 3_600_000);
    await prisma.synchroEvenement.createMany({
      data: [
        { connecteurId: c.id, evenementId: 'out-1-xxxxxx', sens: 'SORTANT', entite: 'chantier', idEntite: 'x', operation: 'UPSERT', payload: {}, statut: 'A_TRAITER', createdAt: vieux },
        { connecteurId: c.id, evenementId: 'out-2-xxxxxx', sens: 'SORTANT', entite: 'chantier', idEntite: 'y', operation: 'UPSERT', payload: {}, statut: 'A_TRAITER' },
      ],
    });
    fake.down = true;
    await envoyerSortants(c);
    expect((await prisma.synchroEvenement.findUniqueOrThrow({ where: { evenementId: 'out-1-xxxxxx' } })).statut).toBe('ERREUR');
    expect(await prisma.journal.count({ where: { action: 'synchro.envoi_abandonne', alerte: true } })).toBe(1);
    expect((await prisma.synchroEvenement.findUniqueOrThrow({ where: { evenementId: 'out-2-xxxxxx' } })).tentatives).toBe(1);
  });

  it('no connector: no outbound events', async () => {
    const { intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id)).expect(201);
    expect(await prisma.synchroEvenement.count()).toBe(0);
  });
});

describe('admin: synchronisation screen', () => {
  it('configures the connector (secrets never returned), shows the alert and journals', async () => {
    const org = await createOrganisation();
    const admin = await adminAgent(org.id);
    await admin.put('/api/admin/synchro/connecteur').send({ urlBase: fake.url }).expect(400);
    const r = await admin.put('/api/admin/synchro/connecteur').send({ urlBase: `${fake.url}/`, cleApi: CLE_API, secretWebhook: SECRET }).expect(200);
    expect(JSON.stringify(r.body)).not.toContain(SECRET);
    const etat = await admin.get('/api/admin/synchro').expect(200);
    expect(etat.body.connecteur.urlBase).toBe(fake.url);
    expect(etat.body.alerte).toBe(true); // never synchronised yet
    expect(JSON.stringify(etat.body)).not.toContain(CLE_API);
    const journal = await admin.get('/api/admin/synchro/journal').expect(200);
    expect(journal.body.entrees.map((e: { action: string }) => e.action)).toContain('synchro.connecteur_configure');
    expect(JSON.stringify(journal.body)).not.toContain(SECRET);

    const lecteur = await adminAgent(org.id, 'LECTURE');
    await lecteur.put('/api/admin/synchro/connecteur').send({ urlBase: fake.url }).expect(403);
    await lecteur.post('/api/admin/synchro/resynchroniser').expect(403);
  });
});
