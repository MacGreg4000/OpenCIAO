import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../src/lib/prisma.js';
import { creerCodeActivation } from '../src/services/activation.js';
import {
  activate,
  api,
  createChantier,
  createFixture,
  northOf,
  pointageBody,
  resetDb,
} from './helpers.js';

beforeEach(resetDb);

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

describe('activation', () => {
  it('activates once with a valid code and returns a token and profile', async () => {
    const { intervenant } = await createFixture();
    const { code } = await creerCodeActivation(prisma, intervenant.id);
    const res = await api().post('/api/mobile/activation').send({ code: code.toLowerCase(), plateforme: 'ios' });
    expect(res.status).toBe(201);
    expect(res.body.jeton).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(res.body.intervenant).toMatchObject({ prenom: 'Ion', nom: 'Popescu', employeur: 'XYZ SRL' });
    expect(JSON.stringify(res.body)).not.toMatch(/niss/i);
    // Stored hashed only.
    const appareil = await prisma.appareil.findFirstOrThrow();
    expect(appareil.jetonHash).not.toBe(res.body.jeton);

    const again = await api().post('/api/mobile/activation').send({ code, plateforme: 'ios' });
    expect(again.status).toBe(400);
    expect(again.body.erreur.code).toBe('CODE_INVALIDE');
  });

  it('refuses an expired code and an unknown code', async () => {
    const { intervenant } = await createFixture();
    await prisma.codeActivation.create({ data: { intervenantId: intervenant.id, code: 'EXPIRED2', expireLe: new Date(Date.now() - 1000) } });
    expect((await api().post('/api/mobile/activation').send({ code: 'EXPIRED2', plateforme: 'ios' })).status).toBe(400);
    expect((await api().post('/api/mobile/activation').send({ code: 'NOPENOPE', plateforme: 'ios' })).status).toBe(400);
  });

  it('refuses a revoked device', async () => {
    const { intervenant } = await createFixture();
    const token = await activate(intervenant.id);
    await api().get('/api/mobile/moi').set(bearer(token)).expect(200);
    await prisma.appareil.updateMany({ data: { revoque: true } });
    const res = await api().get('/api/mobile/moi').set(bearer(token));
    expect(res.status).toBe(401);
    expect(res.body.erreur.code).toBe('APPAREIL_REVOQUE');
    await api().get('/api/mobile/moi').set(bearer('x'.repeat(43))).expect(401);
  });
});

describe('chantiers', () => {
  it('lists all active sites when "all visible" is on', async () => {
    const { intervenant, chantier, org } = await createFixture();
    await createChantier(org.id, { nom: 'Terminé', statut: 'TERMINE' });
    await createChantier(org.id, { nom: 'Sans GPS', geoLatitude: null, geoLongitude: null });
    const token = await activate(intervenant.id);
    const res = await api().get('/api/mobile/chantiers').set(bearer(token)).expect(200);
    expect(res.body.chantiers).toEqual([
      { id: chantier.id, nom: 'Chantier test', adresse: null, lat: 50.8467, lng: 4.3525, rayon: 150 },
    ]);
  });

  it('only lists authorised sites otherwise (worker or employer authorisation)', async () => {
    const { intervenant, employeur, chantier, org } = await createFixture({ parametres: { tousChantiersVisibles: false } });
    const autre = await createChantier(org.id, { nom: 'Autre' });
    const token = await activate(intervenant.id);
    expect((await api().get('/api/mobile/chantiers').set(bearer(token))).body.chantiers).toEqual([]);
    await prisma.autorisation.create({ data: { chantierId: chantier.id, employeurId: employeur.id, origine: 'MANUELLE' } });
    await prisma.autorisation.create({
      data: { chantierId: autre.id, intervenantId: intervenant.id, origine: 'MANUELLE', fin: new Date(Date.now() - 1000) },
    });
    const res = await api().get('/api/mobile/chantiers').set(bearer(token));
    expect(res.body.chantiers.map((c: { id: string }) => c.id)).toEqual([chantier.id]);
  });

  it('isolates organisations', async () => {
    const a = await createFixture();
    const b = await createFixture();
    const token = await activate(a.intervenant.id);
    const res = await api().get('/api/mobile/chantiers').set(bearer(token));
    expect(res.body.chantiers.map((c: { id: string }) => c.id)).toEqual([a.chantier.id]);
    const p = await api().post('/api/mobile/pointages').set(bearer(token)).send(pointageBody(b.chantier.id));
    expect(p.status).toBe(403);
  });
});

describe('pointages', () => {
  async function setup(chantierData: Record<string, unknown> = {}) {
    const f = await createFixture();
    if (Object.keys(chantierData).length) await prisma.chantier.update({ where: { id: f.chantier.id }, data: chantierData });
    return { ...f, token: await activate(f.intervenant.id) };
  }
  const post = (token: string, body: object) => api().post('/api/mobile/pointages').set(bearer(token)).send(body);

  it('stores an IN as A_ENVOYER and is idempotent on idLocal', async () => {
    const { token, chantier } = await setup();
    const body = pointageBody(chantier.id);
    const first = await post(token, body);
    expect(first.status).toBe(201);
    expect(first.body.pointage).toMatchObject({ type: 'IN', statut: 'A_ENVOYER', chantierId: chantier.id, idLocal: body.idLocal });
    const replay = await post(token, body);
    expect(replay.status).toBe(200);
    expect(replay.body.pointage.id).toBe(first.body.pointage.id);
    expect(await prisma.pointage.count()).toBe(1);
  });

  it('IN then OUT, then history and current state', async () => {
    const { token, chantier } = await setup();
    await post(token, pointageBody(chantier.id, { horodatage: minutesAgo(5) })).expect(201);
    const moi = await api().get('/api/mobile/moi').set(bearer(token)).expect(200);
    expect(moi.body.etat).toMatchObject({ pointeIn: true, chantier: { id: chantier.id } });
    await post(token, pointageBody(chantier.id, { type: 'OUT' })).expect(201);
    const hist = await api().get('/api/mobile/pointages').set(bearer(token)).expect(200);
    expect(hist.body.pointages.map((p: { type: string }) => p.type)).toEqual(['OUT', 'IN']);
    expect((await api().get('/api/mobile/moi').set(bearer(token))).body.etat.pointeIn).toBe(false);
  });

  it('refuses two INs in a row and an OUT without IN (409)', async () => {
    const { token, chantier } = await setup();
    const out = await post(token, pointageBody(chantier.id, { type: 'OUT' }));
    expect(out.status).toBe(409);
    expect(out.body.erreur.code).toBe('SEQUENCE_OUT_SANS_IN');
    await post(token, pointageBody(chantier.id, { horodatage: minutesAgo(1) })).expect(201);
    const second = await post(token, pointageBody(chantier.id));
    expect(second.status).toBe(409);
    expect(second.body.erreur.code).toBe('SEQUENCE_DOUBLE_IN');
  });

  it('serialises concurrent INs: only one succeeds', async () => {
    const { token, chantier } = await setup();
    const results = await Promise.all([1, 2, 3].map(() => post(token, pointageBody(chantier.id))));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('refuses outside the zone (radius + accuracy + 50 m) and accepts just inside', async () => {
    const { token, chantier } = await setup();
    const far = await post(token, pointageBody(chantier.id, { ...northOf(150 + 10 + 60), precision: 10 }));
    expect(far.status).toBe(422);
    expect(far.body.erreur.code).toBe('HORS_ZONE');
    await post(token, pointageBody(chantier.id, { ...northOf(150 + 10 + 40), precision: 10 })).expect(201);
  });

  it('refuses beyond radius + 150 m even with a poor accuracy, and refuses accuracy > 100 m', async () => {
    const { token, chantier } = await setup();
    const r = await post(token, pointageBody(chantier.id, { ...northOf(150 + 160), precision: 100 }));
    expect(r.status).toBe(422);
    const imprecise = await post(token, pointageBody(chantier.id, { precision: 150 }));
    expect(imprecise.body.erreur.code).toBe('PRECISION_INSUFFISANTE');
  });

  it('refuses a mocked position', async () => {
    const { token, chantier } = await setup();
    const r = await post(token, pointageBody(chantier.id, { positionSimulee: true }));
    expect(r.status).toBe(422);
    expect(r.body.erreur.code).toBe('POSITION_SIMULEE');
  });

  it('marks HORS_DELAI after 10 min (offline queue) and raises an alert', async () => {
    const { token, chantier } = await setup();
    const r = await post(token, pointageBody(chantier.id, { horodatage: minutesAgo(12) }));
    expect(r.status).toBe(201);
    expect(r.body.pointage.statut).toBe('HORS_DELAI');
    expect(await prisma.journal.count({ where: { action: 'pointage.hors_delai', alerte: true } })).toBe(1);
  });

  it('keeps the real time of an offline event under 10 min', async () => {
    const { token, chantier } = await setup();
    const h = minutesAgo(5);
    const r = await post(token, pointageBody(chantier.id, { horodatage: h }));
    expect(r.body.pointage).toMatchObject({ statut: 'A_ENVOYER', horodatage: new Date(h).toISOString() });
  });

  it('corrects a wrong phone clock (> 2 min) and logs it', async () => {
    const { token, chantier } = await setup();
    const ahead = new Date(Date.now() + 60 * 60_000).toISOString(); // phone 1 h ahead
    const r = await post(token, pointageBody(chantier.id, { horodatage: ahead, envoyeLe: ahead }));
    expect(r.status).toBe(201);
    expect(Math.abs(new Date(r.body.pointage.horodatage).getTime() - Date.now())).toBeLessThan(10_000);
    expect(r.body.pointage.statut).toBe('A_ENVOYER');
    const p = await prisma.pointage.findFirstOrThrow();
    expect(p.horodatageTelephone.toISOString()).toBe(new Date(ahead).toISOString());
    expect(await prisma.journal.count({ where: { action: 'pointage.horloge_corrigee' } })).toBe(1);
  });

  it('ERREUR_DEFINITIVE + alert when the Catena reference is missing', async () => {
    const { token, chantier } = await setup({ referenceCatena: null });
    const r = await post(token, pointageBody(chantier.id));
    expect(r.body.pointage.statut).toBe('ERREUR_DEFINITIVE');
    expect(await prisma.journal.count({ where: { action: 'pointage.erreur_definitive', alerte: true } })).toBe(1);
  });

  it('NON_TRANSMIS on an internal-only site', async () => {
    const { token, chantier } = await setup({ envoiOnss: false });
    const r = await post(token, pointageBody(chantier.id));
    expect(r.body.pointage.statut).toBe('NON_TRANSMIS');
  });

  it('accepts with an alert when the Limosa has expired', async () => {
    const { token, chantier, intervenant } = await setup();
    await prisma.intervenant.update({ where: { id: intervenant.id }, data: { limosaFin: new Date(Date.now() - 86_400_000) } });
    await post(token, pointageBody(chantier.id)).expect(201);
    expect(await prisma.journal.count({ where: { action: 'pointage.limosa_expiree', alerte: true } })).toBe(1);
  });

  it('validates the payload', async () => {
    const { token } = await setup();
    const r = await post(token, { idLocal: randomUUID(), type: 'MAYBE' });
    expect(r.status).toBe(400);
    expect(r.body.erreur.code).toBe('VALIDATION');
  });

  it('updates the push token', async () => {
    const { token } = await setup();
    await api().put('/api/mobile/push-token').set(bearer(token)).send({ pushToken: 'ExponentPushToken[abc]' }).expect(204);
    expect((await prisma.appareil.findFirstOrThrow()).pushToken).toBe('ExponentPushToken[abc]');
  });
});
