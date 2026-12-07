import Constants from 'expo-constants';

/** Server that serves the universal links (same as the build's default server). */
export const serveurDuLien = () => ((Constants.expoConfig?.extra?.serverUrlParDefaut as string | undefined) ?? 'http://localhost:4000').replace(/\/+$/, '');
