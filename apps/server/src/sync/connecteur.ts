import type { Connecteur } from '@prisma/client';
import { config } from '../lib/config.js';
import { decrypt, encrypt } from '../lib/crypto.js';
import { prisma, type Tx } from '../lib/prisma.js';

export const TYPE_OPENBTP = 'openbtp';

export interface ConnecteurOuvert {
  connecteur: Connecteur;
  cleApi: string;
  secretWebhook: string;
}

export const chiffrerSecret = (s: string) => encrypt(s, config.CONNECTEUR_ENCRYPTION_KEY);
export const dechiffrerSecret = (s: string) => decrypt(s, config.CONNECTEUR_ENCRYPTION_KEY);

export function ouvrir(connecteur: Connecteur): ConnecteurOuvert {
  return { connecteur, cleApi: dechiffrerSecret(connecteur.cleApiChiffree), secretWebhook: dechiffrerSecret(connecteur.secretWebhookChiffre) };
}

export async function connecteurActif(db: Tx, organisationId: string): Promise<Connecteur | null> {
  return db.connecteur.findFirst({ where: { organisationId, type: TYPE_OPENBTP, actif: true } });
}

export async function configurerConnecteur(
  organisationId: string,
  input: { urlBase: string; cleApi?: string; secretWebhook?: string; actif?: boolean },
) {
  const existing = await prisma.connecteur.findUnique({ where: { organisationId_type: { organisationId, type: TYPE_OPENBTP } } });
  const urlBase = input.urlBase.replace(/\/+$/, '');
  if (existing) {
    return prisma.connecteur.update({
      where: { id: existing.id },
      data: {
        urlBase,
        ...(input.cleApi ? { cleApiChiffree: chiffrerSecret(input.cleApi) } : {}),
        ...(input.secretWebhook ? { secretWebhookChiffre: chiffrerSecret(input.secretWebhook) } : {}),
        ...(input.actif !== undefined ? { actif: input.actif } : {}),
      },
    });
  }
  if (!input.cleApi || !input.secretWebhook) throw new Error('cleApi and secretWebhook are required for a new connector');
  return prisma.connecteur.create({
    data: {
      organisationId,
      type: TYPE_OPENBTP,
      urlBase,
      cleApiChiffree: chiffrerSecret(input.cleApi),
      secretWebhookChiffre: chiffrerSecret(input.secretWebhook),
      actif: input.actif ?? true,
      curseurs: {},
    },
  });
}
