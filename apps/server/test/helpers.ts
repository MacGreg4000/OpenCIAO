import { PARAMETRES_PAR_DEFAUT, type PointageRequest } from '@pointage/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { decryptTotpSecret, encryptNiss, hashNiss } from '../src/lib/crypto.js';
import { prisma } from '../src/lib/prisma.js';
import { totpCode } from '../src/lib/totp.js';
import { creerCodeActivation } from '../src/services/activation.js';
import { hashPassword } from '../src/services/adminAuth.js';

export const app = createApp();
export const api = () => request(app);

const TABLES = [
  'SynchroEvenement', 'Connecteur', 'Journal', 'Pointage', 'CodeActivation', 'Appareil', 'Autorisation',
  'Chantier', 'Intervenant', 'Employeur', 'Session', 'UtilisateurAdmin', 'Organisation',
];

/** Empties all tables of the test database (refuses any database not named *_test). */
export async function resetDb() {
  if (!/\/[\w-]*_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) throw new Error('resetDb: not a test database');
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of TABLES) await prisma.$executeRawUnsafe(`TRUNCATE TABLE \`${t}\``);
  await prisma.$executeRawUnsafe('SET FOREIGN_KEY_CHECKS = 1');
}

export const SITE = { lat: 50.8467, lng: 4.3525 };
let nissCounter = 100;

/** A valid test NISS (checksum ok), unique per call. */
export function testNiss(): string {
  const base = `900215${String(nissCounter++).padStart(3, '0')}`;
  const check = 97 - Number(BigInt(base) % 97n);
  return base + String(check).padStart(2, '0');
}

export async function createOrganisation(parametres: Partial<typeof PARAMETRES_PAR_DEFAUT> = {}) {
  return prisma.organisation.create({
    data: { nom: 'Org test', numeroBce: '0123456789', parametres: { ...PARAMETRES_PAR_DEFAUT, ...parametres } },
  });
}

export async function createFixture(opts: { parametres?: Partial<typeof PARAMETRES_PAR_DEFAUT> } = {}) {
  const org = await createOrganisation(opts.parametres);
  const employeur = await prisma.employeur.create({
    data: { organisationId: org.id, raisonSociale: 'XYZ SRL', type: 'SOUS_TRAITANT_ETRANGER', pays: 'RO' },
  });
  const niss = testNiss();
  const intervenant = await prisma.intervenant.create({
    data: {
      organisationId: org.id,
      employeurId: employeur.id,
      nom: 'Popescu',
      prenom: 'Ion',
      nissChiffre: encryptNiss(niss),
      nissHash: hashNiss(niss),
      qualite: 'INDEPENDANT',
      langue: 'ro',
    },
  });
  const chantier = await createChantier(org.id);
  return { org, employeur, intervenant, chantier, niss };
}

export async function createChantier(organisationId: string, data: Record<string, unknown> = {}) {
  return prisma.chantier.create({
    data: {
      organisationId,
      nom: 'Chantier test',
      statut: 'EN_COURS',
      ciaoActif: true,
      envoiOnss: true,
      referenceCatena: 'ABCDEFGHJK123',
      geoLatitude: SITE.lat,
      geoLongitude: SITE.lng,
      geoRayonMetres: 150,
      ...data,
    },
  });
}

/** Activates a device through the API and returns its bearer token. */
export async function activate(intervenantId: string): Promise<string> {
  const { code } = await creerCodeActivation(prisma, intervenantId);
  const res = await api().post('/api/mobile/activation').send({ code, plateforme: 'android', modele: 'Test' });
  if (res.status !== 201) throw new Error(`activation failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.jeton as string;
}

export function pointageBody(chantierId: string, over: Partial<PointageRequest> = {}): PointageRequest {
  const now = new Date().toISOString();
  return {
    idLocal: randomUUID(),
    chantierId,
    type: 'IN',
    horodatage: now,
    envoyeLe: now,
    latitude: SITE.lat,
    longitude: SITE.lng,
    precision: 10,
    source: 'MANUEL',
    positionSimulee: false,
    ...over,
  };
}

/** Point at `metres` north of the site centre. */
export function northOf(metres: number) {
  return { latitude: SITE.lat + metres / 111_195, longitude: SITE.lng };
}

/** Logged-in admin (TOTP enrolled when the role requires it). */
export async function adminAgent(orgId: string, role = 'ADMIN') {
  const email = `${role.toLowerCase()}-${orgId}@test.local`;
  await prisma.utilisateurAdmin.create({ data: { organisationId: orgId, email, role, motDePasseHash: await hashPassword('password-123456') } });
  const agent = request.agent(app);
  const login = await agent.post('/api/admin/auth/login').send({ email, motDePasse: 'password-123456' });
  if (login.body.etape === 'TOTP_ENROLEMENT') {
    await agent.post('/api/admin/auth/totp/enrolement');
    const u = await prisma.utilisateurAdmin.findUniqueOrThrow({ where: { email } });
    const verif = await agent.post('/api/admin/auth/totp/verification').send({ code: totpCode(decryptTotpSecret(u.totpSecretChiffre!)) });
    if (verif.status !== 200) throw new Error(`TOTP failed: ${verif.status}`);
  }
  return agent;
}
