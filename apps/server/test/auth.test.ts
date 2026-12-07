import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/lib/config.js';
import { decryptTotpSecret } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';
import { totpCode } from '../src/lib/totp.js';
import { hashPassword } from '../src/services/adminAuth.js';
import { api, app, createOrganisation, resetDb } from './helpers.js';

const PASSWORD = 'correct-horse-battery';

async function createUser(role: string, email = `${role.toLowerCase()}@test.be`) {
  const org = await createOrganisation();
  return prisma.utilisateurAdmin.create({
    data: { organisationId: org.id, email, role, motDePasseHash: await hashPassword(PASSWORD) },
  });
}

async function enrolAndVerify(agent: ReturnType<typeof request.agent>, email: string) {
  await agent.post('/api/admin/auth/login').send({ email, motDePasse: PASSWORD }).expect(200);
  await agent.post('/api/admin/auth/totp/enrolement').expect(200);
  const u = await prisma.utilisateurAdmin.findUniqueOrThrow({ where: { email } });
  const secret = decryptTotpSecret(u.totpSecretChiffre!);
  await agent.post('/api/admin/auth/totp/verification').send({ code: totpCode(secret) }).expect(200);
  return secret;
}

beforeEach(resetDb);

describe('admin login', () => {
  it('rejects a wrong password and an unknown email with the same answer', async () => {
    await createUser('ADMIN');
    const a = await api().post('/api/admin/auth/login').send({ email: 'admin@test.be', motDePasse: 'wrong-password' });
    const b = await api().post('/api/admin/auth/login').send({ email: 'nobody@test.be', motDePasse: 'wrong-password' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.erreur.code).toBe(b.body.erreur.code);
  });

  it('ADMIN without TOTP gets a partial session that cannot reach protected routes', async () => {
    await createUser('ADMIN');
    const agent = request.agent(app);
    const res = await agent.post('/api/admin/auth/login').send({ email: 'admin@test.be', motDePasse: PASSWORD });
    expect(res.body.etape).toBe('TOTP_ENROLEMENT');
    const cookie = res.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    const me = await agent.get('/api/admin/auth/me');
    expect(me.status).toBe(401);
    expect(me.body.erreur.code).toBe('TOTP_REQUIS');
  });

  it('enrols TOTP, rotates the session, then requires TOTP at next login', async () => {
    await createUser('ADMIN');
    const agent = request.agent(app);
    const secret = await enrolAndVerify(agent, 'admin@test.be');
    const me = await agent.get('/api/admin/auth/me').expect(200);
    expect(me.body.utilisateur.totpActif).toBe(true);
    expect(await prisma.session.count()).toBe(1); // partial session replaced

    const agent2 = request.agent(app);
    const login = await agent2.post('/api/admin/auth/login').send({ email: 'admin@test.be', motDePasse: PASSWORD });
    expect(login.body.etape).toBe('TOTP_VERIFICATION');
    await agent2.get('/api/admin/auth/me').expect(401);
    // The code already used at enrolment is refused (anti-replay); a wrong code too.
    await agent2.post('/api/admin/auth/totp/verification').send({ code: '000000' }).expect(401);
    const replay = await agent2.post('/api/admin/auth/totp/verification').send({ code: totpCode(secret) });
    expect(replay.status).toBe(401);
    await agent2.post('/api/admin/auth/totp/enrolement').expect(409);
  });

  it('LECTURE role without TOTP gets a full session directly', async () => {
    await createUser('LECTURE');
    const agent = request.agent(app);
    const res = await agent.post('/api/admin/auth/login').send({ email: 'lecture@test.be', motDePasse: PASSWORD });
    expect(res.body.etape).toBe('OK');
    await agent.get('/api/admin/auth/me').expect(200);
  });

  it('logout destroys the session', async () => {
    await createUser('LECTURE');
    const agent = request.agent(app);
    await agent.post('/api/admin/auth/login').send({ email: 'lecture@test.be', motDePasse: PASSWORD });
    await agent.post('/api/admin/auth/logout').expect(204);
    await agent.get('/api/admin/auth/me').expect(401);
    expect(await prisma.session.count()).toBe(0);
  });

  it('refuses a state-changing request from another origin', async () => {
    await createUser('LECTURE');
    const res = await api()
      .post('/api/admin/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'lecture@test.be', motDePasse: PASSWORD });
    expect(res.status).toBe(403);
  });

  it('rate-limits login attempts', async () => {
    (config as { RATE_LIMIT_ENABLED: boolean }).RATE_LIMIT_ENABLED = true;
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i++) {
        const r = await api().post('/api/admin/auth/login').send({ email: 'x@test.be', motDePasse: 'nope' });
        statuses.push(r.status);
      }
      expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
      expect(statuses[10]).toBe(429);
    } finally {
      (config as { RATE_LIMIT_ENABLED: boolean }).RATE_LIMIT_ENABLED = false;
    }
  });
});
