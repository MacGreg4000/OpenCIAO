import { REGLES } from '@pointage/shared';
import type { Chantier, Employeur, Intervenant, Organisation, Pointage } from '@prisma/client';
import { decryptNiss } from '../lib/crypto.js';
import type { OnssEmployer, OnssPresenceRegistrationInput } from './types.js';

export type PointageAEnvoyer = Pointage & {
  chantier: Chantier;
  intervenant: Intervenant & { employeur: Employeur };
};

export class MappingError extends Error {
  constructor(public readonly motif: string, message: string) {
    super(message);
  }
}

/** ISO 8601 UTC without milliseconds, as in the manual: YYYY-MM-DDTHH:MM:SSZ. */
export const onssDate = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** "BE 0537.822.042" / "537822042" -> "0537822042". */
export function normaliserBce(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 9) digits = '0' + digits;
  return digits;
}

/** The employer of the worker (ONSS: exactly one of enterpriseNumber / foreignVatNumber). */
export function employerFor(employeur: Employeur, organisation: Organisation): OnssEmployer {
  if (employeur.type === 'SOUS_TRAITANT_ETRANGER') {
    const vat = employeur.numeroTvaEtranger?.replace(/\s+/g, ' ').trim();
    if (!vat) throw new MappingError('TVA_ETRANGERE_MANQUANTE', `Numéro de TVA étranger manquant pour ${employeur.raisonSociale}`);
    return { foreignVatNumber: vat.slice(0, 255) };
  }
  const bce = normaliserBce(employeur.numeroBce ?? (employeur.type === 'INTERNE' ? organisation.numeroBce : ''));
  if (!REGLES.regexNumeroBce.test(bce)) {
    throw new MappingError('BCE_INVALIDE', `Numéro BCE manquant ou invalide pour ${employeur.raisonSociale}`);
  }
  return { enterpriseNumber: bce };
}

export function toPresenceRegistration(p: PointageAEnvoyer, organisation: Organisation): OnssPresenceRegistrationInput {
  const catena = p.chantier.referenceCatena?.replace(/[\s-]/g, '').toUpperCase() ?? '';
  if (!REGLES.regexReferenceCatena.test(catena)) {
    throw new MappingError('REFERENCE_CATENA_INVALIDE', 'Référence Catena manquante ou invalide');
  }
  if (!p.intervenant.nissChiffre) throw new MappingError('NISS_MANQUANT', "NISS / numéro BIS manquant dans la fiche de l'intervenant");
  const ssin = decryptNiss(p.intervenant.nissChiffre);
  if (!/^\d{11}$/.test(ssin)) throw new MappingError('NISS_INVALIDE', 'NISS invalide');
  return {
    registrationDate: onssDate(p.horodatage),
    ssin,
    type: p.type === 'IN' ? 'in' : 'out',
    employer: employerFor(p.intervenant.employeur, organisation),
    // Always the phone's GPS position at clock time (SPEC §4).
    placeOfWork: {
      coordinates: { latitude: Math.round(p.latitude * 1e6) / 1e6, longitude: Math.round(p.longitude * 1e6) / 1e6 },
    },
    contractualRelationshipReference: catena,
    // Links the ONSS record back to our Pointage.
    customReference: p.id,
  };
}
