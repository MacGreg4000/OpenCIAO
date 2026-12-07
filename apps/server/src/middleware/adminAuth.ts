import { ROLES_2FA_OBLIGATOIRE, type RoleAdmin } from '@pointage/shared';
import type { RequestHandler } from 'express';
import { forbidden, HttpError, unauthorized } from '../lib/errors.js';
import { findSession, SESSION_COOKIE } from '../services/sessions.js';

export const roleRequiresTotp = (role: string) => ROLES_2FA_OBLIGATOIRE.includes(role as RoleAdmin);

/** Any valid session, including a partial one awaiting TOTP. */
export const requirePartialSession: RequestHandler = async (req, _res, next) => {
  const session = await findSession(req.cookies?.[SESSION_COOKIE]);
  if (!session) return next(unauthorized());
  const { utilisateur, ...rest } = session;
  req.admin = { session: rest, utilisateur };
  next();
};

/** Fully authenticated session (TOTP verified when the role or the account requires it). */
export const requireAdminSession: RequestHandler = async (req, res, next) => {
  await requirePartialSession(req, res, (err?: unknown) => {
    if (err) return next(err);
    const { session, utilisateur } = req.admin!;
    const totpNeeded = roleRequiresTotp(utilisateur.role) || utilisateur.totpActif;
    if (totpNeeded && !session.totpValide) {
      return next(new HttpError(401, 'TOTP_REQUIS', 'Double authentification requise'));
    }
    next();
  });
};

export const requireRole =
  (...roles: RoleAdmin[]): RequestHandler =>
  (req, _res, next) => {
    const role = req.admin?.utilisateur.role as RoleAdmin | undefined;
    if (!role || !roles.includes(role)) return next(forbidden());
    next();
  };
