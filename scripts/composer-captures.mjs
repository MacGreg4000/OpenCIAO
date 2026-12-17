/**
 * Store screenshots: puts each raw simulator capture (docs/stores/brut/NN-nom.png) in a framed
 * visual with a caption, rendered by headless Chrome at the exact sizes the stores require.
 *   node scripts/composer-captures.mjs
 * Output: docs/stores/ios/ (1320×2868, iPhone 6.9") and docs/stores/android/ (1080×1920).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const RACINE = new URL('..', import.meta.url).pathname;
const BRUT = join(RACINE, 'docs/stores/brut');
const TMP = join(RACINE, 'docs/stores/.tmp');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** Caption per capture (file name without number). */
const LEGENDES = {
  pointer: ['Pointer en un geste', 'IN en arrivant, OUT en partant'],
  langues: ['Dans ta langue', '10 langues au choix'],
  historique: ['Ton historique', 'Chaque pointage suivi jusqu’à l’ONSS'],
  chantiers: ['Tes chantiers', 'Adresse et itinéraire'],
  rappels: ['Un rappel au bon moment', 'Ta position reste sur ton téléphone'],
};

const FORMATS = {
  ios: { l: 1320, h: 2868, titre: 104, sous: 54, haut: 250, ecran: 0.8 },
  android: { l: 1080, h: 1920, titre: 72, sous: 38, haut: 140, ecran: 0.62 },
};

function page(img, [titre, sous], f) {
  const largeur = Math.round(f.l * f.ecran);
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:${f.l}px;height:${f.h}px;overflow:hidden}
  body{background:radial-gradient(120% 80% at 50% 0%,#2F8BFF 0%,#1F6BFF 35%,#05122B 100%);
    font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display",Inter,sans-serif;color:#fff;text-align:center}
  h1{margin:${f.haut}px 60px 0;font-size:${f.titre}px;line-height:1.08;font-weight:800;letter-spacing:-.02em}
  p{margin:${Math.round(f.sous * 0.5)}px 60px 0;font-size:${f.sous}px;opacity:.85;font-weight:500}
  .tel{position:absolute;left:50%;transform:translateX(-50%);top:${f.haut + f.titre * 1.2 + f.sous * 2.4}px;
    width:${largeur}px;border-radius:${Math.round(largeur * 0.13)}px;padding:${Math.round(largeur * 0.025)}px;
    background:#0b1220;box-shadow:0 40px 120px rgba(0,0,0,.45),inset 0 0 0 3px rgba(255,255,255,.18)}
  .tel img{display:block;width:100%;border-radius:${Math.round(largeur * 0.11)}px}
  </style></head><body><h1>${titre}</h1><p>${sous}</p><div class="tel"><img src="file://${img}"></div></body></html>`;
}

mkdirSync(TMP, { recursive: true });
const fichiers = readdirSync(BRUT).filter((f) => /^\d\d-[a-z]+\.png$/.test(f)).sort();
for (const [nomFormat, f] of Object.entries(FORMATS)) {
  const sortie = join(RACINE, 'docs/stores', nomFormat);
  mkdirSync(sortie, { recursive: true });
  for (const fichier of fichiers) {
    const cle = fichier.slice(3, -4);
    if (!LEGENDES[cle]) throw new Error(`Pas de légende pour ${fichier}`);
    const html = join(TMP, `${nomFormat}-${cle}.html`);
    writeFileSync(html, page(join(BRUT, fichier), LEGENDES[cle], f));
    execFileSync(CHROME, [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--allow-file-access-from-files',
      `--window-size=${f.l},${f.h}`, `--screenshot=${join(sortie, fichier)}`, `file://${html}`,
    ], { stdio: 'ignore' });
    const png = readFileSync(join(sortie, fichier));
    const [l, h] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    if (l !== f.l || h !== f.h) throw new Error(`${nomFormat}/${fichier} : ${l}×${h} au lieu de ${f.l}×${f.h}`);
    console.log(`${nomFormat}/${fichier}  ${l}×${h}`);
  }
}
execFileSync('rm', ['-rf', TMP]);
