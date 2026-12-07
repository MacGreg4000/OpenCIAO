/**
 * Creates an admin user (and the first organisation if none exists).
 * Usage: npm run create-admin -- --email gregory@example.com [--role ADMIN] [--nom "Grégory"]
 * The password is asked interactively (never passed on the command line).
 */
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { PARAMETRES_PAR_DEFAUT, ROLES_ADMIN, type RoleAdmin } from '@pointage/shared';
import { prisma } from '../lib/prisma.js';
import { hashPassword } from '../services/adminAuth.js';

async function readPassword(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const anyRl = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  let muted = false;
  anyRl._writeToOutput = (s: string) => {
    if (!muted || s.includes(prompt)) anyRl.output.write(s);
  };
  const p = rl.question(prompt);
  muted = true;
  const answer = await p;
  rl.close();
  process.stdout.write('\n');
  return answer;
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      role: { type: 'string', default: 'ADMIN' },
      nom: { type: 'string' },
      organisation: { type: 'string' },
    },
  });
  const email = values.email?.trim().toLowerCase();
  if (!email) throw new Error('--email is required');
  const role = values.role as RoleAdmin;
  if (!ROLES_ADMIN.includes(role)) throw new Error(`--role must be one of ${ROLES_ADMIN.join(', ')}`);

  let org = values.organisation
    ? await prisma.organisation.findUniqueOrThrow({ where: { id: values.organisation } })
    : await prisma.organisation.findFirst({ orderBy: { createdAt: 'asc' } });
  if (!org) {
    org = await prisma.organisation.create({
      data: { nom: 'Secotech SRL', numeroBce: '0537822042', parametres: PARAMETRES_PAR_DEFAUT },
    });
    console.log(`Organisation created: ${org.nom} (${org.id})`);
  }

  const pw = process.env.ADMIN_PASSWORD ?? (await readPassword('Mot de passe (12 caractères min.) : '));
  if (pw.length < 12) throw new Error('Password must be at least 12 characters');

  const user = await prisma.utilisateurAdmin.upsert({
    where: { email },
    create: { email, nom: values.nom ?? null, role, organisationId: org.id, motDePasseHash: await hashPassword(pw) },
    update: { role, motDePasseHash: await hashPassword(pw), actif: true },
  });
  console.log(`Admin ${user.email} (${user.role}) ready in organisation ${org.nom}. TOTP enrolment at first login.`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
