import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { serveurDuLien } from '../../lib/lien';
import { useSession } from '../../lib/session';

/** Universal link https://server/activer/CODE opened on a phone that has the app. */
export default function LienActivation() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const s = useSession();
  useEffect(() => {
    if (code) s.recevoirLien(`${serveurDuLien()}/activer/${code}`);
  }, [code]);
  if (s.phase === 'pret') return <Redirect href="/" />;
  return <Redirect href="/activation/code" />;
}
