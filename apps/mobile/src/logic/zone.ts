/** Same rule as the server (SPEC §8.3): accepted within radius + GPS accuracy + 50 m. */
export const MARGE_ZONE_METRES = 50;
/** Positions less precise than this are refused (server: 422 PRECISION_INSUFFISANTE). */
export const PRECISION_MAX_METRES = 100;

export interface ChantierMobile {
  id: string;
  nom: string;
  adresse: string | null;
  lat: number;
  lng: number;
  rayon: number;
}

export interface Position {
  latitude: number;
  longitude: number;
  precision: number;
  simulee: boolean;
}

/** Haversine, same as @pointage/shared (kept here so the logic tests run without the bundle). */
export function distanceMetres(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6_371_008.8;
  const rad = (d: number) => (d * Math.PI) / 180;
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

export interface ChantierProche extends ChantierMobile {
  distance: number;
  aPortee: boolean;
}

/** Sites sorted by distance, flagged when the worker may clock there. */
export function chantiersProches(chantiers: ChantierMobile[], p: Position): ChantierProche[] {
  return chantiers
    .map((c) => {
      const distance = distanceMetres(p.latitude, p.longitude, c.lat, c.lng);
      return { ...c, distance, aPortee: distance <= c.rayon + Math.min(p.precision, PRECISION_MAX_METRES) + MARGE_ZONE_METRES };
    })
    .sort((a, b) => a.distance - b.distance);
}

/** Distance left to walk before entering the zone of the closest site. */
export const distanceAvantZone = (c: ChantierProche, precision: number) =>
  Math.max(0, Math.round(c.distance - c.rayon - Math.min(precision, PRECISION_MAX_METRES) - MARGE_ZONE_METRES));
