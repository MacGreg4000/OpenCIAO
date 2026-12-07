import { chantiersProches, distanceAvantZone, PRECISION_MAX_METRES, type ChantierMobile, type ChantierProche, type Position } from './zone.ts';

/** Same window as the server (REGLES.fenetreSequenceMs): an IN older than 24 h no longer counts. */
export const FENETRE_SEQUENCE_MS = 24 * 3_600_000;

/** A known clock event, from the server or from the phone's queue. */
export interface EvenementConnu {
  type: 'IN' | 'OUT';
  horodatage: string;
  chantierId: string;
  chantierNom: string | null;
}

export type EtatCourant = { pointeIn: true; chantierId: string; chantierNom: string | null; depuis: string } | { pointeIn: false };

/** The most recent of the server's view and the phone's queue wins (offline clock events count). */
export function etatCourant(evenements: (EvenementConnu | null)[], now = Date.now()): EtatCourant {
  const dernier = evenements
    .filter((e): e is EvenementConnu => !!e)
    .sort((a, b) => new Date(b.horodatage).getTime() - new Date(a.horodatage).getTime())[0];
  if (dernier?.type === 'IN' && now - new Date(dernier.horodatage).getTime() <= FENETRE_SEQUENCE_MS) {
    return { pointeIn: true, chantierId: dernier.chantierId, chantierNom: dernier.chantierNom, depuis: dernier.horodatage };
  }
  return { pointeIn: false };
}

export type Verdict =
  | { ok: true; candidats: (ChantierMobile | { id: string; nom: string; sansCoordonnees: true })[] }
  | { ok: false; raison: 'POSITION_SIMULEE' | 'PRECISION_INSUFFISANTE' | 'AUCUN_CHANTIER' }
  | { ok: false; raison: 'HORS_ZONE'; plusProche: ChantierProche; distance: number };

/**
 * Where may the worker clock (SPEC §8.3)? Same rule as the server, checked first on the
 * phone to give an immediate answer. IN: every site in range. OUT: the site of the IN.
 */
export function verdictPointage(etat: EtatCourant, chantiers: ChantierMobile[], p: Position): Verdict {
  if (p.simulee) return { ok: false, raison: 'POSITION_SIMULEE' };
  if (p.precision > PRECISION_MAX_METRES) return { ok: false, raison: 'PRECISION_INSUFFISANTE' };
  if (etat.pointeIn) {
    const chantier = chantiers.find((c) => c.id === etat.chantierId);
    // Site no longer in the list: let the server decide.
    if (!chantier) return { ok: true, candidats: [{ id: etat.chantierId, nom: etat.chantierNom ?? '', sansCoordonnees: true }] };
    const [proche] = chantiersProches([chantier], p);
    return proche!.aPortee ? { ok: true, candidats: [chantier] } : { ok: false, raison: 'HORS_ZONE', plusProche: proche!, distance: distanceAvantZone(proche!, p.precision) };
  }
  const proches = chantiersProches(chantiers, p);
  if (proches.length === 0) return { ok: false, raison: 'AUCUN_CHANTIER' };
  const aPortee = proches.filter((c) => c.aPortee);
  if (aPortee.length > 0) return { ok: true, candidats: aPortee };
  return { ok: false, raison: 'HORS_ZONE', plusProche: proches[0]!, distance: distanceAvantZone(proches[0]!, p.precision) };
}

export const formatDistance = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`);
