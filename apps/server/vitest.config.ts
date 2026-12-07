import { defineConfig } from 'vitest/config';

const TEST_DB = process.env.TEST_DATABASE_URL ?? 'mysql://root:root@localhost:3307/pointage_test';

export default defineConfig({
  test: {
    globalSetup: ['./test/globalSetup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 120_000,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'silent',
      DATABASE_URL: TEST_DB,
      ADMIN_ORIGIN: 'http://localhost:5173',
      RATE_LIMIT_ENABLED: 'false',
      WORKERS_ENABLED: 'false',
      NISS_ENCRYPTION_KEY: '0'.repeat(63) + '1',
      NISS_HASH_KEY: '0'.repeat(63) + '2',
      TOTP_ENCRYPTION_KEY: '0'.repeat(63) + '3',
      CONNECTEUR_ENCRYPTION_KEY: '0'.repeat(63) + '4',
    },
  },
});
