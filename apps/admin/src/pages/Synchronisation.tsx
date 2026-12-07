import { useState, type FormEvent } from 'react';
import { peutEcrire } from '../components/Shell';
import { Badge, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi, Vide } from '../components/ui';
import { api, type Me } from '../lib/api';
import { dateHeure } from '../lib/format';

interface Etat {
  connecteur: null | { id: string; urlBase: string; actif: boolean; derniereSynchroReussie: string | null; derniereSynchroComplete: string | null };
  alerte?: boolean;
  parEntite?: Record<string, Record<string, number>>;
}
interface Evenement { id: string; sens: string; entite: string; idEntite: string; operation: string; payload: unknown; statut: string; tentatives: number; erreur: string | null; createdAt: string }
interface Entree { id: string; action: string; cible: string | null; alerte: boolean; details: unknown; createdAt: string }

/** SPEC §7.4. */
export function Synchronisation({ me }: { me: Me }) {
  const ecrire = peutEcrire(me);
  const etat = useApi(() => api<Etat>('/synchro'));
  const erreurs = useApi(() => api<{ evenements: Evenement[] }>('/synchro/evenements?statut=ERREUR').then((r) => r.evenements));
  const journal = useApi(() => api<{ entrees: Entree[] }>('/synchro/journal').then((r) => r.entrees));
  const [config, setConfig] = useState(false);
  const [detail, setDetail] = useState<Evenement | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const toutRecharger = () => Promise.all([etat.recharger(), erreurs.recharger(), journal.recharger()]);

  async function resync() {
    setMessage(null);
    try {
      await api('/synchro/resynchroniser', { method: 'POST' });
      setMessage('Resynchronisation lancée. Le résultat apparaîtra dans le journal.');
    } catch (e) {
      setMessage(messageErreur(e));
    }
  }
  async function relancer(ev: Evenement) {
    try {
      const r = await api<{ statut: string }>(`/synchro/evenements/${ev.id}/relancer`, { method: 'POST' });
      setMessage(`Relancé : ${r.statut}`);
      setDetail(null);
      await toutRecharger();
    } catch (e) {
      setMessage(messageErreur(e));
    }
  }

  const c = etat.data?.connecteur;
  return (
    <Page
      titre="Synchronisation OpenBTP"
      actions={
        ecrire && (
          <>
            <button className="ob-btn" onClick={() => setConfig(true)}>Configurer</button>
            {c?.actif && <button className="ob-btn-primary" onClick={resync}>Tout resynchroniser</button>}
          </>
        )
      }
    >
      {message && <p className="rounded-row bg-accent/10 px-4 py-2 text-[13px] font-semibold">{message}</p>}
      <Carte titre="Connecteur">
        <Erreur>{etat.erreur}</Erreur>
        {!etat.data ? (
          <Chargement />
        ) : !c ? (
          <Vide>Aucun connecteur. Clique sur « Configurer » pour relier OpenBTP.</Vide>
        ) : (
          <div className="space-y-3 text-[13px]">
            <p>
              <span className="font-mono">{c.urlBase}</span> · {c.actif ? <Badge ton="ok">actif</Badge> : <Badge>désactivé</Badge>} {etat.data.alerte && <Badge ton="attente">aucun échange réussi depuis plus de 15 min</Badge>}
            </p>
            <p className="text-gray-500">
              Dernier échange réussi : {dateHeure(c.derniereSynchroReussie)} · Dernière resynchro complète : {dateHeure(c.derniereSynchroComplete)} · Id du connecteur (à copier dans OpenBTP) : <span className="font-mono">{c.id}</span>
            </p>
            {etat.data.parEntite && Object.keys(etat.data.parEntite).length > 0 && (
              <Tableau entetes={['Sens', 'Entité', 'OK', 'En attente', 'Erreur']}>
                {Object.entries(etat.data.parEntite).map(([k, s]) => {
                  const [sens, entite] = k.split(':');
                  return (
                    <tr key={k}>
                      <td>{sens === 'ENTRANT' ? 'OpenBTP → Pointage' : 'Pointage → OpenBTP'}</td>
                      <td>{entite}</td>
                      <td className="tabular-nums">{s.OK ?? 0}</td>
                      <td className="tabular-nums">{s.A_TRAITER ?? 0}</td>
                      <td className="tabular-nums">{s.ERREUR ? <Badge ton="probleme">{s.ERREUR}</Badge> : 0}</td>
                    </tr>
                  );
                })}
              </Tableau>
            )}
          </div>
        )}
      </Carte>
      <Carte titre="Événements en erreur">
        {!erreurs.data ? (
          <Chargement />
        ) : erreurs.data.length === 0 ? (
          <Vide>Aucune erreur.</Vide>
        ) : (
          <Tableau entetes={['Date', 'Sens', 'Entité', 'Erreur', '']}>
            {erreurs.data.map((ev) => (
              <tr key={ev.id}>
                <td className="whitespace-nowrap">{dateHeure(ev.createdAt)}</td>
                <td>{ev.sens === 'ENTRANT' ? '← OpenBTP' : '→ OpenBTP'}</td>
                <td>{ev.entite} <span className="font-mono text-[11px] text-gray-500">{ev.idEntite}</span></td>
                <td className="max-w-md truncate text-gray-500">{ev.erreur}</td>
                <td className="text-right"><button className="ob-btn min-h-[30px] px-3 text-[12px]" onClick={() => setDetail(ev)}>Voir</button></td>
              </tr>
            ))}
          </Tableau>
        )}
      </Carte>
      <Carte titre="Journal (7 jours)">
        {!journal.data ? (
          <Chargement />
        ) : journal.data.length === 0 ? (
          <Vide>Rien à signaler.</Vide>
        ) : (
          <ul className="max-h-96 space-y-1 overflow-y-auto text-[12px]">
            {journal.data.map((e) => (
              <li key={e.id} className={`flex gap-3 ${e.alerte ? 'font-semibold text-probleme' : ''}`}>
                <span className="whitespace-nowrap tabular-nums text-gray-500">{dateHeure(e.createdAt)}</span>
                <span>{e.action}</span>
                {e.details != null && <span className="truncate font-mono text-gray-500">{JSON.stringify(e.details)}</span>}
              </li>
            ))}
          </ul>
        )}
      </Carte>
      {detail && (
        <Modale titre={`Événement ${detail.entite}`} onFermer={() => setDetail(null)} large>
          <p className="ob-error mb-3">{detail.erreur}</p>
          <pre className="max-h-80 overflow-auto rounded-row bg-gray-900 p-3 text-[12px] text-gray-100">{JSON.stringify(detail.payload, null, 2)}</pre>
          {ecrire && (
            <div className="mt-4 flex justify-end">
              <button className="ob-btn-primary" onClick={() => relancer(detail)}>Relancer</button>
            </div>
          )}
        </Modale>
      )}
      {config && (
        <Modale titre="Connecteur OpenBTP" onFermer={() => setConfig(false)}>
          <FormConnecteur actuel={c ?? null} onEnregistre={() => { setConfig(false); void toutRecharger(); }} />
        </Modale>
      )}
    </Page>
  );
}

function FormConnecteur({ actuel, onEnregistre }: { actuel: Etat['connecteur']; onEnregistre: () => void }) {
  const [v, setV] = useState({ urlBase: actuel?.urlBase ?? '', cleApi: '', secretWebhook: '', actif: actuel?.actif ?? true });
  const [erreur, setErreur] = useState<string | null>(null);
  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/synchro/connecteur', { method: 'PUT', body: { urlBase: v.urlBase, actif: v.actif, ...(v.cleApi ? { cleApi: v.cleApi } : {}), ...(v.secretWebhook ? { secretWebhook: v.secretWebhook } : {}) } });
      onEnregistre();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }
  return (
    <form onSubmit={enregistrer} className="space-y-4" autoComplete="off">
      <Champ label="Adresse d’OpenBTP"><input className="ob-input" type="url" required placeholder="https://openbtp.secotech.be" value={v.urlBase} onChange={(e) => setV({ ...v, urlBase: e.target.value })} /></Champ>
      <Champ label="Clé API (lecture)" aide={actuel ? 'Laisser vide pour garder la clé actuelle.' : '32 caractères minimum.'}>
        <input className="ob-input font-mono" type="password" required={!actuel} value={v.cleApi} onChange={(e) => setV({ ...v, cleApi: e.target.value })} />
      </Champ>
      <Champ label="Secret des webhooks" aide={actuel ? 'Laisser vide pour garder le secret actuel.' : 'Le même que dans OpenBTP.'}>
        <input className="ob-input font-mono" type="password" required={!actuel} value={v.secretWebhook} onChange={(e) => setV({ ...v, secretWebhook: e.target.value })} />
      </Champ>
      <label className="flex items-center gap-2 text-[13px] font-semibold">
        <input type="checkbox" checked={v.actif} onChange={(e) => setV({ ...v, actif: e.target.checked })} /> Synchronisation active
      </label>
      <Erreur>{erreur}</Erreur>
      <div className="flex justify-end"><button className="ob-btn-primary">Enregistrer</button></div>
    </form>
  );
}
