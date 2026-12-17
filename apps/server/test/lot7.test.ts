import ExcelJS from 'exceljs';
import request, { type Response } from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { alerterInOuverts } from '../src/services/alertes.js';
import { activate, adminAgent, api, app, createFixture, northOf, pointageBody, resetDb } from './helpers.js';

beforeEach(resetDb);

const binaire = (res: Response, cb: (err: Error | null, body: Buffer) => void) => {
  const morceaux: Buffer[] = [];
  res.on('data', (c: Buffer) => morceaux.push(c));
  res.on('end', () => cb(null, Buffer.concat(morceaux)));
};
const aujourdhui = () => new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Brussels' }).format(new Date());

async function pointer(jeton: string, chantierId: string, over: Parameters<typeof pointageBody>[1] = {}) {
  return api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantierId, over));
}

describe('anomalies', () => {
  it('lists alerts with advice, marks one treated, keeps it out of the to-do list', async () => {
    const { org, intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    await pointer(jeton, chantier.id).then((r) => expect(r.status).toBe(201));
    await alerterInOuverts(new Date(Date.now() + 15 * 3_600_000));
    const admin = await adminAgent(org.id);

    const liste = await admin.get('/api/admin/anomalies').expect(200);
    expect(liste.body.aTraiter).toBe(1);
    const a = liste.body.anomalies[0];
    expect(a).toMatchObject({ action: 'pointage.in_ouvert_14h', titre: expect.stringContaining('IN sans OUT'), intervenant: { nom: 'Ion Popescu' }, chantier: { id: chantier.id } });
    expect(a.conseil).toBeTruthy();

    await admin.post(`/api/admin/anomalies/${a.id}/traiter`).send({ commentaire: 'Parti à 16:30, encodé ONSS' }).expect(204);
    await admin.post(`/api/admin/anomalies/${a.id}/traiter`).send({ commentaire: 'encore' }).expect(409);
    expect((await admin.get('/api/admin/anomalies').expect(200)).body.anomalies).toHaveLength(0);
    const traitees = await admin.get('/api/admin/anomalies?statut=TRAITEES').expect(200);
    expect(traitees.body.anomalies[0].traite).toMatchObject({ commentaire: 'Parti à 16:30, encodé ONSS' });
  });

  it('read-only users cannot mark, other organisations cannot see', async () => {
    const a = await createFixture();
    const b = await createFixture();
    const jeton = await activate(a.intervenant.id);
    await pointer(jeton, a.chantier.id);
    await alerterInOuverts(new Date(Date.now() + 15 * 3_600_000));
    const id = (await prisma.journal.findFirstOrThrow({ where: { organisationId: a.org.id, alerte: true } })).id;
    const lecteur = await adminAgent(a.org.id, 'LECTURE');
    await lecteur.post(`/api/admin/anomalies/${id}/traiter`).send({ commentaire: 'x' }).expect(403);
    const autre = await adminAgent(b.org.id);
    expect((await autre.get('/api/admin/anomalies').expect(200)).body.anomalies).toHaveLength(0);
    await autre.post(`/api/admin/anomalies/${id}/traiter`).send({ commentaire: 'x' }).expect(404);
  });

  it('3 location refusals within an hour raise one alert', async () => {
    const { org, intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    for (let i = 0; i < 4; i++) expect((await pointer(jeton, chantier.id, northOf(2000))).status).toBe(422);
    const alertes = await prisma.journal.findMany({ where: { organisationId: org.id, action: 'pointage.refus_repetes' } });
    expect(alertes).toHaveLength(1);
    expect(await prisma.journal.count({ where: { organisationId: org.id, action: 'pointage.refuse' } })).toBe(4);
    // The position itself is never stored, only the distance.
    expect(JSON.stringify(alertes[0]!.details)).not.toContain('latitude');
  });

  it('lists Limosa expiring within 15 days', async () => {
    const { org, intervenant } = await createFixture();
    await prisma.intervenant.update({ where: { id: intervenant.id }, data: { limosaFin: new Date(Date.now() + 5 * 86_400_000) } });
    const admin = await adminAgent(org.id);
    const r = await admin.get('/api/admin/anomalies').expect(200);
    expect(r.body.limosa).toEqual([expect.objectContaining({ id: intervenant.id, expiree: false })]);
  });
});

describe('journal', () => {
  it('pages newest first and filters by action', async () => {
    const { org } = await createFixture();
    for (let i = 0; i < 5; i++) {
      await prisma.journal.create({ data: { organisationId: org.id, acteur: 'systeme', action: `test.${i}`, createdAt: new Date(Date.now() - i * 1000) } });
    }
    const admin = await adminAgent(org.id);
    const p1 = await admin.get('/api/admin/journal?action=test.&limite=3').expect(200);
    expect(p1.body.lignes.map((l: { action: string }) => l.action)).toEqual(['test.0', 'test.1', 'test.2']);
    expect(p1.body.lignes[0].acteur).toBe('Système');
    const p2 = await admin.get(`/api/admin/journal?action=test.&limite=3&avant=${encodeURIComponent(p1.body.suivant)}`).expect(200);
    expect(p2.body.lignes.map((l: { action: string }) => l.action)).toEqual(['test.3', 'test.4']);
    expect(p2.body.suivant).toBeNull();
  });
});

describe('exports', () => {
  async function avecPresence() {
    const f = await createFixture();
    const jeton = await activate(f.intervenant.id);
    await pointer(jeton, f.chantier.id).then((r) => expect(r.status).toBe(201));
    await pointer(jeton, f.chantier.id, { type: 'OUT' }).then((r) => expect(r.status).toBe(201));
    return { ...f, admin: await adminAgent(f.org.id) };
  }

  it('site register as PDF', async () => {
    const { chantier, admin } = await avecPresence();
    const j = aujourdhui();
    const r = await admin.get(`/api/admin/exports/registre?chantierId=${chantier.id}&du=${j}&au=${j}&format=pdf`).buffer(true).parse(binaire).expect(200);
    expect(r.headers['content-type']).toContain('application/pdf');
    expect(r.headers['content-disposition']).toContain('.pdf');
    expect((r.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
  });

  it('employer register as Excel, NISS masked', async () => {
    const { employeur, admin, niss } = await avecPresence();
    const j = aujourdhui();
    const r = await admin.get(`/api/admin/exports/registre?employeurId=${employeur.id}&du=${j}&au=${j}&format=xlsx`).buffer(true).parse(binaire).expect(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body as Buffer);
    const ws = wb.worksheets[0]!;
    const ligne = ws.getRow(6).values as unknown[];
    expect(ligne).toContain('POPESCU Ion');
    expect(JSON.stringify(ligne)).not.toContain(niss);
    expect(JSON.stringify(ligne)).toContain('***');
  });

  it('refuses another organisation’s site and bad periods', async () => {
    const { admin } = await avecPresence();
    const b = await createFixture();
    const j = aujourdhui();
    await admin.get(`/api/admin/exports/registre?chantierId=${b.chantier.id}&du=${j}&au=${j}`).expect(404);
    await admin.get(`/api/admin/exports/registre?du=${j}&au=${j}`).expect(400);
    await admin.get(`/api/admin/exports/registre?chantierId=x&du=2026-12-10&au=2026-12-01`).expect(400);
  });
});

describe('paramètres et utilisateurs', () => {
  it('updates settings, merged with the defaults', async () => {
    const { org } = await createFixture();
    const admin = await adminAgent(org.id);
    const r = await admin.put('/api/admin/parametres').send({ heureRappelOut: '16:45', contact: { telephone: '+32 470 00 00 00' } }).expect(200);
    expect(r.body.parametres).toMatchObject({ heureRappelOut: '16:45', rayonParDefautMetres: 150, contact: { telephone: '+32 470 00 00 00', email: null } });
    await admin.put('/api/admin/parametres').send({ heureRappelOut: '25:00' }).expect(400);
    const lecteur = await adminAgent(org.id, 'LECTURE');
    await lecteur.put('/api/admin/parametres').send({ heureRappelOut: '16:00' }).expect(403);
    expect((await lecteur.get('/api/admin/parametres').expect(200)).body.parametres.heureRappelOut).toBe('16:45');
  });

  it('creates a user with a one-time password, which they change', async () => {
    const { org } = await createFixture();
    const admin = await adminAgent(org.id);
    const cree = await admin.post('/api/admin/parametres/utilisateurs').send({ email: 'Chef@Test.local', role: 'PRESENCES', nom: 'Chef' }).expect(201);
    const motDePasse = cree.body.motDePasseTemporaire as string;
    expect(motDePasse.length).toBeGreaterThanOrEqual(12);
    await admin.post('/api/admin/parametres/utilisateurs').send({ email: 'chef@test.local', role: 'LECTURE' }).expect(409);

    const agent = request.agent(app);
    const login = await agent.post('/api/admin/auth/login').send({ email: 'chef@test.local', motDePasse }).expect(200);
    expect(login.body.etape).toBe('OK');
    await agent.post('/api/admin/auth/mot-de-passe').send({ actuel: motDePasse, nouveau: 'court' }).expect(400);
    await agent.post('/api/admin/auth/mot-de-passe').send({ actuel: motDePasse, nouveau: 'un-nouveau-mot-de-passe' }).expect(204);

    // Deactivation ends the session.
    await admin.patch(`/api/admin/parametres/utilisateurs/${cree.body.id}`).send({ actif: false }).expect(204);
    await agent.get('/api/admin/auth/me').expect(401);
  });

  it('cannot change oneself or a super-admin', async () => {
    const { org } = await createFixture();
    const admin = await adminAgent(org.id);
    const moi = await prisma.utilisateurAdmin.findFirstOrThrow({ where: { organisationId: org.id, role: 'ADMIN' } });
    await admin.patch(`/api/admin/parametres/utilisateurs/${moi.id}`).send({ role: 'LECTURE' }).expect(409);
    await admin.post('/api/admin/parametres/utilisateurs').send({ email: 'sa@test.local', role: 'SUPER_ADMIN' }).expect(403);
  });
});
