import { rateLimit, type Options } from 'express-rate-limit';
import { config } from '../lib/config.js';
import { sha256 } from '../lib/crypto.js';

function limiter(opts: Partial<Options>) {
  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => !config.RATE_LIMIT_ENABLED,
    handler: (_req, res) => {
      res.status(429).json({ erreur: { code: 'TROP_DE_REQUETES', message: 'Trop de tentatives. Réessaie dans quelques minutes.' } });
    },
    ...opts,
  });
}

export const loginLimiter = limiter({ windowMs: 15 * 60_000, limit: 10 });
export const totpLimiter = limiter({ windowMs: 15 * 60_000, limit: 10 });
export const activationLimiter = limiter({ windowMs: 15 * 60_000, limit: 10 });
/** Per device token (falls back to IP when absent). */
export const pointageLimiter = limiter({
  windowMs: 60_000,
  limit: 30,
  keyGenerator: (req) => {
    const auth = req.get('authorization');
    return auth ? 'tok:' + sha256(auth) : 'ip:' + (req.ip ?? 'unknown');
  },
  validate: { ip: false },
});
