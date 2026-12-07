import { pino } from 'pino';
import { config } from './config.js';

/** Keys never written to logs (NISS, secrets, tokens). */
export const REDACTED_PATHS = [
  'niss',
  '*.niss',
  '*.*.niss',
  'nissChiffre',
  '*.nissChiffre',
  'motDePasse',
  '*.motDePasse',
  'jeton',
  '*.jeton',
  'totpSecret',
  '*.totpSecret',
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export const logger = pino({
  level: config.LOG_LEVEL,
  redact: { paths: REDACTED_PATHS, censor: '[masqué]' },
  ...(config.NODE_ENV === 'development' ? { transport: { target: 'pino-pretty' } } : {}),
});
