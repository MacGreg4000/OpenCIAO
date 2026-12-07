import { execSync } from 'node:child_process';

/** Applies pending migrations to the dedicated test database (non-destructive). */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'mysql://root:root@localhost:3307/pointage_test';
  if (!/\/[\w-]*_test(\?|$)/.test(url)) throw new Error(`Refusing to run tests on a non-test database: ${url}`);
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: { ...process.env, DATABASE_URL: url } });
}
