// src/services/settings/settingsService.ts
// Salva e carica le impostazioni utente su Firestore

import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../firebase/config';

export interface UserSettings {
  // Notifiche
  pushNotifications: boolean;
  emailNotifications: boolean;
  groupInviteNotifications: boolean;
  outingReminderNotifications: boolean;

  // Privacy
  locationSharing: boolean;
  profileVisible: boolean;
  showOnlineStatus: boolean;
  privateFriends: boolean;   // se true, la lista amici è nascosta agli altri

  // Preferenze ricerca
  maxDistanceKm: number;        // raggio ricerca persone/gruppi
  preferredAgeMin: number;
  preferredAgeMax: number;

  // Gruppo
  groupRadiusKm: number;        // raggio visibilità gruppi creati
  eventsRadiusKm: number;        // raggio visualizzazione eventi
  itineraryRadiusKm: number;    // raggio ricerca luoghi per itinerario
  showSuggestedGroups: boolean;

  // App
  darkMode: boolean;
  language: 'it' | 'en';
}

export const DEFAULT_SETTINGS: UserSettings = {
  pushNotifications: true,
  emailNotifications: false,
  groupInviteNotifications: true,
  outingReminderNotifications: true,
  locationSharing: true,
  profileVisible: true,
  showOnlineStatus: true,
  privateFriends: false,
  maxDistanceKm: 20,
  preferredAgeMin: 18,
  preferredAgeMax: 40,
  groupRadiusKm: 20,
  eventsRadiusKm: 30,
  itineraryRadiusKm: 5,
  showSuggestedGroups: true,
  darkMode: true,
  language: 'it',
};

// Carica impostazioni da Firestore
export async function loadSettings(userId: string): Promise<UserSettings> {
  try {
    const snap = await getDoc(doc(db, 'userSettings', userId));
    if (snap.exists()) {
      return { ...DEFAULT_SETTINGS, ...snap.data() } as UserSettings;
    }
    // Prima volta: salva i default
    await setDoc(doc(db, 'userSettings', userId), DEFAULT_SETTINGS);
    return DEFAULT_SETTINGS;
  } catch (e) {
    console.log('[settingsService] Errore loadSettings:', e);
    return DEFAULT_SETTINGS;
  }
}

// Salva impostazioni su Firestore
export async function saveSettings(userId: string, settings: Partial<UserSettings>): Promise<void> {
  try {
    await setDoc(doc(db, 'userSettings', userId), settings, { merge: true });
  } catch (e) {
    console.log('[settingsService] Errore saveSettings:', e);
    throw e;
  }
}

// Aggiorna un singolo campo
export async function updateSetting<K extends keyof UserSettings>(
  userId: string,
  key: K,
  value: UserSettings[K]
): Promise<void> {
  try {
    await updateDoc(doc(db, 'userSettings', userId), { [key]: value });
  } catch (e) {
    // Se il documento non esiste ancora, crealo
    await setDoc(doc(db, 'userSettings', userId), { [key]: value }, { merge: true });
  }
}
