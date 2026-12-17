/** Back-office API bodies (SPEC §9.2, §12). */
import { z } from 'zod';
import { QUALITES_INTERVENANT, REGLES, ROLES_ADMIN, STATUTS_CHANTIER } from './constants.js';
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

// Catena shows references with dashes ("1Y1-003SQ5V-SS-Z"): keep only the 13 characters.
const referenceCatena = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, '').toUpperCase())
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

// ---------- Lot 7: anomalies, journal, exports, parameters, users ----------

export const anomaliesQuerySchema = z.object({
  statut: z.enum(['A_TRAITER', 'TRAITEES', 'TOUTES']).default('A_TRAITER'),
  jours: z.coerce.number().int().min(1).max(366).default(30),
});

export const anomalieTraiterSchema = z.object({ commentaire: texte(500) });

export const journalQuerySchema = z.object({
  /** Action prefix, e.g. "pointage." or "admin.connexion". */
  action: z.string().trim().max(60).optional(),
  alertes: z.enum(['oui', 'non']).optional(),
  avant: z.iso.datetime({ offset: true }).optional(),
  limite: z.coerce.number().int().min(1).max(200).default(50),
});

const jourIso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date AAAA-MM-JJ');
export const exportQuerySchema = z
  .object({
    chantierId: z.string().max(40).optional(),
    employeurId: z.string().max(40).optional(),
    du: jourIso,
    au: jourIso,
    format: z.enum(['pdf', 'xlsx']).default('pdf'),
  })
  .refine((v) => !!v.chantierId || !!v.employeurId, { message: 'Choisis un chantier ou un employeur' })
  .refine((v) => v.du <= v.au, { message: 'La date de début doit précéder la date de fin', path: ['au'] })
  .refine((v) => Date.parse(v.au) - Date.parse(v.du) <= 366 * 86_400_000, { message: 'Un an maximum', path: ['au'] });

const heure = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure HH:MM');
const contactTexte = (max: number) => optionnel(max);
export const parametresUpdateSchema = z
  .object({
    heureRappelOut: heure,
    pausesObligatoires: z.boolean(),
    rayonParDefautMetres: z.number().int().min(30).max(2000),
    tousChantiersVisibles: z.boolean(),
    biometrie: z.enum(['CHAQUE_POINTAGE', 'UNE_FOIS_PAR_JOUR']),
    contact: z.object({ telephone: contactTexte(40), whatsapp: contactTexte(40), email: z.email().nullish().or(z.literal('')).transform((v) => v || null) }),
    versionMinimale: z.string().regex(/^\d+\.\d+\.\d+$/, 'Version x.y.z'),
    conservationAnnees: z.number().int().min(1).max(30),
  })
  .partial();

export const utilisateurCreateSchema = z.object({
  email: z.email().max(200).transform((v) => v.toLowerCase()),
  nom: optionnel(120),
  role: z.enum(ROLES_ADMIN),
});
export const utilisateurUpdateSchema = z.object({ role: z.enum(ROLES_ADMIN).optional(), actif: z.boolean().optional() });

/**
 * What an alert means and what to do, in French (SPEC §12.5). Keyed by Journal action.
 * Unknown actions fall back to a generic text.
 */
export const ANOMALIES: Record<string, { titre: string; explication: string; conseil: string }> = {
  'pointage.in_ouvert_14h': {
    titre: 'IN sans OUT depuis plus de 14 h',
    explication: 'La personne a pointé IN mais pas OUT. Elle a probablement oublié en partant.',
    conseil: 'Appelle-la pour connaître son heure de départ. La correction se fait dans le portail ONSS (Check in at work), pas ici.',
  },
  'pointage.hors_delai': {
    titre: 'Pointage reçu trop tard pour l’ONSS',
    explication: 'Le téléphone a envoyé le pointage plus de 10 minutes après l’heure réelle (souvent : pas de réseau). L’ONSS le refuserait.',
    conseil: 'Encode la présence à la main dans le portail ONSS si elle est obligatoire, puis marque traité.',
  },
  'pointage.erreur_definitive': {
    titre: 'Pointage non envoyable à l’ONSS',
    explication: 'Le chantier n’a pas de référence Catena valable, ou le pointage est hors de la période du chantier.',
    conseil: 'Complète la fiche du chantier (référence Catena, période). Encode ce pointage à la main dans le portail ONSS.',
  },
  'pointage.limosa_expiree': {
    titre: 'Pointage avec une Limosa expirée',
    explication: 'Le pointage est accepté, mais la déclaration Limosa de ce travailleur étranger n’est plus valable.',
    conseil: 'Demande une nouvelle Limosa au sous-traitant et mets à jour la fiche de l’intervenant.',
  },
  'pointage.refus_repetes': {
    titre: 'Refus de pointage répétés',
    explication: 'Le téléphone a été refusé plusieurs fois en peu de temps (hors de la zone du chantier ou position simulée).',
    conseil: 'Vérifie le centre et le rayon du chantier sur la carte. Si la position était simulée, parles-en à la personne.',
  },
  'onss.envoi_refuse': {
    titre: 'Refusé par l’ONSS',
    explication: 'L’ONSS a refusé l’enregistrement (voir le détail).',
    conseil: 'Corrige la donnée en cause (NISS, BCE, référence Catena), puis encode la présence dans le portail ONSS.',
  },
  'onss.remarques': {
    titre: 'Remarques de l’ONSS',
    explication: 'L’ONSS a accepté l’enregistrement mais signale un problème (validité FAILED ou remarques).',
    conseil: 'Lis les remarques traduites et corrige la donnée en cause.',
  },
  'onss.introuvable': {
    titre: 'Pointage introuvable à l’ONSS',
    explication: 'Le suivi ne retrouve pas l’enregistrement côté ONSS.',
    conseil: 'Vérifie dans le portail ONSS. Si absent, encode-le à la main.',
  },
  'onss.envoi_en_retard': {
    titre: 'Pas encore envoyé à l’ONSS après 9 minutes',
    explication: 'Le serveur n’arrive pas à joindre l’ONSS. Le délai légal est de 10 minutes.',
    conseil: 'Vérifie l’accès ONSS (Paramètres). Encode la présence à la main si le problème dure.',
  },
  'onss.erreur_acces': {
    titre: 'Accès ONSS en erreur',
    explication: 'Le certificat ou le compte ONSS est refusé.',
    conseil: 'Vérifie le certificat et le Client ID dans Paramètres.',
  },
  'synchro.envoi_abandonne': {
    titre: 'Envoi vers OpenBTP abandonné',
    explication: 'OpenBTP n’a pas pu recevoir un événement pendant 24 h.',
    conseil: 'Vérifie qu’OpenBTP fonctionne, puis relance depuis l’écran Synchronisation.',
  },
  'synchro.resync_echec': {
    titre: 'Resynchronisation OpenBTP en échec',
    explication: 'La resynchronisation complète avec OpenBTP n’a pas abouti.',
    conseil: 'Vérifie l’adresse et la clé du connecteur, puis relance.',
  },
};
export const anomalieTexte = (action: string) =>
  ANOMALIES[action] ?? { titre: action, explication: 'Alerte enregistrée par le système.', conseil: 'Regarde le détail, puis marque traité.' };

export const MOT_DE_PASSE_MIN = 12;
export const motDePasseChangerSchema = z.object({
  actuel: z.string().min(1).max(200),
  nouveau: z.string().min(MOT_DE_PASSE_MIN, `${MOT_DE_PASSE_MIN} caractères minimum`).max(200),
});
