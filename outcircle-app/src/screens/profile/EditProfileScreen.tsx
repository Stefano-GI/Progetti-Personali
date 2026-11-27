// EditProfileScreen.tsx — dati da Firebase (preferencesService)

import React, { useState, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  TextInput, Image, Switch, Alert, ActivityIndicator,
  StatusBar, Animated, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '@theme';
import { ProfileService } from '@services/firebase';
import { useAuthStore } from '@store';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { usePreferences, getValidIds } from '@services/firebase/preferencesService';

const { width } = Dimensions.get('window');

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toIds = (val: any, validSet?: Set<string>): string[] => {
  let ids: string[] = [];
  if (!val) return [];
  if (Array.isArray(val)) ids = val.map((v: any) => v?.id || v).filter(Boolean);
  else if (typeof val === 'object') ids = Object.values(val).map((v: any) => (v as any)?.id || v).filter(Boolean) as string[];
  if (validSet) ids = ids.filter(id => typeof id === 'string' && validSet.has(id));
  return ids;
};

// ─── Sezione collassabile ────────────────────────────────────────────────────

const Section = ({ title, icon, badge, children, defaultOpen = false }: {
  title: string; icon: string; badge?: string; children: React.ReactNode; defaultOpen?: boolean;
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const rot = useRef(new Animated.Value(defaultOpen ? 1 : 0)).current;
  const toggle = () => {
    Animated.timing(rot, { toValue: open ? 0 : 1, duration: 200, useNativeDriver: true }).start();
    setOpen(!open);
  };
  const rotDeg = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <View style={secS.wrapper}>
      <TouchableOpacity style={secS.header} onPress={toggle} activeOpacity={0.7}>
        <View style={secS.left}>
          <View style={secS.iconBox}><Ionicons name={icon as any} size={16} color="#A78BFA" /></View>
          <Text style={secS.title}>{title}</Text>
          {badge ? <View style={secS.badge}><Text style={secS.badgeText}>{badge}</Text></View> : null}
        </View>
        <Animated.View style={{ transform: [{ rotate: rotDeg }] }}>
          <Ionicons name="chevron-down" size={18} color="#555" />
        </Animated.View>
      </TouchableOpacity>
      {open && <View style={secS.body}>{children}</View>}
    </View>
  );
};

const secS = StyleSheet.create({
  wrapper: { backgroundColor: '#111', marginHorizontal: 16, marginBottom: 10, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#1E1E1E' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 16 },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  iconBox: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#1E1040', justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: '#FFF' },
  badge: { backgroundColor: '#2D1B69', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  badgeText: { fontSize: 11, fontWeight: '700', color: '#A78BFA' },
  body: { paddingHorizontal: 16, paddingBottom: 18, borderTopWidth: 1, borderTopColor: '#1E1E1E', paddingTop: 14, gap: 12 },
});

// ─── Chip Grid ────────────────────────────────────────────────────────────────

const ChipGrid = ({ items, selected, onToggle, multi = true, cols = 2 }: {
  items: any[]; selected: any; onToggle: (id: string) => void; multi?: boolean; cols?: 2 | 3;
}) => {
  const GAP = 8;
  const TOTAL_PADDING = 64;
  const chipW = (width - TOTAL_PADDING - GAP * (cols - 1)) / cols;
  return (
    <View style={chipS.row}>
      {items.map((item: any) => {
        const active = multi ? (selected as string[]).includes(item.id) : selected === item.id;
        return (
          <TouchableOpacity key={item.id} style={[chipS.chip, { width: chipW }, active && chipS.active]} onPress={() => onToggle(item.id)} activeOpacity={0.7}>
            {item.emoji ? <Text style={chipS.emoji}>{item.emoji}</Text> : null}
            {item.icon && !item.emoji ? <Ionicons name={item.icon as any} size={16} color={active ? '#A78BFA' : '#666'} /> : null}
            <Text style={[chipS.text, active && chipS.textActive]} numberOfLines={2}>{item.name || item.label}</Text>
            {active && <Ionicons name="checkmark-circle" size={14} color="#A78BFA" style={{ position: 'absolute', top: 5, right: 5 }} />}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const chipS = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 10, paddingHorizontal: 10, backgroundColor: '#1A1A1A', borderRadius: 12, borderWidth: 1, borderColor: '#2A2A2A', flexDirection: 'row', alignItems: 'center', gap: 6, position: 'relative' },
  active: { backgroundColor: '#2D1B69', borderColor: '#6C5CE7' },
  emoji: { fontSize: 15 },
  text: { fontSize: 12, fontWeight: '600', color: '#888', flex: 1 },
  textActive: { color: '#A78BFA' },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function EditProfileScreen({ navigation }: any) {
  const { user, setUser } = useAuthStore();
  const { prefs } = usePreferences();
  const [saving, setSaving] = useState(false);

  // Campi modificabili
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [gender, setGender] = useState(user?.gender || '');
  const [avatarUri, setAvatarUri] = useState(user?.avatarUrl || '');
  const [newAvatarUri, setNewAvatarUri] = useState<string | null>(null);

  // Wizard fields — letti dal profilo salvato con validazione dinamica dai prefs
  const [interests, setInterests] = useState<string[]>(() => toIds(user?.interests, getValidIds(prefs, 'interests')));
  const [lifestyle, setLifestyle] = useState<string[]>(() => toIds(user?.lifestyle, getValidIds(prefs, 'lifestyle')));
  const [socialEnergy, setSocialEnergy] = useState(user?.socialEnergy || '');
  const [weekendVibe, setWeekendVibe] = useState(user?.weekendVibe || '');
  const [personality, setPersonality] = useState(() => {
    const p = user?.personality;
    if (Array.isArray(p)) return p[0]?.id || p[0] || '';
    return p?.id || p || '';
  });
  const [lookingFor, setLookingFor] = useState<string[]>(() => toIds(user?.lookingFor, getValidIds(prefs, 'lookingFor')));
  const [groupPreference, setGroupPreference] = useState(user?.groupPreference || '');
  const [meetingFrequency, setMeetingFrequency] = useState(user?.meetingFrequency || '');
  const [outingTypes, setOutingTypes] = useState<string[]>(() => toIds(user?.outingTypes, getValidIds(prefs, 'outingTypes')));
  const [budget, setBudget] = useState(user?.budget || '');
  const [availability, setAvailability] = useState<string[]>(() => toIds(user?.availability, getValidIds(prefs, 'availability')));

  // Privacy
  const [isLocationShared, setIsLocationShared] = useState(user?.isLocationShared || false);
  const [isAvailableTonight, setIsAvailableTonight] = useState(user?.isAvailableTonight || false);
  const [maxDistance, setMaxDistance] = useState(user?.maxDistanceKm || user?.maxDistance || 20);

  const tog = (setter: React.Dispatch<React.SetStateAction<string[]>>, id: string, cur: string[]) =>
    setter(cur.includes(id) ? cur.filter(v => v !== id) : [...cur, id]);

  const pickImage = async () => {
    Alert.alert('Foto profilo', 'Scegli come aggiungere la foto', [
      { text: 'Galleria', onPress: async () => {
        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') { Alert.alert('Permesso necessario'); return; }
        const r = await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.8 });
        if (!r.canceled && r.assets[0]) { setNewAvatarUri(r.assets[0].uri); setAvatarUri(r.assets[0].uri); }
      }},
      { text: 'Camera', onPress: async () => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') { Alert.alert('Permesso necessario'); return; }
        const r = await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.8 });
        if (!r.canceled && r.assets[0]) { setNewAvatarUri(r.assets[0].uri); setAvatarUri(r.assets[0].uri); }
      }},
      { text: 'Annulla', style: 'cancel' },
    ]);
  };

  const handleSave = async () => {
    if (!user?.id) { Alert.alert('Errore', 'Utente non trovato'); return; }
    if (!displayName.trim()) { Alert.alert('Errore', 'Il nome è obbligatorio'); return; }
    if (interests.length < 3) { Alert.alert('Errore', 'Seleziona almeno 3 interessi'); return; }
    setSaving(true);
    try {
      let finalAvatarUrl = user.avatarUrl || '';
      if (newAvatarUri) {
        const resp = await fetch(newAvatarUri);
        const blob = await resp.blob();
        const storage = getStorage();
        const storRef = ref(storage, `avatars/${user.id}.jpg`);
        await uploadBytes(storRef, blob, { contentType: 'image/jpeg' });
        finalAvatarUrl = await getDownloadURL(storRef);
      }
      await updateDoc(doc(db, 'users', user.id), {
        displayName: displayName.trim(),
        bio: bio.trim(),
        gender,
        avatarUrl: finalAvatarUrl,
        interests,
        lifestyle,
        socialEnergy,
        weekendVibe,
        personality: personality ? [personality] : [],
        lookingFor,
        groupPreference,
        meetingFrequency,
        outingTypes,
        budget,
        availability,
        isLocationShared,
        isAvailableTonight,
        maxDistanceKm: maxDistance,
      });
      const updated = await ProfileService.getUserProfile(user.id);
      if (updated) setUser(updated);
      Alert.alert('✓ Salvato', 'Profilo aggiornato con successo!', [{ text: 'OK', onPress: () => navigation.goBack() }]);
    } catch (err: any) {
      Alert.alert('Errore', err.message || 'Impossibile salvare');
    } finally { setSaving(false); }
  };

  const birthdateDisplay = user?.birthdate
    ? new Date(user.birthdate).toLocaleDateString('it-IT')
    : user?.age ? `${user.age} anni` : '—';

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} disabled={saving} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color="#FFF" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Modifica Profilo</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          {saving ? <ActivityIndicator size="small" color="#A78BFA" /> : <Ionicons name="checkmark" size={28} color="#A78BFA" />}
        </TouchableOpacity>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 60 }}>

        {/* Avatar */}
        <View style={s.avatarSection}>
          <TouchableOpacity onPress={pickImage} disabled={saving} activeOpacity={0.8}>
            <View style={s.avatarWrap}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={s.avatar} />
              ) : (
                <LinearGradient colors={['#6C5CE7', '#A78BFA']} style={s.avatar}>
                  <Text style={s.avatarLetter}>{displayName?.charAt(0).toUpperCase() || '?'}</Text>
                </LinearGradient>
              )}
              <View style={s.cameraBadge}><Ionicons name="camera" size={16} color="#FFF" /></View>
            </View>
          </TouchableOpacity>
          {newAvatarUri && <Text style={s.avatarHint}>✓ Nuova foto selezionata</Text>}
          <Text style={s.avatarTap}>Tocca per cambiare la foto</Text>
        </View>

        {/* Dati bloccati */}
        <View style={s.lockedCard}>
          <View style={s.lockedHeader}>
            <Ionicons name="lock-closed" size={12} color="#555" />
            <Text style={s.lockedHeaderText}>Dati non modificabili</Text>
          </View>
          {[
            { label: 'Username', value: `@${user?.username || ''}`, icon: 'at' },
            { label: 'Email', value: user?.email || '—', icon: 'mail-outline' },
            { label: 'Data di nascita', value: birthdateDisplay, icon: 'calendar-outline' },
          ].map(f => (
            <View key={f.label} style={s.lockedRow}>
              <Ionicons name={f.icon as any} size={15} color="#444" />
              <View>
                <Text style={s.lockedLabel}>{f.label}</Text>
                <Text style={s.lockedValue}>{f.value}</Text>
              </View>
            </View>
          ))}
        </View>

        {/* Informazioni */}
        <Section title="Informazioni" icon="person-outline" defaultOpen>
          <Text style={s.lbl}>Nome *</Text>
          <View style={s.inputBox}>
            <Ionicons name="person-outline" size={18} color="#666" style={{ marginRight: 10 }} />
            <TextInput style={s.input} value={displayName} onChangeText={setDisplayName} placeholder="Il tuo nome" placeholderTextColor="#555" editable={!saving} />
          </View>
          <Text style={s.lbl}>Genere</Text>
          <View style={s.genderGrid}>
            {[
              { id: 'male',       name: 'Uomo',        icon: 'male-outline' },
              { id: 'female',     name: 'Donna',       icon: 'female-outline' },
              { id: 'non-binary', name: 'Non-binario', icon: 'transgender-outline' },
              { id: 'other',      name: 'Altro',       icon: 'ellipsis-horizontal-circle-outline' },
            ].map(g => {
              const active = gender === g.id;
              return (
                <TouchableOpacity key={g.id} style={[s.genderCard, active && s.genderCardActive]} onPress={() => setGender(g.id)} activeOpacity={0.7}>
                  <Ionicons name={g.icon as any} size={22} color={active ? '#A78BFA' : '#555'} />
                  <Text style={[s.genderLabel, active && s.genderLabelActive]}>{g.name}</Text>
                  {active && <Ionicons name="checkmark-circle" size={14} color="#A78BFA" style={{ position: 'absolute', top: 6, right: 6 }} />}
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={s.lbl}>Bio</Text>
          <View style={[s.inputBox, { alignItems: 'flex-start', minHeight: 90 }]}>
            <TextInput style={[s.input, { minHeight: 70, textAlignVertical: 'top', paddingTop: 2 }]} value={bio} onChangeText={setBio} placeholder="Raccontaci qualcosa di te..." placeholderTextColor="#555" multiline numberOfLines={4} editable={!saving} />
          </View>
        </Section>

        {/* Interessi — dalla lista flat (veloce) */}
        <Section title="Interessi" icon="heart-outline" badge={`${interests.length} selezionati`}>
          <Text style={s.hint}>Seleziona almeno 3 interessi</Text>
          <ChipGrid items={prefs.interests} selected={interests} onToggle={id => tog(setInterests, id, interests)} cols={3} />
        </Section>

        {/* Lifestyle */}
        <Section title="Lifestyle" icon="leaf-outline" badge={lifestyle.length > 0 ? `${lifestyle.length}` : undefined}>
          <ChipGrid items={prefs.lifestyle} selected={lifestyle} onToggle={id => tog(setLifestyle, id, lifestyle)} cols={2} />
        </Section>

        {/* Energia & Vibe */}
        <Section title="Energia sociale & Vibe" icon="flash-outline">
          <Text style={s.lbl}>Energia sociale</Text>
          <View style={chipS.row}>
            {prefs.socialEnergy.map(e => (
              <TouchableOpacity key={e.id} style={[chipS.chip, { flex: 1 }, socialEnergy === e.id && chipS.active]} onPress={() => setSocialEnergy(e.id)}>
                <View>
                  <Text style={[chipS.text, socialEnergy === e.id && chipS.textActive]}>{e.label || e.name}</Text>
                  {e.desc ? <Text style={{ fontSize: 11, color: '#555', marginTop: 2 }}>{e.desc}</Text> : null}
                </View>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={s.lbl}>Weekend vibe</Text>
          <ChipGrid items={prefs.weekendVibe} selected={weekendVibe} onToggle={setWeekendVibe} multi={false} cols={2} />
        </Section>

        {/* Personalità */}
        <Section title="Personalità" icon="sparkles-outline">
          <View style={s.perGrid}>
            {prefs.personality.map(p => {
              const active = personality === p.id;
              const color = p.color || '#A78BFA';
              return (
                <TouchableOpacity key={p.id} style={[s.perCard, active && { borderColor: color, backgroundColor: color + '18' }]} onPress={() => setPersonality(p.id)} activeOpacity={0.7}>
                  <View style={[s.perIcon, { backgroundColor: color + '20' }]}>
                    <Ionicons name={p.icon as any} size={24} color={color} />
                  </View>
                  <Text style={[s.perLabel, active && { color }]}>{p.label || p.name}</Text>
                  {active && <Ionicons name="checkmark-circle" size={16} color={color} style={{ position: 'absolute', top: 8, right: 8 }} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </Section>

        {/* Cosa cerchi */}
        <Section title="Cosa cerchi?" icon="search-outline" badge={lookingFor.length > 0 ? `${lookingFor.length}` : undefined}>
          <ChipGrid items={prefs.lookingFor} selected={lookingFor} onToggle={id => tog(setLookingFor, id, lookingFor)} cols={2} />
          <Text style={s.lbl}>Preferenza gruppi</Text>
          <ChipGrid items={prefs.groupPreference} selected={groupPreference} onToggle={setGroupPreference} multi={false} cols={2} />
          <Text style={s.lbl}>Frequenza incontri</Text>
          <ChipGrid items={prefs.meetingFrequency} selected={meetingFrequency} onToggle={setMeetingFrequency} multi={false} cols={2} />
        </Section>

        {/* Tipo uscite */}
        <Section title="Tipo di uscite" icon="map-outline" badge={outingTypes.length > 0 ? `${outingTypes.length}` : undefined}>
          <ChipGrid items={prefs.outingTypes} selected={outingTypes} onToggle={id => tog(setOutingTypes, id, outingTypes)} cols={3} />
          <Text style={s.lbl}>Budget preferito</Text>
          <ChipGrid items={prefs.budget} selected={budget} onToggle={setBudget} multi={false} cols={2} />
          <Text style={s.lbl}>Disponibilità</Text>
          <ChipGrid items={prefs.availability} selected={availability} onToggle={id => tog(setAvailability, id, availability)} cols={2} />
        </Section>

        {/* Privacy */}
        <Section title="Privacy & Posizione" icon="shield-outline">
          <View style={s.swRow}>
            <View style={s.swLeft}>
              <View style={[s.swIcon, { backgroundColor: '#1E1040' }]}><Ionicons name="location-outline" size={17} color="#A78BFA" /></View>
              <View><Text style={s.swLabel}>Condividi posizione</Text><Text style={s.swDesc}>Visibile agli altri utenti</Text></View>
            </View>
            <Switch value={isLocationShared} onValueChange={setIsLocationShared} trackColor={{ false: '#2A2A2A', true: '#6C5CE7' }} thumbColor={isLocationShared ? '#A78BFA' : '#555'} />
          </View>
          <View style={s.swRow}>
            <View style={s.swLeft}>
              <View style={[s.swIcon, { backgroundColor: '#1A1500' }]}><Ionicons name="moon-outline" size={17} color="#FBBF24" /></View>
              <View><Text style={s.swLabel}>Disponibile stasera</Text><Text style={s.swDesc}>Mostra che sei libero ad uscire</Text></View>
            </View>
            <Switch value={isAvailableTonight} onValueChange={setIsAvailableTonight} trackColor={{ false: '#2A2A2A', true: '#B45309' }} thumbColor={isAvailableTonight ? '#FBBF24' : '#555'} />
          </View>
          <View style={{ marginTop: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 }}>
              <Text style={s.swLabel}>Raggio di ricerca</Text>
              <View style={{ backgroundColor: '#1E1040', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 }}>
                <Text style={{ color: '#A78BFA', fontWeight: '700', fontSize: 14 }}>{maxDistance} km</Text>
              </View>
            </View>
            <Slider style={{ width: '100%', height: 40 }} value={maxDistance} onValueChange={setMaxDistance} minimumValue={5} maximumValue={100} step={5} minimumTrackTintColor="#A78BFA" maximumTrackTintColor="#2A2A2A" thumbTintColor="#6C5CE7" />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: -4 }}>
              <Text style={s.swDesc}>5 km</Text><Text style={s.swDesc}>100 km</Text>
            </View>
          </View>
        </Section>

        {/* Salva */}
        <TouchableOpacity style={s.saveBtn} onPress={handleSave} disabled={saving} activeOpacity={0.85}>
          <LinearGradient colors={['#6C5CE7', '#A78BFA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.saveBtnGrad}>
            {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.saveBtnText}>Salva modifiche</Text>}
          </LinearGradient>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: '#111' },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#FFF' },
  avatarSection: { alignItems: 'center', paddingVertical: 28 },
  avatarWrap: { position: 'relative' },
  avatar: { width: 100, height: 100, borderRadius: 50, justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#1E1040' },
  avatarLetter: { fontSize: 40, fontWeight: '700', color: '#FFF' },
  cameraBadge: { position: 'absolute', bottom: 0, right: 0, width: 32, height: 32, borderRadius: 16, backgroundColor: '#6C5CE7', justifyContent: 'center', alignItems: 'center', borderWidth: 3, borderColor: '#000' },
  avatarHint: { marginTop: 8, fontSize: 12, color: '#34D399', fontWeight: '600' },
  avatarTap: { marginTop: 4, fontSize: 12, color: '#555' },
  lockedCard: { backgroundColor: '#0D0D0D', marginHorizontal: 16, marginBottom: 16, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: '#1A1A1A' },
  lockedHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 },
  lockedHeaderText: { fontSize: 11, color: '#555', fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  lockedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  lockedLabel: { fontSize: 10, color: '#444', fontWeight: '600' },
  lockedValue: { fontSize: 14, color: '#555', fontWeight: '500' },
  lbl: { fontSize: 12, fontWeight: '700', color: '#666', textTransform: 'uppercase', letterSpacing: 0.8 },
  hint: { fontSize: 12, color: '#555' },
  inputBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1A1A1A', borderRadius: 14, paddingHorizontal: 14, borderWidth: 1, borderColor: '#2A2A2A', minHeight: 52 },
  input: { flex: 1, fontSize: 15, color: '#FFF', paddingVertical: 14 },
  perGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  perCard: { width: (Dimensions.get('window').width - 64) / 2, backgroundColor: '#1A1A1A', borderWidth: 2, borderColor: '#2A2A2A', borderRadius: 16, padding: 16, alignItems: 'center', gap: 8, position: 'relative' },
  perIcon: { width: 50, height: 50, borderRadius: 25, justifyContent: 'center', alignItems: 'center' },
  perLabel: { fontSize: 13, fontWeight: '700', color: '#888', textAlign: 'center' },
  swRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#1A1A1A' },
  swLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 16, gap: 12 },
  swIcon: { width: 36, height: 36, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  swLabel: { fontSize: 14, fontWeight: '600', color: '#FFF', marginBottom: 2 },
  swDesc: { fontSize: 12, color: '#555' },
  saveBtn: { marginHorizontal: 16, marginTop: 24, borderRadius: 16, overflow: 'hidden' },
  saveBtnGrad: { paddingVertical: 18, alignItems: 'center' },
  saveBtnText: { fontSize: 17, fontWeight: '700', color: '#FFF' },
  genderGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genderCard: { width: (width - 32 - 32 - 24) / 4, paddingVertical: 14, backgroundColor: '#1A1A1A', borderRadius: 14, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#2A2A2A', position: 'relative' },
  genderCardActive: { backgroundColor: '#2D1B69', borderColor: '#6C5CE7' },
  genderLabel: { fontSize: 11, fontWeight: '600', color: '#666', textAlign: 'center' },
  genderLabelActive: { color: '#A78BFA' },
});