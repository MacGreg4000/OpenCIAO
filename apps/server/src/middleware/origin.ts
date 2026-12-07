import type { RequestHandler } from 'express';
import { config } from '../lib/config.js';
import { forbidden } from '../lib/errors.js';

/**
 * CSRF defence in depth (on top of SameSite=Strict cookies): a state-changing
 * request carrying an Origin header must come from the back-office origin.
 */
export const requireSameOrigin: RequestHandler = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== config.ADMIN_ORIGIN) return next(forbidden('Origine refusée'));
  next();
};
