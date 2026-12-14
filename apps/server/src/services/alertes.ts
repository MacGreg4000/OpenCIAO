import { REGLES } from '@pointage/shared';
import { journaliser } from '../lib/journal.js';
import { prisma } from '../lib/prisma.js';

export const ACTION_IN_OUVERT = 'pointage.in_ouvert_14h';

/**
 * SPEC §8.4: an IN still open after 14 h (forgotten OUT) raises one admin alert in the Journal.
 * Past 24 h the IN no longer counts (sequence window), so only that slice is looked at.
 * The clock event itself is never touched.
 */
export async function alerterInOuverts(now = new Date()): Promise<number> {
  const candidats = await prisma.pointage.findMany({
    where: {
      type: 'IN',
      horodatage: { lte: new Date(now.getTime() - REGLES.alerteInOuvertMs), gt: new Date(now.getTime() - REGLES.fenetreSequenceMs) },
      organisation: { actif: true },
    },
    include: { intervenant: { select: { nom: true, prenom: true } }, chantier: { select: { nom: true } } },
  });
  let alertes = 0;
  for (const p of candidats) {
    const suite = await prisma.pointage.count({ where: { organisationId: p.organisationId, intervenantId: p.intervenantId, horodatage: { gt: p.horodatage } } });
    if (suite > 0) continue;
    const deja = await prisma.journal.count({ where: { organisationId: p.organisationId, action: ACTION_IN_OUVERT, cible: p.id } });
    if (deja > 0) continue;
    await journaliser(prisma, {
      organisationId: p.organisationId,
      acteur: 'systeme',
      action: ACTION_IN_OUVERT,
      cible: p.id,
      alerte: true,
      details: {
        intervenantId: p.intervenantId,
        intervenant: `${p.intervenant.prenom} ${p.intervenant.nom}`.trim(),
        chantier: p.chantier.nom,
        depuis: p.horodatage.toISOString(),
      },
    });
    alertes++;
  }
  return alertes;
}
