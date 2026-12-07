export const QUALITES: Record<string, string> = {
  SALARIE: 'Salarié',
  INDEPENDANT: 'Indépendant',
  INTERIMAIRE: 'Intérimaire',
  STAGIAIRE: 'Stagiaire',
  ETUDIANT: 'Étudiant',
};

export const TYPES_EMPLOYEUR: Record<string, string> = {
  INTERNE: 'Interne',
  SOUS_TRAITANT_BE: 'Sous-traitant belge',
  SOUS_TRAITANT_ETRANGER: 'Sous-traitant étranger',
};

export const STATUTS_CHANTIER: Record<string, string> = { PREPARATION: 'En préparation', EN_COURS: 'En cours', TERMINE: 'Terminé' };

export const LANGUES: Record<string, string> = {
  fr: 'Français',
  nl: 'Néerlandais',
  en: 'Anglais',
  ro: 'Roumain',
  pt: 'Portugais',
  pl: 'Polonais',
  es: 'Espagnol',
  it: 'Italien',
  bg: 'Bulgare',
  tr: 'Turc',
};

export const STATUTS_POINTAGE: Record<string, { libelle: string; ton: 'ok' | 'attente' | 'probleme' | 'neutre' }> = {
  A_ENVOYER: { libelle: 'À envoyer', ton: 'attente' },
  ENVOYE: { libelle: 'Envoyé ONSS', ton: 'ok' },
  ERREUR_DEFINITIVE: { libelle: 'Erreur', ton: 'probleme' },
  HORS_DELAI: { libelle: 'Hors délai', ton: 'probleme' },
  NON_TRANSMIS: { libelle: 'Non transmis', ton: 'neutre' },
};

export const ORIGINES_AUTORISATION: Record<string, string> = {
  MANUELLE: 'Manuelle',
  PLANNING_OPENBTP: 'Planning OpenBTP',
  COMMANDE_OPENBTP: 'Commande OpenBTP',
};

export const MANQUES: Record<string, string> = {
  REFERENCE_CATENA: 'Référence Catena manquante : rien ne sera envoyé à l’ONSS.',
  ZONE: 'Zone du chantier non placée sur la carte : personne ne peut pointer.',
};
