// LoginScreen.tsx — SDK 53, development build (no proxy Expo)

import React, { useState, useRef } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity,
  KeyboardAvoidingView, Platform, ActivityIndicator,
  Animated, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import * as AuthSession from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as Crypto from 'expo-crypto';
import { GoogleAuthProvider, signInWithCredential, OAuthProvider } from 'firebase/auth';
import { auth } from '@services/firebase/config';
import { AuthService } from '@services/firebase';
import { useAuthStore } from '@store';
import { normalizeUserProfile } from '@utils/normalizeProfile';
import { useAppModal } from '@components/common';

WebBrowser.maybeCompleteAuthSession();

const { width } = Dimensions.get('window');

// SDK 53: il proxy auth.expo.io non è più supportato in Expo Go.
// Usa sempre il redirect URI nativo con lo scheme dell'app (com.out.outcircle://).
// Funziona sia in development build che in produzione.
const redirectUri = AuthSession.makeRedirectUri({
  scheme: 'com.out.outcircle',
});

console.log('📌 redirectUri:', redirectUri);

export const LoginScreen = ({ navigation }: { navigation: any }) => {
  const [email, setEmail]                 = useState('');
  const [password, setPassword]           = useState('');
  const [loading, setLoading]             = useState(false);
  const [socialLoading, setSocialLoading] = useState<'google' | 'apple' | null>(null);
  const [showPassword, setShowPassword]   = useState(false);
  const [emailFocused, setEmailFocused]   = useState(false);
  const [pwFocused, setPwFocused]         = useState(false);

  const { setUser }      = useAuthStore();
  const { toast, alert } = useAppModal();
  const shakeAnim        = useRef(new Animated.Value(0)).current;

  // ── Google Auth ───────────────────────────────────────────────────────────
  const [_req, response, promptAsync] = Google.useAuthRequest({
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    iosClientId:     process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    webClientId:     process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    redirectUri,
  });

  React.useEffect(() => {
    if (response?.type === 'success') {
      console.log('✅ Google success');
      const { id_token } = response.params;

      if (!id_token) {
        toast('Errore Google: token mancante. Riprova.', 'error');
        setSocialLoading(null);
        return;
      }

      const credential = GoogleAuthProvider.credential(id_token);
      setSocialLoading('google');

      signInWithCredential(auth, credential)
        .then(async (result) => {
          const profile = await AuthService.getUserProfile(result.user.uid);
          if (profile) {
            setUser(normalizeUserProfile(profile));
            toast('Bentornato! 🎉', 'success', 2000);
          } else {
            navigation.navigate('Register', {
              prefill: {
                email:       result.user.email ?? '',
                displayName: result.user.displayName ?? '',
                avatarUrl:   result.user.photoURL ?? '',
                uid:         result.user.uid,
                provider:    'google',
              },
            });
          }
        })
        .catch((err) => {
          console.error('❌ Firebase signIn error:', err.code, err.message);
          toast('Errore con Google. Riprova.', 'error');
        })
        .finally(() => setSocialLoading(null));

    } else if (response?.type === 'error') {
      console.error('❌ Google error:', JSON.stringify(response));
      toast('Errore con Google. Riprova.', 'error');
      setSocialLoading(null);

    } else if (response?.type === 'cancel') {
      setSocialLoading(null);
    }
  }, [response]);

  // ── Validazione ───────────────────────────────────────────────────────────
  const emailValid    = /\S+@\S+\.\S+/.test(email);
  const passwordValid = password.length >= 6;

  const shake = () => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 10,  duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -10, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 7,   duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -7,  duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0,   duration: 55, useNativeDriver: true }),
    ]).start();
  };

  // ── Login email/password ──────────────────────────────────────────────────
  const handleLogin = async () => {
    if (!email.trim())  { toast('Inserisci la tua email', 'error');         shake(); return; }
    if (!emailValid)    { toast('Formato email non valido', 'error');        shake(); return; }
    if (!password)      { toast('Inserisci la password', 'error');           shake(); return; }
    if (!passwordValid) { toast('Password troppo corta (min. 6)', 'error'); shake(); return; }

    setLoading(true);
    try {
      const firebaseUser = await AuthService.login(email.trim().toLowerCase(), password);
      const userProfile  = await AuthService.getUserProfile(firebaseUser.uid);
      if (userProfile) {
        setUser(normalizeUserProfile(userProfile));
        toast('Bentornato! 🎉', 'success', 2000);
      } else {
        toast('Profilo non trovato. Prova a registrarti.', 'error');
      }
    } catch (error: any) {
      shake();
      switch (error.code) {
        case 'auth/invalid-email':          toast('Formato email non valido', 'error'); break;
        case 'auth/user-not-found':         toast('Nessun account con questa email', 'info'); break;
        case 'auth/wrong-password':
        case 'auth/invalid-credential':     toast('Email o password non corretti', 'error'); break;
        case 'auth/too-many-requests':      toast('Troppi tentativi. Attendi qualche minuto.', 'warning'); break;
        case 'auth/network-request-failed': toast('Problema di connessione.', 'error'); break;
        default: toast(error.message || 'Errore durante il login', 'error');
      }
    } finally { setLoading(false); }
  };

  // ── Password reset ────────────────────────────────────────────────────────
  const handleForgotPassword = async () => {
    if (!email.trim()) { toast('Inserisci prima la tua email', 'info'); return; }
    try {
      await AuthService.sendPasswordReset(email);
      toast('Email di recupero inviata! Controlla la casella.', 'success', 4000);
    } catch (err: any) {
      if (err.code === 'auth/user-not-found') toast('Nessun account con questa email.', 'error');
      else toast('Errore nell\'invio. Riprova.', 'error');
    }
  };

  // ── Google Login ──────────────────────────────────────────────────────────
  const handleGoogleLogin = async () => {
    setSocialLoading('google');
    try {
      await promptAsync();
    } catch (e: any) {
      console.error('❌ promptAsync error:', e.message);
      toast('Errore con Google. Riprova.', 'error');
      setSocialLoading(null);
    }
  };

  // ── Apple Login ───────────────────────────────────────────────────────────
  const handleAppleLogin = async () => {
    if (Platform.OS !== 'ios') return;
    setSocialLoading('apple');
    try {
      const AppleAuth = require('expo-apple-authentication');

      const rawNonce    = Math.random().toString(36).substring(2, 18);
      const hashedNonce = await Crypto.digestStringAsync(
        Crypto.CryptoDigestAlgorithm.SHA256,
        rawNonce
      );

      const credential = await AppleAuth.signInAsync({
        requestedScopes: [
          AppleAuth.AppleAuthenticationScope.FULL_NAME,
          AppleAuth.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });

      const provider  = new OAuthProvider('apple.com');
      const oauthCred = provider.credential({
        idToken:  credential.identityToken!,
        rawNonce: rawNonce,
      });

      const result  = await signInWithCredential(auth, oauthCred);
      const profile = await AuthService.getUserProfile(result.user.uid);

      if (profile) {
        setUser(normalizeUserProfile(profile));
        toast('Bentornato! 🎉', 'success', 2000);
      } else {
        navigation.navigate('Register', {
          prefill: {
            email:       result.user.email ?? '',
            displayName: credential.fullName
              ? `${credential.fullName.givenName ?? ''} ${credential.fullName.familyName ?? ''}`.trim()
              : '',
            avatarUrl:   '',
            uid:         result.user.uid,
            provider:    'apple',
          },
        });
      }
    } catch (err: any) {
      if (err.code !== 'ERR_REQUEST_CANCELED') {
        toast('Errore con Apple. Riprova.', 'error');
      }
    } finally { setSocialLoading(null); }
  };

  // ── Border colors ─────────────────────────────────────────────────────────
  const emailBorder = emailFocused ? '#7C3AED'
    : email.length > 0 && !emailValid ? '#F87171'
    : email.length > 0 && emailValid  ? '#34D399'
    : 'rgba(255,255,255,0.10)';

  const pwBorder = pwFocused ? '#7C3AED'
    : password.length > 0 && !passwordValid ? '#F87171'
    : password.length > 0 && passwordValid  ? '#34D399'
    : 'rgba(255,255,255,0.10)';

  return (
    <View style={s.container}>
      <LinearGradient colors={['#080612', '#0E0820', '#080612']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={s.orb1} /><View style={s.orb2} /><View style={s.orb3} />

      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.kav}>
          <View style={s.inner}>

            {/* Logo */}
            <View style={s.logoSection}>
              <LinearGradient
                colors={['#6D28D9', '#7C3AED', '#A78BFA']}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                style={s.logoRing}
              >
                <Text style={s.logoEmoji}>👥</Text>
              </LinearGradient>
              <Text style={s.appName}>OutCircle</Text>
              <Text style={s.tagline}>Fai amicizie reali,{'\n'}vivi esperienze autentiche</Text>
            </View>

            {/* Form */}
            <Animated.View style={[s.form, { transform: [{ translateX: shakeAnim }] }]}>

              {/* Email */}
              <View style={[s.inputBox, { borderColor: emailBorder }]}>
                <Ionicons
                  name="mail-outline" size={19}
                  color={emailFocused ? '#A78BFA' : 'rgba(255,255,255,0.4)'}
                  style={s.inputIcon}
                />
                <TextInput
                  style={s.input}
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Email"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="emailAddress"
                  onFocus={() => setEmailFocused(true)}
                  onBlur={() => setEmailFocused(false)}
                />
                {email.length > 0 && !emailFocused && (
                  <Ionicons
                    name={emailValid ? 'checkmark-circle' : 'close-circle'}
                    size={18}
                    color={emailValid ? '#34D399' : '#F87171'}
                  />
                )}
              </View>

              {/* Password */}
              <View style={[s.inputBox, { borderColor: pwBorder }]}>
                <Ionicons
                  name="lock-closed-outline" size={19}
                  color={pwFocused ? '#A78BFA' : 'rgba(255,255,255,0.4)'}
                  style={s.inputIcon}
                />
                <TextInput
                  style={s.input}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor="rgba(255,255,255,0.25)"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  textContentType="password"
                  onFocus={() => setPwFocused(true)}
                  onBlur={() => setPwFocused(false)}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(p => !p)}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={19} color="rgba(255,255,255,0.4)"
                  />
                </TouchableOpacity>
              </View>

              {/* Password dimenticata */}
              <TouchableOpacity onPress={handleForgotPassword} style={s.forgotBtn}>
                <Text style={s.forgotText}>Password dimenticata?</Text>
              </TouchableOpacity>

              {/* Accedi */}
              <TouchableOpacity
                style={[s.loginBtn, loading && { opacity: 0.75 }]}
                onPress={handleLogin}
                disabled={loading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={['#6D28D9', '#7C3AED', '#A78BFA']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={s.loginBtnGradient}
                >
                  {loading
                    ? <View style={s.loadingRow}><ActivityIndicator color="#fff" size="small" /><Text style={s.loginBtnText}>Accesso in corso...</Text></View>
                    : <Text style={s.loginBtnText}>Accedi</Text>
                  }
                </LinearGradient>
              </TouchableOpacity>

              {/* Divisore */}
              <View style={s.divider}>
                <View style={s.dividerLine} />
                <Text style={s.dividerText}>oppure continua con</Text>
                <View style={s.dividerLine} />
              </View>

              {/* Social buttons */}
              <View style={s.socialRow}>

                {/* Google */}
                <TouchableOpacity
                  style={s.socialBtn}
                  onPress={handleGoogleLogin}
                  disabled={!!socialLoading}
                  activeOpacity={0.8}
                >
                  <LinearGradient
                    colors={['rgba(66,133,244,0.15)', 'rgba(66,133,244,0.08)']}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                    style={s.socialBtnGrad}
                  >
                    {socialLoading === 'google'
                      ? <ActivityIndicator size="small" color="#4285F4" />
                      : <>
                          <View style={s.googleIconWrap}>
                            <Text style={s.googleG}>G</Text>
                          </View>
                          <Text style={s.socialBtnText}>Google</Text>
                        </>
                    }
                  </LinearGradient>
                </TouchableOpacity>

                {/* Apple — solo iOS */}
                {Platform.OS === 'ios' && (
                  <TouchableOpacity
                    style={s.socialBtn}
                    onPress={handleAppleLogin}
                    disabled={!!socialLoading}
                    activeOpacity={0.8}
                  >
                    <LinearGradient
                      colors={['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.06)']}
                      start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
                      style={s.socialBtnGrad}
                    >
                      {socialLoading === 'apple'
                        ? <ActivityIndicator size="small" color="#fff" />
                        : <>
                            <Ionicons name="logo-apple" size={20} color="#fff" />
                            <Text style={s.socialBtnText}>Apple</Text>
                          </>
                      }
                    </LinearGradient>
                  </TouchableOpacity>
                )}

              </View>

              {/* Registrati */}
              <TouchableOpacity
                style={s.registerBtn}
                onPress={() => navigation.navigate('Register')}
                activeOpacity={0.75}
              >
                <Text style={s.registerText}>
                  Non hai un account?{'  '}
                  <Text style={s.registerTextBold}>Registrati gratis</Text>
                </Text>
              </TouchableOpacity>

            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#080612' },
  safe:      { flex: 1 },
  kav:       { flex: 1 },
  inner:     { flex: 1, justifyContent: 'center', paddingHorizontal: 24, gap: 32 },

  orb1: { position: 'absolute', width: 320, height: 320, borderRadius: 160, backgroundColor: 'rgba(109,40,217,0.10)', top: -80, right: -100 },
  orb2: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: 'rgba(167,139,250,0.06)', bottom: 80, left: -80 },
  orb3: { position: 'absolute', width: 140, height: 140, borderRadius: 70,  backgroundColor: 'rgba(124,58,237,0.08)', top: '40%', left: '60%' },

  logoSection: { alignItems: 'center', gap: 14 },
  logoRing: {
    width: 80, height: 80, borderRadius: 40,
    alignItems: 'center', justifyContent: 'center',
    ...Platform.select({
      ios:     { shadowColor: '#7C3AED', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.55, shadowRadius: 24 },
      android: { elevation: 14 },
    }),
  },
  logoEmoji: { fontSize: 36 },
  appName:   { fontSize: 32, fontWeight: '900', color: '#F0EEFF', letterSpacing: -1.2 },
  tagline:   { fontSize: 14, color: 'rgba(255,255,255,0.45)', textAlign: 'center', lineHeight: 21 },

  form: { gap: 12 },

  inputBox: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 16, paddingHorizontal: 16,
    borderWidth: 1.5, minHeight: 56,
  },
  inputIcon: { marginRight: 12 },
  input: {
    flex: 1, paddingVertical: 16,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '400',
  },

  forgotBtn:  { alignSelf: 'flex-end', paddingVertical: 4, marginTop: -2 },
  forgotText: { color: '#7C3AED', fontSize: 13, fontWeight: '600' },

  loginBtn: {
    borderRadius: 16, overflow: 'hidden', marginTop: 4,
    ...Platform.select({
      ios:     { shadowColor: '#6D28D9', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 18 },
      android: { elevation: 10 },
    }),
  },
  loginBtnGradient: { paddingVertical: 17, alignItems: 'center', justifyContent: 'center' },
  loadingRow:       { flexDirection: 'row', alignItems: 'center', gap: 10 },
  loginBtnText:     { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.2 },

  divider:     { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: 'rgba(255,255,255,0.08)' },
  dividerText: { color: 'rgba(255,255,255,0.35)', fontSize: 12, fontWeight: '500' },

  socialRow: { flexDirection: 'row', gap: 12 },
  socialBtn: {
    flex: 1, borderRadius: 16, overflow: 'hidden',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.10)', minHeight: 54,
  },
  socialBtnGrad: {
    flex: 1, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'center', gap: 10, paddingVertical: 15,
  },
  socialBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },

  googleIconWrap: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: '#fff',
    alignItems: 'center', justifyContent: 'center',
  },
  googleG: { fontSize: 14, fontWeight: '900', color: '#4285F4' },

  registerBtn: {
    alignItems: 'center', paddingVertical: 14,
    backgroundColor: 'rgba(124,58,237,0.08)',
    borderRadius: 16, borderWidth: 1,
    borderColor: 'rgba(124,58,237,0.2)', marginTop: 4,
  },
  registerText:     { color: 'rgba(255,255,255,0.55)', fontSize: 14, fontWeight: '500' },
  registerTextBold: { color: '#A78BFA', fontWeight: '700' },
});