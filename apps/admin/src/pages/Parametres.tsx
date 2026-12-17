import { useEffect, useState, type FormEvent } from 'react';
import { peutEcrire } from '../components/Shell';
import { Badge, Carte, Champ, Chargement, Erreur, messageErreur, Modale, Page, Tableau, useApi } from '../components/ui';
import { api, type Me } from '../lib/api';
import { date, dateHeure } from '../lib/format';

interface Parametres {
  heureRappelOut: string;
  pausesObligatoires: boolean;
  rayonParDefautMetres: number;
  tousChantiersVisibles: boolean;
  biometrie: 'CHAQUE_POINTAGE' | 'UNE_FOIS_PAR_JOUR';
  contact: { telephone: string | null; whatsapp: string | null; email: string | null };
  versionMinimale: string;
  conservationAnnees: number;
}
interface Utilisateur { id: string; email: string; nom: string | null; role: string; actif: boolean; totpActif: boolean; derniereConnexion: string | null; moi: boolean }
interface Onss { environnement: 'SIMULATION' | 'PRODUCTION'; configure: boolean; clientId: string | null; certificatExpireLe: string | null; alerteCertificat: boolean }

const ROLES: Record<string, string> = {
  SUPER_ADMIN: 'Super-admin',
  ADMIN: 'Admin (tout)',
  PRESENCES: 'Présences (lecture + exports)',
  LECTURE: 'Lecture seule',
};

/** SPEC §12.8. */
export function Parametres({ me }: { me: Me }) {
  const ecrire = peutEcrire(me);
  const p = useApi(() => api<{ parametres: Parametres; utilisateurs: Utilisateur[] }>('/parametres'));
  const onss = useApi(() => api<Onss>('/onss'));
  return (
    <Page titre="Paramètres">
      <Erreur>{p.erreur}</Erreur>
      {!p.data ? (
        <Chargement />
      ) : (
        <>
          <FormParametres initial={p.data.parametres} ecrire={ecrire} />
          <CarteOnss onss={onss.data} erreur={onss.erreur} ecrire={ecrire} onChange={onss.recharger} />
          <Utilisateurs liste={p.data.utilisateurs} ecrire={ecrire} superAdmin={me.utilisateur.role === 'SUPER_ADMIN'} onChange={p.recharger} />
          <MotDePasse />
        </>
      )}
    </Page>
  );
}

function FormParametres({ initial, ecrire }: { initial: Parametres; ecrire: boolean }) {
  const [v, setV] = useState(initial);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  useEffect(() => setV(initial), [initial]);
  const maj = <K extends keyof Parametres>(k: K, val: Parametres[K]) => setV((x) => ({ ...x, [k]: val }));
  const majContact = (k: keyof Parametres['contact'], val: string) => setV((x) => ({ ...x, contact: { ...x.contact, [k]: val || null } }));

  async function enregistrer(e: FormEvent) {
    e.preventDefault();
    try {
      await api('/parametres', { method: 'PUT', body: v });
      setMessage({ ok: true, texte: 'Enregistré. Les téléphones reçoivent les nouveaux réglages à leur prochaine ouverture.' });
    } catch (err) {
      setMessage({ ok: false, texte: messageErreur(err) });
    }
  }

  return (
    <form onSubmit={enregistrer} className="space-y-4">
      <fieldset disabled={!ecrire} className="space-y-4">
        <Carte titre="Pointage">
          <div className="grid gap-4 sm:grid-cols-2">
            <Champ label="Rappel de fin de journée" aide="Notification si la personne est encore pointée IN à cette heure.">
              <input className="ob-input" type="time" required value={v.heureRappelOut} onChange={(e) => maj('heureRappelOut', e.target.value)} />
            </Champ>
            <Champ label="Rayon par défaut d’un nouveau chantier (m)">
              <input className="ob-input" type="number" min={30} max={2000} required value={v.rayonParDefautMetres} onChange={(e) => maj('rayonParDefautMetres', Number(e.target.value))} />
            </Champ>
            <Champ label="Identification au pointage">
              <select className="ob-input" value={v.biometrie} onChange={(e) => maj('biometrie', e.target.value as Parametres['biometrie'])}>
                <option value="CHAQUE_POINTAGE">À chaque pointage (Face ID / empreinte / code)</option>
                <option value="UNE_FOIS_PAR_JOUR">Une fois par jour</option>
              </select>
            </Champ>
            <Champ label="Conservation des pointages (années)" aide="À confirmer avec le secrétariat social.">
              <input className="ob-input" type="number" min={1} max={30} required value={v.conservationAnnees} onChange={(e) => maj('conservationAnnees', Number(e.target.value))} />
            </Champ>
            <Champ label="Version minimale de l’app" aide="En dessous, l’app demande une mise à jour.">
              <input className="ob-input" required pattern="\d+\.\d+\.\d+" value={v.versionMinimale} onChange={(e) => maj('versionMinimale', e.target.value)} />
            </Champ>
          </div>
          <div className="mt-4 space-y-2 text-[13px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={v.tousChantiersVisibles} onChange={(e) => maj('tousChantiersVisibles', e.target.checked)} />
              Tout le monde voit tous les chantiers (sinon : seulement ceux autorisés)
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={v.pausesObligatoires} onChange={(e) => maj('pausesObligatoires', e.target.checked)} />
              Pauses de midi pointées (OUT puis IN)
            </label>
          </div>
        </Carte>
        <Carte titre="Contact affiché dans l’app">
          <div className="grid gap-4 sm:grid-cols-3">
            <Champ label="Téléphone">
              <input className="ob-input" value={v.contact.telephone ?? ''} onChange={(e) => majContact('telephone', e.target.value)} />
            </Champ>
            <Champ label="WhatsApp">
              <input className="ob-input" value={v.contact.whatsapp ?? ''} onChange={(e) => majContact('whatsapp', e.target.value)} />
            </Champ>
            <Champ label="E-mail">
              <input className="ob-input" type="email" value={v.contact.email ?? ''} onChange={(e) => majContact('email', e.target.value)} />
            </Champ>
          </div>
        </Carte>
      </fieldset>
      {message && <p className={message.ok ? 'rounded-row bg-ok/10 px-4 py-2 text-[13px] font-semibold' : 'ob-error'}>{message.texte}</p>}
      {ecrire && (
        <button className="ob-btn-primary" type="submit">
          Enregistrer
        </button>
      )}
    </form>
  );
}

function CarteOnss({ onss, erreur, ecrire, onChange }: { onss: Onss | null; erreur: string | null; ecrire: boolean; onChange: () => void }) {
  const [bascule, setBascule] = useState(false);
  const [confirmation, setConfirmation] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  async function changer(environnement: 'SIMULATION' | 'PRODUCTION') {
    setMessage(null);
    try {
      await api('/onss/environnement', { body: environnement === 'PRODUCTION' ? { environnement, confirmation } : { environnement } });
      setBascule(false);
      setConfirmation('');
      onChange();
    } catch (e) {
      setMessage(messageErreur(e));
    }
  }
  return (
    <Carte titre="ONSS (Check in at work)">
      <Erreur>{erreur}</Erreur>
      {!onss ? (
        <Chargement />
      ) : (
        <div className="space-y-3 text-[13px]">
          <p>
            Environnement : {onss.environnement === 'PRODUCTION' ? <Badge ton="probleme">PRODUCTION</Badge> : <Badge ton="accent">Simulation</Badge>}{' '}
            · Accès : {onss.configure ? <Badge ton="ok">configuré</Badge> : <Badge ton="attente">non configuré</Badge>}
            {onss.clientId && <span className="font-mono"> · {onss.clientId}</span>}
          </p>
          <p className="text-gray-500">
            Certificat : {onss.certificatExpireLe ? `expire le ${date(onss.certificatExpireLe)}` : 'aucun'}{' '}
            {onss.alerteCertificat && <Badge ton="probleme">à renouveler (moins de 30 jours)</Badge>}
          </p>
          <p className="text-gray-500">L’accès (Client ID et certificat) se configure sur le serveur : voir docs/ONSS_SETUP.md.</p>
          {message && <p className="ob-error">{message}</p>}
          {ecrire &&
            (onss.environnement === 'PRODUCTION' ? (
              <button className="ob-btn" onClick={() => changer('SIMULATION')}>
                Revenir en Simulation
              </button>
            ) : (
              <button className="ob-btn" disabled={!onss.configure} onClick={() => setBascule(true)}>
                Passer en Production…
              </button>
            ))}
        </div>
      )}
      {bascule && (
        <Modale titre="Passer en Production" onFermer={() => setBascule(false)}>
          <div className="space-y-3 text-[13px]">
            <p>
              En Production, chaque pointage est déclaré pour de vrai à l’ONSS. Ne le fais qu’après le pilote, une fois les pointages de Simulation vérifiés.
            </p>
            <Champ label="Tape PRODUCTION pour confirmer">
              <input className="ob-input" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoFocus />
            </Champ>
            <button className="ob-btn-danger" disabled={confirmation !== 'PRODUCTION'} onClick={() => changer('PRODUCTION')}>
              Passer en Production
            </button>
          </div>
        </Modale>
      )}
    </Carte>
  );
}

function Utilisateurs({ liste, ecrire, superAdmin, onChange }: { liste: Utilisateur[]; ecrire: boolean; superAdmin: boolean; onChange: () => void }) {
  const [ajout, setAjout] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const roles = Object.entries(ROLES).filter(([r]) => superAdmin || r !== 'SUPER_ADMIN');
  async function modifier(u: Utilisateur, body: { role?: string; actif?: boolean }) {
    setMessage(null);
    try {
      await api(`/parametres/utilisateurs/${u.id}`, { method: 'PATCH', body });
      onChange();
    } catch (e) {
      setMessage(messageErreur(e));
    }
  }
  return (
    <Carte titre="Utilisateurs du back-office" actions={ecrire && <button className="ob-btn" onClick={() => setAjout(true)}>Ajouter</button>}>
      {message && <p className="ob-error mb-3">{message}</p>}
      <Tableau entetes={['Nom', 'Rôle', 'Double authentification', 'Dernière connexion', '']}>
        {liste.map((u) => {
          const modifiable = ecrire && !u.moi && (superAdmin || u.role !== 'SUPER_ADMIN');
          return (
            <tr key={u.id} className={u.actif ? '' : 'opacity-50'}>
              <td>
                <p className="font-semibold">{u.nom ?? u.email} {u.moi && <Badge>toi</Badge>}</p>
                <p className="text-[12px] text-gray-500">{u.email}</p>
              </td>
              <td>
                {modifiable ? (
                  <select className="ob-input w-auto" value={u.role} onChange={(e) => modifier(u, { role: e.target.value })}>
                    {roles.map(([r, l]) => (
                      <option key={r} value={r}>
                        {l}
                      </option>
                    ))}
                  </select>
                ) : (
                  ROLES[u.role] ?? u.role
                )}
              </td>
              <td>{u.totpActif ? <Badge ton="ok">active</Badge> : <Badge>pas encore</Badge>}</td>
              <td>{dateHeure(u.derniereConnexion)}</td>
              <td className="text-right">
                {modifiable && (
                  <button className="ob-btn min-h-[32px] px-3" onClick={() => modifier(u, { actif: !u.actif })}>
                    {u.actif ? 'Désactiver' : 'Réactiver'}
                  </button>
                )}
              </td>
            </tr>
          );
        })}
      </Tableau>
      {ajout && <AjoutUtilisateur roles={roles} onFermer={() => setAjout(false)} onCree={onChange} />}
    </Carte>
  );
}

function AjoutUtilisateur({ roles, onFermer, onCree }: { roles: [string, string][]; onFermer: () => void; onCree: () => void }) {
  const [v, setV] = useState({ email: '', nom: '', role: 'PRESENCES' });
  const [erreur, setErreur] = useState<string | null>(null);
  const [motDePasse, setMotDePasse] = useState<string | null>(null);
  async function creer(e: FormEvent) {
    e.preventDefault();
    try {
      const r = await api<{ motDePasseTemporaire: string }>('/parametres/utilisateurs', { body: v });
      setMotDePasse(r.motDePasseTemporaire);
      onCree();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }
  return (
    <Modale titre="Ajouter un utilisateur" onFermer={onFermer}>
      {motDePasse ? (
        <div className="space-y-3 text-[13px]">
          <p>Compte créé. Donne ce mot de passe provisoire à {v.email} (il ne sera plus affiché) :</p>
          <p className="select-all rounded-row bg-gray-500/10 px-3 py-2 font-mono text-[15px]">{motDePasse}</p>
          <p className="text-gray-500">À la première connexion : la double authentification est demandée pour les admins, puis le mot de passe se change dans Paramètres.</p>
          <button className="ob-btn-primary" onClick={onFermer}>
            Terminé
          </button>
        </div>
      ) : (
        <form className="space-y-3" onSubmit={creer}>
          <Champ label="E-mail">
            <input className="ob-input" type="email" required value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
          </Champ>
          <Champ label="Nom">
            <input className="ob-input" value={v.nom} onChange={(e) => setV({ ...v, nom: e.target.value })} />
          </Champ>
          <Champ label="Rôle">
            <select className="ob-input" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })}>
              {roles.map(([r, l]) => (
                <option key={r} value={r}>
                  {l}
                </option>
              ))}
            </select>
          </Champ>
          <Erreur>{erreur}</Erreur>
          <button className="ob-btn-primary" type="submit">
            Créer le compte
          </button>
        </form>
      )}
    </Modale>
  );
}

function MotDePasse() {
  const [v, setV] = useState({ actuel: '', nouveau: '', confirmation: '' });
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  async function changer(e: FormEvent) {
    e.preventDefault();
    if (v.nouveau !== v.confirmation) return setMessage({ ok: false, texte: 'Les deux nouveaux mots de passe sont différents.' });
    try {
      await api('/auth/mot-de-passe', { body: { actuel: v.actuel, nouveau: v.nouveau } });
      setV({ actuel: '', nouveau: '', confirmation: '' });
      setMessage({ ok: true, texte: 'Mot de passe changé. Tes autres sessions ont été fermées.' });
    } catch (err) {
      setMessage({ ok: false, texte: messageErreur(err) });
    }
  }
  return (
    <Carte titre="Mon mot de passe">
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={changer}>
        <Champ label="Actuel">
          <input className="ob-input" type="password" autoComplete="current-password" required value={v.actuel} onChange={(e) => setV({ ...v, actuel: e.target.value })} />
        </Champ>
        <Champ label="Nouveau (12 caractères minimum)">
          <input className="ob-input" type="password" autoComplete="new-password" minLength={12} required value={v.nouveau} onChange={(e) => setV({ ...v, nouveau: e.target.value })} />
        </Champ>
        <Champ label="Nouveau, encore">
          <input className="ob-input" type="password" autoComplete="new-password" minLength={12} required value={v.confirmation} onChange={(e) => setV({ ...v, confirmation: e.target.value })} />
        </Champ>
        {message && <p className={`sm:col-span-3 ${message.ok ? 'rounded-row bg-ok/10 px-4 py-2 text-[13px] font-semibold' : 'ob-error'}`}>{message.texte}</p>}
        <div className="sm:col-span-3">
          <button className="ob-btn" type="submit">
            Changer le mot de passe
          </button>
        </div>
      </form>
    </Carte>
  );
}
