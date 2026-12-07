import * as Location from 'expo-location';
import type { Position } from '../logic/zone';

/** SPEC §8.3: precise position, 15 s timeout. Only read when clocking (never tracked). */
const DELAI_MS = 15_000;

export class PositionIndisponible extends Error {}

export async function permissionPosition(demander: boolean): Promise<boolean> {
  const p = demander ? await Location.requestForegroundPermissionsAsync() : await Location.getForegroundPermissionsAsync();
  return p.granted;
}

export async function positionActuelle(): Promise<Position> {
  if (!(await permissionPosition(true))) throw new PositionIndisponible('PERMISSION');
  const lecture = Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
  const delai = new Promise<never>((_, rej) => setTimeout(() => rej(new PositionIndisponible('DELAI')), DELAI_MS));
  try {
    const p = await Promise.race([lecture, delai]);
    return {
      latitude: p.coords.latitude,
      longitude: p.coords.longitude,
      precision: Math.round(p.coords.accuracy ?? 9_999),
      simulee: p.mocked === true,
    };
  } catch (e) {
    if (e instanceof PositionIndisponible) throw e;
    throw new PositionIndisponible('ERREUR');
  }
}
