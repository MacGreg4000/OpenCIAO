import { z } from 'zod';
import { PLATEFORMES, SOURCES_POINTAGE, TYPES_POINTAGE } from './constants.js';

// ---------- Mobile API (SPEC §9.1) ----------

export const activationRequestSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8}$/, 'Code à 8 caractères'),
  plateforme: z.enum(PLATEFORMES),
  modele: z.string().max(100).optional(),
  versionApp: z.string().max(20).optional(),
  pushToken: z.string().max(300).optional(),
});
export type ActivationRequest = z.infer<typeof activationRequestSchema>;

export const pointageRequestSchema = z.object({
  idLocal: z.string().min(8).max(64).regex(/^[A-Za-z0-9_-]+$/),
  chantierId: z.string().min(1).max(40),
  type: z.enum(TYPES_POINTAGE),
  /** Real time of the clock event (phone clock). */
  horodatage: z.iso.datetime({ offset: true }),
  /** Phone clock at send time: lets the server detect and correct a wrong phone clock (SPEC §8.6). */
  envoyeLe: z.iso.datetime({ offset: true }).optional(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  precision: z.number().min(0).max(10_000),
  source: z.enum(SOURCES_POINTAGE),
  positionSimulee: z.boolean().default(false),
});
export type PointageRequest = z.infer<typeof pointageRequestSchema>;

export const historiqueQuerySchema = z.object({
  depuis: z.iso.datetime({ offset: true }).optional(),
});

export const pushTokenRequestSchema = z.object({
  pushToken: z.string().min(1).max(300),
});

// ---------- Admin auth ----------

export const loginRequestSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(200)),
  motDePasse: z.string().min(1).max(200),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const totpVerifyRequestSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Code à 6 chiffres'),
});

// ---------- Admin: ONSS environment ----------

export const onssEnvironnementRequestSchema = z.discriminatedUnion('environnement', [
  z.object({ environnement: z.literal('SIMULATION') }),
  z.object({
    environnement: z.literal('PRODUCTION'),
    /** Must be typed by the admin: "PRODUCTION". */
    confirmation: z.literal('PRODUCTION'),
  }),
]);
