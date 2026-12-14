import { Redirect, router, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { BarreOnglets } from '../../components/BarreOnglets';
import { Fond } from '../../components/ui';
import { versionApp } from '../../lib/api';
import { ecouterOuvertureRappel } from '../../lib/rappels';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { versionInferieure } from '../../logic/version';

export default function Onglets() {
  const { t } = useTranslation();
  const th = useTheme();
  const s = useSession();
  const pret = s.phase === 'pret';
  useEffect(() => {
    if (!pret) return;
    return ecouterOuvertureRappel((d) => router.navigate({ pathname: '/', params: { rappel: d.rappel, n: String(Date.now()) } }));
  }, [pret]);
  // Entry gate: "/" is this group; every other state has its own screen.
  if (s.phase === 'chargement')
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.fond }}>
        <Fond />
        <ActivityIndicator color={th.accent} size="large" />
      </View>
    );
  if (s.parametres?.versionMinimale && versionInferieure(versionApp(), s.parametres.versionMinimale)) return <Redirect href="/mise-a-jour" />;
  if (s.phase === 'activation') return <Redirect href="/activation" />;
  if (s.phase === 'configuration') return <Redirect href="/activation/pin" />;
  if (s.phase === 'revoque') return <Redirect href="/revoque" />;
  return (
    <Tabs tabBar={(p) => <BarreOnglets {...p} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: th.fond } }}>
      <Tabs.Screen name="index" options={{ title: t('onglets.pointer') }} />
      <Tabs.Screen name="historique" options={{ title: t('onglets.historique') }} />
      <Tabs.Screen name="chantiers" options={{ title: t('onglets.chantiers') }} />
      <Tabs.Screen name="reglages" options={{ title: t('onglets.reglages') }} />
    </Tabs>
  );
}
