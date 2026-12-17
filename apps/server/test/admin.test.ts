import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { debutJourBruxelles } from '../src/routes/admin/presences.js';
import { ACTION_IN_OUVERT, alerterInOuverts } from '../src/services/alertes.js';
import { lireCsv } from '../src/services/importIntervenants.js';
import { configurerConnecteur } from '../src/sync/connecteur.js';
import { activate, adminAgent, api, createChantier, createFixture, createOrganisation, pointageBody, resetDb, testNiss } from './helpers.js';

beforeEach(resetDb);

describe('employeurs', () => {
  it('creates a Belgian subcontractor (BCE checked), refuses editing OpenBTP fields', async () => {
    const org = await createOrganisation();
    const admin = await adminAgent(org.id);
    await admin.post('/api/admin/employeurs').send({ raisonSociale: 'X', type: 'SOUS_TRAITANT_BE' }).expect(400);
    const e = await admin.post('/api/admin/employeurs').send({ raisonSociale: 'Carrelages SRL', type: 'SOUS_TRAITANT_BE', numeroBce: 'BE 0123.456.749' }).expect(201);
    expect(e.body).toMatchObject({ numeroBce: '0123456749', pays: 'BE', origine: null });

    const synced = await prisma.employeur.create({ data: { organisationId: org.id, raisonSociale: 'OB', type: 'SOUS_TRAITANT_BE', sourceExterne: 'openbtp:sous-traitant', idExterne: 's1' } });
    await admin.patch(`/api/admin/employeurs/${synced.id}`).send({ raisonSociale: 'Autre' }).expect(409);
    const ok = await admin.patch(`/api/admin/employeurs/${synced.id}`).send({ langue: 'ro' }).expect(200);
    expect(ok.body).toMatchObject({ langue: 'ro', origine: 'openbtp' });
  });

  it('is scoped by organisation and read-only for LECTURE', async () => {
    const a = await createFixture();
    const b = await createOrganisation();
    const adminB = await adminAgent(b.id);
    expect((await adminB.get('/api/admin/employeurs').expect(200)).body.employeurs).toHaveLength(0);
    await adminB.patch(`/api/admin/employeurs/${a.employeur.id}`).send({ langue: 'nl' }).expect(404);
    const lecteur = await adminAgent(a.org.id, 'LECTURE');
    await lecteur.post('/api/admin/employeurs').send({ raisonSociale: 'X', type: 'SOUS_TRAITANT_BE', numeroBce: '0123456749' }).expect(403);
  });
});

describe('intervenants', () => {
  it('creates a worker with a masked NISS, refuses a duplicate NISS, and never journals the NISS', async () => {
    const { org, employeur } = await createFixture();
    const admin = await adminAgent(org.id);
    const niss = testNiss();
    const body = { employeurId: employeur.id, nom: 'Nowak', prenom: 'Jan', niss, qualite: 'SALARIE', langue: 'pl' };
    await admin.post('/api/admin/intervenants').send({ ...body, niss: '12345678901' }).expect(400);
    const r = await admin.post('/api/admin/intervenants').send(body).expect(201);
    expect(r.body.nissMasque).toMatch(/^\d\d\.\d\d\.\d\d-\*\*\*\.\*\*$/);
    expect(JSON.stringify(r.body)).not.toContain(niss);
    await admin.post('/api/admin/intervenants').send(body).expect(409);
    const journal = await prisma.journal.findMany();
    expect(JSON.stringify(journal)).not.toContain(niss);
  });

  it('filters: Limosa expiring and no device', async () => {
    const { org, intervenant, employeur } = await createFixture();
    await prisma.intervenant.update({ where: { id: intervenant.id }, data: { limosaFin: new Date(Date.now() + 5 * 86_400_000) } });
    const n = testNiss();
    await prisma.intervenant.create({ data: { organisationId: org.id, employeurId: employeur.id, nom: 'B', prenom: 'B', qualite: 'SALARIE', nissHash: `h${n}` } });
    await activate(intervenant.id);
    const admin = await adminAgent(org.id);
    const limosa = await admin.get('/api/admin/intervenants?limosaExpirant=true').expect(200);
    expect(limosa.body.intervenants.map((i: { id: string }) => i.id)).toEqual([intervenant.id]);
    expect(limosa.body.intervenants[0].limosaAlerte).toBe(true);
    const sans = await admin.get('/api/admin/intervenants?sansAppareil=true').expect(200);
    expect(sans.body.intervenants.map((i: { nom: string }) => i.nom)).toEqual(['B']);
  });

  it('activation code: link + QR, cancels the previous code; device revocation blocks the app', async () => {
    const { org, intervenant, chantier } = await createFixture();
    const admin = await adminAgent(org.id);
    const c1 = await admin.post(`/api/admin/intervenants/${intervenant.id}/activation`).expect(201);
    const c2 = await admin.post(`/api/admin/intervenants/${intervenant.id}/activation`).expect(201);
    expect(c2.body.lien).toMatch(new RegExp(`/activer/${c2.body.code}$`));
    expect(c2.body.qrSvg).toContain('<svg');
    await api().post('/api/mobile/activation').send({ code: c1.body.code, plateforme: 'android' }).expect(400);
    const act = await api().post('/api/mobile/activation').send({ code: c2.body.code, plateforme: 'android' }).expect(201);

    const fiche = await admin.get(`/api/admin/intervenants/${intervenant.id}`).expect(200);
    expect(fiche.body.appareils).toHaveLength(1);
    await admin.post(`/api/admin/intervenants/${intervenant.id}/appareils/${fiche.body.appareils[0].id}/revoquer`).expect(204);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${act.body.jeton}`).send(pointageBody(chantier.id)).expect(401);
  });

  it('internal worker from OpenBTP: name locked, Limosa editable', async () => {
    const { org, intervenant } = await createFixture();
    await prisma.intervenant.update({ where: { id: intervenant.id }, data: { sourceExterne: 'openbtp:ouvrier-interne', idExterne: 'oi1' } });
    const admin = await adminAgent(org.id);
    await admin.patch(`/api/admin/intervenants/${intervenant.id}`).send({ nom: 'X' }).expect(409);
    const r = await admin.patch(`/api/admin/intervenants/${intervenant.id}`).send({ limosaReference: 'L-123', langue: 'nl' }).expect(200);
    expect(r.body).toMatchObject({ limosaReference: 'L-123', origine: 'openbtp' });
  });

  it('import: dry run reports each line, confirm creates only valid ones', async () => {
    const { org, niss: existant } = await createFixture();
    const admin = await adminAgent(org.id);
    const n1 = testNiss();
    const csv = [
      'Nom;Prénom;NISS;Employeur;Qualité;Langue;Limosa fin',
      `Ionescu;Mihai;${n1};XYZ SRL;salarie;ro;31/12/2027`,
      `Dup;Licate;${existant};XYZ SRL;;;`,
      'Bad;Niss;12345678901;XYZ SRL;;;',
      `Sans;Employeur;${testNiss()};Inconnue SA;;;`,
    ].join('\r\n');
    const dry = await admin.post('/api/admin/intervenants/import').set('Content-Type', 'text/csv').send(csv).expect(200);
    expect(dry.body.resume).toEqual({ A_CREER: 1, CREE: 0, DOUBLON: 1, ERREUR: 2 });
    expect(JSON.stringify(dry.body)).not.toContain(existant);
    expect(await prisma.intervenant.count()).toBe(1);

    const ok = await admin.post('/api/admin/intervenants/import?confirmer=1').set('Content-Type', 'text/csv').send(csv).expect(200);
    expect(ok.body.resume.CREE).toBe(1);
    const m = await prisma.intervenant.findFirstOrThrow({ where: { nom: 'Ionescu' } });
    expect(m).toMatchObject({ langue: 'ro', qualite: 'SALARIE' });
    expect(m.limosaFin?.toISOString().slice(0, 10)).toBe('2027-12-31');
    await admin.post('/api/admin/intervenants/import').set('Content-Type', 'text/csv').send('a;b\n1;2').expect(400);
  });

  it('import: Excel file', async () => {
    const { org } = await createFixture();
    const admin = await adminAgent(org.id);
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Ouvriers');
    ws.addRow(['nom', 'prenom', 'niss', 'employeur']);
    ws.addRow(['Silva', 'Ana', testNiss(), 'XYZ SRL']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await admin.post('/api/admin/intervenants/import?confirmer=1').set('Content-Type', 'application/octet-stream').send(buf).expect(200);
    expect(r.body.resume.CREE).toBe(1);
  });

  it('CSV parser handles quotes and commas', () => {
    expect(lireCsv('a,b\n"x, y","say ""hi"""\n')).toEqual([['a', 'b'], ['x, y', 'say "hi"']]);
  });
});

describe('chantiers', () => {
  it('configures the Pointage tab (Catena checked), emits to OpenBTP, refuses OpenBTP fields', async () => {
    const org = await createOrganisation();
    await configurerConnecteur(org.id, { urlBase: 'http://127.0.0.1:1', cleApi: 'k'.repeat(32), secretWebhook: 's'.repeat(32) });
    const c = await createChantier(org.id, { sourceExterne: 'openbtp:chantier', idExterne: 'c1', ciaoActif: false, referenceCatena: null, geoLatitude: null, geoLongitude: null });
    const admin = await adminAgent(org.id);
    expect((await admin.get(`/api/admin/chantiers/${c.id}`).expect(200)).body.manques).toEqual(['ZONE']);
    await admin.patch(`/api/admin/chantiers/${c.id}`).send({ referenceCatena: 'ABCDEFGHIJ123' }).expect(400); // contains I
    await admin.patch(`/api/admin/chantiers/${c.id}`).send({ nom: 'Autre' }).expect(409);
    const r = await admin
      .patch(`/api/admin/chantiers/${c.id}`)
      .send({ ciaoActif: true, referenceCatena: 'abcdefghjk123', geoLatitude: 50.85, geoLongitude: 4.35, geoRayonMetres: 200, ciaoDebut: '2027-01-01T00:00:00Z', ciaoFin: '2027-06-30T00:00:00Z' })
      .expect(200);
    expect(r.body).toMatchObject({ ciaoActif: true, referenceCatena: 'ABCDEFGHJK123', geoRayonMetres: 200, manques: [] });
    await admin.patch(`/api/admin/chantiers/${c.id}`).send({ ciaoFin: '2026-01-01T00:00:00Z' }).expect(400);
    const ev = await prisma.synchroEvenement.findFirstOrThrow({ where: { entite: 'chantier' } });
    expect(ev.payload).toMatchObject({ idOpenbtp: 'c1', referenceCatena: 'ABCDEFGHJK123' });
    expect((await admin.get(`/api/admin/chantiers/${c.id}/qr`).expect(200)).body.qrSvg).toContain('<svg');
    // As shown by Catena, with dashes: stored without them.
    const avecTirets = await admin.patch(`/api/admin/chantiers/${c.id}`).send({ referenceCatena: '1y1-003SQ5V-SS-Z' }).expect(200);
    expect(avecTirets.body.referenceCatena).toBe('1Y1003SQ5VSSZ');
  });

  it('saving the Pointage tab of a manual site keeps its status and info', async () => {
    const org = await createOrganisation();
    const c = await createChantier(org.id, { statut: 'EN_COURS', client: 'Client X' });
    const admin = await adminAgent(org.id);
    await admin.patch(`/api/admin/chantiers/${c.id}`).send({ geoRayonMetres: 300 }).expect(200);
    expect(await prisma.chantier.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ statut: 'EN_COURS', client: 'Client X', geoRayonMetres: 300 });
    const journal = await prisma.journal.findFirstOrThrow({ where: { action: 'chantier.modifie' } });
    expect(journal.details).toEqual({ champs: ['geoRayonMetres'] });
  });

  it('manual authorizations: create and deactivate; OpenBTP ones cannot be deactivated here', async () => {
    const { org, chantier, intervenant, employeur } = await createFixture();
    const admin = await adminAgent(org.id);
    await admin.post(`/api/admin/chantiers/${chantier.id}/autorisations`).send({ intervenantId: intervenant.id, employeurId: employeur.id }).expect(400);
    const a = await admin.post(`/api/admin/chantiers/${chantier.id}/autorisations`).send({ employeurId: employeur.id }).expect(201);
    expect(a.body).toMatchObject({ origine: 'MANUELLE', employeur: { raisonSociale: 'XYZ SRL' } });
    await admin.post(`/api/admin/chantiers/${chantier.id}/autorisations/${a.body.id}/desactiver`).expect(204);
    const ob = await prisma.autorisation.create({ data: { chantierId: chantier.id, employeurId: employeur.id, origine: 'COMMANDE_OPENBTP' } });
    await admin.post(`/api/admin/chantiers/${chantier.id}/autorisations/${ob.id}/desactiver`).expect(409);
    const liste = await admin.get(`/api/admin/chantiers/${chantier.id}/autorisations`).expect(200);
    expect(liste.body.autorisations.map((x: { actif: boolean }) => x.actif)).toEqual([true, false]);
  });
});

describe('alerte IN ouvert > 14 h', () => {
  const heures = (h: number) => new Date(Date.now() + h * 3_600_000);

  it('raises one alert for a forgotten OUT, never touches the clock event', async () => {
    const { org, intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id)).expect(201);
    const avant = await prisma.pointage.findFirstOrThrow({ where: { intervenantId: intervenant.id } });
    expect(await alerterInOuverts(heures(13))).toBe(0);
    expect(await alerterInOuverts(heures(15))).toBe(1);
    expect(await alerterInOuverts(heures(16))).toBe(0); // once only
    const j = await prisma.journal.findFirstOrThrow({ where: { organisationId: org.id, action: ACTION_IN_OUVERT } });
    expect(j).toMatchObject({ alerte: true, cible: avant.id, details: expect.objectContaining({ intervenant: 'Ion Popescu', chantier: chantier.nom }) });
    expect(await prisma.pointage.findUniqueOrThrow({ where: { id: avant.id } })).toEqual(avant);
  });

  it('no alert once the OUT is in', async () => {
    const { intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id)).expect(201);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id, { type: 'OUT' })).expect(201);
    expect(await alerterInOuverts(heures(15))).toBe(0);
  });
});

describe('présences', () => {
  it('lists who is IN per site with counters', async () => {
    const { org, intervenant, chantier } = await createFixture();
    const jeton = await activate(intervenant.id);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id)).expect(201);
    const admin = await adminAgent(org.id, 'PRESENCES');
    const r = await admin.get('/api/admin/presences').expect(200);
    expect(r.body.compteurs).toMatchObject({ presents: 1, pointagesDuJour: 1 });
    expect(r.body.chantiers[0]).toMatchObject({ id: chantier.id, presents: [{ nom: 'Popescu', employeur: 'XYZ SRL' }] });
    expect(typeof r.body.chantiers[0].presents[0].latitude).toBe('number');
    expect(r.body.carte).toEqual([expect.objectContaining({ id: chantier.id, presents: 1, rayonMetres: chantier.geoRayonMetres })]);
    await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${jeton}`).send(pointageBody(chantier.id, { type: 'OUT' })).expect(201);
    const apres = (await admin.get('/api/admin/presences').expect(200)).body;
    expect(apres.compteurs.presents).toBe(0);
    // The site stays on the map, grey, with nobody on it.
    expect(apres.carte).toEqual([expect.objectContaining({ id: chantier.id, presents: 0 })]);
  });

  it('day starts at midnight Brussels time', () => {
    expect(debutJourBruxelles(new Date('2026-12-07T10:00:00Z')).toISOString()).toBe('2026-12-06T23:00:00.000Z');
    expect(debutJourBruxelles(new Date('2027-07-01T10:00:00Z')).toISOString()).toBe('2027-06-30T22:00:00.000Z');
  });
});
