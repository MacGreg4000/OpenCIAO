import { z } from 'zod';

const hexKey = z.string().regex(/^[0-9a-f]{64}$/i, 'must be 32 bytes in hex (openssl rand -hex 32)');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().min(1),
  ADMIN_ORIGIN: z.string().url().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  NISS_ENCRYPTION_KEY: hexKey,
  NISS_HASH_KEY: hexKey,
  TOTP_ENCRYPTION_KEY: hexKey,
  /** Encrypts connector secrets (OpenBTP API key, webhook secret). */
  CONNECTEUR_ENCRYPTION_KEY: hexKey,
  /** Public URL of the back-office, used in links sent to OpenBTP ("Gérer dans Pointage"). */
  PUBLIC_URL: z.string().url().default('http://localhost:5173'),
  // ---- ONSS CIAO (docs/onss) ----
  /** OAuth token endpoint: the Production one serves both Simulation and Production. */
  ONSS_TOKEN_URL: z.string().url().default('https://services.socialsecurity.be/REST/oauth/v5/token'),
  ONSS_SIM_URL: z.string().url().default('https://services-sim.socialsecurity.be/REST/presenceRegistration/v1'),
  ONSS_PROD_URL: z.string().url().default('https://services.socialsecurity.be/REST/presenceRegistration/v1'),
  /** Optional OAuth scope (default: all scopes granted to the Chaman account). */
  ONSS_SCOPE: z.string().optional(),
  /** Directory holding the PEM private keys of the Chaman certificates (mounted secret, never in git). */
  ONSS_KEYS_DIR: z.string().default('./secrets/onss'),
  // ---- App links: https://<public host>/activer/CODE opens the mobile app ----
  /** Apple Developer Team ID (10 characters), for /.well-known/apple-app-site-association. */
  APPLE_TEAM_ID: z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^[A-Z0-9]{10}$/).optional()),
  /** SHA-256 fingerprints of the Android signing certificate (Play Console > App signing), comma-separated. */
  ANDROID_CERT_SHA256: z.string().optional(),
  /** Bundle id / package name of the mobile app (same on iOS and Android). */
  MOBILE_APP_ID: z.string().default('be.secotech.pointage'),
  /** Background workers (ONSS sending / validity follow-up). Off in tests. */
  WORKERS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  /** Set to 'false' in tests to disable rate limiting. */
  /** Express "trust proxy": number of reverse proxies in front (DSM nginx = 1). */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  RATE_LIMIT_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export type Config = z.infer<typeof envSchema>;

function loadConfig(): Config {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}

export const config = loadConfig();
