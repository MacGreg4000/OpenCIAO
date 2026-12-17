/**
 * Pointage <-> OpenBTP sync contract (SPEC §7). Shared by both sides:
 * the OpenBTP repo copies this file to src/lib/pointage-sync/contract.ts.
 *
 * Transport: HTTPS POST of an envelope, signed with HMAC-SHA256.
 *   X-Timestamp: unix seconds (refused if more than 5 min away)
 *   X-Signature: "sha256=" + hex(HMAC(secret, `${timestamp}.${rawBody}`))
 *   X-Connecteur: Pointage connector id (OpenBTP -> Pointage only)
 */
import { z } from 'zod';

export const SYNC_TOLERANCE_SECONDES = 5 * 60;

export const ENTITES_ENTRANTES = ['sous-traitant', 'ouvrier-interne', 'ouvrier', 'chantier', 'affectation', 'commande'] as const;
export type EntiteEntrante = (typeof ENTITES_ENTRANTES)[number];

export const ENTITES_SORTANTES = ['chantier', 'intervenant', 'pointage', 'presence'] as const;
export type EntiteSortante = (typeof ENTITES_SORTANTES)[number];

const isoDate = z.iso.datetime({ offset: true });
const nullableString = z.string().trim().max(500).nullish().transform((v) => (v ? v : null));

export const enveloppeSchema = z.object({
  evenementId: z.string().min(8).max(100),
  entite: z.string().min(1).max(40),
  operation: z.enum(['UPSERT', 'DELETE']),
  /** Id in the sender's system. */
  id: z.string().min(1).max(100),
  majLe: isoDate,
  donnees: z.record(z.string(), z.unknown()).nullable(),
});
export type Enveloppe = z.infer<typeof enveloppeSchema>;

// ---------------- OpenBTP -> Pointage ----------------

/** soustraitant -> Employeur. `tva` is the raw OpenBTP value: Belgian BCE/VAT or foreign VAT. */
export const sousTraitantSchema = z.object({
  nom: z.string().trim().min(1).max(200),
  tva: nullableString,
  email: nullableString,
  pays: nullableString,
  actif: z.boolean().default(true),
});

/** OuvrierInterne -> Intervenant of the internal employer (master: OpenBTP). */
export const ouvrierInterneSchema = z.object({
  nom: z.string().trim().min(1).max(100),
  prenom: z.string().trim().max(100).default(''),
  telephone: nullableString,
  email: nullableString,
  /** NISS / BIS if OpenBTP has it (same handling as for `ouvrierSchema`). */
  numeroNational: nullableString,
  actif: z.boolean().default(true),
});

/**
 * Ouvrier (subcontractor worker). Master: Pointage. Used only to bootstrap
 * (create a worker unknown to Pointage, or link an existing one by NISS).
 */
export const ouvrierSchema = z.object({
  sousTraitantId: z.string().min(1),
  nom: z.string().trim().min(1).max(100),
  prenom: z.string().trim().max(100).default(''),
  /** NISS / BIS if OpenBTP has it (sent over HTTPS, read-only key, never stored in logs). */
  numeroNational: nullableString,
  statut: nullableString,
  actif: z.boolean().default(true),
});

export const chantierSchema = z.object({
  code: nullableString,
  nom: z.string().trim().min(1).max(200),
  client: nullableString,
  adresse: nullableString,
  /** Raw OpenBTP status, mapped by Pointage. */
  statut: z.string().max(50),
  montantHtva: z.number().nullish(),
  numeroIdentification: nullableString,
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
});

/** Planning assignment: a Task with a subcontractor or an internal worker. */
export const affectationSchema = z.object({
  chantierId: z.string().min(1),
  sousTraitantId: z.string().nullish(),
  ouvrierInterneId: z.string().nullish(),
  debut: isoDate.nullish(),
  fin: isoDate.nullish(),
});

/** Subcontractor order: authorises the whole team on the site. */
export const commandeSchema = z.object({
  chantierId: z.string().min(1),
  sousTraitantId: z.string().min(1),
  statut: nullableString,
});

export const SCHEMAS_ENTRANTS = {
  'sous-traitant': sousTraitantSchema,
  'ouvrier-interne': ouvrierInterneSchema,
  ouvrier: ouvrierSchema,
  chantier: chantierSchema,
  affectation: affectationSchema,
  commande: commandeSchema,
} as const;

/** Pull endpoint page: GET /api/pointage-sync/{entite}?majDepuis=&apresId=&limite= */
export const pageSyncSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      majLe: isoDate,
      donnees: z.record(z.string(), z.unknown()),
    }),
  ),
  /** Cursor for the next page, or null when done. */
  suivant: z.object({ majDepuis: isoDate, apresId: z.string() }).nullable(),
});
export type PageSync = z.infer<typeof pageSyncSchema>;

/** Path segment on the OpenBTP side for each inbound entity. */
export const CHEMINS_OPENBTP: Record<EntiteEntrante, string> = {
  'sous-traitant': 'sous-traitants',
  'ouvrier-interne': 'ouvriers-internes',
  ouvrier: 'ouvriers',
  chantier: 'chantiers',
  affectation: 'affectations',
  commande: 'commandes',
};

// ---------------- Pointage -> OpenBTP ----------------
// `id` of the envelope = the OpenBTP id when known, else the Pointage id.

export interface ChantierSortant {
  pointageId: string;
  idOpenbtp: string | null;
  ciaoActif: boolean;
  envoiOnss: boolean;
  referenceCatena: string | null;
  geoLatitude: number | null;
  geoLongitude: number | null;
  geoRayonMetres: number;
  ciaoDebut: string | null;
  ciaoFin: string | null;
  lienGestion: string;
}

/** Never contains the NISS. */
export interface IntervenantSortant {
  pointageId: string;
  idOpenbtp: string | null;
  /** "ouvrier" (subcontractor worker) or "ouvrier-interne". */
  typeOpenbtp: 'ouvrier' | 'ouvrier-interne' | null;
  sousTraitantIdOpenbtp: string | null;
  nom: string;
  prenom: string;
  qualite: string;
  langue: string;
  limosaReference: string | null;
  limosaDebut: string | null;
  limosaFin: string | null;
  actif: boolean;
}

export interface PointageSortant {
  pointageId: string;
  chantierIdOpenbtp: string | null;
  intervenant: { pointageId: string; idOpenbtp: string | null; nom: string; prenom: string };
  employeur: { idOpenbtp: string | null; raisonSociale: string };
  type: 'IN' | 'OUT';
  horodatage: string;
  statut: string;
  onssValidite: string | null;
}

/** Snapshot of who is on a site right now (replace-all on the OpenBTP side). */
export interface PresenceSortante {
  chantierPointageId: string;
  chantierIdOpenbtp: string | null;
  presents: { intervenantPointageId: string; nom: string; prenom: string; employeur: string; depuis: string }[];
}

// ---------------- Admin (back-office) ----------------

/** Connector settings. Secrets are write-only: omitted = unchanged. */
export const connecteurConfigSchema = z.object({
  urlBase: z.url({ protocol: /^https?$/ }).max(300),
  cleApi: z.string().min(32).max(300).optional(),
  secretWebhook: z.string().min(32).max(300).optional(),
  actif: z.boolean().optional(),
});
export type ConnecteurConfig = z.infer<typeof connecteurConfigSchema>;

/** Banner in the back-office after this long without a successful exchange (SPEC §7.2). */
export const SYNC_ALERTE_MS = 15 * 60_000;
