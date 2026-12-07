import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { parametresOrganisation } from '../lib/tenant.js';

export interface WorkerContext {
  organisationId: string;
  intervenantId: string;
  employeurId: string;
}

/**
 * Sites a worker may clock on (SPEC §9.1): active, not finished, geolocated, and
 * either an Autorisation (worker or their employer, within its dates) or the
 * organisation setting "all sites visible to all".
 */
export async function chantiersAutorisesWhere(w: WorkerContext, now = new Date()): Promise<Prisma.ChantierWhereInput> {
  const params = await parametresOrganisation(w.organisationId);
  const base: Prisma.ChantierWhereInput = {
    organisationId: w.organisationId,
    actif: true,
    statut: { in: ['PREPARATION', 'EN_COURS'] },
    geoLatitude: { not: null },
    geoLongitude: { not: null },
  };
  if (params.tousChantiersVisibles) return base;
  return {
    ...base,
    autorisations: {
      some: {
        actif: true,
        OR: [{ intervenantId: w.intervenantId }, { employeurId: w.employeurId }],
        AND: [{ OR: [{ debut: null }, { debut: { lte: now } }] }, { OR: [{ fin: null }, { fin: { gte: now } }] }],
      },
    },
  };
}

export async function listChantiersAutorises(w: WorkerContext) {
  const chantiers = await prisma.chantier.findMany({
    where: await chantiersAutorisesWhere(w),
    select: { id: true, nom: true, adresse: true, geoLatitude: true, geoLongitude: true, geoRayonMetres: true },
    orderBy: { nom: 'asc' },
  });
  return chantiers.map((c) => ({
    id: c.id,
    nom: c.nom,
    adresse: c.adresse,
    lat: c.geoLatitude!,
    lng: c.geoLongitude!,
    rayon: c.geoRayonMetres,
  }));
}

export async function findChantierAutorise(w: WorkerContext, chantierId: string) {
  return prisma.chantier.findFirst({ where: { AND: [{ id: chantierId }, await chantiersAutorisesWhere(w)] } });
}
