// EditGroupScreen.tsx — Modifica gruppo esistente

import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ScrollView, Alert, KeyboardAvoidingView, Platform,
  ActivityIndicator, Image, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import Slider from '@react-native-community/slider';
import { useAuthStore } from '@store';
import { loadGroup, updateGroup } from '@services/group/groupService';
import type { FirebaseGroup } from '@services/group/groupService';

const BG     = '#080810';
const CARD   = '#0E0E1A';
const BORDER = 'rgba(255,255,255,0.07)';
const TEXT   = '#F0EEF8';
const MUTED  = '#3A3A5C';
const PURPLE = '#A78BFA';

interface Props {
  navigation: any;
  route: { params: { groupId: string } };
}

export default function EditGroupScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const { user } = useAuthStore();

  const [group, setGroup]             = useState<FirebaseGroup | null>(null);
  const [loading, setLoading]         = useState(true);
  const [saving, setSaving]           = useState(false);

  // Campi modificabili
  const [name, setName]               = useState('');
  const [description, setDescription] = useState('');
  const [maxMembers, setMaxMembers]   = useState(20);
  const [isPrivate, setIsPrivate]     = useState(false);
  const [requiresApproval, setRequiresApproval] = useState(false);
  const [radiusKm, setRadiusKm]       = useState(10);
  const [imageUri, setImageUri]       = useState<string | null>(null);

  useEffect(() => {
    loadGroup(groupId).then(g => {
      if (!g) { Alert.alert('Errore', 'Gruppo non trovato'); navigation.goBack(); return; }
      if (g.adminId !== user?.id) { Alert.alert('Errore', 'Non sei admin di questo gruppo'); navigation.goBack(); return; }
      setGroup(g);
      setName(g.name || '');
      setDescription(g.description || '');
      setMaxMembers(g.maxMembers || 20);
      setIsPrivate(g.isPrivate || false);
      setRequiresApproval(g.requiresApproval || false);
      setRadiusKm(g.radiusKm || 10);
      setLoading(false);
    }).catch(() => {
      Alert.alert('Errore', 'Impossibile caricare il gruppo');
      navigation.goBack();
    });
  }, [groupId]);

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permesso richiesto', 'Serve accesso alla galleria'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true, aspect: [1, 1], quality: 0.8,
    });
    if (!r.canceled && r.assets[0]) setImageUri(r.assets[0].uri);
  };

  const handleSave = async () => {
    if (!name.trim()) { Alert.alert('Errore', 'Il nome del gruppo è obbligatorio'); return; }
    setSaving(true);
    try {
      await updateGroup(groupId, {
        name, description, maxMembers, isPrivate, requiresApproval, radiusKm,
        imageUri: imageUri || undefined,
      });
      Alert.alert('✅ Salvato', 'Gruppo aggiornato con successo!', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (e: any) {
      Alert.alert('Errore', e.message || 'Impossibile salvare le modifiche');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={[s.container, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator size="large" color={PURPLE} />
      </View>
    );
  }

  const avatarSource = imageUri ? { uri: imageUri } : (group?.avatarUrl ? { uri: group.avatarUrl } : null);

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Modifica Gruppo</Text>
        {saving
          ? <ActivityIndicator size="small" color={PURPLE} />
          : <TouchableOpacity onPress={handleSave} style={s.saveBtn}>
              <Text style={s.saveBtnTxt}>Salva</Text>
            </TouchableOpacity>
        }
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100, paddingHorizontal: 16, paddingTop: 8 }}>

          {/* Foto gruppo */}
          <View style={s.section}>
            <Text style={s.sectionLabel}>FOTO GRUPPO</Text>
            <TouchableOpacity style={s.avatarRow} onPress={pickImage} activeOpacity={0.8}>
              <View style={s.avatarWrap}>
                {avatarSource
                  ? <Image source={avatarSource} style={s.avatar} />
                  : <LinearGradient colors={['#2D1B69', '#1E1B4B']} style={s.avatar}>
                      <Text style={{ fontSize: 32 }}>{group?.emoji || '👥'}</Text>
                    </LinearGradient>
                }
                <View style={s.avatarBadge}>
                  <Ionicons name="camera" size={14} color="#fff" />
                </View>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.avatarHint}>Cambia foto del gruppo</Text>
                <Text style={s.avatarSub}>Tocca per scegliere dalla galleria</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* Info base */}
          <View style={s.section}>
            <Text style={s.sectionLabel}>INFORMAZIONI</Text>
            <View style={s.card}>
              <Text style={s.fieldLabel}>Nome gruppo *</Text>
              <TextInput
                style={s.input}
                value={name}
                onChangeText={setName}
                placeholder="Nome del gruppo"
                placeholderTextColor={MUTED}
                maxLength={50}
              />
              <View style={s.divider} />
              <Text style={s.fieldLabel}>Descrizione</Text>
              <TextInput
                style={[s.input, s.textArea]}
                value={description}
                onChangeText={setDescription}
                placeholder="Di cosa si occupa il gruppo?"
                placeholderTextColor={MUTED}
                multiline
                numberOfLines={3}
                maxLength={200}
              />
            </View>
          </View>

          {/* Impostazioni */}
          <View style={s.section}>
            <Text style={s.sectionLabel}>IMPOSTAZIONI</Text>
            <View style={s.card}>

              {/* Membri massimi */}
              <View style={s.sliderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.fieldLabel}>Membri massimi</Text>
                  <Text style={s.fieldSub}>Limite di partecipanti</Text>
                </View>
                <View style={s.badge}>
                  <Text style={s.badgeTxt}>{maxMembers}</Text>
                </View>
              </View>
              <Slider
                style={{ width: '100%', height: 36 }}
                minimumValue={2} maximumValue={100} step={1}
                value={maxMembers}
                onValueChange={v => setMaxMembers(Math.round(v))}
                minimumTrackTintColor="#6C5CE7"
                maximumTrackTintColor="#1C1C1C"
                thumbTintColor={PURPLE}
              />

              <View style={s.divider} />

              {/* Raggio */}
              <View style={s.sliderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.fieldLabel}>Raggio visibilità</Text>
                  <Text style={s.fieldSub}>Chi può vedere il gruppo</Text>
                </View>
                <View style={s.badge}>
                  <Text style={s.badgeTxt}>{radiusKm} km</Text>
                </View>
              </View>
              <Slider
                style={{ width: '100%', height: 36 }}
                minimumValue={1} maximumValue={100} step={1}
                value={radiusKm}
                onValueChange={v => setRadiusKm(Math.round(v))}
                minimumTrackTintColor="#6C5CE7"
                maximumTrackTintColor="#1C1C1C"
                thumbTintColor={PURPLE}
              />

              <View style={s.divider} />

              {/* Privato */}
              <View style={s.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.fieldLabel}>Gruppo privato</Text>
                  <Text style={s.fieldSub}>Non appare nei risultati di ricerca</Text>
                </View>
                <Switch
                  value={isPrivate}
                  onValueChange={setIsPrivate}
                  trackColor={{ false: '#222', true: '#4C1D95' }}
                  thumbColor={isPrivate ? PURPLE : '#444'}
                  ios_backgroundColor="#222"
                />
              </View>

              <View style={s.divider} />

              {/* Approvazione */}
              <View style={s.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.fieldLabel}>Richiede approvazione</Text>
                  <Text style={s.fieldSub}>I nuovi membri devono essere approvati</Text>
                </View>
                <Switch
                  value={requiresApproval}
                  onValueChange={setRequiresApproval}
                  trackColor={{ false: '#222', true: '#4C1D95' }}
                  thumbColor={requiresApproval ? PURPLE : '#444'}
                  ios_backgroundColor="#222"
                />
              </View>

            </View>
          </View>

          {/* Salva */}
          <TouchableOpacity style={s.saveFullBtn} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
            <LinearGradient
              colors={['#6D28D9', '#7C3AED', '#A78BFA']}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={s.saveFullGrad}
            >
              {saving
                ? <ActivityIndicator color="#fff" />
                : <><Ionicons name="checkmark-circle-outline" size={20} color="#fff" /><Text style={s.saveFullTxt}>Salva modifiche</Text></>
              }
            </LinearGradient>
          </TouchableOpacity>

        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: BG },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: '#111',
  },
  backBtn:     { width: 36, height: 36, borderRadius: 12, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1C1C1C' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFF' },
  saveBtn:     { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: 'rgba(124,58,237,0.2)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(124,58,237,0.4)' },
  saveBtnTxt:  { color: PURPLE, fontWeight: '700', fontSize: 14 },

  section:      { marginTop: 20 },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: '#333', textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 10, paddingLeft: 4 },

  card: { backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, gap: 4 },

  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16 },
  avatarWrap: { position: 'relative' },
  avatar:     { width: 72, height: 72, borderRadius: 20 },
  avatarBadge: { position: 'absolute', bottom: -4, right: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: BG },
  avatarHint: { fontSize: 15, fontWeight: '700', color: TEXT },
  avatarSub:  { fontSize: 12, color: MUTED, marginTop: 3 },

  fieldLabel: { fontSize: 12, fontWeight: '700', color: '#666', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: 8 },
  fieldSub:   { fontSize: 12, color: MUTED, marginTop: 1 },

  input: { backgroundColor: '#111', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: TEXT, borderWidth: 1, borderColor: '#1C1C1C' },
  textArea: { height: 80, textAlignVertical: 'top' },

  divider: { height: 1, backgroundColor: '#111', marginVertical: 12 },

  sliderRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  badge:     { backgroundColor: '#1A1030', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, borderWidth: 1, borderColor: '#3A1D8A' },
  badgeTxt:  { color: PURPLE, fontSize: 13, fontWeight: '800' },

  toggleRow: { flexDirection: 'row', alignItems: 'center' },

  saveFullBtn:  { marginTop: 24, borderRadius: 16, overflow: 'hidden' },
  saveFullGrad: { paddingVertical: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  saveFullTxt:  { color: '#fff', fontSize: 16, fontWeight: '700' },
});
