import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ApiError } from '../lib/api';

export function useApi<T>(charger: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const recharger = useCallback(async () => {
    setChargement(true);
    try {
      setData(await charger());
      setErreur(null);
    } catch (e) {
      setErreur(messageErreur(e));
    } finally {
      setChargement(false);
    }
  }, deps);
  useEffect(() => {
    void recharger();
  }, [recharger]);
  return { data, erreur, chargement, recharger, setData };
}

export const messageErreur = (e: unknown) => (e instanceof ApiError ? e.message : 'Erreur réseau. Réessaie.');

export function Page({ titre, sousTitre, actions, children }: { titre: ReactNode; sousTitre?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{titre}</h1>
          {sousTitre && <p className="text-[13px] text-gray-500">{sousTitre}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Carte({ titre, actions, children, className = '' }: { titre?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`ob-card ${className}`}>
      {(titre || actions) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {titre && <h2 className="text-[15px] font-bold">{titre}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const TONS = {
  ok: 'bg-ok/15 text-emerald-700 dark:text-emerald-300',
  attente: 'bg-attente/15 text-amber-700 dark:text-amber-300',
  probleme: 'bg-probleme/15 text-rose-700 dark:text-rose-300',
  accent: 'bg-accent/15 text-accent dark:text-blue-300',
  neutre: 'bg-gray-500/10 text-gray-600 dark:text-gray-300',
};

export function Badge({ ton = 'neutre', children }: { ton?: keyof typeof TONS; children: ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${TONS[ton]}`}>{children}</span>;
}

export const BadgeOpenbtp = () => <Badge ton="accent">OpenBTP</Badge>;

export function Erreur({ children }: { children: ReactNode }) {
  return children ? <p className="ob-error" role="alert">{children}</p> : null;
}

export function Chargement() {
  return <p className="py-6 text-center text-[13px] text-gray-500">Chargement…</p>;
}

export function Vide({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-gray-500">{children}</p>;
}

export function Champ({ label, children, aide, verrou }: { label: string; children: ReactNode; aide?: ReactNode; verrou?: boolean }) {
  return (
    <label className="block">
      <span className="ob-label">
        {label} {verrou && <span className="font-normal text-gray-400" title="Se modifie dans OpenBTP">· OpenBTP</span>}
      </span>
      {children}
      {aide && <span className="mt-1 block text-[12px] text-gray-500">{aide}</span>}
    </label>
  );
}

/**
 * Rendered on <body> (a card's backdrop-filter would otherwise trap a fixed overlay).
 * While open, printing shows only the dialog (QR sheets).
 */
export function Modale({ titre, onFermer, children, large }: { titre: string; onFermer: () => void; children: ReactNode; large?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onFermer();
    window.addEventListener('keydown', k);
    document.body.classList.add('modale-ouverte');
    return () => {
      window.removeEventListener('keydown', k);
      document.body.classList.remove('modale-ouverte');
    };
  }, [onFermer]);
  return createPortal(
    <div className="modale fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-marine/40 p-4 backdrop-blur-sm print:static print:bg-white print:p-0" onMouseDown={(e) => e.target === e.currentTarget && onFermer()}>
      <div role="dialog" aria-modal="true" aria-label={titre} className={`ob-card mt-10 w-full ${large ? 'max-w-3xl' : 'max-w-lg'} print:mt-0 print:border-0 print:shadow-none`}>
        <div className="mb-4 flex items-center justify-between print:hidden">
          <h2 className="text-lg font-bold">{titre}</h2>
          <button className="ob-btn min-h-[32px] px-3" onClick={onFermer} aria-label="Fermer">✕</button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** Simple table with sticky header. */
export function Tableau({ entetes, children }: { entetes: ReactNode[]; children: ReactNode }) {
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
        <thead>
          <tr>
            {entetes.map((h, i) => (
              <th key={i} className="whitespace-nowrap border-b border-gray-200 px-2 py-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:border-gray-700">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:border-b [&_td]:border-gray-100 [&_td]:px-2 [&_td]:py-2.5 dark:[&_td]:border-gray-800">{children}</tbody>
      </table>
    </div>
  );
}
