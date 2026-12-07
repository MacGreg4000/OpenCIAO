// Adds the build-specific settings to app.json. POINTAGE_SERVER_URL comes from the EAS
// profile (eas.json): the public HTTPS address of the Pointage server on the NAS.
module.exports = ({ config }) => {
  const serveur = (process.env.POINTAGE_SERVER_URL || 'http://localhost:4000').replace(/\/+$/, '');
  const https = serveur.startsWith('https://');
  const hote = new URL(serveur).host;
  return {
    ...config,
    extra: { ...config.extra, serverUrlParDefaut: serveur },
    ios: {
      ...config.ios,
      // Universal links: https://server/activer/CODE opens the app (SPEC §8.1).
      ...(https ? { associatedDomains: [`applinks:${hote}`] } : {}),
    },
    android: {
      ...config.android,
      ...(https
        ? {
            intentFilters: [
              {
                action: 'VIEW',
                autoVerify: true,
                data: [{ scheme: 'https', host: hote, pathPrefix: '/activer' }],
                category: ['BROWSABLE', 'DEFAULT'],
              },
            ],
          }
        : {}),
    },
  };
};
