import { bg } from './bg.js';
import { en } from './en.js';
import { es } from './es.js';
import { fr, type MessagesMobile } from './fr.js';
import { it } from './it.js';
import { nl } from './nl.js';
import { pl } from './pl.js';
import { pt } from './pt.js';
import { ro } from './ro.js';
import { tr } from './tr.js';

export type { MessagesMobile };
/** App languages (SPEC §10). Machine translations to have reviewed: see i18n/A_RELIRE.md. */
export const LANGUES_MOBILE = ['fr', 'nl', 'en', 'ro', 'pt', 'pl', 'es', 'it', 'bg', 'tr'] as const;
export type LangueMobile = (typeof LANGUES_MOBILE)[number];

export const messagesMobile: Record<LangueMobile, MessagesMobile> = { fr, nl, en, ro, pt, pl, es, it, bg, tr };
