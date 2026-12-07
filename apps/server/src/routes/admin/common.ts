import type { Request } from 'express';
import { requireRole } from '../../middleware/adminAuth.js';

/** Writes in the back-office: ADMIN and SUPER_ADMIN only. */
export const ecriture = requireRole('ADMIN', 'SUPER_ADMIN');

export const acteurAdmin = (req: Request) => `admin:${req.admin!.utilisateur.id}`;

/** "openbtp" when the record comes from OpenBTP (badge + read-only fields in the UI). */
export const origine = (sourceExterne: string | null) => (sourceExterne?.startsWith('openbtp') ? 'openbtp' : null);

export const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
