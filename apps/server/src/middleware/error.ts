import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ erreur: { code: 'NOT_FOUND', message: 'Route introuvable' } });
};

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ erreur: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      erreur: {
        code: 'VALIDATION',
        message: 'Données invalides',
        details: err.issues.map((i) => ({ champ: i.path.join('.'), message: i.message })),
      },
    });
    return;
  }
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({ erreur: { code: 'JSON_INVALIDE', message: 'Corps JSON invalide' } });
    return;
  }
  // Log only name/message/stack: request bodies may contain personal data.
  const e = err instanceof Error ? err : new Error(String(err));
  logger.error({ errName: e.name, errMessage: e.message, stack: e.stack, path: req.path }, 'Unhandled error');
  res.status(500).json({ erreur: { code: 'INTERNAL', message: 'Erreur interne' } });
};
