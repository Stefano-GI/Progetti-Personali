import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// ── Canali Android ────────────────────────────────────────────────────────────
// 'messages'      → messaggi chat (priorità alta, suono, nessun banner se app aperta)
// 'default'       → tutte le altre notifiche (amicizia, gruppi, ecc.)

const setupNotificationHandler = () => {
  if (typeof Notifications.setNotificationHandler !== 'function') return;

  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data ?? {};
      const isMessage = data.type === 'new_message' || data.type === 'message_request';

      if (isMessage) {
        const { useChatStore } = require('@store');
        const activeChatId = useChatStore.getState().activeChat?.id;
        const isInSameChat = activeChatId && activeChatId === data?.chatId;

        return {
          shouldShowBanner: !isInSameChat,
          shouldShowList: !isInSameChat,
          shouldPlaySound: !isInSameChat,
          shouldSetBadge: false,
        };
      }

      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      };
    },
  });
};

/**
 * Registra il dispositivo per le notifiche push.
 * Ritorna il token Expo oppure null se:
 *  - non è un dispositivo fisico
 *  - il permesso è negato
 *  - il server Expo è temporaneamente non disponibile (503/SERVICE_UNAVAILABLE)
 *
 * NON lancia mai eccezioni: tutti gli errori vengono loggati e la funzione
 * ritorna null, così l'auth e l'init dell'app non vengono bloccati.
 */
export const registerForPushNotificationsAsync = async (): Promise<string | null> => {
  try {
    setupNotificationHandler();

    if (!Device.isDevice) {
      console.log('[pushToken] Usa un dispositivo fisico per le notifiche push');
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('[pushToken] Permesso notifiche negato');
      return null;
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Messaggi',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 150, 100, 150],
        lightColor: '#7C3AED',
        sound: 'default',
        showBadge: false,
      });

      await Notifications.setNotificationChannelAsync('default', {
        name: 'Notifiche',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#7C3AED',
      });
    }

    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: Constants.expoConfig?.extra?.eas?.projectId,
    });

    return tokenData.data;

  } catch (err: any) {
    // Errori transitori (503, server overload, Expo Go SDK 53) → non bloccare l'app
    const msg: string = err?.message ?? String(err);
    const isTransient =
      msg.includes('SERVICE_UNAVAILABLE') ||
      msg.includes('503') ||
      msg.includes('no healthy upstream') ||
      msg.includes('temporarily unavailable') ||
      msg.includes('Expo Go') ||       // rimosso da Expo Go SDK 53
      msg.includes('expo-platform') || // header mancante in dev/Expo Go
      msg.includes('Must specify');    // variante dello stesso errore

    if (isTransient) {
      console.warn('[pushToken] Server push non disponibile (transitorio), continuo senza token:', msg);
    } else {
      console.warn('[pushToken] Errore registrazione notifiche:', msg);
    }
    return null;
  }
};