import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { etatCourant, type EtatCourant } from '../logic/etat';
import {
  apresPointage,
  ETAT_VIDE,
  ID_RAPPEL_SOIR,
  ID_RECALCUL,
  rappelSoir,
  surEntree,
  surSortie,
  zonesASurveiller,
  type Decision,
  type EtatRappels,
  type NotifPlanifiee,
  type Sens,
} from '../logic/rappels';
import type { ChantierMobile } from '../logic/zone';
import type { Etat } from './api';
import { ecrireCache, lireCache } from './db';
import { i18n, initI18n } from './i18n';
import { evenementLocal, evenementServeur } from './pointer';

/**
 * Geofencing + local reminders (SPEC §8.4, lot 6). The phone watches the sites' zones itself:
 * no position is ever sent for this. A notification only opens the clocking confirmation.
 * Not available on the web preview nor in Expo Go (no background tasks there).
 */
export const TACHE_ZONES = 'pointage-zones';
export const CANAL = 'rappels';
export const rappelsDisponibles = Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

/** What a reminder carries, read back when it is tapped. */
export interface DonneesRappel {
  rappel: Sens;
  chantierId: string;
}

type Traduire = (cle: string, o?: Record<string, string>) => string;

async function textes(): Promise<Traduire> {
  if (!i18n.isInitialized) await initI18n();
  return (cle, o) => String(i18n.t(cle, o ?? {}));
}

/** Last known IN / OUT, from the server cache and the phone's own queue (works offline). */
async function etatPointage(): Promise<EtatCourant> {
  return etatCourant([evenementServeur(await lireCache<Etat>('etat')), await evenementLocal()]);
}

async function appliquer(d: Decision) {
  for (const id of d.annuler) await Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined);
  const t = await textes();
  for (const n of d.programmer) await programmer(n, t);
  await ecrireCache('rappels', d.etat);
}

async function programmer(n: NotifPlanifiee, t: Traduire) {
  const cle = n.sens === 'IN' ? (n.rang === 0 ? 'rappels.arrivee' : 'rappels.toujoursPasIn') : n.rang === 0 ? 'rappels.depart' : 'rappels.toujoursPasOut';
  const data: DonneesRappel = { rappel: n.sens, chantierId: n.chantierId };
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: {
      title: t(`${cle}Titre`, { chantier: n.chantierNom }),
      body: t(`${cle}Texte`, { chantier: n.chantierNom }),
      data: { ...data },
      sound: 'default',
      interruptionLevel: 'timeSensitive',
    },
    // Due now (or a few seconds ago): show it right away.
    trigger: n.quand <= Date.now() + 1_000 ? (Platform.OS === 'android' ? { channelId: CANAL } : null) : { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.quand, ...(Platform.OS === 'android' ? { channelId: CANAL } : {}) },
  });
}

if (rappelsDisponibles) {
  // Must be defined at start-up: iOS may relaunch the app in the background for a region event.
  TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(TACHE_ZONES, async ({ data, error }) => {
    if (error || !data) return;
    const { eventType, region } = data;
    if (region.identifier === ID_RECALCUL) {
      // Moved more than 5 km: watch the sites closest to the new place.
      if (eventType === Location.GeofencingEventType.Exit) await surveiller(null, true);
      return;
    }
    const chantier = ((await lireCache<ChantierMobile[]>('chantiers')) ?? []).find((c) => c.id === region.identifier);
    if (!chantier) return;
    const etat = (await lireCache<EtatRappels>('rappels')) ?? ETAT_VIDE;
    const pointage = await etatPointage();
    const now = Date.now();
    await appliquer(eventType === Location.GeofencingEventType.Enter ? surEntree(etat, chantier, pointage, now) : surSortie(etat, chantier, pointage, now));
  });

  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export interface PermissionsRappels {
  notifications: boolean;
  /** "Always": needed to be told about a zone while the app is closed. */
  positionToujours: boolean;
  /** False once refused for good: only the phone's settings can change it. */
  peutDemander: boolean;
}

export async function permissionsRappels(demander: boolean): Promise<PermissionsRappels> {
  if (!rappelsDisponibles) return { notifications: false, positionToujours: false, peutDemander: false };
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CANAL, { name: 'Rappels de pointage', importance: Notifications.AndroidImportance.HIGH });
  }
  let notif = await Notifications.getPermissionsAsync();
  if (!notif.granted && demander && notif.canAskAgain) notif = await Notifications.requestPermissionsAsync();
  let fond = await Location.getBackgroundPermissionsAsync();
  if (!fond.granted && demander && fond.canAskAgain) {
    // The system only offers "Always" once "While using" is granted.
    const avant = await Location.requestForegroundPermissionsAsync();
    if (avant.granted) await Location.requestBackgroundPermissionsAsync();
    // iOS may answer before it has stored the "Always" upgrade: read the real state back.
    await new Promise((r) => setTimeout(r, 400));
    fond = await Location.getBackgroundPermissionsAsync();
  }
  return { notifications: notif.granted, positionToujours: fond.granted, peutDemander: notif.canAskAgain && fond.canAskAgain };
}

/**
 * (Re)starts watching the closest sites. Called after each refresh of the site list; the regions
 * are only replaced when they change, since starting them again re-reports the zone you are in.
 */
export async function surveiller(chantiers: ChantierMobile[] | null, forcer = false): Promise<void> {
  if (!rappelsDisponibles) return;
  const liste = chantiers ?? (await lireCache<ChantierMobile[]>('chantiers')) ?? [];
  if (!(await Location.getBackgroundPermissionsAsync()).granted) return;
  const ici = await Location.getLastKnownPositionAsync().catch(() => null);
  const zones = zonesASurveiller(liste, ici ? { latitude: ici.coords.latitude, longitude: ici.coords.longitude } : null);
  const signature = zones.map((z) => `${z.identifier}:${z.latitude.toFixed(5)},${z.longitude.toFixed(5)},${z.radius}`).join('|');
  const enCours = await Location.hasStartedGeofencingAsync(TACHE_ZONES).catch(() => false);
  if (!forcer && enCours && signature === (await lireCache<string>('zonesSignature'))) return;
  if (zones.length === 0) {
    if (enCours) await Location.stopGeofencingAsync(TACHE_ZONES);
  } else {
    await Location.startGeofencingAsync(TACHE_ZONES, zones);
  }
  await ecrireCache('zonesSignature', signature);
}

/** After a clock event (even still queued): reminders over; the end-of-day one follows the state. */
export async function apresPointageRappels(heureRappelOut: string | undefined): Promise<void> {
  if (!rappelsDisponibles) return;
  await appliquer(apresPointage((await lireCache<EtatRappels>('rappels')) ?? ETAT_VIDE, Date.now()));
  await majRappelSoir(heureRappelOut);
}

/** IN still open at the organisation's hour (default 17:30): one local reminder. */
export async function majRappelSoir(heureRappelOut: string | undefined): Promise<void> {
  if (!rappelsDisponibles) return;
  const pointage = await etatPointage();
  const quand = rappelSoir(pointage, heureRappelOut ?? '17:30', new Date());
  await Notifications.cancelScheduledNotificationAsync(ID_RAPPEL_SOIR).catch(() => undefined);
  if (quand === null || !pointage.pointeIn || !(await Notifications.getPermissionsAsync()).granted) return;
  const t = await textes();
  const data: DonneesRappel = { rappel: 'OUT', chantierId: pointage.chantierId };
  await Notifications.scheduleNotificationAsync({
    identifier: ID_RAPPEL_SOIR,
    content: { title: t('rappels.soirTitre'), body: t('rappels.soirTexte', { chantier: pointage.chantierNom ?? '' }), data: { ...data }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: quand, ...(Platform.OS === 'android' ? { channelId: CANAL } : {}) },
  });
}

/** Settings: "send me a test notification". */
export async function notificationTest(): Promise<boolean> {
  if (!(await permissionsRappels(true)).notifications) return false;
  const t = await textes();
  await Notifications.scheduleNotificationAsync({
    content: { title: t('rappels.testTitre'), body: t('rappels.testTexte'), sound: 'default' },
    trigger: Platform.OS === 'android' ? { channelId: CANAL } : null,
  });
  return true;
}

/** Logout: nothing must keep watching or ringing. */
export async function arreterRappels(): Promise<void> {
  if (!rappelsDisponibles) return;
  if (await Location.hasStartedGeofencingAsync(TACHE_ZONES).catch(() => false)) await Location.stopGeofencingAsync(TACHE_ZONES);
  await Notifications.cancelAllScheduledNotificationsAsync();
}

/** Tap on a reminder → the Pointer tab, which opens the confirmation. Also when it launched the app. */
export function ecouterOuvertureRappel(ouvrir: (d: DonneesRappel) => void): () => void {
  if (!rappelsDisponibles) return () => undefined;
  const lire = (r: Notifications.NotificationResponse | null) => {
    const d = r?.notification.request.content.data as Partial<DonneesRappel> | undefined;
    if (d?.rappel === 'IN' || d?.rappel === 'OUT') ouvrir({ rappel: d.rappel, chantierId: String(d.chantierId ?? '') });
  };
  void Notifications.getLastNotificationResponseAsync().then((r) => {
    lire(r);
    void Notifications.clearLastNotificationResponseAsync();
  });
  const sub = Notifications.addNotificationResponseReceivedListener(lire);
  return () => sub.remove();
}
