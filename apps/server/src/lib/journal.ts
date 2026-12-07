import type { Prisma } from '@prisma/client';
import type { Tx } from './prisma.js';

export interface JournalEntry {
  organisationId: string;
  /** "admin:<id>" | "appareil:<id>" | "systeme" */
  acteur: string;
  action: string;
  cible?: string;
  alerte?: boolean;
  details?: Prisma.InputJsonValue;
}

/** Writes an audit entry. Never put a NISS or a secret in `details`. */
export async function journaliser(db: Tx, entry: JournalEntry): Promise<void> {
  await db.journal.create({
    data: {
      organisationId: entry.organisationId,
      acteur: entry.acteur,
      action: entry.action,
      cible: entry.cible ?? null,
      alerte: entry.alerte ?? false,
      ...(entry.details !== undefined ? { details: entry.details } : {}),
    },
  });
}
