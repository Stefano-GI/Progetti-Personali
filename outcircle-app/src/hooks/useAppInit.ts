/**
 * useAppInit.ts
 * Centralizza tutta la logica di inizializzazione app (GPS, push token,
 * presenza, migrazione dati, settings) fuori dall'AppNavigator.
 * Rispetta il Single Responsibility Principle.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { updateUserLocation } from '@services/firebase/profileService';
import { initPresence, setOffline } from '@services/chat/presenceService';
import { initChatCache } from '@services/chat/chatCacheService';
import { registerForPushNotificationsAsync } from '@services/notifications/pushNotificationService';
import { subscribeToChats } from '@services/firebase/chatService';
import { useSettingsStore } from '@store/settingsStore';
import { useChatUnreadStore } from '@store';
import { logger } from '@utils/logger';
import { seedMissions } from '@screens/scripts/seedMissions';

// Chiave AsyncStorage: cambia versione se aggiungi missioni nuove e vuoi forzare il re-seed
const MISSIONS_SEEDED_KEY = 'missions_seeded_v3';

export function useAppInit(userId: string | undefined) {
  const { loadFromFirebase: loadSettings } = useSettingsStore();
  const appStateRef = useRef(AppState.currentState);

  // Init cache SQLite locale (stile WhatsApp) — una volta per userId
  // Si riesegue automaticamente al cambio account (userId cambia)
  // Deve essere eseguita prima di qualunque subscribeToMessages/subscribeToChats
  const [cacheReady, setCacheReady] = useState(false);
  useEffect(() => {
    if (!userId) return;
    setCacheReady(false);
    initChatCache(userId)
      .then(() => setCacheReady(true))
      .catch((e) => { logger.warn('useAppInit/initChatCache')(e); setCacheReady(true); });
  }, [userId]);

  // Migrazione displayNameLower — ogni utente aggiorna SOLO il proprio documento.
  // La funzione globale (tutti gli utenti) richiederebbe Admin SDK.
  useEffect(() => {
    if (!userId) return;
    // Aggiorna solo il proprio profilo se displayNameLower manca
    import('@services/firebase/profileService').then(({ getUserProfile, updateUserProfile }) => {
      getUserProfile(userId).then(profile => {
        if (profile?.displayName && !(profile as any).displayNameLower) {
          updateUserProfile(userId, {
            displayNameLower: profile.displayName.toLowerCase().trim(),
          } as any).catch(() => {});
        }
      }).catch(() => {});
    }).catch(() => {});
  }, [userId]);

  // Seed missioni su Firestore (una tantum al primo avvio)
  // Per forzare un re-seed (es. nuove missioni), cambia MISSIONS_SEEDED_KEY sopra
  useEffect(() => {
    AsyncStorage.getItem(MISSIONS_SEEDED_KEY).then(done => {
      if (done === 'true') return;
      seedMissions()
        .then(() => AsyncStorage.setItem(MISSIONS_SEEDED_KEY, 'true'))
        .catch(logger.warn('useAppInit/seedMissions'));
    });
  }, []);

  // Settings: carica all'avvio + ogni volta che l'app torna in foreground
  useEffect(() => {
    if (!userId) return;

    loadSettings(userId).catch(logger.warn('useAppInit/loadSettings'));

    const sub = AppState.addEventListener('change', nextState => {
      if (appStateRef.current !== 'active' && nextState === 'active') {
        loadSettings(userId).catch(logger.warn('useAppInit/loadSettings(resume)'));
      }
      appStateRef.current = nextState;
    });

    return () => sub.remove();
  }, [userId]);

  // ── Subscription globale alle chat ──────────────────────────────────────────
  // Gira sempre (non solo quando si è nella tab Chat) → badge e notifiche
  // in-app funzionano da qualsiasi schermata.
  const { setChatUnreadCount } = useChatUnreadStore();
  useEffect(() => {
    if (!userId || !cacheReady) return;
    const unsub = subscribeToChats(
      userId,
      rooms => {
        const total = rooms.reduce((acc, r) => acc + (r.unreadCount?.[userId] ?? 0), 0);
        setChatUnreadCount(total);
      },
      err => logger.warn('useAppInit/subscribeToChats')(err),
    );
    return () => unsub();
  }, [userId, cacheReady]);

  // Push token
  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const token = await registerForPushNotificationsAsync();
        if (token) {
          await updateDoc(doc(db, 'users', userId), { pushToken: token });
        }
      } catch (err) {
        logger.warn('useAppInit/pushToken')(err);
      }
    })();
  }, [userId]);

  // Presenza realtime
  useEffect(() => {
    if (!userId) return;
    initPresence(userId).catch(logger.warn('useAppInit/initPresence'));
    // NON chiamare setOffline nel cleanup: initPresence usa sessionVersion
    // per gestire internamente le race condition. setOffline va solo al logout esplicito.
  }, [userId]);

  // Aggiornamento posizione GPS
  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        const cached = await AsyncStorage.getItem('scopri_last_location');
        if (cached) {
          const coords = JSON.parse(cached);
          updateUserLocation(userId, coords.latitude, coords.longitude)
            .catch(logger.warn('useAppInit/updateLocation(cache)'));
        }

        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then(async loc => {
            const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
            await AsyncStorage.setItem('scopri_last_location', JSON.stringify(coords));
            await updateUserLocation(userId, coords.latitude, coords.longitude);
          })
          .catch((err: any) => {
            // kCLErrorDomain error 0 = GPS temporaneamente non disponibile (normale su iOS)
            // kCLErrorDomain error 1 = permesso negato (già gestito sopra)
            // Questi non sono errori critici — logghiamo solo se inattesi
            const msg: string = err?.message ?? String(err);
            if (!msg.includes('kCLErrorDomain') && !msg.includes('Cannot obtain current location')) {
              logger.warn('useAppInit/updateLocation(fresh)')(err);
            }
          });
      } catch (err) {
        logger.warn('useAppInit/gps')(err);
      }
    })();
  }, [userId]);
}