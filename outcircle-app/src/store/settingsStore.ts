// src/store/settingsStore.ts
// Store Zustand per le impostazioni utente — sincronizzato con Firebase

import { create } from 'zustand';
import { DEFAULT_SETTINGS, UserSettings, loadSettings, updateSetting } from '@services/settings/settingsService';

interface SettingsState {
  settings: UserSettings;
  isLoaded: boolean;
  isSaving: boolean;

  // Carica dal Firebase (chiamare all'avvio dopo login)
  loadFromFirebase: (userId: string) => Promise<void>;

  // Aggiorna un singolo setting — salva subito su Firebase
  updateSetting: <K extends keyof UserSettings>(
    userId: string,
    key: K,
    value: UserSettings[K]
  ) => Promise<void>;

  // Shortcut per i valori più usati nell'app
  getMaxDistanceKm: () => number;
  getGroupRadiusKm: () => number;
  getAgeRange: () => { min: number; max: number };
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  isLoaded: false,
  isSaving: false,

  loadFromFirebase: async (userId: string) => {
    try {
      const settings = await loadSettings(userId);
      set({ settings, isLoaded: true });
    } catch (e) {
      console.log('[settingsStore] Errore caricamento:', e);
      set({ isLoaded: true }); // usa defaults
    }
  },

  updateSetting: async (userId, key, value) => {
    // Aggiorna subito lo store locale (ottimistico)
    set(state => ({
      settings: { ...state.settings, [key]: value },
      isSaving: true,
    }));
    try {
      await updateSetting(userId, key, value);
    } catch (e) {
      console.log('[settingsStore] Errore salvataggio:', e);
    } finally {
      set({ isSaving: false });
    }
  },

  getMaxDistanceKm: () => get().settings.maxDistanceKm,
  getGroupRadiusKm: () => get().settings.groupRadiusKm,
  getAgeRange: () => ({
    min: get().settings.preferredAgeMin,
    max: get().settings.preferredAgeMax,
  }),
}));
