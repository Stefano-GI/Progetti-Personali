// ChangePasswordScreen.tsx — Cambio password con conferma via Firebase

import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { PasswordInput } from '@components/common';
import { AuthService } from '@services/firebase';

const C = {
  bg:     '#080812',
  card:   '#0F0F1E',
  border: '#1A1A2E',
  purple: '#A78BFA',
  text:   '#F0EEFF',
  muted:  '#8A849E',
  green:  '#34D399',
  red:    '#F87171',
};

interface Props { navigation: any }

export default function ChangePasswordScreen({ navigation }: Props) {
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd]         = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [loading, setLoading]       = useState(false);

  const pwdStrength = (p: string) => {
    if (!p) return { label: '', color: C.muted, pct: 0 };
    let s = 0;
    if (p.length >= 6)  s++;
    if (p.length >= 10) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/\d/.test(p))    s++;
    if (/[^a-zA-Z0-9]/.test(p)) s++;
    if (s <= 2) return { label: 'Debole',  color: C.red,    pct: 33 };
    if (s <= 3) return { label: 'Media',   color: '#FBBF24', pct: 66 };
    return             { label: 'Forte',   color: C.green,  pct: 100 };
  };

  const strength = pwdStrength(newPwd);
  const match    = newPwd && confirmPwd && newPwd === confirmPwd;
  const canSave  = currentPwd.length >= 6 && newPwd.length >= 6 && match;

  const handleSave = async () => {
    if (!canSave) return;
    if (newPwd.length < 6) { Alert.alert('Errore', 'La nuova password deve avere almeno 6 caratteri'); return; }
    if (newPwd !== confirmPwd) { Alert.alert('Errore', 'Le password non coincidono'); return; }
    setLoading(true);
    try {
      await AuthService.changePassword(currentPwd, newPwd);
      Alert.alert('✅ Password aggiornata', 'La tua password è stata cambiata con successo.', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (e: any) {
      if (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') {
        Alert.alert('Errore', 'La password attuale non è corretta.');
      } else if (e.code === 'auth/weak-password') {
        Alert.alert('Errore', 'La nuova password è troppo debole.');
      } else if (e.code === 'auth/requires-recent-login') {
        Alert.alert('Sessione scaduta', 'Effettua il logout e accedi di nuovo, poi riprova.');
      } else {
        Alert.alert('Errore', e.message || 'Impossibile cambiare la password');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Cambia Password</Text>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">

          <View style={s.iconWrap}>
            <LinearGradient colors={['#3B1F72', '#1A0A3A']} style={s.iconCircle}>
              <Ionicons name="key-outline" size={32} color={C.purple} />
            </LinearGradient>
            <Text style={s.subtitle}>Inserisci la password attuale e scegline una nuova.</Text>
          </View>

          <View style={s.card}>
            <Text style={s.label}>Password attuale</Text>
            <PasswordInput
              value={currentPwd}
              onChangeText={setCurrentPwd}
              placeholder="La tua password attuale"
            />
          </View>

          <View style={s.card}>
            <Text style={s.label}>Nuova password</Text>
            <PasswordInput
              value={newPwd}
              onChangeText={setNewPwd}
              placeholder="Almeno 6 caratteri"
            />
            {newPwd.length > 0 && (
              <View style={{ marginTop: 10, gap: 4 }}>
                <View style={s.strengthTrack}>
                  <View style={[s.strengthFill, { width: `${strength.pct}%`, backgroundColor: strength.color }]} />
                </View>
                <Text style={[s.strengthLabel, { color: strength.color }]}>{strength.label}</Text>
              </View>
            )}

            <View style={{ marginTop: 14 }}>
              <Text style={s.label}>Conferma nuova password</Text>
              <PasswordInput
                value={confirmPwd}
                onChangeText={setConfirmPwd}
                placeholder="Ripeti la nuova password"
              />
              {confirmPwd.length > 0 && (
                <View style={s.matchRow}>
                  <Ionicons
                    name={match ? 'checkmark-circle' : 'close-circle'}
                    size={16}
                    color={match ? C.green : C.red}
                  />
                  <Text style={{ color: match ? C.green : C.red, fontSize: 13, fontWeight: '600' }}>
                    {match ? 'Le password coincidono' : 'Le password non coincidono'}
                  </Text>
                </View>
              )}
            </View>
          </View>

          <TouchableOpacity
            style={[s.saveBtn, !canSave && { opacity: 0.4 }]}
            onPress={handleSave}
            disabled={!canSave || loading}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={['#6D28D9', '#7C3AED', '#A78BFA']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.saveGrad}
            >
              {loading
                ? <ActivityIndicator color="#fff" />
                : <><Ionicons name="shield-checkmark-outline" size={18} color="#fff" /><Text style={s.saveTxt}>Aggiorna password</Text></>
              }
            </LinearGradient>
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: '#111',
  },
  backBtn:     { width: 36, height: 36, borderRadius: 12, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1C1C1C' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFF' },
  scroll:      { padding: 16, gap: 16, paddingBottom: 60 },

  iconWrap:   { alignItems: 'center', paddingVertical: 20, gap: 14 },
  iconCircle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  subtitle:   { fontSize: 14, color: C.muted, textAlign: 'center', lineHeight: 21 },

  card:  { backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.border, gap: 10 },
  label: { fontSize: 12, fontWeight: '700', color: '#555', textTransform: 'uppercase', letterSpacing: 0.8 },

  strengthTrack: { height: 4, backgroundColor: '#111', borderRadius: 2, overflow: 'hidden' },
  strengthFill:  { height: 4, borderRadius: 2 },
  strengthLabel: { fontSize: 12, fontWeight: '700', marginLeft: 2 },

  matchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },

  saveBtn:  { borderRadius: 16, overflow: 'hidden', marginTop: 8 },
  saveGrad: { paddingVertical: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  saveTxt:  { color: '#fff', fontSize: 16, fontWeight: '700' },
});
