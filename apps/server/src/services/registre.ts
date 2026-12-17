import { createRequire } from 'node:module';
import path from 'node:path';
import { masquerNiss } from '@pointage/shared';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { decryptNiss } from '../lib/crypto.js';
import { HttpError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { debutJourBruxelles } from '../routes/admin/presences.js';

/** One stay on a site: an IN and the OUT that closed it (null = never clocked out). */
export interface LignePresence {
  jour: string; // AAAA-MM-JJ, Brussels
  intervenant: string;
  nissMasque: string;
  employeur: string;
  chantier: string;
  entree: Date;
  sortie: Date | null;
  minutes: number | null;
  onss: string; // IN status, then OUT status
}

export interface Registre {
  organisation: { nom: string; numeroBce: string };
  titre: string;
  details: string[];
  du: string;
  au: string;
  lignes: LignePresence[];
  totalMinutes: number;
}

const FUSEAU = 'Europe/Brussels';
const jourBxl = (d: Date) => new Intl.DateTimeFormat('fr-CA', { timeZone: FUSEAU }).format(d);
export const heureBxl = (d: Date) => new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, hour: '2-digit', minute: '2-digit' }).format(d);
/** OUT time, with "+1 j" when it falls on the next day. */
const sortieTexte = (l: LignePresence) => (l.sortie ? heureBxl(l.sortie) + (jourBxl(l.sortie) !== l.jour ? ' (+1 j)' : '') : 'pas de OUT');
const dateLisible = (jour: string) => jour.split('-').reverse().join('/');
export const duree = (minutes: number | null) => (minutes === null ? '—' : `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`);

const STATUTS: Record<string, string> = {
  A_ENVOYER: 'à envoyer',
  ENVOYE: 'envoyé',
  ERREUR_DEFINITIVE: 'erreur',
  HORS_DELAI: 'hors délai',
  NON_TRANSMIS: 'non transmis',
};
const statutOnss = (p: { statut: string; onssValidite: string | null }) =>
  p.onssValidite === 'FAILED' ? 'refusé' : p.onssValidite === 'VALIDATED' ? 'validé' : (STATUTS[p.statut] ?? p.statut);

/**
 * Presence register for a site or an employer over whole Brussels days (SPEC §12.6).
 * A stay belongs to the day of its IN; an OUT up to 24 h later closes it.
 */
export async function construireRegistre(
  organisationId: string,
  q: { chantierId?: string; employeurId?: string; du: string; au: string },
): Promise<Registre> {
  const debut = debutJourBruxelles(new Date(`${q.du}T12:00:00Z`));
  const fin = new Date(debutJourBruxelles(new Date(`${q.au}T12:00:00Z`)).getTime() + 86_400_000);
  const org = await prisma.organisation.findUniqueOrThrow({ where: { id: organisationId }, select: { nom: true, numeroBce: true } });

  let titre: string;
  const details: string[] = [];
  if (q.chantierId) {
    const c = await prisma.chantier.findFirst({ where: { id: q.chantierId, organisationId } });
    if (!c) throw new HttpError(404, 'INTROUVABLE', 'Chantier introuvable.');
    titre = c.nom;
    if (c.adresse) details.push(c.adresse);
    details.push(`Référence Catena : ${c.referenceCatena ?? 'non renseignée'}`);
  } else {
    const e = await prisma.employeur.findFirst({ where: { id: q.employeurId, organisationId } });
    if (!e) throw new HttpError(404, 'INTROUVABLE', 'Employeur introuvable.');
    titre = e.raisonSociale;
    if (e.numeroBce) details.push(`BCE ${e.numeroBce}`);
    else if (e.numeroTvaEtranger) details.push(`TVA ${e.numeroTvaEtranger}${e.pays ? ` (${e.pays})` : ''}`);
  }

  const pointages = await prisma.pointage.findMany({
    where: {
      organisationId,
      horodatage: { gte: debut, lt: new Date(fin.getTime() + 86_400_000) },
      ...(q.chantierId ? { chantierId: q.chantierId } : { intervenant: { employeurId: q.employeurId } }),
    },
    orderBy: [{ intervenantId: 'asc' }, { horodatage: 'asc' }],
    include: {
      intervenant: { select: { nom: true, prenom: true, nissChiffre: true, employeur: { select: { raisonSociale: true } } } },
      chantier: { select: { nom: true } },
    },
  });

  const lignes: LignePresence[] = [];
  const nissCache = new Map<string, string>();
  const niss = (id: string, chiffre: string | null) => {
    if (!chiffre) return '—';
    if (!nissCache.has(id)) nissCache.set(id, masquerNiss(decryptNiss(chiffre)));
    return nissCache.get(id)!;
  };
  for (let i = 0; i < pointages.length; i++) {
    const p = pointages[i]!;
    if (p.type !== 'IN' || p.horodatage < debut || p.horodatage >= fin) continue;
    const suivant = pointages[i + 1];
    const out =
      suivant && suivant.intervenantId === p.intervenantId && suivant.type === 'OUT' && suivant.chantierId === p.chantierId &&
      suivant.horodatage.getTime() - p.horodatage.getTime() <= 86_400_000
        ? suivant
        : null;
    lignes.push({
      jour: jourBxl(p.horodatage),
      intervenant: `${p.intervenant.nom.toUpperCase()} ${p.intervenant.prenom ?? ''}`.trim(),
      nissMasque: niss(p.intervenantId, p.intervenant.nissChiffre),
      employeur: p.intervenant.employeur.raisonSociale,
      chantier: p.chantier.nom,
      entree: p.horodatage,
      sortie: out?.horodatage ?? null,
      minutes: out ? Math.round((out.horodatage.getTime() - p.horodatage.getTime()) / 60_000) : null,
      onss: out ? `${statutOnss(p)} / ${statutOnss(out)}` : statutOnss(p),
    });
  }
  lignes.sort((a, b) => a.entree.getTime() - b.entree.getTime() || a.intervenant.localeCompare(b.intervenant));
  return { organisation: org, titre, details, du: q.du, au: q.au, lignes, totalMinutes: lignes.reduce((n, l) => n + (l.minutes ?? 0), 0) };
}

// ---------- Excel ----------

export async function registreXlsx(r: Registre, parChantier: boolean): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Pointage chantier';
  const ws = wb.addWorksheet('Présences', { views: [{ state: 'frozen', ySplit: 5 }] });
  ws.addRow([`Registre des présences — ${r.titre}`]).font = { bold: true, size: 14 };
  ws.addRow([`${r.organisation.nom} · BCE ${r.organisation.numeroBce}${r.details.length ? ' · ' + r.details.join(' · ') : ''}`]);
  ws.addRow([`Du ${dateLisible(r.du)} au ${dateLisible(r.au)} · ${r.lignes.length} présence(s) · total ${duree(r.totalMinutes)}`]);
  ws.addRow([]);
  const entetes = ['Date', 'Nom', 'NISS', 'Employeur', ...(parChantier ? [] : ['Chantier']), 'Entrée', 'Sortie', 'Durée (h)', 'ONSS'];
  const h = ws.addRow(entetes);
  h.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  h.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F6BFF' } }));
  for (const l of r.lignes) {
    ws.addRow([
      dateLisible(l.jour),
      l.intervenant,
      l.nissMasque,
      l.employeur,
      ...(parChantier ? [] : [l.chantier]),
      heureBxl(l.entree),
      sortieTexte(l),
      l.minutes === null ? null : Math.round((l.minutes / 60) * 100) / 100,
      l.onss,
    ]);
  }
  [12, 28, 16, 28, ...(parChantier ? [] : [28]), 9, 11, 10, 22].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- PDF ----------

const require = createRequire(import.meta.url);
const POLICES = path.join(path.dirname(require.resolve('dejavu-fonts-ttf/package.json')), 'ttf');

export function registrePdf(r: Registre, parChantier: boolean): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true, info: { Title: `Registre des présences — ${r.titre}` } });
  doc.registerFont('normal', path.join(POLICES, 'DejaVuSans.ttf'));
  doc.registerFont('gras', path.join(POLICES, 'DejaVuSans-Bold.ttf'));
  const morceaux: Buffer[] = [];
  doc.on('data', (b: Buffer) => morceaux.push(b));
  const fini = new Promise<Buffer>((ok) => doc.on('end', () => ok(Buffer.concat(morceaux))));

  const largeur = doc.page.width - 72;
  const colonnes = [
    { titre: 'Date', l: 62 },
    { titre: 'Nom', l: 140 },
    { titre: 'NISS', l: 92 },
    { titre: 'Employeur', l: parChantier ? 190 : 130 },
    ...(parChantier ? [] : [{ titre: 'Chantier', l: 130 }]),
    { titre: 'Entrée', l: 46 },
    { titre: 'Sortie', l: 66 },
    { titre: 'Durée', l: 52 },
    { titre: 'ONSS', l: 0 },
  ];
  colonnes[colonnes.length - 1]!.l = largeur - colonnes.reduce((n, c) => n + c.l, 0);

  const entetePage = () => {
    doc.font('gras').fontSize(15).fillColor('#05122B').text('Registre des présences', 36, 36);
    doc.font('gras').fontSize(11).text(r.titre);
    doc.font('normal').fontSize(8.5).fillColor('#4B5A75');
    doc.text([`${r.organisation.nom} · BCE ${r.organisation.numeroBce}`, ...r.details, `Période : du ${dateLisible(r.du)} au ${dateLisible(r.au)}`].join('   ·   '));
    doc.moveDown(0.6);
    ligneTableau(colonnes.map((c) => c.titre), true);
  };
  const ligneTableau = (cellules: string[], entete = false) => {
    const y = doc.y;
    const hauteur = 16;
    if (entete) doc.rect(36, y - 2, largeur, hauteur).fill('#1F6BFF');
    doc.font(entete ? 'gras' : 'normal').fontSize(8).fillColor(entete ? '#FFFFFF' : '#05122B');
    let x = 36;
    cellules.forEach((t, i) => {
      doc.text(t, x + 3, y + 2, { width: colonnes[i]!.l - 6, height: hauteur - 2, ellipsis: true, lineBreak: false });
      x += colonnes[i]!.l;
    });
    doc.y = y + hauteur;
    if (!entete) doc.moveTo(36, doc.y - 1).lineTo(36 + largeur, doc.y - 1).lineWidth(0.4).strokeColor('#DCE3EE').stroke();
  };

  entetePage();
  for (const l of r.lignes) {
    if (doc.y > doc.page.height - 60) {
      doc.addPage();
      entetePage();
    }
    ligneTableau([
      dateLisible(l.jour),
      l.intervenant,
      l.nissMasque,
      l.employeur,
      ...(parChantier ? [] : [l.chantier]),
      heureBxl(l.entree),
      sortieTexte(l),
      duree(l.minutes),
      l.onss,
    ]);
  }
  if (r.lignes.length === 0) doc.font('normal').fontSize(10).fillColor('#4B5A75').text('Aucune présence sur cette période.', 36, doc.y + 8);
  else doc.font('gras').fontSize(9).fillColor('#05122B').text(`${r.lignes.length} présence(s) · total ${duree(r.totalMinutes)}`, 36, doc.y + 8);

  const pages = doc.bufferedPageRange();
  const edite = new Intl.DateTimeFormat('fr-BE', { timeZone: FUSEAU, dateStyle: 'short', timeStyle: 'short' }).format(new Date());
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // writing in the margin must not add a page
    doc.font('normal').fontSize(7.5).fillColor('#8592A8');
    doc.text(`Édité le ${edite} · Pointage chantier · page ${i + 1}/${pages.count}`, 36, doc.page.height - 30, { width: largeur, align: 'right', lineBreak: false });
  }
  doc.end();
  return fini;
}
