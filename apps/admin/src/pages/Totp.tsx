import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, type Etape } from '../lib/api';
import { t } from '../lib/i18n';
import { AuthLayout } from './AuthLayout';

interface Enrolement { qrCode: string; secret: string }

export function Totp({ etape, onDone, onCancel }: { etape: 'TOTP_ENROLEMENT' | 'TOTP_VERIFICATION'; onDone: (e: Etape) => void; onCancel: () => void }) {
  const [enrolement, setEnrolement] = useState<Enrolement | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (etape !== 'TOTP_ENROLEMENT') return;
    api<Enrolement>('/auth/totp/enrolement', { method: 'POST' }).then(setEnrolement, () => onCancel());
  }, [etape]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ etape: Etape }>('/auth/totp/verification', { body: { code } });
      onDone(res.etape);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401 && err.code !== 'TOTP_INVALIDE') return onCancel();
      setError(err instanceof ApiError && err.status === 429 ? t.auth.tooMany : t.auth.totpInvalid);
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout title={t.auth.totpTitle}>
      {etape === 'TOTP_ENROLEMENT' ? (
        <div className="mb-4 space-y-3">
          <p className="text-[13px] text-gray-600 dark:text-gray-300">{t.auth.totpEnrollIntro}</p>
          {enrolement && (
            <>
              <img src={enrolement.qrCode} alt="QR code" className="mx-auto h-48 w-48 rounded-row bg-white p-2" />
              <p className="break-all text-center font-mono text-[12px] text-gray-500">{enrolement.secret}</p>
            </>
          )}
        </div>
      ) : (
        <p className="mb-4 text-[13px] text-gray-600 dark:text-gray-300">{t.auth.totpPrompt}</p>
      )}
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="ob-label" htmlFor="code">{t.auth.totpCode}</label>
          <input
            id="code"
            className="ob-input text-center font-mono text-2xl tracking-[0.4em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        {error && <p className="ob-error" role="alert">{error}</p>}
        <button className="ob-btn-primary w-full" disabled={busy || code.length !== 6}>{t.auth.totpSubmit}</button>
        <button type="button" className="ob-btn w-full" onClick={onCancel}>{t.common.cancel}</button>
      </form>
    </AuthLayout>
  );
}
