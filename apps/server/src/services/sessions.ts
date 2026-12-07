import type { Response, Request } from 'express';
import { config } from '../lib/config.js';
import { randomToken, sha256 } from '../lib/crypto.js';
import { prisma } from '../lib/prisma.js';

export const SESSION_COOKIE = 'pointage_session';
/** Full session lifetime (absolute). */
export const SESSION_TTL_MS = 8 * 60 * 60_000;
/** Partial session (password OK, TOTP pending). */
export const PARTIAL_SESSION_TTL_MS = 10 * 60_000;

export async function createSession(req: Request, utilisateurId: string, totpValide: boolean) {
  const token = randomToken();
  const session = await prisma.session.create({
    data: {
      utilisateurId,
      jetonHash: sha256(token),
      totpValide,
      expireLe: new Date(Date.now() + (totpValide ? SESSION_TTL_MS : PARTIAL_SESSION_TTL_MS)),
      ip: req.ip ?? null,
      userAgent: req.get('user-agent')?.slice(0, 500) ?? null,
    },
  });
  return { token, session };
}

export async function findSession(token: string | undefined) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { jetonHash: sha256(token) },
    include: { utilisateur: true },
  });
  if (!session) return null;
  if (session.expireLe <= new Date() || !session.utilisateur.actif) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }
  return session;
}

export async function deleteSession(id: string) {
  await prisma.session.deleteMany({ where: { id } });
}

export function setSessionCookie(res: Response, token: string, ttlMs: number) {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: config.COOKIE_SECURE,
    sameSite: 'strict',
    path: '/api/admin',
    maxAge: ttlMs,
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: config.COOKIE_SECURE, sameSite: 'strict', path: '/api/admin' });
}
