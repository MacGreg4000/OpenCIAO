/**
 * ONSS remark codes (manual v1.4, "Les remarques") translated into plain French with
 * a recommended action. Unknown codes fall back to the official ONSS label
 * (RemarqueOnss, from GET /refData/remarks).
 */
export interface RemarqueTraduite {
  code: string;
  libelleOnss: string | null;
  explication: string;
  action: string;
}

const T: Record<string, { explication: string; action: string }> = {
  CAW_1: {
    explication: "L'ONSS ne connaît pas de lien entre cet ouvrier et son employeur (pas de Dimona ou d'activité d'indépendant).",
    action: "Vérifier la Dimona ou le statut d'indépendant avec l'employeur de l'ouvrier.",
  },
  CAW_2: {
    explication: "Le lien entre l'ouvrier et son employeur n'est plus actif (Dimona clôturée ?).",
    action: "Demander à l'employeur de vérifier ou prolonger la Dimona.",
  },
  CAW_3: {
    explication: "L'entreprise déclarée n'est ni employeur ni indépendant pour l'ONSS.",
    action: "Vérifier le numéro BCE / TVA de l'employeur dans la fiche.",
  },
  CAW_4: {
    explication: "L'entreprise déclarée n'existe pas pour l'ONSS.",
    action: "Corriger le numéro BCE / TVA de l'employeur dans la fiche.",
  },
  CAW_5: {
    explication: "La personne n'a pas de fonction légale (associé, gérant…) dans cette entreprise.",
    action: "Vérifier la qualité de l'intervenant (indépendant, associé) avec le sous-traitant.",
  },
  CAW_6: {
    explication: "Aucune déclaration Limosa n'existe pour cet identifiant.",
    action: "Demander au sous-traitant la déclaration Limosa de l'ouvrier.",
  },
  CAW_7: {
    explication: "Limosa inactive pour cet ouvrier.",
    action: 'Demander au sous-traitant de la renouveler.',
  },
  CAW_8: {
    explication: "Aucune Limosa ne contient ce NISS / numéro BIS.",
    action: "Vérifier le NISS de l'ouvrier et demander la Limosa au sous-traitant.",
  },
  CAW_9: {
    explication: "Aucune Limosa active ne contient ce NISS / numéro BIS.",
    action: 'Demander au sous-traitant une Limosa valable pour la période.',
  },
  CAW_10: {
    explication: "La déclaration Catena n'existe pas pour cette référence.",
    action: 'Vérifier la référence Catena du chantier.',
  },
  CAW_11: {
    explication: "La déclaration Catena existe mais n'est pas active.",
    action: 'Faire activer ou corriger la déclaration Catena.',
  },
  CAW_12: {
    explication: "L'employeur de l'ouvrier n'a pas de contrat dans la déclaration Catena.",
    action: 'Ajouter ce sous-traitant dans la déclaration Catena au plus vite.',
  },
  CAW_14: {
    explication: 'Un enregistrement identique existe déjà (doublon).',
    action: 'Aucune action si le pointage a déjà été envoyé ; sinon vérifier les doublons.',
  },
  CAW_15: {
    explication: "Aucune personne ne correspond à ce NISS.",
    action: "Vérifier le NISS / numéro BIS dans la fiche de l'intervenant.",
  },
  CAW_16: {
    explication: "L'employeur est inactif dans le répertoire des employeurs.",
    action: "Vérifier la situation de l'employeur (BCE).",
  },
  CAW_17: {
    explication: 'Le contrat est inactif dans Catena.',
    action: 'Faire mettre à jour le contrat dans Catena.',
  },
  CIAO_21: {
    explication: "Deux IN d'affilée : un OUT manque.",
    action: "Vérifier avec l'ouvrier ; rappeler de pointer OUT en partant.",
  },
  CIAO_22: {
    explication: "Deux OUT d'affilée : un IN manque.",
    action: "Vérifier avec l'ouvrier ; rappeler de pointer IN en arrivant.",
  },
  CIAO_24: {
    explication: 'OUT sans IN dans les 24 heures précédentes.',
    action: "Vérifier avec l'ouvrier ; rappeler de pointer IN en arrivant.",
  },
  CIAO_25: {
    explication: "Pas de coordonnées GPS reçues par l'ONSS.",
    action: 'Signaler au support technique Pointage.',
  },
  CIAO_32: {
    explication: "Pointage reçu trop tard par l'ONSS (plus de 10 minutes).",
    action: "Vérifier le réseau du téléphone de l'ouvrier ; noter l'incident.",
  },
  CIAO_33: {
    explication: "Aucune Limosa ne contient ce NISS / numéro BIS.",
    action: 'Demander au sous-traitant la déclaration Limosa de l’ouvrier.',
  },
  CIAO_35: {
    explication: "Le service de géolocalisation de l'ONSS était indisponible.",
    action: "Aucune action : l'ONSS recalculera.",
  },
  CIAO_36: {
    explication: "L'ONSS juge les coordonnées GPS incorrectes.",
    action: 'Vérifier la position du chantier et la précision GPS des téléphones.',
  },
  CIAO_37: {
    explication: "L'adresse n'a pas pu être vérifiée (informations manquantes).",
    action: "Vérifier l'adresse du chantier dans Catena.",
  },
  CIAO_38: {
    explication: "L'ONSS n'a pas pu déterminer l'adresse.",
    action: "Vérifier l'adresse du chantier dans Catena.",
  },
};

/** "ciao_26" -> "CIAO_26" */
export const normaliserCodeRemarque = (code: string) => code.trim().toUpperCase();

export function traduireRemarque(code: string, libelleOnssFr: string | null = null): RemarqueTraduite {
  const c = normaliserCodeRemarque(code);
  const t = T[c];
  return {
    code: c,
    libelleOnss: libelleOnssFr,
    explication: t?.explication ?? libelleOnssFr ?? `Remarque ONSS ${c}`,
    action: t?.action ?? "Consulter le détail de la remarque et contacter l'ONSS si nécessaire.",
  };
}

export const CODES_REMARQUES_CONNUS = Object.keys(T);
