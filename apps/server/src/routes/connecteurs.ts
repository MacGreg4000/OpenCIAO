import express, { Router } from 'express';
import { ZodError } from 'zod';
import { HttpError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { ouvrir, TYPE_OPENBTP } from '../sync/connecteur.js';
import { lireEnveloppe, traiterEntrant } from '../sync/reception.js';
import { verifierSignature } from '../sync/signature.js';

/**
 * OpenBTP -> Pointage webhook (SPEC §7.2). Mounted before express.json(): the HMAC
 * is computed over the raw body. Always answers 200 once the signature is valid,
 * with the processing status (invalid data stays in ERREUR for the admin screen).
 */
export const connecteursRouter = Router();

connecteursRouter.post('/openbtp/webhook', express.raw({ type: '*/*', limit: '256kb' }), async (req, res) => {
  const id = req.get('X-Connecteur');
  const connecteur = id ? await prisma.connecteur.findFirst({ where: { id, type: TYPE_OPENBTP, actif: true } }) : null;
  // Same answer for an unknown connector and a bad signature.
  const refuser = (raison: string) => {
    logger.warn({ connecteurId: id ?? null, raison }, 'OpenBTP webhook refused');
    throw new HttpError(401, 'SIGNATURE_INVALIDE', 'Signature invalide');
  };
  if (!connecteur) return refuser('CONNECTEUR');
  const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
  const { secretWebhook } = ouvrir(connecteur);
  const verdict = verifierSignature(secretWebhook, { signature: req.get('X-Signature'), timestamp: req.get('X-Timestamp') }, raw);
  if (verdict !== 'OK') return refuser(verdict);

  let lu: ReturnType<typeof lireEnveloppe>;
  try {
    lu = lireEnveloppe(connecteur, raw);
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof ZodError) throw new HttpError(400, 'ENVELOPPE_INVALIDE', 'Enveloppe invalide');
    throw e;
  }
  if (!lu.changement) throw new HttpError(400, 'ENTITE_INCONNUE', `Entité non gérée : ${lu.env.entite}`);
  const statut = await traiterEntrant(connecteur, lu.changement, lu.env.evenementId, { tracerSucces: true });
  res.json({ statut });
});
