import { useState, type FormEvent } from 'react';
import { api, ApiError, type Etape } from '../lib/api';
import { t } from '../lib/i18n';
import { AuthLayout } from './AuthLayout';

export function Login({ onDone }: { onDone: (etape: Etape) => void }) {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { etape } = await api<{ etape: Etape }>('/auth/login', { body: { email, motDePasse } });
      onDone(etape);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t.auth.tooMany : t.auth.invalid);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title={t.auth.title}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="ob-label" htmlFor="email">{t.auth.email}</label>
          <input id="email" className="ob-input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="ob-label" htmlFor="password">{t.auth.password}</label>
          <input id="password" className="ob-input" type="password" autoComplete="current-password" required value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
        </div>
        {error && <p className="ob-error" role="alert">{error}</p>}
        <button className="ob-btn-primary w-full" disabled={busy}>{t.auth.submit}</button>
      </form>
    </AuthLayout>
  );
}
