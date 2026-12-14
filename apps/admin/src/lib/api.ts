export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

async function lireReponse<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = data?.erreur?.details;
    const message = Array.isArray(d) && d.length ? d.map((x: { champ?: string; message: string }) => (x.champ ? `${x.champ} : ${x.message}` : x.message)).join(' · ') : data?.erreur?.message ?? 'Erreur';
    throw new ApiError(res.status, data?.erreur?.code ?? 'ERREUR', message, d);
  }
  return data as T;
}

/** Same-origin JSON call to the Pointage API (session cookie sent automatically). */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: init.body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  return lireReponse<T>(res);
}

/** Sends a file as the raw request body. */
export async function apiFichier<T>(path: string, fichier: File): Promise<T> {
  const res = await fetch(`/api/admin${path}`, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': fichier.type || 'application/octet-stream' },
    body: fichier,
  });
  return lireReponse<T>(res);
}

export type Etape = 'OK' | 'TOTP_ENROLEMENT' | 'TOTP_VERIFICATION';
export interface Me {
  utilisateur: { id: string; email: string; nom: string | null; role: string; totpActif: boolean };
  organisation: { id: string; nom: string; onssEnv: string };
}

export type Origine = 'openbtp' | null;

export interface Employeur {
  id: string;
  raisonSociale: string;
  type: string;
  numeroBce: string | null;
  numeroTvaEtranger: string | null;
  pays: string | null;
  emailContact: string | null;
  langue: string;
  actif: boolean;
  origine: Origine;
  nbIntervenants: number;
}

export interface Intervenant {
  id: string;
  nom: string;
  prenom: string;
  nissMasque: string | null;
  qualite: string;
  employeur: { id: string; raisonSociale: string; type: string };
  limosaReference: string | null;
  limosaDebut: string | null;
  limosaFin: string | null;
  limosaAlerte: boolean;
  telephone: string | null;
  email: string | null;
  langue: string;
  actif: boolean;
  origine: Origine;
  champsVerrouilles: string[];
  nbAppareils: number;
}

export interface IntervenantDetail extends Intervenant {
  appareils: { id: string; plateforme: string; modele: string | null; versionApp: string | null; revoque: boolean; dernierContact: string | null; createdAt: string }[];
  pointages: { id: string; type: 'IN' | 'OUT'; horodatage: string; chantier: { id: string; nom: string }; statut: string; onssValidite: string | null }[];
  codesActifs: { expireLe: string }[];
}

export interface Chantier {
  id: string;
  nom: string;
  client: string | null;
  adresse: string | null;
  statut: string;
  montantHtva: number | null;
  numeroDeclaration: string | null;
  ciaoActif: boolean;
  envoiOnss: boolean;
  referenceCatena: string | null;
  geoLatitude: number | null;
  geoLongitude: number | null;
  geoRayonMetres: number;
  ciaoDebut: string | null;
  ciaoFin: string | null;
  actif: boolean;
  origine: Origine;
  champsVerrouilles: string[];
  manques: string[];
}

export interface Autorisation {
  id: string;
  origine: string;
  intervenant: { id: string; nom: string; prenom: string } | null;
  employeur: { id: string; raisonSociale: string } | null;
  debut: string | null;
  fin: string | null;
  actif: boolean;
}

export interface Presences {
  maj: string;
  compteurs: { presents: number; pointagesDuJour: number; anomalies: number };
  chantiers: {
    id: string;
    nom: string;
    presents: { intervenantId: string; nom: string; prenom: string; employeur: string; depuis: string; statut: string; latitude: number; longitude: number }[];
  }[];
  /** Located active sites, with how many people are IN on each. */
  carte: { id: string; nom: string; latitude: number; longitude: number; rayonMetres: number; presents: number }[];
}

export interface QrActivation {
  code: string;
  expireLe: string;
  lien: string;
  qrSvg: string;
}
