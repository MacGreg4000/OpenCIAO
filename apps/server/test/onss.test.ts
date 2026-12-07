import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { decryptTotpSecret } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';
import { totpCode } from '../src/lib/totp.js';
import { OnssTokenProvider } from '../src/onss/auth.js';
import { OnssCiaoClient } from '../src/onss/client.js';
import { envoyerLotOnss, prochainEssai } from '../src/onss/envoi.js';
import { employerFor, MappingError, normaliserBce, onssDate, toPresenceRegistration } from '../src/onss/mapping.js';
import { setOnssClientFactory } from '../src/onss/registry.js';
import { traduireRemarque } from '../src/onss/remarques.js';
import { prochainControlePending, prochainJalon, rafraichirRemarquesOnss, suivreValiditeOnss } from '../src/onss/suivi.js';
import { hashPassword } from '../src/services/adminAuth.js';
import { CLIENT_ID, startFakeOnss, type FakeOnss } from './fakeOnss.js';
import { activate, api, app, createFixture, pointageBody, resetDb } from './helpers.js';

let fake: FakeOnss;

beforeAll(async () => {
  fake = await startFakeOnss();
});
afterAll(async () => {
  setOnssClientFactory(null);
  await fake.close();
});

beforeEach(async () => {
  await resetDb();
  fake.received = [];
  fake.nextBulk = [];
  fake.reject = () => null;
  fake.tokenCalls = 0;
  fake.getCalls = [];
  const tokens = new OnssTokenProvider({ clientId: CLIENT_ID, privateKey: fake.privateKey }, fake.tokenUrl);
  setOnssClientFactory(async (org) => (org.onssClientId && org.certificatRef ? new OnssCiaoClient(tokens, fake.url) : null));
});

const later = (ms: number) => new Date(Date.now() + ms);

async function setupOnss(chantierData: Record<string, unknown> = {}) {
  const f = await createFixture();
  await prisma.organisation.update({ where: { id: f.org.id }, data: { onssClientId: CLIENT_ID, certificatRef: 'test.pem' } });
  await prisma.employeur.update({ where: { id: f.employeur.id }, data: { numeroTvaEtranger: 'RO12345678' } });
  if (Object.keys(chantierData).length) await prisma.chantier.update({ where: { id: f.chantier.id }, data: chantierData });
  const token = await activate(f.intervenant.id);
  const org = () => prisma.organisation.findUniqueOrThrow({ where: { id: f.org.id } });
  const pointer = async (over: Parameters<typeof pointageBody>[1] = {}) => {
    const r = await api().post('/api/mobile/pointages').set('Authorization', `Bearer ${token}`).send(pointageBody(f.chantier.id, over));
    expect([200, 201]).toContain(r.status);
    return r.body.pointage.id as string;
  };
  return { ...f, token, org, pointer };
}

describe('mapping', () => {
  it('formats dates without milliseconds, in UTC', () => {
    expect(onssDate(new Date('2027-04-01T06:32:10.987Z'))).toBe('2027-04-01T06:32:10Z');
  });
  it('normalises BCE numbers', () => {
    expect(normaliserBce('BE 0537.822.042')).toBe('0537822042');
    expect(normaliserBce('537822042')).toBe('0537822042');
  });
  it('picks the right employer identifier', async () => {
    const org = { numeroBce: '0537822042' } as never;
    const base = { raisonSociale: 'X', numeroBce: null, numeroTvaEtranger: null } as never as Record<string, unknown>;
    expect(employerFor({ ...base, type: 'INTERNE' } as never, org)).toEqual({ enterpriseNumber: '0537822042' });
    expect(employerFor({ ...base, type: 'SOUS_TRAITANT_BE', numeroBce: '0406.798.006' } as never, org)).toEqual({ enterpriseNumber: '0406798006' });
    expect(employerFor({ ...base, type: 'SOUS_TRAITANT_ETRANGER', numeroTvaEtranger: 'RO 123' } as never, org)).toEqual({ foreignVatNumber: 'RO 123' });
    expect(() => employerFor({ ...base, type: 'SOUS_TRAITANT_ETRANGER' } as never, org)).toThrow(MappingError);
    expect(() => employerFor({ ...base, type: 'SOUS_TRAITANT_BE', numeroBce: '123' } as never, org)).toThrow(/BCE/);
  });
  it('builds a registration from a stored clock event', async () => {
    const { pointer, niss, org } = await setupOnss();
    const id = await pointer();
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id }, include: { chantier: true, intervenant: { include: { employeur: true } } } });
    const item = toPresenceRegistration(p, await org());
    expect(item).toMatchObject({
      ssin: niss,
      type: 'in',
      employer: { foreignVatNumber: 'RO12345678' },
      contractualRelationshipReference: 'ABCDEFGHJK123',
      customReference: id,
    });
    expect(item.registrationDate).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    expect(item.placeOfWork.coordinates.latitude).toBeCloseTo(50.8467, 3);
  });
});

describe('sending (registerInBulk)', () => {
  it('sends an IN, stores the ONSS id and starts the 5 s follow-up', async () => {
    const { pointer, org } = await setupOnss();
    const id = await pointer();
    const stats = await envoyerLotOnss(await org());
    expect(stats).toMatchObject({ envoyes: 1, refuses: 0 });
    expect(fake.tokenCalls).toBe(1);
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ statut: 'ENVOYE', onssValidite: 'PENDING', onssEnv: 'SIMULATION', tentatives: 1 });
    expect(p.onssId).toMatch(/^\d+$/);
    expect(p.prochainControleOnss!.getTime() - p.onssEnvoyeLe!.getTime()).toBe(5_000);
    // Nothing left to send; the cached token is reused.
    await pointer({ type: 'OUT' });
    await envoyerLotOnss(await org());
    expect(fake.received).toHaveLength(2);
    expect(fake.tokenCalls).toBe(1);
  });

  it('never sends internal, definitive-error events, nor for unconfigured organisations', async () => {
    const { pointer, org, chantier } = await setupOnss();
    await prisma.chantier.update({ where: { id: chantier.id }, data: { envoiOnss: false } });
    await pointer();
    await envoyerLotOnss(await org());
    expect(fake.received).toHaveLength(0);

    const other = await createFixture();
    await prisma.pointage.updateMany({ data: { statut: 'A_ENVOYER', organisationId: other.org.id } });
    expect(await envoyerLotOnss(await prisma.organisation.findUniqueOrThrow({ where: { id: other.org.id } }))).toMatchObject({ envoyes: 0 });
  });

  it('marks refused registrations ERREUR_DEFINITIVE with the ONSS errors and an alert', async () => {
    const { pointer, org } = await setupOnss();
    fake.reject = () => [{ errorCode: 'error.presence-registration.creation.contractual-relationship-reference', errorDescription: 'contractual relationship reference is not valid' }];
    const id = await pointer();
    expect(await envoyerLotOnss(await org())).toMatchObject({ refuses: 1 });
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p.statut).toBe('ERREUR_DEFINITIVE');
    expect(p.onssErreurs).toEqual([expect.objectContaining({ errorCode: expect.stringContaining('contractual') })]);
    expect(await prisma.journal.count({ where: { action: 'onss.envoi_refuse', alerte: true } })).toBe(1);
  });

  it('retries with backoff on 5xx and keeps the event', async () => {
    const { pointer, org } = await setupOnss();
    const id = await pointer();
    fake.nextBulk = [500];
    expect(await envoyerLotOnss(await org())).toMatchObject({ reessais: 1 });
    let p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ statut: 'A_ENVOYER', tentatives: 1 });
    expect(p.prochainEssai!.getTime()).toBeGreaterThan(Date.now() + 3_000);
    // Not before the retry time…
    await envoyerLotOnss(await org());
    expect(fake.received).toHaveLength(1);
    // …then sent.
    await envoyerLotOnss(await org(), later(6_000));
    p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p.statut).toBe('ENVOYE');
  });

  it('backoff: 5, 15, 30, 60 s, then every 5 min after 9 min with one alert', async () => {
    const t = new Date('2027-04-01T08:00:00Z');
    const at = (s: number) => new Date(t.getTime() + s * 1000);
    expect(prochainEssai(1, t, t).getTime() - t.getTime()).toBe(5_000);
    expect(prochainEssai(2, t, t).getTime() - t.getTime()).toBe(15_000);
    expect(prochainEssai(4, t, t).getTime() - t.getTime()).toBe(60_000);
    expect(prochainEssai(9, t, t).getTime() - t.getTime()).toBe(60_000);
    expect(prochainEssai(12, t, at(600)).getTime() - at(600).getTime()).toBe(300_000);

    const { pointer, org } = await setupOnss();
    await pointer();
    fake.nextBulk = [500, 500];
    await envoyerLotOnss(await org(), later(9.5 * 60_000));
    await envoyerLotOnss(await org(), later(30 * 60_000));
    expect(await prisma.journal.count({ where: { action: 'onss.envoi_en_retard', alerte: true } })).toBe(1);
  });

  it('401/403: retries the token once, alerts once per 15 min, leaves events pending', async () => {
    const { pointer, org } = await setupOnss();
    const id = await pointer();
    fake.nextBulk = [401, 401, 403];
    expect(await envoyerLotOnss(await org())).toMatchObject({ erreurAuth: true, envoyes: 0 });
    expect(fake.tokenCalls).toBe(2); // fresh token after the first 401
    await envoyerLotOnss(await org(), later(61_000));
    expect(await prisma.journal.count({ where: { action: 'onss.erreur_acces' } })).toBe(1);
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ statut: 'A_ENVOYER', tentatives: 0 });
  });

  it('HTTP 400 on the batch: refuses the faulty item, resends the others, never stores the value', async () => {
    const a = await setupOnss();
    const id1 = await a.pointer();
    const id2 = await a.pointer({ type: 'OUT', horodatage: new Date(Date.now() + 1000).toISOString() });
    fake.nextBulk = [{ status: 400, issues: [{ name: '/items/1/ssin', detail: `ECMA 262 regex "^\\d{11}$" does not match input string "${a.niss}"`, value: a.niss }] }];
    const stats = await envoyerLotOnss(await a.org(), later(2_000));
    expect(stats).toMatchObject({ envoyes: 1, refuses: 1 });
    expect((await prisma.pointage.findUniqueOrThrow({ where: { id: id1 } })).statut).toBe('ENVOYE');
    const p2 = await prisma.pointage.findUniqueOrThrow({ where: { id: id2 } });
    expect(p2.statut).toBe('ERREUR_DEFINITIVE');
    expect(JSON.stringify(p2.onssErreurs)).not.toContain(a.niss);
    expect(JSON.stringify(await prisma.journal.findMany())).not.toContain(a.niss);
  });

  it('sends HORS_DELAI events too', async () => {
    const { pointer, org } = await setupOnss();
    const id = await pointer({ horodatage: new Date(Date.now() - 12 * 60_000).toISOString() });
    expect((await prisma.pointage.findUniqueOrThrow({ where: { id } })).statut).toBe('HORS_DELAI');
    await envoyerLotOnss(await org());
    expect((await prisma.pointage.findUniqueOrThrow({ where: { id } })).statut).toBe('ENVOYE');
  });

  it('sends at most 200 per request, oldest first', async () => {
    const { pointer, org, intervenant, chantier } = await setupOnss();
    const first = await pointer();
    const p0 = await prisma.pointage.findUniqueOrThrow({ where: { id: first } });
    await prisma.pointage.createMany({
      data: Array.from({ length: 205 }, (_, i) => ({
        ...p0,
        id: `bulk${i}`,
        idLocal: `bulk-${i}`,
        horodatage: new Date(p0.horodatage.getTime() + (i + 1) * 1000),
        onssRemarques: undefined,
        onssErreurs: undefined,
        intervenantId: intervenant.id,
        chantierId: chantier.id,
      })),
    });
    await envoyerLotOnss(await org(), later(300_000));
    expect(fake.received[0]).toHaveLength(200);
    expect(fake.received[0]![0]!.customReference).toBe(first);
  });
});

describe('validity follow-up', () => {
  async function sent() {
    const s = await setupOnss();
    const id = await s.pointer();
    await envoyerLotOnss(await s.org());
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    return { ...s, id, onssId: p.onssId! };
  }

  it('polls every 5 s while pending, then stops when validated', async () => {
    const { id, onssId, org } = await sent();
    await suivreValiditeOnss(await org());
    expect(fake.getCalls).toHaveLength(0); // not due yet
    await suivreValiditeOnss(await org(), later(5_500));
    let p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p.onssValidite).toBe('PENDING');
    fake.validity.set(onssId, { validity: 'validated' });
    await suivreValiditeOnss(await org(), later(12_000));
    p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p).toMatchObject({ onssValidite: 'VALIDATED', prochainControleOnss: null });
  });

  it('failed: stores remarks (upper case), alerts, and schedules D+1', async () => {
    const { id, onssId, org } = await sent();
    fake.validity.set(onssId, { validity: 'failed', remarks: [{ code: 'caw_7', labels: { fr: 'Limosa pas active' } }] });
    await suivreValiditeOnss(await org(), later(6_000));
    const p = await prisma.pointage.findUniqueOrThrow({ where: { id } });
    expect(p.onssValidite).toBe('FAILED');
    expect(p.onssRemarques).toEqual([{ code: 'CAW_7', labels: { fr: 'Limosa pas active' } }]);
    expect(p.prochainControleOnss).toEqual(prochainJalon(p.horodatage, new Date()));
    expect(await prisma.journal.count({ where: { action: 'onss.remarques', alerte: true } })).toBe(1);
  });

  it('schedules D+1, D+7, D+30, D+90 at 12:00 UTC, then stops', () => {
    const h = new Date('2027-04-01T07:30:00Z');
    expect(prochainJalon(h, new Date('2027-04-01T08:00:00Z'))?.toISOString()).toBe('2027-04-02T12:00:00.000Z');
    expect(prochainJalon(h, new Date('2027-04-02T13:00:00Z'))?.toISOString()).toBe('2027-04-08T12:00:00.000Z');
    expect(prochainJalon(h, new Date('2027-04-08T13:00:00Z'))?.toISOString()).toBe('2027-05-01T12:00:00.000Z');
    expect(prochainJalon(h, new Date('2027-05-01T13:00:00Z'))?.toISOString()).toBe('2027-06-30T12:00:00.000Z');
    expect(prochainJalon(h, new Date('2027-07-01T00:00:00Z'))).toBeNull();
  });

  it('still pending after 1 min: every 5 min for an hour, then D+1', () => {
    const t = new Date('2027-04-01T08:00:00Z');
    const at = (s: number) => new Date(t.getTime() + s * 1000);
    expect(prochainControlePending(t, t, at(30))!.getTime() - at(30).getTime()).toBe(5_000);
    expect(prochainControlePending(t, t, at(90))!.getTime() - at(90).getTime()).toBe(300_000);
    expect(prochainControlePending(t, t, at(4000))!.toISOString()).toBe('2027-04-02T12:00:00.000Z');
  });

  it('404: stops following and alerts', async () => {
    const { id, onssId, org } = await sent();
    fake.validity.delete(onssId);
    await suivreValiditeOnss(await org(), later(6_000));
    expect((await prisma.pointage.findUniqueOrThrow({ where: { id } })).prochainControleOnss).toBeNull();
    expect(await prisma.journal.count({ where: { action: 'onss.introuvable' } })).toBe(1);
  });
});

describe('remarks', () => {
  it('translates known codes and falls back to the ONSS label', () => {
    expect(traduireRemarque('caw_7')).toMatchObject({ code: 'CAW_7', action: 'Demander au sous-traitant de la renouveler.' });
    expect(traduireRemarque('ciao_26', 'Coordonnées GPS introuvables pour la DDT').explication).toBe('Coordonnées GPS introuvables pour la DDT');
  });
  it('refreshes the ONSS remark labels', async () => {
    const { org } = await setupOnss();
    expect(await rafraichirRemarquesOnss(await org())).toBe(1);
    expect(await prisma.remarqueOnss.findUnique({ where: { code: 'CAW_7' } })).not.toBeNull();
  });
});

describe('admin: ONSS environment', () => {
  async function adminAgent(orgId: string, role = 'ADMIN') {
    const email = `${role.toLowerCase()}@onss.test`;
    await prisma.utilisateurAdmin.create({ data: { organisationId: orgId, email, role, motDePasseHash: await hashPassword('password-123456') } });
    const agent = request.agent(app);
    const login = await agent.post('/api/admin/auth/login').send({ email, motDePasse: 'password-123456' });
    if (login.body.etape === 'TOTP_ENROLEMENT') {
      await agent.post('/api/admin/auth/totp/enrolement');
      const u = await prisma.utilisateurAdmin.findUniqueOrThrow({ where: { email } });
      await agent.post('/api/admin/auth/totp/verification').send({ code: totpCode(decryptTotpSecret(u.totpSecretChiffre!)) }).expect(200);
    }
    return agent;
  }

  it('requires ADMIN, a configured certificate and the typed confirmation; journals the switch', async () => {
    const { org } = await createFixture();
    const reader = await adminAgent(org.id, 'LECTURE');
    await reader.post('/api/admin/onss/environnement').send({ environnement: 'PRODUCTION', confirmation: 'PRODUCTION' }).expect(403);

    const admin = await adminAgent(org.id);
    await admin.post('/api/admin/onss/environnement').send({ environnement: 'PRODUCTION' }).expect(400);
    const notConfigured = await admin.post('/api/admin/onss/environnement').send({ environnement: 'PRODUCTION', confirmation: 'PRODUCTION' });
    expect(notConfigured.body.erreur.code).toBe('ONSS_NON_CONFIGURE');

    await prisma.organisation.update({ where: { id: org.id }, data: { onssClientId: CLIENT_ID, certificatRef: 'k.pem' } });
    await admin.post('/api/admin/onss/environnement').send({ environnement: 'PRODUCTION', confirmation: 'PRODUCTION' }).expect(200);
    expect((await prisma.organisation.findUniqueOrThrow({ where: { id: org.id } })).onssEnv).toBe('PRODUCTION');
    expect(await prisma.journal.count({ where: { action: 'onss.environnement', alerte: true } })).toBe(1);
    const status = await admin.get('/api/admin/onss').expect(200);
    expect(status.body).toMatchObject({ environnement: 'PRODUCTION', configure: true });
    await admin.post('/api/admin/onss/environnement').send({ environnement: 'SIMULATION' }).expect(200);
  });
});
