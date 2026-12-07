import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Secrets (device token, PIN hash) in the Keychain / Keystore, this device only.
 * Web has no secure store: the web build is for development previews only.
 */
type Cle = 'jeton' | 'serveur' | 'pinHash' | 'pinSel' | 'profil' | 'parametres' | 'langue' | 'biometrie' | 'derniereAuthJour' | 'pinEchecs';

const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const web = Platform.OS === 'web';

export async function lire(cle: Cle): Promise<string | null> {
  if (web) return globalThis.localStorage?.getItem(`pointage.${cle}`) ?? null;
  return SecureStore.getItemAsync(cle, OPTIONS);
}

export async function ecrire(cle: Cle, valeur: string): Promise<void> {
  if (web) return void globalThis.localStorage?.setItem(`pointage.${cle}`, valeur);
  await SecureStore.setItemAsync(cle, valeur, OPTIONS);
}

export async function effacer(cle: Cle): Promise<void> {
  if (web) return void globalThis.localStorage?.removeItem(`pointage.${cle}`);
  await SecureStore.deleteItemAsync(cle, OPTIONS);
}

export async function lireJson<T>(cle: Cle): Promise<T | null> {
  const v = await lire(cle);
  try {
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export const ecrireJson = (cle: Cle, v: unknown) => ecrire(cle, JSON.stringify(v));

/** Everything tied to the activation (logout / revoked device). The language stays. */
export async function toutEffacer() {
  for (const c of ['jeton', 'serveur', 'pinHash', 'pinSel', 'profil', 'parametres', 'biometrie', 'derniereAuthJour', 'pinEchecs'] as Cle[]) await effacer(c);
}
