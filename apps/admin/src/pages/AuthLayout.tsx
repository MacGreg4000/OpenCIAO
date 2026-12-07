import type { ReactNode } from 'react';
import { t } from '../lib/i18n';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="ob-card w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <img src="/logo.png" alt="" className="h-10 w-10 rounded-[13px]" />
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">{t.common.appName}</p>
            <h1 className="text-xl font-bold">{title}</h1>
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}
