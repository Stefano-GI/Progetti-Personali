// ChangeEmailScreen.tsx — Cambio email con verifica alla nuova email

import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { PasswordInput } from '@components/common';
import { AuthService } from '@services/firebase';
import { useAuthStore } from '@store';

const C = {
  bg: '#080812', card: '#0F0F1E', border: '#1A1A2E',
  purple: '#A78BFA', text: '#F0EEFF', muted: '#8A849E',
  green: '#34D399', red: '#F87171', yellow: '#FBBF24',
};

interface Props { navigation: any }

export default function ChangeEmailScreen({ navigation }: Props) {
  const { user } = useAuthStore();
  const [currentPwd, setCurrentPwd] = useState('');
  const [newEmail, setNewEmail]     = useState('');
  const [loading, setLoading]       = useState(false);
  const [sent, setSent]             = useState(false);

  const emailValid = /\S+@\S+\.\S+/.test(newEmail);
  const canSave    = currentPwd.length >= 6 && emailValid && newEmail !== user?.email;

  const handleSave = async () => {
    if (!canSave) return;
    setLoading(true);
    try {
      await AuthService.changeEmail(currentPwd, newEmail);
      setSent(true);
    } catch (e: any) {
      if (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') {
        Alert.alert('Errore', 'La password attuale non è corretta.');
      } else if (e.code === 'auth/email-already-in-use') {
        Alert.alert('Errore', 'Questa email è già usata da un altro account.');
      } else if (e.code === 'auth/invalid-email') {
        Alert.alert('Errore', 'Formato email non valido.');
      } else if (e.code === 'auth/requires-recent-login') {
        Alert.alert('Sessione scaduta', 'Effettua il logout e accedi di nuovo, poi riprova.');
      } else {
        Alert.alert('Errore', e.message || 'Impossibile cambiare l\'email');
      }
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <SafeAreaView style={s.container} edges={['top']}>
        <View style={s.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <Text style={s.headerTitle}>Cambia Email</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={s.center}>
          <View style={[s.iconCircle, { backgroundColor: 'rgba(52,211,153,0.1)', borderColor: 'rgba(52,211,153,0.3)', borderWidth: 1.5, marginBottom: 24 }]}>
            <Text style={{ fontSize: 44 }}>📧</Text>
          </View>
          <Text style={s.sentTitle}>Verifica la nuova email</Text>
          <Text style={s.sentSub}>
            Abbiamo inviato un link di conferma a:{'\n'}
            <Text style={{ color: C.purple, fontWeight: '700' }}>{newEmail}</Text>
          </Text>
          <Text style={[s.sentSub, { marginTop: 12, fontSize: 13 }]}>
            Clicca sul link per completare il cambio email. La tua email attuale resterà attiva fino alla conferma.
          </Text>
          <TouchableOpacity style={[s.saveBtn, { marginTop: 32 }]} onPress={() => navigation.goBack()} activeOpacity={0.85}>
            <LinearGradient colors={['#6D28D9', '#7C3AED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.saveGrad}>
              <Text style={s.saveTxt}>Torna alle impostazioni</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Cambia Email</Text>
        <View style={{ width: 36 }} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">

          <View style={s.iconWrap}>
            <LinearGradient colors={['#3B1F72', '#1A0A3A']} style={s.iconCircle}>
              <Ionicons name="mail-outline" size={32} color={C.purple} />
            </LinearGradient>
            <Text style={s.subtitle}>
              Ti invieremo un link di verifica alla nuova email. La modifica si attiva solo dopo la conferma.
            </Text>
          </View>

          {/* Email attuale */}
          <View style={s.currentEmailCard}>
            <Ionicons name="information-circle-outline" size={16} color={C.muted} />
            <Text style={s.currentEmailTxt}>Email attuale: <Text style={{ color: C.purple, fontWeight: '600' }}>{user?.email}</Text></Text>
          </View>

          <View style={s.card}>
            <Text style={s.label}>Nuova email</Text>
            <View style={[s.inputWrap, newEmail.length > 0 && { borderColor: emailValid ? C.green + '60' : C.red + '60' }]}>
              <Ionicons name="mail-outline" size={18} color={emailValid && newEmail ? C.green : C.muted} style={{ marginRight: 10 }} />
              <TextInput
                style={s.input}
                value={newEmail}
                onChangeText={setNewEmail}
                placeholder="nuova@email.com"
                placeholderTextColor="#333"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {newEmail.length > 0 && (
                <Ionicons
                  name={emailValid ? 'checkmark-circle' : 'close-circle'}
                  size={18} color={emailValid ? C.green : C.red}
                />
              )}
            </View>

            {newEmail === user?.email && newEmail.length > 0 && (
              <Text style={s.sameEmailWarn}>⚠️ È la stessa email attuale</Text>
            )}

            <View style={{ marginTop: 14 }}>
              <Text style={s.label}>Password attuale (per conferma)</Text>
              <PasswordInput
                value={currentPwd}
                onChangeText={setCurrentPwd}
                placeholder="Inserisci la tua password"
              />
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
                : <><Ionicons name="send-outline" size={18} color="#fff" /><Text style={s.saveTxt}>Invia link di verifica</Text></>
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
  center:      { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },

  iconWrap:   { alignItems: 'center', paddingVertical: 20, gap: 14 },
  iconCircle: { width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  subtitle:   { fontSize: 14, color: C.muted, textAlign: 'center', lineHeight: 21 },

  currentEmailCard: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(167,139,250,0.07)',
    borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(167,139,250,0.15)',
  },
  currentEmailTxt: { fontSize: 13, color: C.muted, flex: 1 },

  card:  { backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.border, gap: 10 },
  label: { fontSize: 12, fontWeight: '700', color: '#555', textTransform: 'uppercase', letterSpacing: 0.8 },

  inputWrap: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#111', borderRadius: 12,
    paddingHorizontal: 14, paddingVertical: 13,
    borderWidth: 1, borderColor: '#1C1C1C',
  },
  input: { flex: 1, fontSize: 15, color: C.text },

  sameEmailWarn: { fontSize: 12, color: C.yellow, marginTop: 4, marginLeft: 2 },

  saveBtn:  { borderRadius: 16, overflow: 'hidden', marginTop: 8 },
  saveGrad: { paddingVertical: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  saveTxt:  { color: '#fff', fontSize: 16, fontWeight: '700' },

  sentTitle: { fontSize: 22, fontWeight: '800', color: C.text, textAlign: 'center', marginBottom: 14 },
  sentSub:   { fontSize: 15, color: C.muted, textAlign: 'center', lineHeight: 22 },
});
