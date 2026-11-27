import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Switch,
  Alert,
  ActivityIndicator,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { AuthService } from '@services/firebase';
import type { UserSettings } from '@services/settings/settingsService';
import { seedPreferences } from '@services/firebase/preferencesService';

export default function SettingsScreen({ navigation }: any) {
  const { user, logout } = useAuthStore();
  const { settings, isLoaded, isSaving, loadFromFirebase, updateSetting } = useSettingsStore();
  const [seeding, setSeeding] = useState(false);
  const [seedDone, setSeedDone] = useState(false);

  useEffect(() => {
    // Le impostazioni vengono già caricate da AppNavigator all'avvio.
    // Qui forziamo un reload solo se per qualche motivo non fossero ancora caricate.
    if (user && !isLoaded) {
      loadFromFirebase(user.id);
    }
  }, [user]);

  const update = async <K extends keyof UserSettings>(key: K, value: UserSettings[K]) => {
    if (!user) return;
    await updateSetting(user.id, key, value);
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Sei sicuro di voler uscire?', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Esci', style: 'destructive',
        onPress: async () => {
          try {
            await AuthService.logout();
            logout();
          } catch {
            Alert.alert('Errore', 'Impossibile effettuare il logout');
          }
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Elimina Account',
      'Questa azione è irreversibile. Tutti i tuoi dati verranno eliminati permanentemente.',
      [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Elimina', style: 'destructive', onPress: () => Alert.alert('Info', 'Contatta support@outcircle.app') },
      ]
    );
  };

  const handleSeedPreferences = () => {
    Alert.alert(
      '🌱 Seed Preferenze su Firebase',
      'Scrive tutte le opzioni (interessi, lifestyle, ecc.) su Firestore.\n\nPremi solo UNA VOLTA.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Procedi',
          onPress: async () => {
            setSeeding(true);
            try {
              await seedPreferences();
              setSeedDone(true);
              Alert.alert('✅ Fatto!', 'Preferenze scritte su Firebase!\n\nPuoi rimuovere questo pulsante quando vuoi.');
            } catch (e: any) {
              Alert.alert('❌ Errore', e.message);
            } finally {
              setSeeding(false);
            }
          },
        },
      ]
    );
  };

  // ── Loading ───────────────────────────────────────────────────────────────
  if (!isLoaded) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center', gap: 16 }]}>
        <ActivityIndicator size="large" color="#A78BFA" />
        <Text style={{ color: '#555', fontSize: 15 }}>Caricamento impostazioni...</Text>
      </View>
    );
  }

  // ── Componenti ────────────────────────────────────────────────────────────

  const SectionHeader = ({ title }: { title: string }) => (
    <Text style={styles.sectionTitle}>{title}</Text>
  );

  const SettingItem = ({
    icon, title, subtitle, onPress, rightElement, danger,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle?: string;
    onPress?: () => void;
    rightElement?: React.ReactNode;
    danger?: boolean;
  }) => (
    <TouchableOpacity style={styles.settingItem} onPress={onPress} disabled={!onPress} activeOpacity={onPress ? 0.7 : 1}>
      <View style={[styles.iconContainer, danger && styles.iconContainerDanger]}>
        <Ionicons name={icon} size={20} color={danger ? '#FF6B6B' : '#A78BFA'} />
      </View>
      <View style={styles.settingContent}>
        <Text style={[styles.settingTitle, danger && styles.settingTitleDanger]}>{title}</Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
      {rightElement || (onPress && !danger && <Ionicons name="chevron-forward" size={18} color="#333" />)}
    </TouchableOpacity>
  );

  const SettingToggle = ({
    icon, title, subtitle, settingKey,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle?: string;
    settingKey: keyof UserSettings;
  }) => (
    <View style={styles.settingItem}>
      <View style={styles.iconContainer}>
        <Ionicons name={icon} size={20} color="#A78BFA" />
      </View>
      <View style={styles.settingContent}>
        <Text style={styles.settingTitle}>{title}</Text>
        {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
      </View>
      <Switch
        value={settings[settingKey] as boolean}
        onValueChange={v => update(settingKey, v as any)}
        trackColor={{ false: '#222', true: '#4C1D95' }}
        thumbColor={settings[settingKey] ? '#A78BFA' : '#444'}
        ios_backgroundColor="#222"
      />
    </View>
  );

  // ── Slider km — 0–100 continuo, badge aggiornato live, salva al rilascio ──
  const SliderKm = ({
    icon, title, subtitle, settingKey, currentValue,
  }: {
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    subtitle: string;
    settingKey: keyof UserSettings;
    currentValue: number;
  }) => {
    const [localKm, setLocalKm] = useState(currentValue ?? 0);

    return (
      <View style={styles.sliderItem}>
        <View style={styles.sliderHeader}>
          <View style={styles.iconContainer}>
            <Ionicons name={icon} size={20} color="#A78BFA" />
          </View>
          <View style={styles.settingContent}>
            <Text style={styles.settingTitle}>{title}</Text>
            <Text style={styles.settingSubtitle}>{subtitle}</Text>
          </View>
          <View style={styles.kmBadge}>
            <Text style={styles.kmBadgeText}>{localKm} km</Text>
          </View>
        </View>

        <View style={styles.sliderWrap}>
          <Text style={styles.sliderMin}>0</Text>
          <Slider
            style={styles.slider}
            minimumValue={0}
            maximumValue={100}
            step={1}
            value={localKm}
            onValueChange={(v) => setLocalKm(Math.round(v))}
            onSlidingComplete={(v) => update(settingKey, Math.round(v) as any)}
            minimumTrackTintColor="#6C5CE7"
            maximumTrackTintColor="#1C1C1C"
            thumbTintColor="#A78BFA"
          />
          <Text style={styles.sliderMax}>100</Text>
        </View>
      </View>
    );
  };

  // ── SliderKmDouble — aggiorna due chiavi contemporaneamente ──────────────
  const SliderKmDouble = ({
    settingKeys, currentValue,
  }: {
    settingKeys: [keyof UserSettings, keyof UserSettings];
    currentValue: number;
  }) => {
    const [localKm, setLocalKm] = useState(currentValue ?? 0);
    return (
      <View style={styles.sliderWrap}>
        <Text style={styles.sliderMin}>0</Text>
        <Slider
          style={styles.slider}
          minimumValue={0}
          maximumValue={100}
          step={1}
          value={localKm}
          onValueChange={(v) => setLocalKm(Math.round(v))}
          onSlidingComplete={(v) => {
            const val = Math.round(v);
            update(settingKeys[0], val as any);
            update(settingKeys[1], val as any);
          }}
          minimumTrackTintColor="#6C5CE7"
          maximumTrackTintColor="#1C1C1C"
          thumbTintColor="#A78BFA"
        />
        <Text style={styles.sliderMax}>100</Text>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Impostazioni</Text>
        {isSaving
          ? <ActivityIndicator size="small" color="#A78BFA" />
          : <View style={{ width: 36 }} />
        }
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>

        {/* ── Account ─────────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Account" />
          <View style={styles.settingsGroup}>
            <SettingItem icon="person-outline" title="Modifica Profilo" subtitle="Foto, bio e interessi" onPress={() => navigation.navigate('EditProfile')} />
            <SettingItem icon="key-outline" title="Cambia Password" subtitle="Aggiorna la tua password" onPress={() => navigation.navigate('ChangePassword')} />
            <SettingItem icon="mail-outline" title="Cambia Email" subtitle={user?.email || '–'} onPress={() => navigation.navigate('ChangeEmail')} />
          </View>
        </View>

        {/* ── Raggio e Distanza ─────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Raggio & Distanza" />

          <View style={styles.settingsGroup}>
            {/* Raggio Scopri + Gruppi — slider unificato */}
            <View style={styles.sliderItem}>
              <View style={styles.sliderHeader}>
                <View style={styles.iconContainer}>
                  <Ionicons name="compass-outline" size={20} color="#A78BFA" />
                </View>
                <View style={styles.settingContent}>
                  <Text style={styles.settingTitle}>Raggio Scopri & Gruppi</Text>
                  <Text style={styles.settingSubtitle}>Persone visibili e visibilità gruppi</Text>
                </View>
                <View style={styles.kmBadge}>
                  <Text style={styles.kmBadgeText}>{settings.maxDistanceKm} km</Text>
                </View>
              </View>
              <SliderKmDouble
                settingKeys={['maxDistanceKm', 'groupRadiusKm']}
                currentValue={settings.maxDistanceKm}
              />
            </View>
            <View style={styles.separator} />
            <SliderKm
              icon="calendar-outline"
              title="Raggio Eventi"
              subtitle="Distanza massima per vedere eventi vicini"
              settingKey={"eventsRadiusKm" as any}
              currentValue={(settings as any).eventsRadiusKm ?? 30}
            />
            <View style={styles.separator} />
            <SliderKm
              icon="map-outline"
              title="Raggio Itinerario"
              subtitle="Luoghi cercati per gli itinerari"
              settingKey={"itineraryRadiusKm" as any}
              currentValue={(settings as any).itineraryRadiusKm ?? 5}
            />
          </View>
        </View>

        {/* ── Età ───────────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Fascia d'Età" />
          <View style={styles.settingsGroup}>
            {/* Età minima */}
            <View style={styles.sliderItem}>
              <View style={styles.sliderHeader}>
                <View style={styles.iconContainer}>
                  <Ionicons name="person-outline" size={20} color="#A78BFA" />
                </View>
                <View style={styles.settingContent}>
                  <Text style={styles.settingTitle}>Età Minima</Text>
                  <Text style={styles.settingSubtitle}>Profili più giovani non mostrati</Text>
                </View>
                <View style={styles.kmBadge}>
                  <Text style={styles.kmBadgeText}>{settings.preferredAgeMin} anni</Text>
                </View>
              </View>
              <View style={styles.sliderWrap}>
                <Text style={styles.sliderMin}>18</Text>
                <Slider
                  style={styles.slider}
                  minimumValue={18}
                  maximumValue={50}
                  step={1}
                  value={settings.preferredAgeMin}
                  onValueChange={(v) => update('preferredAgeMin', Math.round(v) as any)}
                  minimumTrackTintColor="#6C5CE7"
                  maximumTrackTintColor="#1C1C1C"
                  thumbTintColor="#A78BFA"
                />
                <Text style={styles.sliderMax}>50</Text>
              </View>
            </View>
            <View style={styles.separator} />
            {/* Età massima */}
            <View style={styles.sliderItem}>
              <View style={styles.sliderHeader}>
                <View style={styles.iconContainer}>
                  <Ionicons name="person-outline" size={20} color="#A78BFA" />
                </View>
                <View style={styles.settingContent}>
                  <Text style={styles.settingTitle}>Età Massima</Text>
                  <Text style={styles.settingSubtitle}>Profili più vecchi non mostrati</Text>
                </View>
                <View style={styles.kmBadge}>
                  <Text style={styles.kmBadgeText}>{settings.preferredAgeMax} anni</Text>
                </View>
              </View>
              <View style={styles.sliderWrap}>
                <Text style={styles.sliderMin}>18</Text>
                <Slider
                  style={styles.slider}
                  minimumValue={18}
                  maximumValue={65}
                  step={1}
                  value={settings.preferredAgeMax}
                  onValueChange={(v) => update('preferredAgeMax', Math.round(v) as any)}
                  minimumTrackTintColor="#6C5CE7"
                  maximumTrackTintColor="#1C1C1C"
                  thumbTintColor="#A78BFA"
                />
                <Text style={styles.sliderMax}>65</Text>
              </View>
            </View>
          </View>
        </View>

        {/* ── Notifiche ─────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Notifiche" />
          <View style={styles.settingsGroup}>
            <SettingToggle icon="notifications-outline" title="Notifiche Push" subtitle="Ricevi notifiche sul dispositivo" settingKey="pushNotifications" />
            <SettingToggle icon="mail-outline" title="Notifiche Email" subtitle="Aggiornamenti via email" settingKey="emailNotifications" />
            <SettingToggle icon="people-outline" title="Inviti Gruppo" subtitle="Quando qualcuno ti invita" settingKey="groupInviteNotifications" />
            <SettingToggle icon="calendar-outline" title="Promemoria Uscite" subtitle="Prima di ogni uscita" settingKey="outingReminderNotifications" />
          </View>
        </View>

        {/* ── Privacy ───────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Privacy e Sicurezza" />
          <View style={styles.settingsGroup}>
            <SettingToggle icon="location-outline" title="Condividi Posizione" subtitle="Posizione approssimativa visibile" settingKey="locationSharing" />
            <SettingToggle icon="eye-outline" title="Profilo Visibile" subtitle="Appari nei suggerimenti" settingKey="profileVisible" />
            <SettingToggle icon="radio-button-on-outline" title="Stato Online" subtitle="Mostra quando sei online" settingKey="showOnlineStatus" />
            <SettingToggle icon="people-outline" title="Lista Amici Privata" subtitle="Nascondi i tuoi amici agli altri" settingKey="privateFriends" />
            <SettingItem icon="lock-closed-outline" title="Account Bloccati" subtitle="Gestisci gli utenti bloccati" onPress={() => navigation.navigate('BlockedUsers')} />
          </View>
        </View>

        {/* ── Preferenze ────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Preferenze" />
          <View style={styles.settingsGroup}>
            <SettingToggle icon="compass-outline" title="Mostra Gruppi Suggeriti" subtitle="Nella schermata Gruppi" settingKey="showSuggestedGroups" />
          </View>
        </View>

        {/* ── Supporto ──────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Supporto" />
          <View style={styles.settingsGroup}>
            <SettingItem icon="help-circle-outline" title="Centro Assistenza" onPress={() => navigation.navigate('ComingSoon')} />
            <SettingItem icon="chatbubble-outline" title="Contatta il Supporto" onPress={() => navigation.navigate('ComingSoon')} />
            <SettingItem icon="flag-outline" title="Segnala un Problema" onPress={() => navigation.navigate('ComingSoon')} />
            <SettingItem icon="star-outline" title="Valuta l'App" onPress={() => navigation.navigate('ComingSoon')} />
          </View>
        </View>

        {/* ── Info ──────────────────────────────────────── */}
        <View style={styles.section}>
          <SectionHeader title="Informazioni" />
          <View style={styles.settingsGroup}>
            <SettingItem icon="document-text-outline" title="Termini di Servizio" onPress={() => navigation.navigate('ComingSoon')} />
            <SettingItem icon="shield-outline" title="Privacy Policy" onPress={() => navigation.navigate('ComingSoon')} />
            <SettingItem icon="information-circle-outline" title="OutCircle" subtitle="Versione 1.0.0" />
          </View>
        </View>

    
        <View style={styles.section}>
          <SectionHeader title="Gestione Account" />
          <View style={styles.settingsGroup}>
            <SettingItem icon="log-out-outline" title="Esci" danger onPress={handleLogout} />
            <SettingItem icon="trash-outline" title="Elimina Account" subtitle="Elimina permanentemente il tuo account" danger onPress={handleDeleteAccount} />
          </View>
        </View>

       

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container:   { flex: 1, backgroundColor: '#080808' },

  // Header
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: '#111',
  },
  backBtn:    { width: 36, height: 36, borderRadius: 12, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1C1C1C' },
  headerTitle:{ fontSize: 22, fontWeight: '900', color: '#FFF', letterSpacing: -0.5 },

  // Sections
  section:      { marginTop: 28, paddingHorizontal: 16 },
  sectionTitle: { fontSize: 11, fontWeight: '700', color: '#3A3A3A', textTransform: 'uppercase', letterSpacing: 1.2, marginBottom: 10, paddingLeft: 4 },

  settingsGroup: {
    backgroundColor: '#0D0D0D', borderRadius: 20,
    overflow: 'hidden', borderWidth: 1, borderColor: '#161616',
  },

  // Setting row
  settingItem: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 15, paddingHorizontal: 16,
    borderBottomWidth: 1, borderBottomColor: '#111',
  },
  iconContainer: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: '#1A1030',
    justifyContent: 'center', alignItems: 'center', marginRight: 14,
  },
  iconContainerDanger: { backgroundColor: '#2A0A0A' },
  settingContent: { flex: 1 },
  settingTitle:   { fontSize: 15, fontWeight: '600', color: '#E0E0E0' },
  settingTitleDanger: { color: '#FF6B6B' },
  settingSubtitle:{ fontSize: 12, color: '#444', marginTop: 2 },

  separator: { height: 1, backgroundColor: '#111', marginLeft: 68 },

  // Slider item
  sliderItem: {
    paddingVertical: 14, paddingHorizontal: 16,
  },
  sliderHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14 },
  kmBadge: {
    backgroundColor: '#1A1030', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5,
    borderWidth: 1, borderColor: '#3A1D8A',
  },
  kmBadgeText: { color: '#A78BFA', fontSize: 13, fontWeight: '800' },

  sliderWrap:  { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  slider:      { flex: 1, height: 40 },
  sliderMin:   { fontSize: 11, color: '#333', fontWeight: '700', width: 18, textAlign: 'center' },
  sliderMax:   { fontSize: 11, color: '#333', fontWeight: '700', width: 28, textAlign: 'center' },

  // Scopri highlight card
  scopriCard: {
    backgroundColor: '#0D0B1A',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#2D1B69',
    padding: 18,
    marginBottom: 12,
  },
  scopriCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
  },
  scopriIconWrap: {
    width: 44, height: 44, borderRadius: 14,
    backgroundColor: 'rgba(124,92,239,0.15)',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(124,92,239,0.3)',
  },
  scopriCardTitle: { fontSize: 16, fontWeight: '800', color: '#F4F0FF', letterSpacing: -0.3 },
  scopriCardSub:   { fontSize: 12, color: '#555', marginTop: 2 },
  scopriKmBadge:   { alignItems: 'center', backgroundColor: 'rgba(124,92,239,0.12)', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: '#4C2DB0' },
  scopriKmValue:   { fontSize: 26, fontWeight: '900', color: '#B49BFF', lineHeight: 30 },
  scopriKmUnit:    { fontSize: 10, fontWeight: '700', color: '#7C5CEF', textAlign: 'center' },
  scopriSliderWrap:{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  scopriSliderMin: { fontSize: 11, color: '#3A3A5A', fontWeight: '700', width: 16, textAlign: 'center' },
  scopriSliderMax: { fontSize: 11, color: '#3A3A5A', fontWeight: '700', width: 28, textAlign: 'center' },
  scopriTicks:     { flexDirection: 'row', gap: 8 },
  scopriTick:      { flex: 1, alignItems: 'center', paddingVertical: 6, borderRadius: 10, backgroundColor: '#111', borderWidth: 1, borderColor: '#1E1E2E' },
  scopriTickActive:{ backgroundColor: 'rgba(124,92,239,0.18)', borderColor: '#5B3CB0' },
  scopriTickTxt:   { fontSize: 12, fontWeight: '700', color: '#3A3A5A' },
  scopriTickTxtActive: { color: '#B49BFF' },

  // Seed button
  seedBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#0D0D0D', borderRadius: 16, padding: 16,
    borderWidth: 1, borderColor: '#2D1B69',
  },
  seedBtnDone:  { borderColor: '#34D39944', backgroundColor: '#0A1A0A' },
  seedBtnTitle: { fontSize: 14, fontWeight: '700', color: '#A78BFA' },
  seedBtnSub:   { fontSize: 11, color: '#444', marginTop: 2 },

});