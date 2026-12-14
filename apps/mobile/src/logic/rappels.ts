import type { EtatCourant } from './etat.ts';
import { distanceMetres, type ChantierMobile } from './zone.ts';

/**
 * Clock-in / clock-out reminders (SPEC §8.4, lot 6). Pure logic: the phone's geofencing calls
 * these on entry / exit, and the result says which local notifications to schedule or cancel.
 * A notification never clocks on its own: tapping it opens the confirmation.
 */

/** One reminder every 15 min after the first notification, 4 at most (1 hour): Grégory, 12/12/2026. */
export const INTERVALLE_RAPPEL_MS = 15 * 60_000;
export const NOMBRE_RAPPELS = 4;
/** An exit shorter than this (GPS jitter, a trip to the van) is ignored. */
export const DELAI_SORTIE_MS = 3 * 60_000;
/** A series is not restarted while it could still be running (zone edge flapping). */
export const DUREE_SERIE_MS = (NOMBRE_RAPPELS + 1) * INTERVALLE_RAPPEL_MS;

/** iOS watches 20 regions at most: the 18 closest sites + a 5 km region that triggers a recompute. */
export const ZONES_MAX = 18;
export const ID_RECALCUL = 'recalcul';
export const RAYON_RECALCUL_METRES = 5_000;
/** Below this, iOS region monitoring is unreliable. */
export const RAYON_ZONE_MIN_METRES = 100;

export type Sens = 'IN' | 'OUT';

export interface Serie {
  sens: Sens;
  chantierId: string;
  chantierNom: string;
  /** Time of the first notification of the series. */
  debut: number;
}

export interface EtatRappels {
  series: Serie[];
}

export interface NotifPlanifiee {
  id: string;
  sens: Sens;
  chantierId: string;
  chantierNom: string;
  quand: number;
  /** 0 = first notification, then 1..NOMBRE_RAPPELS. */
  rang: number;
}

export interface Decision {
  etat: EtatRappels;
  programmer: NotifPlanifiee[];
  annuler: string[];
}

export const ETAT_VIDE: EtatRappels = { series: [] };
export const ID_RAPPEL_SOIR = 'rappel-soir';

export const idsSerie = (sens: Sens, chantierId: string) => Array.from({ length: NOMBRE_RAPPELS + 1 }, (_, rang) => `rappel-${sens}-${chantierId}-${rang}`);

/** Drops the series that are over, so a later visit starts a new one. */
const actives = (etat: EtatRappels, now: number) => etat.series.filter((s) => now - s.debut < DUREE_SERIE_MS);

function demarrer(etat: EtatRappels, sens: Sens, chantier: { id: string; nom: string }, debut: number, now: number): Decision {
  const series = actives(etat, now);
  if (series.some((s) => s.sens === sens && s.chantierId === chantier.id)) return { etat: { series }, programmer: [], annuler: [] };
  const programmer = idsSerie(sens, chantier.id).map((id, rang) => ({ id, sens, chantierId: chantier.id, chantierNom: chantier.nom, quand: debut + rang * INTERVALLE_RAPPEL_MS, rang }));
  return { etat: { series: [...series, { sens, chantierId: chantier.id, chantierNom: chantier.nom, debut }] }, programmer, annuler: [] };
}

function arreter(etat: EtatRappels, garder: (s: Serie) => boolean, now: number): Decision {
  const series = actives(etat, now);
  const stoppees = series.filter((s) => !garder(s));
  return { etat: { series: series.filter(garder) }, programmer: [], annuler: stoppees.flatMap((s) => idsSerie(s.sens, s.chantierId)) };
}

/** The phone entered a site's zone. */
export function surEntree(etat: EtatRappels, chantier: { id: string; nom: string }, pointage: EtatCourant, now: number): Decision {
  if (pointage.pointeIn) {
    // Back on the site of the IN before clocking out: stop the "you left" reminders.
    return arreter(etat, (s) => !(s.sens === 'OUT' && s.chantierId === chantier.id), now);
  }
  return demarrer(etat, 'IN', chantier, now, now);
}

/** The phone left a site's zone. */
export function surSortie(etat: EtatRappels, chantier: { id: string; nom: string }, pointage: EtatCourant, now: number): Decision {
  // Left without clocking in: no more "clock in" reminders for that site.
  const sansIn = arreter(etat, (s) => !(s.sens === 'IN' && s.chantierId === chantier.id), now);
  if (!pointage.pointeIn || pointage.chantierId !== chantier.id) return sansIn;
  const d = demarrer(sansIn.etat, 'OUT', chantier, now + DELAI_SORTIE_MS, now);
  return { ...d, annuler: [...sansIn.annuler, ...d.annuler] };
}

/** After any clock event, every pending series is over. */
export const apresPointage = (etat: EtatRappels, now: number): Decision => arreter(etat, () => false, now);

/**
 * End-of-day reminder (SPEC §8.4, "IN sans OUT à 17:30"): a local notification at the
 * organisation's hour, scheduled while the worker is IN, cancelled by the OUT.
 */
export function rappelSoir(pointage: EtatCourant, heure: string, now: Date): number | null {
  if (!pointage.pointeIn) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(heure);
  if (!m) return null;
  const cible = new Date(now);
  cible.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return cible.getTime() > now.getTime() ? cible.getTime() : null;
}

export interface Region {
  identifier: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
}

/** Regions to watch: the closest sites (all of them when the position is unknown, up to the limit). */
export function zonesASurveiller(chantiers: ChantierMobile[], position: { latitude: number; longitude: number } | null): Region[] {
  const tries = position ? [...chantiers].sort((a, b) => distanceMetres(position.latitude, position.longitude, a.lat, a.lng) - distanceMetres(position.latitude, position.longitude, b.lat, b.lng)) : chantiers;
  const zones: Region[] = tries.slice(0, ZONES_MAX).map((c) => ({
    identifier: c.id,
    latitude: c.lat,
    longitude: c.lng,
    radius: Math.max(c.rayon, RAYON_ZONE_MIN_METRES),
    notifyOnEnter: true,
    notifyOnExit: true,
  }));
  if (position && chantiers.length > ZONES_MAX) {
    zones.push({ identifier: ID_RECALCUL, latitude: position.latitude, longitude: position.longitude, radius: RAYON_RECALCUL_METRES, notifyOnEnter: false, notifyOnExit: true });
  }
  return zones;
}
