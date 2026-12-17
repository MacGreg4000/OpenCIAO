import type { Journal } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

export interface JournalVue {
  id: string;
  date: string;
  action: string;
  acteur: string;
  alerte: boolean;
  /** Who / what the entry is about, in words (worker, site). */
  intervenant: { id: string; nom: string } | null;
  chantier: { id: string; nom: string } | null;
  pointage: { id: string; type: string; horodatage: string } | null;
  details: unknown;
  traite: { le: string; par: string; commentaire: string | null } | null;
}

/**
 * Turns raw journal rows into readable lines: actor names, and the worker / site / clock event
 * the `cible` points to. Everything is read inside the same organisation.
 */
export async function vueJournal(organisationId: string, lignes: Journal[]): Promise<JournalVue[]> {
  const cibles = [...new Set(lignes.map((l) => l.cible).filter((c): c is string => !!c))];
  const chantiersDetails = lignes.map((l) => (l.details as { chantierId?: unknown } | null)?.chantierId).filter((c): c is string => typeof c === 'string');
  const idsActeurs = (prefixe: string) =>
    [...new Set([...lignes.map((l) => l.acteur), ...lignes.map((l) => l.traitePar ?? '')].filter((a) => a.startsWith(prefixe)).map((a) => a.slice(prefixe.length)))];
  const [pointages, intervenants, chantiers, admins, appareils] = await Promise.all([
    prisma.pointage.findMany({
      where: { organisationId, id: { in: cibles } },
      select: { id: true, type: true, horodatage: true, intervenant: { select: { id: true, nom: true, prenom: true } }, chantier: { select: { id: true, nom: true } } },
    }),
    prisma.intervenant.findMany({ where: { organisationId, id: { in: cibles } }, select: { id: true, nom: true, prenom: true } }),
    prisma.chantier.findMany({ where: { organisationId, id: { in: [...cibles, ...chantiersDetails] } }, select: { id: true, nom: true } }),
    prisma.utilisateurAdmin.findMany({ where: { organisationId, id: { in: idsActeurs('admin:') } }, select: { id: true, nom: true, email: true } }),
    prisma.appareil.findMany({
      where: { id: { in: idsActeurs("appareil:") }, intervenant: { organisationId } },
      select: { id: true, intervenant: { select: { nom: true, prenom: true } } },
    }),
  ]);
  const nom = (p: { nom: string; prenom: string | null }) => `${p.prenom ?? ''} ${p.nom}`.trim();
  const P = new Map(pointages.map((p) => [p.id, p]));
  const I = new Map(intervenants.map((i) => [i.id, i]));
  const C = new Map(chantiers.map((c) => [c.id, c]));
  const acteurLisible = (a: string) => {
    if (a === 'systeme') return 'Système';
    if (a.startsWith('admin:')) {
      const u = admins.find((x) => x.id === a.slice(6));
      return u ? (u.nom ?? u.email) : 'Admin';
    }
    if (a.startsWith('appareil:')) {
      const d = appareils.find((x) => x.id === a.slice(9));
      return d ? `Téléphone de ${nom(d.intervenant)}` : 'Téléphone';
    }
    return a;
  };
  return lignes.map((l) => {
    const p = l.cible ? P.get(l.cible) : undefined;
    const i = l.cible ? I.get(l.cible) : undefined;
    const c = l.cible ? C.get(l.cible) : undefined;
    const d = (l.details ?? {}) as Record<string, unknown>;
    const chantierDetail = typeof d.chantierId === 'string' ? C.get(d.chantierId) : undefined;
    return {
      id: l.id,
      date: l.createdAt.toISOString(),
      action: l.action,
      acteur: acteurLisible(l.acteur),
      alerte: l.alerte,
      intervenant: p ? { id: p.intervenant.id, nom: nom(p.intervenant) } : i ? { id: i.id, nom: nom(i) } : null,
      chantier: p ? p.chantier : (c ?? chantierDetail ?? null),
      pointage: p ? { id: p.id, type: p.type, horodatage: p.horodatage.toISOString() } : null,
      details: l.details,
      traite: l.traiteLe ? { le: l.traiteLe.toISOString(), par: acteurLisible(l.traitePar ?? ''), commentaire: l.commentaireTraitement } : null,
    };
  });
}
