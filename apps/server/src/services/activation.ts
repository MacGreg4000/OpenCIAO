import type { ActivationRequest } from '@pointage/shared';
import { randomActivationCode, randomToken, sha256 } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { journaliser } from '../lib/journal.js';
import { prisma, type Tx } from '../lib/prisma.js';
import { parametresOrganisation } from '../lib/tenant.js';
import { REGLES } from '@pointage/shared';

const CODE_INVALIDE = () =>
  new HttpError(400, 'CODE_INVALIDE', "Ce code n'est pas valable. Demande un nouveau code à ton responsable.");

/** Creates a single-use activation code valid 72 h (used by the back-office, seed and tests). */
export async function creerCodeActivation(db: Tx, intervenantId: string): Promise<{ code: string; expireLe: Date }> {
  const expireLe = new Date(Date.now() + REGLES.dureeCodeActivationMs);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomActivationCode(REGLES.longueurCodeActivation);
    try {
      await db.codeActivation.create({ data: { intervenantId, code, expireLe } });
      return { code, expireLe };
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e;
    }
  }
  throw new Error('Could not generate a unique activation code');
}

export async function activerAppareil(input: ActivationRequest) {
  const now = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const code = await tx.codeActivation.findUnique({
      where: { code: input.code },
      include: { intervenant: { include: { employeur: true } } },
    });
    if (!code || code.utiliseLe || code.expireLe <= now || !code.intervenant.actif) throw CODE_INVALIDE();
    // Single use, race-safe: only one request can flip utiliseLe.
    const { count } = await tx.codeActivation.updateMany({ where: { id: code.id, utiliseLe: null }, data: { utiliseLe: now } });
    if (count !== 1) throw CODE_INVALIDE();

    const jeton = randomToken();
    const appareil = await tx.appareil.create({
      data: {
        intervenantId: code.intervenantId,
        plateforme: input.plateforme,
        modele: input.modele ?? null,
        versionApp: input.versionApp ?? null,
        pushToken: input.pushToken ?? null,
        jetonHash: sha256(jeton),
        dernierContact: now,
      },
    });
    await journaliser(tx, {
      organisationId: code.intervenant.organisationId,
      acteur: `appareil:${appareil.id}`,
      action: 'appareil.active',
      cible: code.intervenantId,
      details: { plateforme: input.plateforme, modele: input.modele ?? null },
    });
    return { jeton, intervenant: code.intervenant };
  });

  const parametres = await parametresOrganisation(result.intervenant.organisationId);
  return {
    jeton: result.jeton,
    intervenant: profilIntervenant(result.intervenant),
    parametres: parametresPublics(parametres),
  };
}

export function profilIntervenant(i: {
  id: string;
  nom: string;
  prenom: string;
  langue: string;
  employeur: { raisonSociale: string };
}) {
  return { id: i.id, nom: i.nom, prenom: i.prenom, langue: i.langue, employeur: i.employeur.raisonSociale };
}

/** Subset of organisation settings the app needs. */
export function parametresPublics(p: Awaited<ReturnType<typeof parametresOrganisation>>) {
  return {
    heureRappelOut: p.heureRappelOut,
    pausesObligatoires: p.pausesObligatoires,
    biometrie: p.biometrie,
    contact: p.contact,
    versionMinimale: p.versionMinimale,
  };
}
