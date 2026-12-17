import { useState, type FormEvent } from 'react';
import { Carte, Champ, Erreur, Page, useApi } from '../components/ui';
import { api, ApiError } from '../lib/api';

interface Option { id: string; nom: string }
type Cible = 'chantier' | 'employeur';

const jour = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
function periodes() {
  const now = new Date();
  const debutMois = new Date(now.getFullYear(), now.getMonth(), 1);
  const moisPrecedent = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const finMoisPrecedent = new Date(now.getFullYear(), now.getMonth(), 0);
  const lundi = new Date(now);
  lundi.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  return [
    { libelle: 'Aujourd’hui', du: jour(now), au: jour(now) },
    { libelle: 'Cette semaine', du: jour(lundi), au: jour(now) },
    { libelle: 'Ce mois', du: jour(debutMois), au: jour(now) },
    { libelle: 'Mois dernier', du: jour(moisPrecedent), au: jour(finMoisPrecedent) },
  ];
}

/** SPEC §12.6: presence register per site or per employer, PDF or Excel. */
export function Exports() {
  const [cible, setCible] = useState<Cible>('chantier');
  const [id, setId] = useState('');
  const p = periodes();
  const [du, setDu] = useState(p[2]!.du);
  const [au, setAu] = useState(p[2]!.au);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  const options = useApi(async () => {
    const [c, e] = await Promise.all([
      api<{ chantiers: { id: string; nom: string }[] }>('/chantiers'),
      api<{ employeurs: { id: string; raisonSociale: string }[] }>('/employeurs'),
    ]);
    return {
      chantier: c.chantiers.map((x) => ({ id: x.id, nom: x.nom })) as Option[],
      employeur: e.employeurs.map((x) => ({ id: x.id, nom: x.raisonSociale })) as Option[],
    };
  });
  const liste = options.data?.[cible] ?? [];

  async function telecharger(format: 'pdf' | 'xlsx', e?: FormEvent) {
    e?.preventDefault();
    setErreur(null);
    if (!id) return setErreur(cible === 'chantier' ? 'Choisis un chantier.' : 'Choisis un employeur.');
    setEnCours(format);
    try {
      const q = new URLSearchParams({ [`${cible}Id`]: id, du, au, format });
      const res = await fetch(`/api/admin/exports/registre?${q}`, { credentials: 'same-origin' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new ApiError(res.status, data?.erreur?.code ?? 'ERREUR', data?.erreur?.message ?? 'Export impossible.');
      }
      const nom = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `registre.${format}`;
      const url = URL.createObjectURL(await res.blob());
      const a = Object.assign(document.createElement('a'), { href: url, download: nom });
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErreur(err instanceof ApiError ? err.message : 'Erreur réseau. Réessaie.');
    } finally {
      setEnCours(null);
    }
  }

  return (
    <Page titre="Exports" sousTitre="Registre des présences : qui était là, de quelle heure à quelle heure, et l’état de l’envoi à l’ONSS.">
      <Carte>
        <form className="space-y-4" onSubmit={(e) => telecharger('pdf', e)}>
          <div className="flex gap-2">
            <button type="button" className={cible === 'chantier' ? 'ob-btn-primary' : 'ob-btn'} onClick={() => (setCible('chantier'), setId(''))}>
              Par chantier
            </button>
            <button type="button" className={cible === 'employeur' ? 'ob-btn-primary' : 'ob-btn'} onClick={() => (setCible('employeur'), setId(''))}>
              Par sous-traitant
            </button>
          </div>
          <Champ label={cible === 'chantier' ? 'Chantier' : 'Employeur / sous-traitant'}>
            <select className="ob-input" value={id} onChange={(e) => setId(e.target.value)}>
              <option value="">— Choisir —</option>
              {liste.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.nom}
                </option>
              ))}
            </select>
          </Champ>
          <div className="flex flex-wrap gap-2">
            {p.map((x) => (
              <button
                key={x.libelle}
                type="button"
                className={du === x.du && au === x.au ? 'ob-btn-primary' : 'ob-btn'}
                onClick={() => (setDu(x.du), setAu(x.au))}
              >
                {x.libelle}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Champ label="Du">
              <input className="ob-input" type="date" required value={du} onChange={(e) => setDu(e.target.value)} />
            </Champ>
            <Champ label="Au">
              <input className="ob-input" type="date" required value={au} onChange={(e) => setAu(e.target.value)} />
            </Champ>
          </div>
          <Erreur>{erreur ?? options.erreur}</Erreur>
          <div className="flex flex-wrap gap-2">
            <button className="ob-btn-primary" type="submit" disabled={!!enCours}>
              {enCours === 'pdf' ? 'Préparation…' : 'Télécharger le PDF'}
            </button>
            <button className="ob-btn" type="button" disabled={!!enCours} onClick={() => telecharger('xlsx')}>
              {enCours === 'xlsx' ? 'Préparation…' : 'Télécharger l’Excel'}
            </button>
          </div>
        </form>
      </Carte>
      <p className="text-[12px] text-gray-500">
        Le NISS est masqué dans les exports. Une présence compte pour le jour de son IN ; « pas de OUT » signale un départ non pointé (voir Anomalies).
      </p>
    </Page>
  );
}
