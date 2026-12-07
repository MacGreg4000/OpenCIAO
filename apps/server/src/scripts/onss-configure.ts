/**
 * Links an organisation to its Chaman REST account.
 * Usage: npm run onss:configure -- --client-id <Chaman Client ID> --key <file.pem> [--cert <cert.pem>] [--organisation <id>]
 * --key is a file NAME inside ONSS_KEYS_DIR (the private key never goes into the database).
 * --cert (optional, path) reads the certificate expiry date for the J-30 alert.
 */
import { X509Certificate } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';
import { loadPrivateKey } from '../onss/auth.js';

async function main() {
  const { values } = parseArgs({
    options: { 'client-id': { type: 'string' }, key: { type: 'string' }, cert: { type: 'string' }, organisation: { type: 'string' } },
  });
  const clientId = values['client-id']?.trim();
  const key = values.key?.trim();
  if (!clientId || !key) throw new Error('--client-id and --key are required');
  await loadPrivateKey(key); // fails early if missing or unreadable

  let expireLe: Date | null = null;
  if (values.cert) {
    const cert = new X509Certificate(await readFile(values.cert));
    expireLe = new Date(cert.validTo);
    console.log(`Certificate: ${cert.subject.replace(/\n/g, ', ')} — expires ${expireLe.toISOString()}`);
  }
  const org = values.organisation
    ? await prisma.organisation.findUniqueOrThrow({ where: { id: values.organisation } })
    : await prisma.organisation.findFirstOrThrow({ orderBy: { createdAt: 'asc' } });
  await prisma.organisation.update({
    where: { id: org.id },
    data: { onssClientId: clientId, certificatRef: key, ...(expireLe ? { certificatExpireLe: expireLe } : {}) },
  });
  await journaliser(prisma, { organisationId: org.id, acteur: 'systeme', action: 'onss.configure', details: { clientId, certificatRef: key } });
  console.log(`${org.nom}: ONSS configured (environment ${org.onssEnv}).`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
