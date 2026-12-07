import { hash, verify } from '@node-rs/argon2';
import QRCode from 'qrcode';
import type { UtilisateurAdmin } from '@prisma/client';
import { decryptTotpSecret, encryptTotpSecret } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';
import { generateTotpSecret, otpauthUri, verifyTotp } from '../lib/totp.js';
import { roleRequiresTotp } from '../middleware/adminAuth.js';

const ARGON2_OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const; // OWASP baseline
// Verified when the email is unknown, so response time does not reveal which accounts exist.
let dummyHash: Promise<string> | null = null;
const getDummyHash = () => (dummyHash ??= hash('pointage-dummy-password', ARGON2_OPTS));

export const hashPassword = (pw: string) => hash(pw, ARGON2_OPTS);

export type EtapeConnexion = 'OK' | 'TOTP_ENROLEMENT' | 'TOTP_VERIFICATION';

export function etapeApresMotDePasse(u: UtilisateurAdmin): EtapeConnexion {
  if (u.totpActif) return 'TOTP_VERIFICATION';
  if (roleRequiresTotp(u.role)) return 'TOTP_ENROLEMENT';
  return 'OK';
}

export async function checkPassword(email: string, motDePasse: string): Promise<UtilisateurAdmin> {
  const user = await prisma.utilisateurAdmin.findUnique({ where: { email } });
  const ok = user ? await verify(user.motDePasseHash, motDePasse) : (await verify(await getDummyHash(), motDePasse), false);
  if (!user || !ok || !user.actif) {
    if (user) {
      await journaliser(prisma, {
        organisationId: user.organisationId,
        acteur: 'systeme',
        action: 'admin.connexion_echec',
        cible: user.id,
      });
    }
    throw new HttpError(401, 'IDENTIFIANTS_INVALIDES', 'Email ou mot de passe incorrect.');
  }
  return user;
}

export async function startTotpEnrolment(u: UtilisateurAdmin) {
  if (u.totpActif) throw new HttpError(409, 'TOTP_DEJA_ACTIF', 'La double authentification est déjà active.');
  const secret = generateTotpSecret();
  await prisma.utilisateurAdmin.update({ where: { id: u.id }, data: { totpSecretChiffre: encryptTotpSecret(secret) } });
  const uri = otpauthUri(secret, u.email, 'Pointage Secotech');
  return { otpauthUri: uri, qrCode: await QRCode.toDataURL(uri), secret };
}

/** Verifies a TOTP code (enrolment confirmation or login), with anti-replay. */
export async function checkTotp(u: UtilisateurAdmin, code: string): Promise<void> {
  if (!u.totpSecretChiffre) throw new HttpError(409, 'TOTP_NON_ENROLE', "Commence par l'enrôlement.");
  const step = verifyTotp(decryptTotpSecret(u.totpSecretChiffre), code, u.totpDernierPas);
  if (step === null) {
    await journaliser(prisma, { organisationId: u.organisationId, acteur: 'systeme', action: 'admin.totp_echec', cible: u.id });
    throw new HttpError(401, 'TOTP_INVALIDE', 'Code incorrect.');
  }
  // Conditional update: two concurrent requests with the same code cannot both succeed.
  const { count } = await prisma.utilisateurAdmin.updateMany({
    where: { id: u.id, OR: [{ totpDernierPas: null }, { totpDernierPas: { lt: step } }] },
    data: { totpDernierPas: step, totpActif: true },
  });
  if (count !== 1) throw new HttpError(401, 'TOTP_INVALIDE', 'Code incorrect.');
}
