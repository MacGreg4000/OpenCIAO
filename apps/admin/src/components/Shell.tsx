import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Link } from 'react-router';
import { api, type Me } from '../lib/api';

const NAV: { to: string; libelle: string; icone: string }[] = [
  { to: '/', libelle: 'Présences', icone: '●' },
  { to: '/intervenants', libelle: 'Intervenants', icone: '👷' },
  { to: '/employeurs', libelle: 'Employeurs', icone: '🏢' },
  { to: '/chantiers', libelle: 'Chantiers', icone: '📍' },
  { to: '/anomalies', libelle: 'Anomalies', icone: '⚠' },
  { to: '/exports', libelle: 'Exports', icone: '⇩' },
  { to: '/journal', libelle: 'Journal', icone: '≡' },
  { to: '/synchronisation', libelle: 'Synchronisation', icone: '⇄' },
  { to: '/parametres', libelle: 'Paramètres', icone: '⚙' },
];

export const peutEcrire = (me: Me) => me.utilisateur.role === 'ADMIN' || me.utilisateur.role === 'SUPER_ADMIN';

/** Banner when OpenBTP sync has not succeeded for 15 min (SPEC §7.2). */
function BandeauSynchro() {
  const [alerte, setAlerte] = useState(false);
  useEffect(() => {
    const charger = () => api<{ alerte?: boolean }>('/synchro').then((r) => setAlerte(!!r.alerte)).catch(() => undefined);
    void charger();
    const id = setInterval(charger, 60_000);
    return () => clearInterval(id);
  }, []);
  if (!alerte) return null;
  return (
    <Link to="/synchronisation" className="mb-4 block rounded-row bg-attente/15 px-4 py-2.5 text-[13px] font-semibold text-amber-800 dark:text-amber-200">
      ⚠ Pas de synchronisation réussie avec OpenBTP depuis plus de 15 minutes. Le pointage continue de fonctionner. Voir le détail →
    </Link>
  );
}

export function Shell({ me, onLogout, children }: { me: Me; onLogout: () => void; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col gap-1 border-r border-white/60 bg-white/50 p-4 backdrop-blur-xl dark:border-blue-300/10 dark:bg-panel-dark/60 md:flex print:hidden">
        <div className="mb-6 flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-8 w-8 rounded-[10px]" />
          <span className="text-[15px] font-semibold">Pointage chantier</span>
        </div>
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `flex items-center gap-2 rounded-row px-3 py-2 text-[13px] font-semibold ${isActive ? 'bg-accent text-white shadow-[0_8px_20px_rgba(31,107,255,0.38)]' : 'text-gray-600 hover:bg-white/70 dark:text-gray-300 dark:hover:bg-white/5'}`
            }
          >
            <span aria-hidden className="w-4 text-center">{n.icone}</span>
            {n.libelle}
          </NavLink>
        ))}
        <div className="mt-auto space-y-2 border-t border-gray-200/60 pt-3 text-[12px] text-gray-500 dark:border-gray-700">
          <p className="font-semibold text-gray-700 dark:text-gray-200">{me.utilisateur.nom ?? me.utilisateur.email}</p>
          <p>
            {me.organisation.nom} · {me.utilisateur.role}
          </p>
          <p>
            ONSS :{' '}
            <span className={me.organisation.onssEnv === 'PRODUCTION' ? 'font-bold text-probleme' : 'font-semibold text-attente'}>
              {me.organisation.onssEnv === 'PRODUCTION' ? 'Production' : 'Simulation'}
            </span>
          </p>
          <button className="ob-btn w-full" onClick={onLogout}>Se déconnecter</button>
        </div>
      </aside>
      <div className="min-w-0 flex-1">
        <nav className="flex gap-1 overflow-x-auto border-b border-white/60 bg-white/50 p-2 md:hidden print:hidden">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => `whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold ${isActive ? 'bg-accent text-white' : 'text-gray-600'}`}>
              {n.libelle}
            </NavLink>
          ))}
        </nav>
        <main className="mx-auto max-w-6xl p-4 md:p-6">
          <BandeauSynchro />
          {children}
        </main>
      </div>
    </div>
  );
}
