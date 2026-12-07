import { PARAMETRES_PAR_DEFAUT, type ParametresOrganisation } from '@pointage/shared';
import type { Request } from 'express';
import { unauthorized } from './errors.js';
import { prisma } from './prisma.js';

/**
 * Every business query is scoped by organisationId, taken from the authenticated
 * admin session or device — never from the request body or query string.
 */
export function organisationIdOf(req: Request): string {
  const id = req.admin?.utilisateur.organisationId ?? req.device?.intervenant.organisationId;
  if (!id) throw unauthorized();
  return id;
}

export function mergeParametres(raw: unknown): ParametresOrganisation {
  const stored = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Partial<ParametresOrganisation>) : {};
  return {
    ...PARAMETRES_PAR_DEFAUT,
    ...stored,
    contact: { ...PARAMETRES_PAR_DEFAUT.contact, ...(stored.contact ?? {}) },
  };
}

export async function parametresOrganisation(organisationId: string): Promise<ParametresOrganisation> {
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId }, select: { parametres: true } });
  return mergeParametres(org.parametres);
}
