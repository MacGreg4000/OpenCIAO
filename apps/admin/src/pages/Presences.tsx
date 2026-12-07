import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Badge, Carte, Chargement, Erreur, Page, useApi, Vide } from '../components/ui';
import { api, type Presences as P } from '../lib/api';
import { depuis, heure } from '../lib/format';
import { STATUTS_POINTAGE } from '../lib/libelles';

const RAFRAICHISSEMENT_MS = 30_000;

export function Presences() {
  const { data, erreur, recharger } = useApi(() => api<P>('/presences'));
  const [, setTick] = useState(0);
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
          {data.chantiers.length === 0 ? (
            <Carte>
              <Vide>Personne n’est pointé sur un chantier en ce moment.</Vide>
            </Carte>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {data.chantiers.map((c) => (
                <Carte key={c.id} titre={<Link to={`/chantiers/${c.id}`} className="hover:underline">{c.nom}</Link>} actions={<Badge ton="ok">{c.presents.length} présent{c.presents.length > 1 ? 's' : ''}</Badge>}>
                  <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                    {c.presents.map((p) => (
                      <li key={p.intervenantId} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                        <div className="min-w-0">
                          <Link to={`/intervenants/${p.intervenantId}`} className="font-semibold hover:underline">
                            {p.prenom} {p.nom}
                          </Link>
                          <p className="truncate text-gray-500">{p.employeur}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="font-semibold tabular-nums">depuis {heure(p.depuis)}</p>
                          <p className="text-[11px] text-gray-500">{depuis(p.depuis)} · <Badge ton={STATUTS_POINTAGE[p.statut]?.ton}>{STATUTS_POINTAGE[p.statut]?.libelle ?? p.statut}</Badge></p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Carte>
              ))}
            </div>
          )}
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
