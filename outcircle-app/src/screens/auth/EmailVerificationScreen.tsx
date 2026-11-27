// EmailVerificationScreen.tsx
// App.tsx passa onCheckVerification: questo callback fa reload() del token Firebase
// e, se emailVerified=true, carica il profilo e rimuove needsVerification.
// onAuthStateChanged NON si riattiva al solo cambio di emailVerified — serve questo bridge.

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  ActivityIndicator, Animated, AppState, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { auth } from '@services/firebase/config';
import { sendEmailVerification } from 'firebase/auth';
import { AuthService } from '@services/firebase';
import { useAuthStore } from '@store';

interface Props {
  onCheckVerification: () => Promise<boolean>;
}

type ToastType = 'success' | 'error' | 'info';

const TOAST_CFG = {
  success: { bg: 'rgba(52,211,153,0.13)',  border: 'rgba(52,211,153,0.32)',  text: '#34D399', icon: 'checkmark-circle'   },
  error:   { bg: 'rgba(248,113,113,0.13)', border: 'rgba(248,113,113,0.32)', text: '#F87171', icon: 'alert-circle'        },
  info:    { bg: 'rgba(167,139,250,0.13)', border: 'rgba(167,139,250,0.32)', text: '#A78BFA', icon: 'information-circle'  },
} as const;

export default function EmailVerificationScreen({ onCheckVerification }: Props) {
  const { logout }        = useAuthStore();
  const [sending, setSending]     = useState(false);
  const [checking, setChecking]   = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [toast, setToast]         = useState<{ message: string; type: ToastType } | null>(null);

  const toastAnim   = useRef(new Animated.Value(0)).current;
  const toastTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollingRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const appStateRef = useRef(AppState.currentState);

  // ── Toast ─────────────────────────────────────────────────────────────────

  const showToast = useCallback((message: string, type: ToastType) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message, type });
    toastAnim.setValue(0);
    Animated.spring(toastAnim, { toValue: 1, useNativeDriver: true, tension: 120, friction: 10 }).start();
    toastTimer.current = setTimeout(() => {
      Animated.timing(toastAnim, { toValue: 0, duration: 220, useNativeDriver: true })
        .start(() => setToast(null));
    }, 3500);
  }, [toastAnim]);

  // ── Polling + foreground ──────────────────────────────────────────────────

  const doCheck = useCallback(async (): Promise<boolean> => {
    return await onCheckVerification();
  }, [onCheckVerification]);

  useEffect(() => {
    doCheck();
    pollingRef.current = setInterval(doCheck, 4000);

    const sub = AppState.addEventListener('change', async (next) => {
      if (appStateRef.current.match(/inactive|background/) && next === 'active') {
        await doCheck();
      }
      appStateRef.current = next;
    });

    return () => {
      sub.remove();
      if (pollingRef.current) clearInterval(pollingRef.current);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, [doCheck]);

  // ── Countdown ─────────────────────────────────────────────────────────────

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleCheckNow = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const verified = await doCheck();
      if (!verified) showToast('Email non ancora verificata. Controlla la tua casella.', 'info');
    } finally {
      setTimeout(() => setChecking(false), 1200);
    }
  };

  const handleResend = async () => {
    if (sending || countdown > 0) return;
    setSending(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) { showToast('Sessione scaduta. Esci e rientra.', 'error'); return; }
      await sendEmailVerification(currentUser);
      setCountdown(60);
      showToast('Email inviata! Controlla la casella e lo spam.', 'success');
    } catch (e: any) {
      if (__DEV__) console.warn('[EmailVerification] resend:', e.code, e.message);
      if (e.code === 'auth/too-many-requests') {
        setCountdown(120);
        showToast('Troppe richieste. Aspetta qualche minuto.', 'error');
      } else {
        showToast(e.message || 'Impossibile inviare. Riprova.', 'error');
      }
    } finally {
      setSending(false);
    }
  };

  const handleLogout = () => { AuthService.logout(); logout(); };

  const emailToShow = auth.currentUser?.email ?? '';
  const tc = toast ? TOAST_CFG[toast.type] : null;

  return (
    <View style={s.container}>
      <LinearGradient colors={['#080612', '#0E0820', '#080612']} style={StyleSheet.absoluteFill} />
      <View style={s.orb1} />
      <View style={s.orb2} />

      <SafeAreaView style={s.safe}>
        <TouchableOpacity style={s.logoutBtn} onPress={handleLogout} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="log-out-outline" size={20} color="rgba(255,255,255,0.35)" />
        </TouchableOpacity>

        <View style={s.content}>
          <View style={s.iconWrap}>
            <LinearGradient colors={['rgba(124,58,237,0.2)', 'rgba(109,40,217,0.05)']} style={s.iconCircle}>
              <Text style={s.iconEmoji}>📧</Text>
            </LinearGradient>
            <View style={s.iconPulse} />
          </View>

          <Text style={s.title}>Verifica la tua email</Text>
          <Text style={s.subtitle}>Abbiamo inviato un link di conferma a:</Text>

          <View style={s.emailChip}>
            <Ionicons name="mail-outline" size={15} color="#A78BFA" />
            <Text style={s.emailTxt} numberOfLines={1}>{emailToShow}</Text>
          </View>

          <Text style={s.hint}>
            Apri l'email e clicca sul link per attivare il tuo account.{'\n'}
            Controlla anche la cartella <Text style={s.yellow}>spam</Text>.
          </Text>

          <View style={s.autoCheckRow}>
            <ActivityIndicator size="small" color="#6C5CE7" />
            <Text style={s.autoCheckTxt}>
              {checking ? 'Verifica in corso...' : 'Controllo automatico attivo'}
            </Text>
          </View>

          <TouchableOpacity
            style={[s.checkBtn, checking && { opacity: 0.6 }]}
            onPress={handleCheckNow}
            disabled={checking}
            activeOpacity={0.8}
          >
            {checking
              ? <ActivityIndicator size="small" color="#A78BFA" />
              : <Ionicons name="refresh-outline" size={17} color="#A78BFA" />
            }
            <Text style={s.checkBtnTxt}>
              {checking ? 'Verifica in corso...' : 'Ho già verificato, controlla ora'}
            </Text>
          </TouchableOpacity>

          <View style={s.divider} />

          <TouchableOpacity
            style={[s.resendBtn, (sending || countdown > 0) && { opacity: 0.55 }]}
            onPress={handleResend}
            disabled={sending || countdown > 0}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={sending || countdown > 0 ? ['#1A1A28', '#1A1A28'] : ['#6D28D9', '#7C3AED', '#A78BFA']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.resendGrad}
            >
              {sending
                ? <ActivityIndicator color="#fff" size="small" />
                : <>
                    <Ionicons name="send-outline" size={16} color={countdown > 0 ? '#555' : '#fff'} />
                    <Text style={[s.resendTxt, countdown > 0 && { color: '#555' }]}>
                      {countdown > 0 ? `Reinvia tra ${countdown}s` : 'Reinvia email di verifica'}
                    </Text>
                  </>
              }
            </LinearGradient>
          </TouchableOpacity>

          <Text style={s.footer}>
            Email sbagliata?{' '}
            <Text style={s.footerLink} onPress={handleLogout}>Esci e registrati di nuovo</Text>
          </Text>
        </View>

        {/* Toast bottom */}
        {toast && tc && (
          <Animated.View
            pointerEvents="none"
            style={[
              s.toast,
              { backgroundColor: tc.bg, borderColor: tc.border },
              {
                opacity: toastAnim,
                transform: [{ translateY: toastAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
              },
            ]}
          >
            <Ionicons name={tc.icon as any} size={20} color={tc.text} />
            <Text style={[s.toastText, { color: tc.text }]}>{toast.message}</Text>
          </Animated.View>
        )}
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#080612' },
  safe:      { flex: 1 },
  orb1: { position: 'absolute', width: 300, height: 300, borderRadius: 150, backgroundColor: 'rgba(109,40,217,0.08)', top: -60, right: -80 },
  orb2: { position: 'absolute', width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(167,139,250,0.05)', bottom: 100, left: -60 },
  logoutBtn: { position: 'absolute', top: 56, right: 20, zIndex: 10, padding: 8 },
  content:   { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },

  iconWrap:   { position: 'relative', marginBottom: 32 },
  iconCircle: { width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'rgba(124,58,237,0.3)' },
  iconEmoji:  { fontSize: 48 },
  iconPulse:  { position: 'absolute', width: 120, height: 120, borderRadius: 60, borderWidth: 1, borderColor: 'rgba(124,58,237,0.15)', top: -10, left: -10 },

  title:    { fontSize: 26, fontWeight: '900', color: '#F0EEFF', letterSpacing: -0.5, textAlign: 'center', marginBottom: 12 },
  subtitle: { fontSize: 15, color: 'rgba(255,255,255,0.45)', textAlign: 'center', marginBottom: 14 },
  yellow:   { color: '#FBBF24' },

  emailChip: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(167,139,250,0.1)', borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(167,139,250,0.25)', marginBottom: 20, maxWidth: '100%' },
  emailTxt:  { fontSize: 15, fontWeight: '700', color: '#A78BFA', flexShrink: 1 },

  hint: { fontSize: 14, color: 'rgba(255,255,255,0.3)', textAlign: 'center', lineHeight: 22, marginBottom: 28 },

  autoCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  autoCheckTxt: { fontSize: 13, color: 'rgba(255,255,255,0.3)', fontWeight: '500' },

  checkBtn:    { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 20, backgroundColor: 'rgba(167,139,250,0.08)', borderRadius: 14, borderWidth: 1, borderColor: 'rgba(167,139,250,0.2)', marginBottom: 24 },
  checkBtnTxt: { fontSize: 14, fontWeight: '600', color: '#A78BFA' },

  divider: { width: '100%', height: 1, backgroundColor: 'rgba(255,255,255,0.06)', marginBottom: 24 },

  resendBtn:  { width: '100%', borderRadius: 16, overflow: 'hidden', marginBottom: 20 },
  resendGrad: { paddingVertical: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  resendTxt:  { fontSize: 16, fontWeight: '700', color: '#fff' },

  footer:     { fontSize: 13, color: 'rgba(255,255,255,0.25)', textAlign: 'center' },
  footerLink: { color: '#7C3AED', fontWeight: '600' },

  toast: {
    position: 'absolute',
    bottom: Platform.OS === 'ios' ? 36 : 24,
    left: 20, right: 20,
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 16, paddingVertical: 14,
    borderRadius: 16, borderWidth: 1,
    ...Platform.select({
      ios:     { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16 },
      android: { elevation: 10 },
    }),
  },
  toastText: { flex: 1, fontSize: 14, fontWeight: '600', lineHeight: 20 },
});