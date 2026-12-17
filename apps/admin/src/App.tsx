import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { Shell } from './components/Shell';
import { api, ApiError, type Etape, type Me } from './lib/api';
import { Anomalies } from './pages/Anomalies';
import { ChantierFiche } from './pages/ChantierFiche';
import { Chantiers } from './pages/Chantiers';
import { Employeurs } from './pages/Employeurs';
import { Exports } from './pages/Exports';
import { IntervenantFiche } from './pages/IntervenantFiche';
import { Intervenants } from './pages/Intervenants';
import { Journal } from './pages/Journal';
import { Login } from './pages/Login';
import { Parametres } from './pages/Parametres';
import { Presences } from './pages/Presences';
import { Activer, ChantierPublic } from './pages/Publique';
import { Synchronisation } from './pages/Synchronisation';
import { Totp } from './pages/Totp';

type State = { screen: 'loading' } | { screen: 'login' } | { screen: 'totp'; etape: Exclude<Etape, 'OK'> } | { screen: 'app'; me: Me };

function Admin() {
  const [state, setState] = useState<State>({ screen: 'loading' });

  async function loadMe() {
    try {
      setState({ screen: 'app', me: await api<Me>('/auth/me') });
    } catch (e) {
      setState({ screen: 'login' });
      if (!(e instanceof ApiError)) console.error(e);
    }
  }

  useEffect(() => {
    void loadMe();
  }, []);

  function afterStep(etape: Etape) {
    if (etape === 'OK') void loadMe();
    else setState({ screen: 'totp', etape });
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    setState({ screen: 'login' });
  }

  switch (state.screen) {
    case 'loading':
      return null;
    case 'login':
      return <Login onDone={afterStep} />;
    case 'totp':
      return <Totp etape={state.etape} onDone={afterStep} onCancel={logout} />;
    case 'app': {
      const me = state.me;
      return (
        <Shell me={me} onLogout={logout}>
          <Routes>
            <Route index element={<Presences />} />
            <Route path="intervenants" element={<Intervenants me={me} />} />
            <Route path="intervenants/:id" element={<IntervenantFiche me={me} />} />
            <Route path="employeurs" element={<Employeurs me={me} />} />
            <Route path="chantiers" element={<Chantiers me={me} />} />
            <Route path="chantiers/:id" element={<ChantierFiche me={me} />} />
            <Route path="synchronisation" element={<Synchronisation me={me} />} />
            <Route path="anomalies" element={<Anomalies me={me} />} />
            <Route path="exports" element={<Exports />} />
            <Route path="journal" element={<Journal />} />
            <Route path="parametres" element={<Parametres me={me} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      );
    }
  }
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Public pages behind activation links and site QR codes. */}
        <Route path="/activer/:code" element={<Activer />} />
        <Route path="/chantier/:id" element={<ChantierPublic />} />
        <Route path="/*" element={<Admin />} />
      </Routes>
    </BrowserRouter>
  );
}
