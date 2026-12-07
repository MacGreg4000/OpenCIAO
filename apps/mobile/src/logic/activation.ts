/** Activation QR / link: `https://server/activer/CODE` (the server address comes with it, SPEC §15). */
export interface CibleActivation {
  serveur: string | null;
  code: string;
}

const CODE = /^[A-Z0-9]{8}$/;

export function normaliserCode(saisie: string): string {
  return saisie.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function lireActivation(texte: string): CibleActivation | null {
  const t = texte.trim();
  const m = /^(https?:\/\/[^/\s]+)(?:\/[^\s]*)?\/activer\/([A-Za-z0-9-]+)\/?(?:[?#].*)?$/.exec(t);
  if (m) {
    const code = normaliserCode(m[2]!);
    return CODE.test(code) ? { serveur: m[1]!, code } : null;
  }
  const code = normaliserCode(t);
  return CODE.test(code) ? { serveur: null, code } : null;
}

/** Site QR: `https://server/chantier/ID`. */
export function lireQrChantier(texte: string): string | null {
  const m = /\/chantier\/([A-Za-z0-9_-]{8,40})\/?$/.exec(texte.trim());
  return m ? m[1]! : null;
}
