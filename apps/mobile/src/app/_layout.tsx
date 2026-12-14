import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nextProvider } from 'react-i18next';
import { i18n, initI18n } from '../lib/i18n';
import '../lib/rappels'; // defines the geofencing task (iOS may start the app for it)
import { SessionProvider } from '../lib/session';
import { useTheme } from '../lib/theme';

export default function Racine() {
  const [pret, setPret] = useState(false);
  const t = useTheme();
  useEffect(() => {
    void initI18n().then(() => setPret(true));
  }, []);
  if (!pret)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: t.fond }}>
        <ActivityIndicator color={t.accent} />
      </View>
    );
  return (
    <I18nextProvider i18n={i18n}>
      <SafeAreaProvider>
        <SessionProvider>
          <StatusBar style={t.sombre ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.fond } }}>
            <Stack.Screen name="succes" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
          </Stack>
        </SessionProvider>
      </SafeAreaProvider>
    </I18nextProvider>
  );
}
