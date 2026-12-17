import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { peutEcrire } from '../components/Shell';
import { Badge, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Me } from '../lib/api';
import { date, dateHeure } from '../lib/format';

interface Anomalie {
  id: string;
  date: string;
  action: string;
  titre: string;
  explication: string;
  conseil: string;
  acteur: string;
  intervenant: { id: string; nom: string } | null;
  chantier: { id: string; nom: string } | null;
  pointage: { id: string; type: string; horodatage: string } | null;
  details: Record<string, unknown> | null;
  traite: { le: string; par: string; commentaire: string | null } | null;
  remarques?: { code: string; explication: string; action: string }[];
}
interface Limosa { id: string; nom: string; employeur: string; limosaFin: string; expiree: boolean }
interface Reponse { aTraiter: number; anomalies: Anomalie[]; limosa: Limosa[] }

const STATUTS = [
  ['A_TRAITER', 'À traiter'],
  ['TRAITEES', 'Traitées'],
  ['TOUTES', 'Toutes'],
] as const;

/** SPEC §12.5: what went wrong, why, what to do, and "Marquer traité" with a comment. */
export function Anomalies({ me }: { me: Me }) {
  const ecrire = peutEcrire(me);
  const [statut, setStatut] = useState<(typeof STATUTS)[number][0]>('A_TRAITER');
  const [jours, setJours] = useState(30);
  const { data, erreur, recharger } = useApi(() => api<Reponse>(`/anomalies?statut=${statut}&jours=${jours}`), [statut, jours]);
  const [ouverte, setOuverte] = useState<Anomalie | null>(null);

  return (
    <Page titre="Anomalies" sousTitre={data ? `${data.aTraiter} à traiter sur les ${jours} derniers jours` : undefined}>
      <div className="flex flex-wrap items-center gap-2">
        {STATUTS.map(([v, l]) => (
          <button key={v} className={statut === v ? 'ob-btn-primary' : 'ob-btn'} onClick={() => setStatut(v)}>
            {l}
          </button>
        ))}
        <select className="ob-input ml-auto w-auto" value={jours} onChange={(e) => setJours(Number(e.target.value))} aria-label="Période">
          {[7, 30, 90, 365].map((j) => (
            <option key={j} value={j}>
              {j} derniers jours
            </option>
          ))}
        </select>
      </div>
      <Erreur>{erreur}</Erreur>
      {!data ? (
        <Chargement />
      ) : (
        <>
          {data.limosa.length > 0 && (
            <Carte titre="Limosa à renouveler">
              <Tableau entetes={['Intervenant', 'Employeur', 'Fin Limosa', '']}>
                {data.limosa.map((l) => (
                  <tr key={l.id}>
                    <td className="font-semibold">
                      <Link to={`/intervenants/${l.id}`} className="hover:text-accent">
                        {l.nom}
                      </Link>
                    </td>
                    <td>{l.employeur}</td>
                    <td>{date(l.limosaFin)}</td>
                    <td>{l.expiree ? <Badge ton="probleme">expirée</Badge> : <Badge ton="attente">expire bientôt</Badge>}</td>
                  </tr>
                ))}
              </Tableau>
            </Carte>
          )}
          <Carte titre="Alertes">
            {data.anomalies.length === 0 ? (
              <Vide>{statut === 'A_TRAITER' ? 'Rien à traiter. Tout va bien.' : 'Aucune anomalie sur cette période.'}</Vide>
            ) : (
              <Tableau entetes={['Date', 'Anomalie', 'Intervenant', 'Chantier', 'État']}>
                {data.anomalies.map((a) => (
                  <tr key={a.id} className="cursor-pointer hover:bg-accent/5" onClick={() => setOuverte(a)}>
                    <td className="whitespace-nowrap">{dateHeure(a.date)}</td>
                    <td className="font-semibold">{a.titre}</td>
                    <td>{a.intervenant?.nom ?? '—'}</td>
                    <td>{a.chantier?.nom ?? '—'}</td>
                    <td>{a.traite ? <Badge ton="ok">traitée</Badge> : <Badge ton="attente">à traiter</Badge>}</td>
                  </tr>
                ))}
              </Tableau>
            )}
          </Carte>
        </>
      )}
      {ouverte && (
        <DetailAnomalie
          a={ouverte}
          ecrire={ecrire}
          onFermer={() => setOuverte(null)}
          onTraitee={async () => {
            setOuverte(null);
            await recharger();
          }}
        />
      )}
    </Page>
  );
}

/** Detail fields worth showing, in words. Internal ids and unknown keys stay hidden (the Journal has them). */
const LIBELLES: Record<string, string> = {
  refus: 'Refus dans l’heure',
  dernierMotif: 'Dernier motif',
  motif: 'Motif',
  distanceMetres: 'Distance au chantier (m)',
  depuis: 'Pointé IN depuis',
  limosaFin: 'Fin Limosa',
  codes: 'Codes ONSS',
  erreur: 'Erreur',
  message: 'Message',
  entite: 'Donnée',
};
const MOTIFS: Record<string, string> = { HORS_ZONE: 'hors de la zone du chantier', POSITION_SIMULEE: 'position simulée' };
const valeur = (v: unknown) =>
  typeof v === 'string' ? (MOTIFS[v] ?? (/^\d{4}-\d\d-\d\dT/.test(v) ? dateHeure(v) : v)) : Array.isArray(v) ? v.join(', ') : typeof v === 'number' ? String(v) : JSON.stringify(v);

/** ONSS remarks come translated by the server; other details are shown as they are. */
function Details({ details, remarques }: { details: Record<string, unknown> | null; remarques?: Anomalie['remarques'] }) {
  const autres = Object.entries(details ?? {}).filter(([k]) => !(k === 'codes' && remarques) && !k.endsWith('Id') && k in LIBELLES);
  if (autres.length === 0 && !remarques?.length) return null;
  return (
    <div className="space-y-2 rounded-row bg-gray-500/5 p-3 text-[12px]">
      {remarques?.map((r) => (
        <div key={r.code}>
          <p>
            <span className="font-mono font-semibold">{r.code}</span> · {r.explication}
          </p>
          <p className="text-gray-500">→ {r.action}</p>
        </div>
      ))}
      {autres.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {autres.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-gray-500">{LIBELLES[k]}</dt>
              <dd className="break-all">{valeur(v)}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function DetailAnomalie({ a, ecrire, onFermer, onTraitee }: { a: Anomalie; ecrire: boolean; onFermer: () => void; onTraitee: () => void }) {
  const [commentaire, setCommentaire] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  async function traiter(e: FormEvent) {
    e.preventDefault();
    try {
      await api(`/anomalies/${a.id}/traiter`, { body: { commentaire } });
      onTraitee();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }
  return (
    <Modale titre={a.titre} onFermer={onFermer}>
      <div className="space-y-4 text-[13px]">
        <p className="text-gray-500">
          {dateHeure(a.date)} · {a.acteur}
          {a.intervenant && (
            <>
              {' · '}
              <Link className="font-semibold text-accent" to={`/intervenants/${a.intervenant.id}`}>
                {a.intervenant.nom}
              </Link>
            </>
          )}
          {a.chantier && (
            <>
              {' · '}
              <Link className="font-semibold text-accent" to={`/chantiers/${a.chantier.id}`}>
                {a.chantier.nom}
              </Link>
            </>
          )}
          {a.pointage && ` · pointage ${a.pointage.type} du ${dateHeure(a.pointage.horodatage)}`}
        </p>
        <div>
          <p className="ob-label">Ce qui s’est passé</p>
          <p>{a.explication}</p>
        </div>
        <div>
          <p className="ob-label">Que faire</p>
          <p>{a.conseil}</p>
        </div>
        <Details details={a.details} remarques={a.remarques} />
        {a.traite ? (
          <p className="rounded-row bg-ok/10 px-3 py-2">
            Traitée le {dateHeure(a.traite.le)} par {a.traite.par}
            {a.traite.commentaire && ` : « ${a.traite.commentaire} »`}
          </p>
        ) : (
          ecrire && (
            <form onSubmit={traiter} className="space-y-3">
              <Champ label="Commentaire (ce qui a été fait)">
                <textarea className="ob-input min-h-[70px]" required maxLength={500} value={commentaire} onChange={(e) => setCommentaire(e.target.value)} />
              </Champ>
              <Erreur>{erreur}</Erreur>
              <button className="ob-btn-primary" type="submit">
                Marquer traité
              </button>
            </form>
          )
        )}
      </div>
    </Modale>
  );
}
