import { loginRequestSchema, motDePasseChangerSchema, totpVerifyRequestSchema } from '@pointage/shared';
import { Router } from 'express';
import { HttpError } from '../lib/errors.js';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';
import { requireAdminSession, requirePartialSession } from '../middleware/adminAuth.js';
import { requireSameOrigin } from '../middleware/origin.js';
import { adminOnssRouter } from './adminOnss.js';
import { adminSynchroRouter } from './adminSynchro.js';
import { chantiersRouter } from './admin/chantiers.js';
import { employeursRouter } from './admin/employeurs.js';
import { intervenantsRouter } from './admin/intervenants.js';
import { anomaliesRouter } from './admin/anomalies.js';
import { exportsRouter } from './admin/exports.js';
import { journalRouter } from './admin/journal.js';
import { parametresRouter } from './admin/parametres.js';
import { presencesRouter } from './admin/presences.js';
import { loginLimiter, totpLimiter } from '../middleware/rateLimit.js';
import { checkPassword, checkTotp, etapeApresMotDePasse, hashPassword, startTotpEnrolment } from '../services/adminAuth.js';
import {
  clearSessionCookie,
  createSession,
  deleteSession,
  PARTIAL_SESSION_TTL_MS,
  SESSION_TTL_MS,
  setSessionCookie,
} from '../services/sessions.js';

export const adminRouter = Router();
adminRouter.use(requireSameOrigin);

const auth = Router();
adminRouter.use('/auth', auth);
adminRouter.use('/onss', adminOnssRouter);
adminRouter.use('/synchro', adminSynchroRouter);
adminRouter.use('/employeurs', requireAdminSession, employeursRouter);
adminRouter.use('/intervenants', requireAdminSession, intervenantsRouter);
adminRouter.use('/chantiers', requireAdminSession, chantiersRouter);
adminRouter.use('/presences', requireAdminSession, presencesRouter);
adminRouter.use('/anomalies', requireAdminSession, anomaliesRouter);
adminRouter.use('/journal', requireAdminSession, journalRouter);
adminRouter.use('/exports', requireAdminSession, exportsRouter);
adminRouter.use('/parametres', requireAdminSession, parametresRouter);

auth.post('/login', loginLimiter, async (req, res) => {
  const { email, motDePasse } = loginRequestSchema.parse(req.body);
  const user = await checkPassword(email, motDePasse);
  const etape = etapeApresMotDePasse(user);
  const complete = etape === 'OK';
  const { token } = await createSession(req, user.id, complete);
  setSessionCookie(res, token, complete ? SESSION_TTL_MS : PARTIAL_SESSION_TTL_MS);
  if (complete) {
    await prisma.utilisateurAdmin.update({ where: { id: user.id }, data: { derniereConnexion: new Date() } });
    await journaliser(prisma, { organisationId: user.organisationId, acteur: `admin:${user.id}`, action: 'admin.connexion' });
  }
  res.json({ etape });
});

auth.post('/totp/enrolement', totpLimiter, requirePartialSession, async (req, res) => {
  const result = await startTotpEnrolment(req.admin!.utilisateur);
  res.json(result);
});

auth.post('/totp/verification', totpLimiter, requirePartialSession, async (req, res) => {
  const { code } = totpVerifyRequestSchema.parse(req.body);
  const { session, utilisateur } = req.admin!;
  const premiereActivation = !utilisateur.totpActif;
  await checkTotp(utilisateur, code);
  // Rotate the session on privilege elevation (session fixation defence).
  await deleteSession(session.id);
  const { token } = await createSession(req, utilisateur.id, true);
  setSessionCookie(res, token, SESSION_TTL_MS);
  await prisma.utilisateurAdmin.update({ where: { id: utilisateur.id }, data: { derniereConnexion: new Date() } });
  await journaliser(prisma, {
    organisationId: utilisateur.organisationId,
    acteur: `admin:${utilisateur.id}`,
    action: premiereActivation ? 'admin.totp_active' : 'admin.connexion',
  });
  res.json({ etape: 'OK' });
});

/** Change one's own password (after a one-time password, or any time). Other sessions end. */
auth.post('/mot-de-passe', loginLimiter, requireAdminSession, async (req, res) => {
  const { actuel, nouveau } = motDePasseChangerSchema.parse(req.body);
  const { utilisateur, session } = req.admin!;
  await checkPassword(utilisateur.email, actuel);
  await prisma.$transaction(async (tx) => {
    await tx.utilisateurAdmin.update({ where: { id: utilisateur.id }, data: { motDePasseHash: await hashPassword(nouveau) } });
    await tx.session.deleteMany({ where: { utilisateurId: utilisateur.id, id: { not: session.id } } });
    await journaliser(tx, { organisationId: utilisateur.organisationId, acteur: `admin:${utilisateur.id}`, action: 'admin.mot_de_passe_change' });
  });
  res.status(204).end();
});

auth.post('/logout', requirePartialSession, async (req, res) => {
  await deleteSession(req.admin!.session.id);
  clearSessionCookie(res);
  res.status(204).end();
});

auth.get('/me', requireAdminSession, async (req, res) => {
  const u = req.admin!.utilisateur;
  const org = await prisma.organisation.findUnique({ where: { id: u.organisationId }, select: { id: true, nom: true, onssEnv: true } });
  if (!org) throw new HttpError(500, 'ORGANISATION_MANQUANTE', 'Organisation introuvable');
  res.json({ utilisateur: { id: u.id, email: u.email, nom: u.nom, role: u.role, totpActif: u.totpActif }, organisation: org });
});
