import { useEffect, useState } from 'react';
import { api, ApiError, type Etape, type Me } from './lib/api';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Totp } from './pages/Totp';

type State = { screen: 'loading' } | { screen: 'login' } | { screen: 'totp'; etape: Exclude<Etape, 'OK'> } | { screen: 'home'; me: Me };

export function App() {
  const [state, setState] = useState<State>({ screen: 'loading' });

  async function loadMe() {
    try {
      setState({ screen: 'home', me: await api<Me>('/auth/me') });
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
    case 'home':
      return <Home me={state.me} onLogout={logout} />;
  }
}
