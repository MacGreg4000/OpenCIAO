/** Values of sourceExterne: one per OpenBTP entity type (ids of different types may collide). */
export const SOURCES = {
  sousTraitant: 'openbtp:sous-traitant',
  ouvrierInterne: 'openbtp:ouvrier-interne',
  ouvrier: 'openbtp:ouvrier',
  chantier: 'openbtp:chantier',
  affectation: 'openbtp:affectation',
  commande: 'openbtp:commande',
} as const;
