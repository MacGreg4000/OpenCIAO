import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { lire } from './stockage';

/** Server address: from the activation QR, else the build default (EAS profile). */
export async function serveur(): Promise<string> {
  return (await lire('serveur')) ?? (Constants.expoConfig?.extra?.serverUrlParDefaut as string | undefined) ?? 'http://localhost:4000';
}

export class ErreurApi extends Error {
  constructor(
    /** null = network error or timeout */
    public status: number | null,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const DELAI_MS = 12_000;

export async function appel<T>(chemin: string, init: { method?: string; body?: unknown; jeton?: string | null; base?: string } = {}): Promise<T> {
  const base = init.base ?? (await serveur());
  const jeton = init.jeton === undefined ? await lire('jeton') : init.jeton;
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), DELAI_MS);
  let res: Response;
  try {
    res = await fetch(`${base}/api/mobile${chemin}`, {
      method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
      headers: {
        Accept: 'application/json',
        ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(jeton ? { Authorization: `Bearer ${jeton}` } : {}),
      },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: controleur.signal,
    });
  } catch {
    throw new ErreurApi(null, 'RESEAU', 'Réseau indisponible');
  } finally {
    clearTimeout(minuteur);
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => ({}))) as { erreur?: { code?: string; message?: string } };
  if (!res.ok) throw new ErreurApi(res.status, data.erreur?.code ?? 'ERREUR', data.erreur?.message ?? `HTTP ${res.status}`);
  return data as T;
}

export const versionApp = () => Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';
export const plateforme = () => (Platform.OS === 'ios' ? 'ios' : 'android') as 'ios' | 'android';

// ---- Shapes returned by /api/mobile ----
export interface Profil {
  id: string;
  nom: string;
  prenom: string;
  langue: string;
  employeur: string;
}
export interface ParametresApp {
  heureRappelOut: string;
  pausesObligatoires: boolean;
  biometrie: 'CHAQUE_POINTAGE' | 'UNE_FOIS_PAR_JOUR';
  contact: { telephone: string | null; whatsapp: string | null; email: string | null };
  versionMinimale: string;
}
export interface PointageServeur {
  id: string;
  idLocal: string;
  chantierId: string;
  type: 'IN' | 'OUT';
  horodatage: string;
  statut: string;
  onssValidite: string | null;
  chantierNom?: string;
}
export type Etat =
  | { pointeIn: true; chantier: { id: string; nom: string }; depuis: string }
  | { pointeIn: false; dernierPointage: PointageServeur | null };
export interface Moi {
  intervenant: Profil;
  etat: Etat;
  parametres: ParametresApp;
  versionMinimale: string;
}
