import type { Me } from '../lib/api';
import { t } from '../lib/i18n';

const NAV: (keyof typeof t.nav)[] = ['presences', 'intervenants', 'employeurs', 'chantiers', 'anomalies', 'exports', 'synchronisation', 'parametres'];

export function Home({ me, onLogout }: { me: Me; onLogout: () => void }) {
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 flex-col gap-1 border-r border-white/60 bg-white/50 p-4 backdrop-blur-xl dark:border-blue-300/10 dark:bg-panel-dark/60 md:flex">
        <div className="mb-6 flex items-center gap-2">
          <img src="/logo.png" alt="" className="h-8 w-8 rounded-[10px]" />
          <span className="text-[15px] font-semibold">{t.common.appName}</span>
        </div>
        {NAV.map((k, i) => (
          <span
            key={k}
            className={`rounded-row px-3 py-2 text-[13px] font-semibold ${i === 0 ? 'bg-accent text-white shadow-[0_8px_20px_rgba(31,107,255,0.38)]' : 'text-gray-500'}`}
          >
            {t.nav[k]}
          </span>
        ))}
      </aside>
      <main className="flex-1 p-6">
        <header className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">{t.home.welcome}{me.utilisateur.nom ? `, ${me.utilisateur.nom}` : ''}</h1>
            <p className="text-[13px] text-gray-500">
              {me.organisation.nom} · ONSS {me.organisation.onssEnv === 'PRODUCTION' ? 'Production' : 'Simulation'} · {me.utilisateur.role}
            </p>
          </div>
          <button className="ob-btn" onClick={onLogout}>{t.common.logout}</button>
        </header>
        <section className="ob-card">
          <p className="text-[15px] text-gray-600 dark:text-gray-300">{t.home.comingSoon}</p>
        </section>
      </main>
    </div>
  );
}
