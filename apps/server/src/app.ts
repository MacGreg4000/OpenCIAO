import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { config } from './lib/config.js';
import { logger } from './lib/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { adminRouter } from './routes/admin.js';
import { connecteursRouter } from './routes/connecteurs.js';
import { wellKnownRouter } from './routes/wellKnown.js';
import { mobileRouter } from './routes/mobile.js';

/**
 * Development only: the Expo web preview (localhost) calls the mobile API from a
 * browser. The phone apps do not need CORS; production never sends these headers.
 */
const corsAppercuWeb: express.RequestHandler = (req, res, next) => {
  const origin = req.headers.origin;
  if (!origin || !/^http:\/\/localhost:\d+$/.test(origin)) return next();
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') return void res.sendStatus(204);
  next();
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.TRUST_PROXY);
  app.use(helmet());
  if (config.NODE_ENV !== 'test') {
    app.use(
      pinoHttp({
        logger,
        // Never log bodies or query strings (may contain personal data or codes).
        serializers: {
          req: (req: { method: string; url: string }) => ({ method: req.method, path: req.url.split('?')[0] }),
          res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
        },
      }),
    );
  }
  // Raw body (HMAC) for webhooks: mounted before the JSON parser.
  app.use('/api/connecteurs', connecteursRouter);
  app.use(express.json({ limit: '32kb' }));
  app.use(cookieParser());

  app.use('/.well-known', wellKnownRouter);
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });
  if (config.NODE_ENV === 'development') app.use('/api/mobile', corsAppercuWeb);
  app.use('/api/mobile', mobileRouter);
  app.use('/api/admin', adminRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
