import { REGLES } from '@pointage/shared';
import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { organisationIdOf } from '../../lib/tenant.js';
import { iso } from './common.js';

/** Live presence (SPEC §12.1): who is IN, per site, plus today's counters. */
export const presencesRouter = Router();

/** Midnight in Brussels, as a UTC instant. */
export function debutJourBruxelles(now: Date): Date {
  const local = new Date(now.toLocaleString('en-US', { timeZone: 'Europe/Brussels' }));
  const offsetMs = local.getTime() - now.getTime();
  const minuitLocal = new Date(local);
  minuitLocal.setHours(0, 0, 0, 0);
  return new Date(minuitLocal.getTime() - offsetMs);
}

const ANOMALIES_JOURS = 7;

presencesRouter.get('/', async (req, res) => {
  const organisationId = organisationIdOf(req);
  const now = new Date();
  const depuis = new Date(now.getTime() - REGLES.fenetreSequenceMs);
  const recents = await prisma.pointage.findMany({
    where: { organisationId, horodatage: { gte: depuis } },
    orderBy: { horodatage: 'desc' },
    include: { intervenant: { include: { employeur: true } }, chantier: true },
  });
  // Last event per worker; IN = present on that site.
  const vus = new Set<string>();
  const parChantier = new Map<string, { id: string; nom: string; presents: Record<string, unknown>[] }>();
  for (const p of recents) {
    if (vus.has(p.intervenantId)) continue;
    vus.add(p.intervenantId);
    if (p.type !== 'IN') continue;
    const entree = parChantier.get(p.chantierId) ?? { id: p.chantier.id, nom: p.chantier.nom, presents: [] };
    entree.presents.push({
      intervenantId: p.intervenantId,
      nom: p.intervenant.nom,
      prenom: p.intervenant.prenom,
      employeur: p.intervenant.employeur.raisonSociale,
      depuis: iso(p.horodatage),
      statut: p.statut,
      // Where the IN was clocked (the only position the app ever sends).
      latitude: p.latitude,
      longitude: p.longitude,
    });
    parChantier.set(p.chantierId, entree);
  }
  const [pointagesDuJour, anomalies, sites] = await Promise.all([
    prisma.pointage.count({ where: { organisationId, horodatage: { gte: debutJourBruxelles(now) } } }),
    prisma.pointage.count({
      where: {
        organisationId,
        horodatage: { gte: new Date(now.getTime() - ANOMALIES_JOURS * 86_400_000) },
        OR: [{ statut: { in: ['ERREUR_DEFINITIVE', 'HORS_DELAI'] } }, { onssValidite: 'FAILED' }],
      },
    }),
    // Every located active site, for the map (also those with nobody on them).
    prisma.chantier.findMany({
      where: { organisationId, actif: true, statut: { not: 'TERMINE' }, geoLatitude: { not: null }, geoLongitude: { not: null } },
      select: { id: true, nom: true, geoLatitude: true, geoLongitude: true, geoRayonMetres: true },
      orderBy: { nom: 'asc' },
    }),
  ]);
  const chantiers = [...parChantier.values()].sort((a, b) => a.nom.localeCompare(b.nom));
  res.json({
    maj: now.toISOString(),
    compteurs: { presents: chantiers.reduce((n, c) => n + c.presents.length, 0), pointagesDuJour, anomalies },
    chantiers,
    carte: sites.map((s) => ({
      id: s.id,
      nom: s.nom,
      latitude: s.geoLatitude,
      longitude: s.geoLongitude,
      rayonMetres: s.geoRayonMetres,
      presents: parChantier.get(s.id)?.presents.length ?? 0,
    })),
  });
});
