export const TYPES_POINTAGE = ['IN', 'OUT'] as const;
export type TypePointage = (typeof TYPES_POINTAGE)[number];

export const STATUTS_POINTAGE = [
  'A_ENVOYER',
  'ENVOYE',
  'ERREUR_DEFINITIVE',
  'HORS_DELAI',
  'NON_TRANSMIS',
] as const;
export type StatutPointage = (typeof STATUTS_POINTAGE)[number];

export const SOURCES_POINTAGE = ['NOTIFICATION', 'MANUEL', 'RAPPEL'] as const;
export type SourcePointage = (typeof SOURCES_POINTAGE)[number];

export const VALIDITES_ONSS = ['PENDING', 'VALIDATED', 'FAILED'] as const;
export type ValiditeOnss = (typeof VALIDITES_ONSS)[number];

export const ROLES_ADMIN = ['SUPER_ADMIN', 'ADMIN', 'PRESENCES', 'LECTURE'] as const;
export type RoleAdmin = (typeof ROLES_ADMIN)[number];
/** Roles for which TOTP 2FA is mandatory. */
export const ROLES_2FA_OBLIGATOIRE: readonly RoleAdmin[] = ['SUPER_ADMIN', 'ADMIN'];

export const TYPES_EMPLOYEUR = ['INTERNE', 'SOUS_TRAITANT_BE', 'SOUS_TRAITANT_ETRANGER'] as const;
export type TypeEmployeur = (typeof TYPES_EMPLOYEUR)[number];

export const QUALITES_INTERVENANT = ['SALARIE', 'INDEPENDANT', 'INTERIMAIRE', 'STAGIAIRE', 'ETUDIANT'] as const;
export type QualiteIntervenant = (typeof QUALITES_INTERVENANT)[number];

export const STATUTS_CHANTIER = ['PREPARATION', 'EN_COURS', 'TERMINE'] as const;
export type StatutChantier = (typeof STATUTS_CHANTIER)[number];

export const ORIGINES_AUTORISATION = ['MANUELLE', 'PLANNING_OPENBTP', 'COMMANDE_OPENBTP'] as const;
export type OrigineAutorisation = (typeof ORIGINES_AUTORISATION)[number];

export const PLATEFORMES = ['ios', 'android'] as const;
export type Plateforme = (typeof PLATEFORMES)[number];

export const ENVIRONNEMENTS_ONSS = ['SIMULATION', 'PRODUCTION'] as const;
export type EnvironnementOnss = (typeof ENVIRONNEMENTS_ONSS)[number];

/** Business rules (SPEC §4, §8.3, §9.1). */
export const REGLES = {
  /** Extra tolerance added to radius + GPS accuracy, in metres. */
  margeZoneMetres: 50,
  /** ONSS refuses registrations older than this (CIAO_32). */
  delaiMaxOnssMs: 10 * 60 * 1000,
  /** Phone/server clock gap above which the server time is used. */
  ecartHorlogeMaxMs: 2 * 60 * 1000,
  /** Window for "OUT without IN" check. */
  fenetreSequenceMs: 24 * 60 * 60 * 1000,
  /** An IN still open after this raises an alert for the admins (SPEC §8.4). */
  alerteInOuvertMs: 14 * 60 * 60 * 1000,
  /** Activation codes validity. */
  dureeCodeActivationMs: 72 * 60 * 60 * 1000,
  longueurCodeActivation: 8,
  longueurReferenceCatena: 13,
  /** ONSS pattern: 13 chars, digits or letters except I and O. */
  regexReferenceCatena: /^[A-HJ-NP-Z0-9]{13}$/,
  /** BCE number as expected by ONSS: 10 digits starting with 0 or 1. */
  regexNumeroBce: /^[01]\d{9}$/,
  /** Max registrations per registerInBulk call. */
  maxEnvoiOnss: 200,
  rayonParDefautMetres: 150,
} as const;

/** Default organisation parameters (Organisation.parametres). */
export const PARAMETRES_PAR_DEFAUT = {
  heureRappelOut: '17:30',
  pausesObligatoires: false,
  rayonParDefautMetres: 150,
  tousChantiersVisibles: true,
  biometrie: 'CHAQUE_POINTAGE' as 'CHAQUE_POINTAGE' | 'UNE_FOIS_PAR_JOUR',
  contact: { telephone: null as string | null, whatsapp: null as string | null, email: null as string | null },
  versionMinimale: '0.0.0',
  conservationAnnees: 7,
};
export type ParametresOrganisation = typeof PARAMETRES_PAR_DEFAUT;
