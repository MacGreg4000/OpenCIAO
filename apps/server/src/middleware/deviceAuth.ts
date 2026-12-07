import type { RequestHandler } from 'express';
import { sha256 } from '../lib/crypto.js';
import { HttpError, unauthorized } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';

const CONTACT_REFRESH_MS = 60_000;

/** Authorization: Bearer <device token>. Revoked device or inactive worker → 401. */
export const requireDevice: RequestHandler = async (req, _res, next) => {
  const header = req.get('authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9_-]{20,100})$/.exec(header);
  if (!match) return next(unauthorized());
  const appareil = await prisma.appareil.findUnique({
    where: { jetonHash: sha256(match[1]!) },
    include: { intervenant: { include: { employeur: true } } },
  });
  if (!appareil) return next(unauthorized());
  if (appareil.revoque) return next(new HttpError(401, 'APPAREIL_REVOQUE', 'Cet appareil a été désactivé.'));
  if (!appareil.intervenant.actif) return next(new HttpError(401, 'INTERVENANT_INACTIF', 'Ton accès a été désactivé.'));
  const { intervenant, ...rest } = appareil;
  req.device = { appareil: rest, intervenant };
  if (!appareil.dernierContact || Date.now() - appareil.dernierContact.getTime() > CONTACT_REFRESH_MS) {
    await prisma.appareil.update({ where: { id: appareil.id }, data: { dernierContact: new Date() } });
  }
  next();
};
