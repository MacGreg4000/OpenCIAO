// Builds every app icon image from the chosen design (F1: helmet with an IN badge).
// Run: node docs/icone/generer-icone.mjs  (needs Google Chrome; writes into apps/mobile/assets)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = dirname(fileURLToPath(import.meta.url));
const assets = resolve(ici, '../../apps/mobile/assets');
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MARINE = '#05122B';

const defs = `
  <radialGradient id="fond" cx=".3" cy=".2" r="1"><stop offset="0" stop-color="#1B3F8F"/><stop offset=".6" stop-color="#0A1F4D"/><stop offset="1" stop-color="${MARINE}"/></radialGradient>
  <radialGradient id="gloss" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <linearGradient id="casque" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#21C4F3"/><stop offset="1" stop-color="#1F6BFF"/></linearGradient>
  <filter id="ombre" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#020B22" flood-opacity=".35"/></filter>`;
const fond = `<rect width="1024" height="1024" fill="url(#fond)"/><ellipse cx="380" cy="170" rx="560" ry="300" fill="url(#gloss)"/>`;
const casque = (c) => `<path d="M236 630C236 420 362 296 512 296S788 420 788 630Z" fill="${c}"/><rect x="180" y="604" width="664" height="92" rx="46" fill="${c}"/>`;
const fleche = (c) => `<g fill="none" stroke="${c}" stroke-width="34" stroke-linecap="round" stroke-linejoin="round"><path d="M736 660h34a26 26 0 0 1 26 26v88a26 26 0 0 1-26 26h-34"/><path d="M642 730h108M708 688l42 42-42 42"/></g>`;
const motif = `<g filter="url(#ombre)">${casque('url(#casque)')}<rect x="474" y="270" width="76" height="230" rx="38" fill="#fff" opacity=".35"/></g>
  <g filter="url(#ombre)"><circle cx="724" cy="730" r="150" fill="#10B981" stroke="${MARINE}" stroke-width="26"/>${fleche('#fff')}</g>`;
// Android adaptive icons crop to the central 66 %: shrink the drawing to stay inside.
const reduit = (contenu) => `<g transform="translate(150 117) scale(.68)">${contenu}</g>`;
const monochrome = `<mask id="m"><rect width="1024" height="1024" fill="#fff"/><circle cx="724" cy="730" r="163" fill="#000"/></mask>
  <mask id="f"><rect width="1024" height="1024" fill="#fff"/>${fleche('#000')}</mask>
  <g mask="url(#m)">${casque('#fff')}</g><circle cx="724" cy="730" r="150" fill="#fff" mask="url(#f)"/>`;
const svg = (corps) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs>${defs}</defs>${corps}</svg>`;

const images = [
  { nom: 'icon.png', taille: 1024, corps: fond + motif, opaque: true },
  { nom: 'android-icon-background.png', taille: 512, corps: fond, opaque: true },
  { nom: 'android-icon-foreground.png', taille: 512, corps: reduit(motif) },
  { nom: 'android-icon-monochrome.png', taille: 432, corps: reduit(monochrome) },
  { nom: 'splash-icon.png', taille: 1024, corps: reduit(motif) },
  { nom: 'favicon.png', taille: 48, corps: fond + motif, opaque: true },
];

const tmp = mkdtempSync(join(tmpdir(), 'icone-'));
try {
  writeFileSync(join(ici, 'icone.svg'), svg(fond + motif));
  for (const { nom, taille, corps, opaque } of images) {
    const page = join(tmp, `${nom}.html`);
    writeFileSync(page, `<!doctype html><style>html,body{margin:0;background:${opaque ? MARINE : 'transparent'}}svg{display:block;width:${taille}px;height:${taille}px}</style>${svg(corps)}`);
    const sortie = join(assets, nom);
    execFileSync(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${taille},${taille}`, '--default-background-color=00000000', `--screenshot=${sortie}`, `file://${page}`], { stdio: 'ignore' });
    if (opaque) execFileSync('sips', ['-s', 'format', 'jpeg', sortie, '--out', `${sortie}.jpg`], { stdio: 'ignore' }), execFileSync('sips', ['-s', 'format', 'png', `${sortie}.jpg`, '--out', sortie], { stdio: 'ignore' }), rmSync(`${sortie}.jpg`);
    console.log(nom, taille);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
