import 'react-native-gesture-handler';
import React, { useEffect, useState, useRef } from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View, ActivityIndicator, Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useNavigationContainerRef } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from './src/services/firebase/config';

import { AppNavigator } from './src/navigation/AppNavigator';
import { AuthService } from './src/services/firebase';
import { useAuthStore } from './src/store';
import { ErrorBoundary } from './src/navigation/ErrorBoundary';
import { AppModalProvider } from './src/components/common';
import EmailVerificationScreen from './src/screens/auth/EmailVerificationScreen';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

function normalizeUserProfile(profile: any): any {
  const arrayFields = [
    'interests', 'badges', 'connections', 'groups', 'outings',
    'upcomingOutings', 'pastOutings', 'members', 'personality',
    'completedMissions', 'pendingRequests', 'blockedUsers', 'matches',
  ];
  const normalized = { ...profile };
  for (const field of arrayFields) {
    if (!Array.isArray(normalized[field])) {
      normalized[field] = normalized[field] && typeof normalized[field] === 'object'
        ? Object.values(normalized[field])
        : [];
    }
  }
  return normalized;
}

async function registerForPushNotificationsAsync() {
  let token;
  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return;
    token = (await Notifications.getExpoPushTokenAsync({
      projectId: Constants.expoConfig?.extra?.eas?.projectId ?? 'IL_TUO_PROJECT_ID_EAS',
    })).data;
  }
  if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
  return token;
}

export default function App() {
  const { setUser } = useAuthStore();
  const [isReady, setIsReady]                     = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const navigationRef = useNavigationContainerRef();
  const routeNameRef  = useRef<any>();

  // Manteniamo il ref all'utente Firebase per il polling manuale.
  // onAuthStateChanged NON si riattiva quando cambia solo emailVerified —
  // serve questo bridge per far sapere ad App.tsx che la verifica è avvenuta.
  const firebaseUserRef = useRef<any>(null);

  const notificationListener = useRef<any>();
  const responseListener     = useRef<any>();

  // Carica profilo e porta nell'app dopo verifica confermata
  const handleVerifiedUser = async (freshUser: any) => {
    setNeedsVerification(false);
    try {
      const userProfile = await AuthService.getUserProfile(freshUser.uid);
      if (userProfile) {
        setUser(normalizeUserProfile(userProfile));
        try {
          const token = await registerForPushNotificationsAsync();
          if (token) {
            await updateDoc(doc(db, 'users', freshUser.uid), { pushToken: token });
          }
        } catch {}
      }
    } catch (e) {
      console.log('[App] handleVerifiedUser error:', e);
    }
  };

  // Bridge callback passato a EmailVerificationScreen.
  // Quando l'utente clicca "Ho già verificato" o il polling rileva la verifica,
  // questa funzione fa reload() e — se emailVerified è true — porta nell'app.
  // È necessario perché onAuthStateChanged non si riattiva al cambio di emailVerified.
  const handleCheckVerification = async (): Promise<boolean> => {
    try {
      const u = firebaseUserRef.current;
      if (!u) return false;
      await u.reload();
      if (u.emailVerified) {
        await handleVerifiedUser(u);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    const unsubscribe = AuthService.onAuthStateChange(async (firebaseUser) => {
      try {
        if (firebaseUser) {
          firebaseUserRef.current = firebaseUser;
          await firebaseUser.reload();

          if (!firebaseUser.emailVerified) {
            // Email non verificata: blocca l'accesso e mostra la schermata dedicata
            setUser(null);
            setNeedsVerification(true);
          } else {
            // Email già verificata (es. login successivo): entra nell'app
            await handleVerifiedUser(firebaseUser);
          }
        } else {
          firebaseUserRef.current = null;
          setUser(null);
          setNeedsVerification(false);
        }
      } catch (error: any) {
        console.log('[App] Errore auth: ' + String(error?.message ?? error));
        setUser(null);
        setNeedsVerification(false);
      } finally {
        setIsReady(true);
      }
    });

    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notifica ricevuta in foreground:', notification);
    });

    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      const data = response.notification.request.content.data;
      if (data?.screen) {
        // @ts-ignore
        navigationRef.current?.navigate(data.screen, data.params);
      }
    });

    return () => {
      unsubscribe();
      if (notificationListener.current) notificationListener.current.remove();
      if (responseListener.current) responseListener.current.remove();
    };
  }, [setUser]);

  useEffect(() => {
    if (isReady && navigationRef.current) {
      const state = navigationRef.current.getRootState();
      if (state) routeNameRef.current = navigationRef.current.getCurrentRoute()?.name;
    }
  }, [isReady]);

  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#7C3AED" />
      </View>
    );
  }

  // Utente loggato ma email non verificata
  if (needsVerification) {
    return (
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <AppModalProvider>
            <StatusBar style="light" />
            {/* onCheckVerification è il bridge che permette a EmailVerificationScreen
                di notificare App.tsx che la verifica è avvenuta, senza dipendere
                da onAuthStateChanged che non si riattiva per questo caso */}
            <EmailVerificationScreen onCheckVerification={handleCheckVerification} />
          </AppModalProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppModalProvider>
          <StatusBar style="light" />
          <ErrorBoundary>
            <AppNavigator
              ref={navigationRef}
              onStateChange={() => {
                const cur = navigationRef.current?.getCurrentRoute()?.name;
                if (routeNameRef.current !== cur) {
                  console.log('[Nav] ' + cur);
                  routeNameRef.current = cur;
                }
              }}
            />
          </ErrorBoundary>
        </AppModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: { flex: 1, backgroundColor: '#080808', justifyContent: 'center', alignItems: 'center' },
});