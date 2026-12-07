import * as Crypto from 'expo-crypto';
import * as LocalAuthentication from 'expo-local-authentication';
import { Platform } from 'react-native';
import { attenteApresEchecsMs } from '../logic/pin';
import type { ParametresApp } from './api';
import { ecrire, effacer, lire } from './stockage';

/**
 * Identity check before clocking (SPEC §8.1, §8.3): Face ID / fingerprint, or the
 * 4-digit PIN as fallback. The PIN is stored salted and hashed in the Keychain.
 */
export type TypeBiometrie = 'faceId' | 'empreinte' | 'generique';

export async function biometrieDisponible(): Promise<TypeBiometrie | null> {
  if (Platform.OS === 'web') return null;
  if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return null;
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) return 'faceId';
  if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) return 'empreinte';
  return 'generique';
}

/** Biometrics chosen at activation and still available on the phone. */
export async function biometrieActive(): Promise<TypeBiometrie | null> {
  if ((await lire('biometrie')) !== 'oui') return null;
  return biometrieDisponible();
}

export const choisirBiometrie = (oui: boolean) => ecrire('biometrie', oui ? 'oui' : 'non');

/** Phone passcode is not accepted as fallback: our PIN is. */
export async function verifierBiometrie(message: string, annuler: string): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: message, cancelLabel: annuler, disableDeviceFallback: true });
  return r.success;
}

const empreinte = (sel: string, pin: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${sel}:${pin}`);

export async function definirPin(pin: string) {
  const sel = Crypto.randomUUID();
  await ecrire('pinSel', sel);
  await ecrire('pinHash', await empreinte(sel, pin));
  await effacer('pinEchecs');
}

interface Echecs {
  n: number;
  dernier: number;
}

async function lireEchecs(): Promise<Echecs> {
  try {
    return JSON.parse((await lire('pinEchecs')) ?? '') as Echecs;
  } catch {
    return { n: 0, dernier: 0 };
  }
}

/** Milliseconds to wait before the next try (0 = may try now). */
export async function attentePin(now = Date.now()): Promise<number> {
  const e = await lireEchecs();
  return Math.max(0, e.dernier + attenteApresEchecsMs(e.n) - now);
}

export async function verifierPin(pin: string): Promise<{ ok: true } | { ok: false; attenteMs: number }> {
  const attente = await attentePin();
  if (attente > 0) return { ok: false, attenteMs: attente };
  const [sel, hash] = [await lire('pinSel'), await lire('pinHash')];
  if (sel && hash && (await empreinte(sel, pin)) === hash) {
    await effacer('pinEchecs');
    return { ok: true };
  }
  const e = await lireEchecs();
  await ecrire('pinEchecs', JSON.stringify({ n: e.n + 1, dernier: Date.now() }));
  return { ok: false, attenteMs: await attentePin() };
}

const jour = () => new Date().toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' });

/** UNE_FOIS_PAR_JOUR: one check per calendar day; CHAQUE_POINTAGE: every time. */
export async function identificationNecessaire(p: ParametresApp | null): Promise<boolean> {
  if (p?.biometrie !== 'UNE_FOIS_PAR_JOUR') return true;
  return (await lire('derniereAuthJour')) !== jour();
}

export const marquerIdentifie = () => ecrire('derniereAuthJour', jour());
