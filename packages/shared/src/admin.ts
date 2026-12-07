/** Back-office API bodies (SPEC §9.2, §12). */
import { z } from 'zod';
import { QUALITES_INTERVENANT, REGLES, STATUTS_CHANTIER } from './constants.js';
import { nissValide, normaliserNiss } from './niss.js';

/** App languages (SPEC §10). */
export const LANGUES = ['fr', 'nl', 'en', 'ro', 'pt', 'pl', 'es', 'it', 'bg', 'tr'] as const;
export type Langue = (typeof LANGUES)[number];

const texte = (max: number) => z.string().trim().min(1).max(max);
/** Optional text: "" and null become null. */
const optionnel = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const date = z.iso.datetime({ offset: true }).nullish().transform((v) => (v ? new Date(v) : null));

export const nissSchema = z
  .string()
  .transform(normaliserNiss)
  .refine(nissValide, 'NISS ou numéro BIS invalide');

const bce = z
  .string()
  .transform((v) => v.replace(/\D/g, ''))
  .transform((v) => (v.length === 9 ? `0${v}` : v))
  .refine((v) => REGLES.regexNumeroBce.test(v), 'Numéro BCE invalide (10 chiffres)');

// ---------- Employeurs ----------

export const employeurCreateSchema = z
  .object({
    raisonSociale: texte(200),
    type: z.enum(['SOUS_TRAITANT_BE', 'SOUS_TRAITANT_ETRANGER']),
    numeroBce: bce.nullish(),
    numeroTvaEtranger: optionnel(30),
    pays: z.string().trim().toUpperCase().length(2).nullish(),
    emailContact: optionnel(200),
    langue: z.enum(LANGUES).default('fr'),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'SOUS_TRAITANT_BE' && !v.numeroBce) ctx.addIssue({ code: 'custom', path: ['numeroBce'], message: 'Numéro BCE requis' });
    if (v.type === 'SOUS_TRAITANT_ETRANGER' && !v.numeroTvaEtranger)
      ctx.addIssue({ code: 'custom', path: ['numeroTvaEtranger'], message: 'Numéro de TVA étranger requis' });
    if (v.type === 'SOUS_TRAITANT_ETRANGER' && !v.pays) ctx.addIssue({ code: 'custom', path: ['pays'], message: 'Pays requis' });
  });
export type EmployeurCreate = z.infer<typeof employeurCreateSchema>;

/** For an employer synced from OpenBTP only `langue` is accepted (the rest belongs to OpenBTP). */
export const employeurUpdateSchema = z.object({
  raisonSociale: texte(200).optional(),
  numeroBce: bce.nullish(),
  numeroTvaEtranger: optionnel(30).optional(),
  pays: z.string().trim().toUpperCase().length(2).nullish(),
  emailContact: optionnel(200).optional(),
  langue: z.enum(LANGUES).optional(),
  actif: z.boolean().optional(),
});

// ---------- Intervenants ----------

const intervenantChamps = {
  employeurId: z.string().min(1).max(40),
  nom: texte(100),
  prenom: texte(100),
  niss: nissSchema,
  qualite: z.enum(QUALITES_INTERVENANT),
  limosaReference: optionnel(50),
  limosaDebut: date,
  limosaFin: date,
  telephone: optionnel(30),
  email: z.email().max(200).nullish().or(z.literal('')).transform((v) => (v ? v : null)),
  langue: z.enum(LANGUES).default('fr'),
};

export const intervenantCreateSchema = z.object(intervenantChamps);
export type IntervenantCreate = z.infer<typeof intervenantCreateSchema>;

export const intervenantUpdateSchema = z.object({
  employeurId: intervenantChamps.employeurId.optional(),
  nom: intervenantChamps.nom.optional(),
  prenom: intervenantChamps.prenom.optional(),
  niss: nissSchema.optional(),
  qualite: intervenantChamps.qualite.optional(),
  limosaReference: intervenantChamps.limosaReference.optional(),
  limosaDebut: intervenantChamps.limosaDebut.optional(),
  limosaFin: intervenantChamps.limosaFin.optional(),
  telephone: intervenantChamps.telephone.optional(),
  email: intervenantChamps.email.optional(),
  langue: z.enum(LANGUES).optional(),
  actif: z.boolean().optional(),
});

export const intervenantsQuerySchema = z.object({
  employeurId: z.string().max(40).optional(),
  actif: z.enum(['true', 'false']).optional(),
  /** Limosa ending within 15 days (or already expired). */
  limosaExpirant: z.enum(['true']).optional(),
  sansAppareil: z.enum(['true']).optional(),
  q: z.string().trim().max(100).optional(),
});

// ---------- Chantiers ----------

const referenceCatena = z
  .string()
  .trim()
  .toUpperCase()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || REGLES.regexReferenceCatena.test(v), 'Référence Catena : 13 caractères, chiffres ou lettres sauf I et O');

/** Fields owned by Pointage (SPEC §7.1), editable on every site. */
export const chantierPointageSchema = z
  .object({
    ciaoActif: z.boolean().optional(),
    envoiOnss: z.boolean().optional(),
    referenceCatena: referenceCatena.optional(),
    geoLatitude: z.number().min(-90).max(90).nullish(),
    geoLongitude: z.number().min(-180).max(180).nullish(),
    geoRayonMetres: z.number().int().min(20).max(2000).optional(),
    ciaoDebut: date.optional(),
    ciaoFin: date.optional(),
  })
  .refine((v) => !(v.ciaoDebut && v.ciaoFin && v.ciaoFin < v.ciaoDebut), { path: ['ciaoFin'], message: 'La fin précède le début' });

/** Site created by hand (sites from OpenBTP arrive through the sync). */
export const chantierCreateSchema = z.object({
  nom: texte(200),
  client: optionnel(200),
  adresse: optionnel(300),
  statut: z.enum(STATUTS_CHANTIER).default('PREPARATION'),
});

/** OpenBTP-owned fields: only for a site created by hand. No defaults: absent = unchanged. */
export const chantierInfosSchema = z.object({
  nom: texte(200).optional(),
  client: optionnel(200).optional(),
  adresse: optionnel(300).optional(),
  statut: z.enum(STATUTS_CHANTIER).optional(),
  actif: z.boolean().optional(),
});

export const autorisationCreateSchema = z
  .object({
    intervenantId: z.string().max(40).nullish(),
    employeurId: z.string().max(40).nullish(),
    debut: date,
    fin: date,
  })
  .refine((v) => !!v.intervenantId !== !!v.employeurId, { message: 'Un intervenant ou un employeur (pas les deux)' });
