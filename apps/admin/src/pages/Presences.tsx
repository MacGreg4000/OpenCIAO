import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CartePresences } from '../components/CartePresences';
import { Badge, Carte, Chargement, Erreur, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Presences as P } from '../lib/api';
import { depuis, heure } from '../lib/format';
import { STATUTS_POINTAGE } from '../lib/libelles';

const RAFRAICHISSEMENT_MS = 30_000;

export function Presences() {
  const { data, erreur, recharger } = useApi(() => api<P>('/presences'));
  const [, setTick] = useState(0);
  const [selection, setSelection] = useState<string | null>(null);
  const lignes = useMemo(
    () =>
      (data?.chantiers ?? [])
        .filter((c) => !selection || c.id === selection)
        .flatMap((c) => c.presents.map((p) => ({ ...p, chantierId: c.id, chantier: c.nom })))
        .sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`)),
    [data, selection],
  );
  useEffect(() => {
    const id = setInterval(() => {
      void recharger();
      setTick((t) => t + 1);
    }, RAFRAICHISSEMENT_MS);
    return () => clearInterval(id);
  }, [recharger]);

  return (
    <Page titre="Présences en direct" sousTitre={data ? `Mis à jour à ${heure(data.maj)} · rafraîchi toutes les 30 s` : undefined}>
      <Erreur>{erreur}</Erreur>
      {!data ? (
        <Chargement />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Compteur libelle="Présents maintenant" valeur={data.compteurs.presents} ton="ok" />
            <Compteur libelle="Pointages aujourd’hui" valeur={data.compteurs.pointagesDuJour} />
            <Compteur libelle="Anomalies (7 jours)" valeur={data.compteurs.anomalies} ton={data.compteurs.anomalies ? 'probleme' : undefined} lien="/anomalies" />
          </div>
          <Carte
            titre="Carte des chantiers"
            actions={<span className="text-[12px] text-gray-500">Point bleu : endroit du pointage IN · cliquer un chantier filtre la liste</span>}
          >
            {data.carte.length === 0 ? (
              <Vide>Aucun chantier actif n’a de zone GPS. Place-la sur la fiche du chantier.</Vide>
            ) : (
              <CartePresences data={data} selection={selection} onSelection={setSelection} />
            )}
          </Carte>
          <Carte
            titre={selection ? `Pointés sur ${data.carte.find((c) => c.id === selection)?.nom ?? 'ce chantier'}` : 'Personnes pointées'}
            actions={selection && <button className="ob-btn" onClick={() => setSelection(null)}>Tout afficher</button>}
          >
            {lignes.length === 0 ? (
              <Vide>{selection ? 'Personne n’est pointé sur ce chantier.' : 'Personne n’est pointé sur un chantier en ce moment.'}</Vide>
            ) : (
              <Tableau entetes={['Nom', 'Société', 'Chantier', 'Depuis', 'Durée', 'ONSS']}>
                {lignes.map((p) => (
                  <tr key={p.intervenantId}>
                    <td>
                      <Link to={`/intervenants/${p.intervenantId}`} className="font-semibold hover:underline">
                        {p.nom} {p.prenom}
                      </Link>
                    </td>
                    <td>{p.employeur}</td>
                    <td>
                      <Link to={`/chantiers/${p.chantierId}`} className="hover:underline">{p.chantier}</Link>
                    </td>
                    <td className="tabular-nums">{heure(p.depuis)}</td>
                    <td className="tabular-nums text-gray-500">{depuis(p.depuis)}</td>
                    <td><Badge ton={STATUTS_POINTAGE[p.statut]?.ton}>{STATUTS_POINTAGE[p.statut]?.libelle ?? p.statut}</Badge></td>
                  </tr>
                ))}
              </Tableau>
            )}
          </Carte>
        </>
      )}
    </Page>
  );
}

function Compteur({ libelle, valeur, ton, lien }: { libelle: string; valeur: number; ton?: 'ok' | 'probleme'; lien?: string }) {
  const couleur = ton === 'ok' ? 'text-ok' : ton === 'probleme' ? 'text-probleme' : '';
  const contenu = (
    <div className="ob-card !p-4">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-gray-500">{libelle}</p>
      <p className={`mt-1 text-4xl font-bold tabular-nums ${couleur}`}>{valeur}</p>
    </div>
  );
  return lien ? <Link to={lien}>{contenu}</Link> : contenu;
}
