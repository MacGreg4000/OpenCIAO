import { onssEnvironnementRequestSchema } from '@pointage/shared';
import { Router } from 'express';
import { HttpError } from '../lib/errors.js';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';
import { organisationIdOf } from '../lib/tenant.js';
import { requireAdminSession, requireRole } from '../middleware/adminAuth.js';
import { onssConfigured } from '../onss/registry.js';

export const adminOnssRouter = Router();
adminOnssRouter.use(requireAdminSession);

/** ONSS status: environment, configuration, certificate expiry, queue counts. */
adminOnssRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  const parStatut = await prisma.pointage.groupBy({ by: ['statut'], where: { organisationId }, _count: true });
  const joursAvantExpiration = org.certificatExpireLe
    ? Math.floor((org.certificatExpireLe.getTime() - Date.now()) / 86_400_000)
    : null;
  res.json({
    environnement: org.onssEnv,
    configure: onssConfigured(org),
    clientId: org.onssClientId,
    certificatExpireLe: org.certificatExpireLe?.toISOString() ?? null,
    alerteCertificat: joursAvantExpiration !== null && joursAvantExpiration <= 30,
    pointages: Object.fromEntries(parStatut.map((s) => [s.statut, s._count])),
  });
});

/** Simulation <-> Production. Production needs an ADMIN, explicit confirmation, and is journaled (SPEC §11). */
adminOnssRouter.post('/environnement', requireRole('ADMIN', 'SUPER_ADMIN'), async (req, res) => {
  const body = onssEnvironnementRequestSchema.parse(req.body);
  const organisationId = organisationIdOf(req);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId } });
  if (body.environnement === 'PRODUCTION' && !onssConfigured(org)) {
    throw new HttpError(409, 'ONSS_NON_CONFIGURE', 'Configure le certificat ONSS avant de passer en Production.');
  }
  if (org.onssEnv !== body.environnement) {
    await prisma.$transaction(async (tx) => {
      await tx.organisation.update({ where: { id: organisationId }, data: { onssEnv: body.environnement } });
      await journaliser(tx, {
        organisationId,
        acteur: `admin:${req.admin!.utilisateur.id}`,
        action: 'onss.environnement',
        alerte: body.environnement === 'PRODUCTION',
        details: { avant: org.onssEnv, apres: body.environnement },
      });
    });
  }
  res.json({ environnement: body.environnement });
});
