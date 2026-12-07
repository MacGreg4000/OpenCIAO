import { fr, type Messages } from './fr.js';

export type { Messages };
export const LANGUES_ADMIN = ['fr', 'nl'] as const;
export type LangueAdmin = (typeof LANGUES_ADMIN)[number];

/** nl: structure ready, falls back to fr until translated. */
export const messages: Record<LangueAdmin, Messages> = { fr, nl: fr };
export * from './mobile/index.js';
