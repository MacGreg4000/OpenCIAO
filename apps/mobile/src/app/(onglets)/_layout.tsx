import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Text, View } from 'react-native';
import { versionApp } from '../../lib/api';
import { useSession } from '../../lib/session';
import { useTheme } from '../../lib/theme';
import { versionInferieure } from '../../logic/version';

const icone = (e: string) => () => <Text style={{ fontSize: 22 }}>{e}</Text>;

export default function Onglets() {
  const { t } = useTranslation();
  const th = useTheme();
  const s = useSession();
  // Entry gate: "/" is this group; every other state has its own screen.
  if (s.phase === 'chargement')
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: th.fond }}>
        <ActivityIndicator color={th.accent} />
      </View>
    );
  if (s.parametres?.versionMinimale && versionInferieure(versionApp(), s.parametres.versionMinimale)) return <Redirect href="/mise-a-jour" />;
  if (s.phase === 'activation') return <Redirect href="/activation" />;
  if (s.phase === 'configuration') return <Redirect href="/activation/pin" />;
  if (s.phase === 'revoque') return <Redirect href="/revoque" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: th.accent,
        tabBarInactiveTintColor: th.texteDoux,
        tabBarStyle: { backgroundColor: th.panneau, borderTopColor: th.bordure, height: 64, paddingBottom: 8 },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('onglets.pointer'), tabBarIcon: icone('⏱️') }} />
      <Tabs.Screen name="historique" options={{ title: t('onglets.historique'), tabBarIcon: icone('📋') }} />
      <Tabs.Screen name="chantiers" options={{ title: t('onglets.chantiers'), tabBarIcon: icone('🏗️') }} />
      <Tabs.Screen name="reglages" options={{ title: t('onglets.reglages'), tabBarIcon: icone('⚙️') }} />
    </Tabs>
  );
}
