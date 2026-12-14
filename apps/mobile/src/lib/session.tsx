import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { lireActivation, type CibleActivation } from '../logic/activation';
import type { ChantierMobile } from '../logic/zone';
import { appel, ErreurApi, plateforme, serveur as serveurActuel, versionApp, type Etat, type Moi, type ParametresApp, type Profil } from './api';
import { ecrireCache, lireCache, viderBase } from './db';
import { ecouterFile, enAttente, envoyer } from './file';
import { arreterRappels, majRappelSoir, surveiller } from './rappels';
import { ecrire, ecrireJson, lire, lireJson, toutEffacer } from './stockage';

/** configuration = activated but PIN / permissions not finished yet. */
export type Phase = 'chargement' | 'activation' | 'configuration' | 'revoque' | 'pret';

export interface Activation {
  serveur: string;
  jeton: string;
  intervenant: Profil;
  parametres: ParametresApp;
}

interface Session {
  phase: Phase;
  profil: Profil | null;
  parametres: ParametresApp | null;
  chantiers: ChantierMobile[];
  etatServeur: Etat | null;
  /** Clock events not yet accepted by the server, and the oldest one's time. */
  file: { nombre: number; plusAncien: number | null };
  enLigne: boolean;
  /** Code received through a link, waiting for the activation screens. */
  codeRecu: CibleActivation | null;
  /** Server answer kept until the worker confirms "it's me". */
  brouillon: Activation | null;
  setBrouillon: (a: Activation | null) => void;
  recevoirLien: (url: string) => boolean;
  activer: (cible: CibleActivation) => Promise<Activation>;
  confirmer: (a: Activation) => Promise<void>;
  rafraichir: () => Promise<void>;
  terminerActivation: () => void;
  deconnecter: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('SessionProvider manquant');
  return s;
};

const RELANCE_MS = 15_000;

export function SessionProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('chargement');
  const [profil, setProfil] = useState<Profil | null>(null);
  const [parametres, setParametres] = useState<ParametresApp | null>(null);
  const [chantiers, setChantiers] = useState<ChantierMobile[]>([]);
  const [etatServeur, setEtatServeur] = useState<Etat | null>(null);
  const [file, setFile] = useState({ nombre: 0, plusAncien: null as number | null });
  const [enLigne, setEnLigne] = useState(true);
  const [codeRecu, setCodeRecu] = useState<CibleActivation | null>(null);
  const [brouillon, setBrouillon] = useState<Activation | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const revoquer = useCallback(() => setPhase('revoque'), []);

  const rafraichir = useCallback(async () => {
    if (phaseRef.current !== 'pret') return;
    try {
      const [moi, ch] = await Promise.all([appel<Moi>('/moi'), appel<{ chantiers: ChantierMobile[] }>('/chantiers')]);
      setProfil(moi.intervenant);
      setParametres({ ...moi.parametres, versionMinimale: moi.versionMinimale });
      setEtatServeur(moi.etat);
      setChantiers(ch.chantiers);
      setEnLigne(true);
      // A clock event accepted meanwhile changes the state: let the queue settle first.
      setFile(await enAttente());
      await ecrireJson('profil', moi.intervenant);
      await ecrireJson('parametres', { ...moi.parametres, versionMinimale: moi.versionMinimale });
      await ecrireCache('chantiers', ch.chantiers);
      await ecrireCache('etat', moi.etat);
      // Reminders follow the fresh site list and IN / OUT state (no-op without the permissions).
      void surveiller(ch.chantiers).catch((e: unknown) => console.warn("rappels: surveiller", e));
      void majRappelSoir(moi.parametres.heureRappelOut).catch(() => undefined);
    } catch (e) {
      if (e instanceof ErreurApi && e.status === 401) revoquer();
      else if (e instanceof ErreurApi && e.status === null) setEnLigne(false);
    }
  }, [revoquer]);

  // Start: cached data first (works offline), then the server.
  useEffect(() => {
    void (async () => {
      if (!(await lire('jeton'))) return setPhase('activation');
      if (!(await lire('pinHash'))) return setPhase('configuration');
      setProfil(await lireJson<Profil>('profil'));
      setParametres(await lireJson<ParametresApp>('parametres'));
      setChantiers((await lireCache<ChantierMobile[]>('chantiers')) ?? []);
      setEtatServeur(await lireCache<Etat>('etat'));
      setFile(await enAttente());
      setPhase('pret');
    })();
  }, []);

  useEffect(() => {
    if (phase !== 'pret') return;
    void rafraichir();
    void envoyer();
    const stop = ecouterFile(async (e) => {
      if (e.revoque) revoquer();
      setFile(await enAttente());
      // The server answered: back online, and its view of IN/OUT changed.
      if (e.envoye) {
        setEnLigne(true);
        void rafraichir();
      }
    });
    const t = setInterval(() => void envoyer(), RELANCE_MS);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        void envoyer(true);
        void rafraichir();
      }
    });
    return () => {
      stop();
      clearInterval(t);
      sub.remove();
    };
  }, [phase, rafraichir, revoquer]);

  const recevoirLien = useCallback((url: string) => {
    const cible = lireActivation(url);
    if (cible) setCodeRecu(cible);
    return !!cible;
  }, []);

  const activer = useCallback(async (cible: CibleActivation): Promise<Activation> => {
    const base = (cible.serveur ?? (await serveurActuel())).replace(/\/+$/, '');
    const r = await appel<{ jeton: string; intervenant: Profil; parametres: ParametresApp }>('/activation', {
      base,
      jeton: null,
      body: { code: cible.code, plateforme: plateforme(), modele: undefined, versionApp: versionApp() },
    });
    return { serveur: base, ...r };
  }, []);

  /** Only after "Yes, it's me": the device token is stored. */
  const confirmer = useCallback(async (a: Activation) => {
    await toutEffacer();
    await viderBase();
    await ecrire('serveur', a.serveur);
    await ecrire('jeton', a.jeton);
    await ecrireJson('profil', a.intervenant);
    await ecrireJson('parametres', a.parametres);
    setProfil(a.intervenant);
    setParametres(a.parametres);
    setCodeRecu(null);
    setBrouillon(null);
    setPhase('configuration');
  }, []);

  const terminerActivation = useCallback(() => setPhase('pret'), []);

  const deconnecter = useCallback(async () => {
    await arreterRappels().catch(() => undefined);
    await toutEffacer();
    await viderBase();
    setProfil(null);
    setParametres(null);
    setChantiers([]);
    setEtatServeur(null);
    setPhase('activation');
  }, []);

  return (
    <Ctx.Provider value={{ phase, profil, parametres, chantiers, etatServeur, file, enLigne, codeRecu, brouillon, setBrouillon, recevoirLien, activer, confirmer, rafraichir, terminerActivation, deconnecter }}>
      {children}
    </Ctx.Provider>
  );
}
