import { Router } from 'express';
import { config } from '../lib/config.js';

/**
 * Files that let https://<host>/activer/CODE open the mobile app instead of the browser
 * (iOS universal links, Android app links). 404 until the store identifiers are configured.
 */
export const wellKnownRouter = Router();

wellKnownRouter.get('/apple-app-site-association', (_req, res) => {
  if (!config.APPLE_TEAM_ID) return void res.status(404).end();
  res.type('application/json').json({
    applinks: {
      details: [{ appIDs: [`${config.APPLE_TEAM_ID}.${config.MOBILE_APP_ID}`], components: [{ '/': '/activer/*' }] }],
    },
  });
});

wellKnownRouter.get('/assetlinks.json', (_req, res) => {
  const empreintes = (config.ANDROID_CERT_SHA256 ?? '')
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(s));
  if (empreintes.length === 0) return void res.status(404).end();
  res.json([
    {
      relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: config.MOBILE_APP_ID, sha256_cert_fingerprints: empreintes },
    },
  ]);
});
