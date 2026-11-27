// RegisterWizardScreen.tsx — ristrutturato: 6 step, design migliorato
// FIX: scroll calendario Android — CustomDatePicker wrappato con onStartShouldSetResponder
//      ScrollView principale con nestedScrollEnabled={true}

import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, TextInput, StyleSheet, TouchableOpacity, ScrollView,
  KeyboardAvoidingView, Platform, Alert, ActivityIndicator, Dimensions,
  Animated, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import Slider from '@react-native-community/slider';
import DateTimePicker from '@react-native-community/datetimepicker';
import { AuthService } from '@services/firebase';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, updateDoc } from 'firebase/firestore';
import type { WizardRegistrationData } from '@services/firebase/authService';
import { useAuthStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { usePreferences, getValidIds } from '@services/firebase/preferencesService';
import { normalizeUserProfile } from '@utils/normalizeProfile';

const { width } = Dimensions.get('window');

// ─── Tipi ────────────────────────────────────────────────────────────────────

interface ExtendedWizardData extends Omit<WizardRegistrationData, 'displayName'> {
  firstName: string;
  lastName: string;
  confirmPassword: string;
  username: string;
  avatarUrl: string;
  avatarLocalUri: string | null;
  birthdate: Date | null;
  personality: string;
}

const INITIAL_DATA: ExtendedWizardData = {
  firstName: '', lastName: '', email: '', password: '', confirmPassword: '',
  username: '', avatarUrl: '', avatarLocalUri: null, age: 0, birthdate: null,
  gender: '', bio: '', interests: [], lifestyle: [], socialEnergy: '', weekendVibe: '',
  lookingFor: [], groupPreference: '', meetingFrequency: '', outingTypes: [] as string[],
  budget: '', availability: [], location: null, maxDistanceKm: 20, personality: '',
};

// ─── Step config ──────────────────────────────────────────────────────────────

const STEPS = [
  { id: 1, title: 'Crea il tuo account',   subtitle: 'Inizia il tuo percorso su OutCircle' },
  { id: 2, title: 'Il tuo profilo',         subtitle: 'Come ti vedranno gli altri' },
  { id: 3, title: 'Cosa ti appassiona?',    subtitle: 'Min. 3 interessi + compila tutto' },
  { id: 4, title: 'Cosa stai cercando?',    subtitle: 'Compila tutte le sezioni per andare avanti' },
  { id: 5, title: 'Come esci?',             subtitle: 'Min. 2 uscite + budget + disponibilità' },
  { id: 6, title: 'Chi sei davvero?',       subtitle: 'Posizione e personalità' },
];

// ─── Utils ────────────────────────────────────────────────────────────────────

const getPasswordStrength = (password: string) => {
  if (!password) return { strength: 0, label: '', color: '#2A2A2A' };
  let score = 0;
  if (password.length >= 6)  score++;
  if (password.length >= 8)  score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password))   score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;
  if (score <= 2) return { strength: 33, label: 'Debole', color: '#F87171' };
  if (score <= 4) return { strength: 66, label: 'Media',  color: '#FBBF24' };
  return { strength: 100, label: 'Forte', color: '#34D399' };
};

// ─── WizChipGrid ──────────────────────────────────────────────────────────────

const WizChipGrid = ({ items, selected, onToggle, multi = true, cols = 2 }: {
  items: any[]; selected: any; onToggle: (id: string) => void; multi?: boolean; cols?: 2 | 3;
}) => {
  const GAP = 8;
  const chipW = (width - 40 - GAP * (cols - 1)) / cols;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
      {items.map((item: any) => {
        const active = multi ? (selected as string[]).includes(item.id) : selected === item.id;
        return (
          <TouchableOpacity
            key={item.id}
            style={[chip.base, { width: chipW }, active && chip.active]}
            onPress={() => onToggle(item.id)}
            activeOpacity={0.75}
          >
            {item.emoji
              ? <Text style={chip.emoji}>{item.emoji}</Text>
              : item.icon
              ? <Ionicons name={item.icon as any} size={15} color={active ? '#C4B5FD' : '#8888AA'} />
              : null}
            <Text style={[chip.text, active && chip.textActive]} numberOfLines={2}>
              {item.name || item.label}
            </Text>
            {active && (
              <View style={chip.check}>
                <Ionicons name="checkmark" size={10} color="#fff" />
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const chip = StyleSheet.create({
  base: {
    paddingVertical: 11, paddingHorizontal: 12,
    backgroundColor: '#111118', borderRadius: 14,
    borderWidth: 1.5, borderColor: '#222230',
    flexDirection: 'row', alignItems: 'center', gap: 7,
    position: 'relative',
  },
  active: { backgroundColor: '#1E1040', borderColor: '#7C3AED' },
  emoji:  { fontSize: 15 },
  text:   { fontSize: 12, fontWeight: '600', color: '#A0A0C0', flex: 1 },
  textActive: { color: '#C4B5FD' },
  check: {
    position: 'absolute', top: 5, right: 5,
    width: 16, height: 16, borderRadius: 8,
    backgroundColor: '#7C3AED',
    alignItems: 'center', justifyContent: 'center',
  },
}) as any;

// ─── CustomDatePicker — calendario dark premium per Android ────────────────────
// FIX scroll Android: wrappato con onStartShouldSetResponder e onTouchEnd
// per impedire che la ScrollView esterna intercetti i touch del calendario.

const MONTHS_IT    = ['Gennaio','Febbraio','Marzo','Aprile','Maggio','Giugno','Luglio','Agosto','Settembre','Ottobre','Novembre','Dicembre'];
const MONTHS_SHORT = ['Gen','Feb','Mar','Apr','Mag','Giu','Lug','Ago','Set','Ott','Nov','Dic'];
const DAYS_IT      = ['Lu','Ma','Me','Gi','Ve','Sa','Do'];

const CustomDatePicker = ({
  value, onChange, minimumDate, maximumDate,
}: {
  value: Date;
  onChange: (date: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
}) => {
  const minY = minimumDate?.getFullYear() ?? 1940;
  const maxY = maximumDate?.getFullYear() ?? new Date().getFullYear();

  const initYear  = Math.min(Math.max(value.getFullYear(), minY), maxY);
  const initMonth = value.getMonth();

  const [viewYear,  setViewYear]  = useState(initYear);
  const [viewMonth, setViewMonth] = useState(initMonth);
  const [selected,  setSelected]  = useState(new Date(initYear, initMonth, value.getDate()));
  const [mode,      setMode]      = useState<'day' | 'year'>('day');

  const years = Array.from({ length: maxY - minY + 1 }, (_, i) => maxY - i);

  const buildGrid = (): (number | null)[] => {
    const dow     = new Date(viewYear, viewMonth, 1).getDay();
    const offset  = dow === 0 ? 6 : dow - 1;
    const daysInM = new Date(viewYear, viewMonth + 1, 0).getDate();
    const grid: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInM; d++) grid.push(d);
    while (grid.length % 7 !== 0) grid.push(null);
    return grid;
  };

  const disabled = (day: number) => {
    const d = new Date(viewYear, viewMonth, day);
    d.setHours(0,0,0,0);
    if (minimumDate) { const mn = new Date(minimumDate); mn.setHours(0,0,0,0); if (d < mn) return true; }
    if (maximumDate) { const mx = new Date(maximumDate); mx.setHours(0,0,0,0); if (d > mx) return true; }
    return false;
  };

  const isSel   = (day: number) => selected.getFullYear() === viewYear && selected.getMonth() === viewMonth && selected.getDate() === day;
  const isToday = (day: number) => { const t = new Date(); return t.getFullYear() === viewYear && t.getMonth() === viewMonth && t.getDate() === day; };

  const pick = (day: number) => {
    if (disabled(day)) return;
    const d = new Date(viewYear, viewMonth, day);
    setSelected(d);
    onChange(d);
  };

  const prevMonth = () => { if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); } else setViewMonth(m => m - 1); };
  const nextMonth = () => { if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); } else setViewMonth(m => m + 1); };

  const canGoPrev = () => !(viewMonth === 0 && viewYear <= minY);
  const canGoNext = () => !(viewMonth === 11 && viewYear >= maxY);

  const grid = buildGrid();

  // ── Vista selezione anno ──────────────────────────────────────────────────
  if (mode === 'year') {
    return (
      // FIX: cattura i touch sul wrapper per impedire alla ScrollView parent di scrollare
      <View
        onStartShouldSetResponder={() => true}
        onTouchEnd={e => e.stopPropagation()}
      >
        <View style={dp.wrap}>
          <LinearGradient colors={['#1A1040', '#0D0D1C']} style={dp.headerGrad}>
            <TouchableOpacity style={dp.navBtn} onPress={() => setMode('day')} activeOpacity={0.7}>
              <Ionicons name="arrow-back" size={18} color="#A78BFA" />
            </TouchableOpacity>
            <Text style={dp.headerTitle}>Seleziona anno</Text>
            <View style={{ width: 36 }} />
          </LinearGradient>
          <ScrollView
            style={dp.yearScroll}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled={true}
          >
            {years.map(y => {
              const active = y === viewYear;
              return (
                <TouchableOpacity
                  key={y}
                  style={[dp.yearRow, active && dp.yearRowActive]}
                  onPress={() => { setViewYear(y); setMode('day'); }}
                  activeOpacity={0.75}
                >
                  <Text style={[dp.yearTxt, active && dp.yearTxtActive]}>{y}</Text>
                  {active && (
                    <View style={dp.yearCheck}>
                      <Ionicons name="checkmark" size={14} color="#fff" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </View>
    );
  }

  // ── Vista calendario mensile ─────────────────────────────────────────────
  return (
    // FIX: cattura i touch sul wrapper per impedire alla ScrollView parent di scrollare
    <View
      onStartShouldSetResponder={() => true}
      onTouchEnd={e => e.stopPropagation()}
    >
      <View style={dp.wrap}>
        {/* Header: mese/anno + navigazione */}
        <LinearGradient colors={['#1A1040', '#0D0D1C']} style={dp.headerGrad}>
          <TouchableOpacity
            style={[dp.navBtn, !canGoPrev() && dp.navBtnDisabled]}
            onPress={prevMonth}
            disabled={!canGoPrev()}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-back" size={20} color={canGoPrev() ? '#A78BFA' : '#333366'} />
          </TouchableOpacity>

          <TouchableOpacity style={dp.monthYearBtn} onPress={() => setMode('year')} activeOpacity={0.8}>
            <Text style={dp.monthYearTxt}>{MONTHS_IT[viewMonth]} {viewYear}</Text>
            <Ionicons name="chevron-down" size={13} color="#7C3AED" style={{ marginLeft: 5 }} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[dp.navBtn, !canGoNext() && dp.navBtnDisabled]}
            onPress={nextMonth}
            disabled={!canGoNext()}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-forward" size={20} color={canGoNext() ? '#A78BFA' : '#333366'} />
          </TouchableOpacity>
        </LinearGradient>

        {/* Intestazione giorni settimana */}
        <View style={dp.weekHeader}>
          {DAYS_IT.map(d => (
            <View key={d} style={dp.weekCell}>
              <Text style={dp.weekTxt}>{d}</Text>
            </View>
          ))}
        </View>

        {/* Griglia giorni */}
        <View style={dp.grid}>
          {grid.map((day, i) => {
            if (!day) return <View key={`e${i}`} style={dp.cell} />;
            const dis = disabled(day);
            const sel = isSel(day);
            const tod = isToday(day);
            return (
              <TouchableOpacity
                key={`d${day}-${i}`}
                style={dp.cell}
                onPress={() => pick(day)}
                disabled={dis}
                activeOpacity={0.7}
              >
                {sel && (
                  <LinearGradient colors={['#7C3AED', '#A78BFA']} style={dp.selBg} />
                )}
                {tod && !sel && <View style={dp.todayRing} />}
                <Text style={[
                  dp.dayTxt,
                  sel && dp.dayTxtSel,
                  tod && !sel && dp.dayTxtToday,
                  dis && dp.dayTxtDis,
                ]}>
                  {day}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Footer: data selezionata */}
        <View style={dp.footer}>
          <Ionicons name="calendar" size={14} color="#7C3AED" />
          <Text style={dp.footerTxt}>
            {selected.getDate()} {MONTHS_SHORT[selected.getMonth()]} {selected.getFullYear()}
          </Text>
        </View>
      </View>
    </View>
  );
};

const CELL_SIZE = Math.floor((width - 40 - 16) / 7);

const dp = StyleSheet.create({
  wrap:           { backgroundColor: '#0D0D1C', borderRadius: 20, borderWidth: 1.5, borderColor: 'rgba(124,58,237,0.3)', overflow: 'hidden', marginTop: 6 },
  headerGrad:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 14 },
  headerTitle:    { fontSize: 16, fontWeight: '800', color: '#F0EEFF' },
  navBtn:         { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(124,58,237,0.18)', alignItems: 'center', justifyContent: 'center' },
  navBtnDisabled: { opacity: 0.3 },
  monthYearBtn:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: 'rgba(124,58,237,0.12)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(124,58,237,0.25)' },
  monthYearTxt:   { fontSize: 15, fontWeight: '800', color: '#D4BBFF' },
  weekHeader:     { flexDirection: 'row', paddingHorizontal: 8, paddingTop: 10, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.05)' },
  weekCell:       { flex: 1, alignItems: 'center' },
  weekTxt:        { fontSize: 11, fontWeight: '800', color: '#6655AA', textTransform: 'uppercase', letterSpacing: 0.5 },
  grid:           { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingVertical: 8 },
  cell:           { width: '14.28%', height: CELL_SIZE + 2, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  selBg:          { position: 'absolute', width: CELL_SIZE - 6, height: CELL_SIZE - 6, borderRadius: (CELL_SIZE - 6) / 2 },
  todayRing:      { position: 'absolute', width: CELL_SIZE - 6, height: CELL_SIZE - 6, borderRadius: (CELL_SIZE - 6) / 2, borderWidth: 1.5, borderColor: '#7C3AED' },
  dayTxt:         { fontSize: 14, fontWeight: '600', color: '#C8C8E8' },
  dayTxtSel:      { color: '#fff', fontWeight: '900' },
  dayTxtToday:    { color: '#A78BFA', fontWeight: '800' },
  dayTxtDis:      { color: '#252540', fontWeight: '400' },
  footer:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.05)', backgroundColor: 'rgba(124,58,237,0.06)' },
  footerTxt:      { fontSize: 13, fontWeight: '700', color: '#A78BFA' },
  yearScroll:     { maxHeight: 280 },
  yearRow:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.04)' },
  yearRowActive:  { backgroundColor: 'rgba(124,58,237,0.15)' },
  yearTxt:        { fontSize: 16, fontWeight: '600', color: '#A0A0C0' },
  yearTxtActive:  { color: '#D4BBFF', fontWeight: '800' },
  yearCheck:      { width: 24, height: 24, borderRadius: 12, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
});

// ─── SectionLabel ─────────────────────────────────────────────────────────────

const SectionLabel = ({ children }: { children: React.ReactNode }) => (
  <Text style={s.sectionLabel}>{children}</Text>
);

// ─── Main component ───────────────────────────────────────────────────────────

export const RegisterWizardScreen = ({ navigation }: any) => {
  const { prefs, loading: prefsLoading } = usePreferences();
  const [currentStep, setCurrentStep]         = useState(1);
  const [data, setData]                       = useState<ExtendedWizardData>(INITIAL_DATA);
  const [loading, setLoading]                 = useState(false);
  const [locationLoading, setLocationLoading] = useState(false);
  const [emailAvailable, setEmailAvailable]   = useState<boolean | null>(null);
  const [usernameChecking, setUsernameChecking]   = useState(false);
  const [usernameAvailable, setUsernameAvailable] = useState<boolean | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showPassword, setShowPassword]     = useState(false);
  const [showConfirm, setShowConfirm]       = useState(false);
  const [emailSent, setEmailSent]           = useState(false);
  const [registeredEmail, setRegisteredEmail] = useState('');

  const { setUser }          = useAuthStore();
  const { loadFromFirebase } = useSettingsStore();

  const TOTAL_STEPS  = STEPS.length;
  const progressAnim = useRef(new Animated.Value(1 / TOTAL_STEPS)).current;
  const fadeAnim     = useRef(new Animated.Value(1)).current;
  const scrollRef    = useRef<ScrollView>(null);

  // ── helpers ──────────────────────────────────────────────────────────────

  const updateData  = (u: Partial<ExtendedWizardData>) => setData(p => ({ ...p, ...u }));
  const toggleMulti = (field: keyof ExtendedWizardData, value: string) => {
    const cur = data[field] as string[];
    updateData({ [field]: cur.includes(value) ? cur.filter(v => v !== value) : [...cur, value] });
  };

  const calculateAge = (d: Date) => {
    const today = new Date();
    let age = today.getFullYear() - d.getFullYear();
    const m = today.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < d.getDate())) age--;
    return age;
  };

  // ── validations ───────────────────────────────────────────────────────────

  const checkEmailAvailability = async (email: string) => {
    if (!email || !/\S+@\S+\.\S+/.test(email)) { setEmailAvailable(null); return; }
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('email', '==', email.trim().toLowerCase())));
      setEmailAvailable(snap.empty);
    } catch { setEmailAvailable(null); }
  };

  const checkUsernameAvailability = async (username: string) => {
    if (username.length < 3) { setUsernameAvailable(null); return; }
    setUsernameChecking(true);
    try {
      const snap = await getDocs(query(collection(db, 'users'), where('username', '==', username.toLowerCase())));
      setUsernameAvailable(snap.empty);
    } catch { setUsernameAvailable(null); }
    finally { setUsernameChecking(false); }
  };

  useEffect(() => { checkEmailAvailability(data.email); }, [data.email]);

  const canGoNext = (): boolean => {
    switch (currentStep) {
      case 1: return (
        data.firstName.trim().length > 0 &&
        data.lastName.trim().length > 0 &&
        /\S+@\S+\.\S+/.test(data.email) &&
        data.password.length >= 6 &&
        data.password === data.confirmPassword
      );
      case 2: return (
        data.username.trim().length >= 3 &&
        usernameAvailable === true &&
        !!data.birthdate &&
        data.age >= 18 &&
        !!data.gender
      );
      case 3: return (
        data.interests.length >= 3 &&
        data.lifestyle.length >= 1 &&
        !!data.socialEnergy &&
        !!data.weekendVibe
      );
      case 4: return (
        data.lookingFor.length >= 1 &&
        !!data.groupPreference &&
        !!data.meetingFrequency
      );
      case 5: return (
        data.outingTypes.length >= 2 &&
        !!data.budget &&
        data.availability.length >= 1
      );
      case 6: return !!data.personality && !!data.location;
      default: return true;
    }
  };

  // ── navigation ────────────────────────────────────────────────────────────

  const animateTransition = (cb: () => void) => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 120, useNativeDriver: true }).start(() => {
      cb();
      scrollRef.current?.scrollTo({ y: 0, animated: false });
      Animated.timing(fadeAnim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
    });
  };

  const goNext = () => {
    if (!canGoNext()) return;
    if (currentStep < TOTAL_STEPS) {
      animateTransition(() => {
        setCurrentStep(s => s + 1);
        Animated.timing(progressAnim, { toValue: (currentStep + 1) / TOTAL_STEPS, duration: 400, useNativeDriver: false }).start();
      });
    } else {
      handleRegister();
    }
  };

  const goBack = () => {
    if (currentStep > 1) {
      animateTransition(() => {
        setCurrentStep(s => s - 1);
        Animated.timing(progressAnim, { toValue: (currentStep - 1) / TOTAL_STEPS, duration: 400, useNativeDriver: false }).start();
      });
    } else {
      navigation.goBack();
    }
  };

  // ── photo ─────────────────────────────────────────────────────────────────

  const handlePhotoChoice = () =>
    Alert.alert('Foto profilo', 'Come vuoi caricarla?', [
      { text: 'Fotocamera',     onPress: takePhoto },
      { text: 'Dalla galleria', onPress: pickFromGallery },
      { text: 'Annulla', style: 'cancel' },
    ]);

  const takePhoto = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permesso richiesto', 'Serve accesso alla fotocamera'); return; }
    const r = await ImagePicker.launchCameraAsync({ allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!r.canceled && r.assets[0]) updateData({ avatarLocalUri: r.assets[0].uri });
  };

  const pickFromGallery = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') { Alert.alert('Permesso richiesto', 'Serve accesso alla galleria'); return; }
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [1, 1], quality: 0.8 });
    if (!r.canceled && r.assets[0]) updateData({ avatarLocalUri: r.assets[0].uri });
  };

  // ── location ──────────────────────────────────────────────────────────────

  const detectLocation = async () => {
    setLocationLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        const [geo] = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
        updateData({ location: { latitude: loc.coords.latitude, longitude: loc.coords.longitude, city: geo?.city || geo?.region || 'La tua città' } });
      } else {
        updateData({ location: { latitude: 41.9028, longitude: 12.4964, city: 'Roma' } });
      }
    } catch {
      updateData({ location: { latitude: 41.9028, longitude: 12.4964, city: 'Roma' } });
    } finally { setLocationLoading(false); }
  };

  // ── register ──────────────────────────────────────────────────────────────

  const uploadAvatar = async (uri: string, userId: string): Promise<string> => {
    const blob       = await (await fetch(uri)).blob();
    const storageRef = ref(getStorage(), `avatars/${userId}.jpg`);
    await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
    return getDownloadURL(storageRef);
  };

  const handleRegister = async () => {
    setLoading(true);
    try {
      const { confirmPassword, avatarLocalUri, birthdate, firstName, lastName, ...wizardData } = data;
      const displayName = `${firstName} ${lastName}`;

      await AuthService.registerWizard({ ...wizardData, displayName });

    } catch (error: any) {
      if (error.code === 'auth/email-already-in-use') {
        setCurrentStep(1);
        Animated.timing(progressAnim, { toValue: 1 / TOTAL_STEPS, duration: 300, useNativeDriver: false }).start();
        Alert.alert('Email già in uso', "Questa email è già associata a un account.", [{ text: 'OK' }]);
      } else if (error.code === 'auth/invalid-email') {
        Alert.alert('Errore', 'Email non valida');
      } else if (error.code === 'auth/weak-password') {
        Alert.alert('Errore', 'Password troppo debole (min. 6 caratteri)');
      } else {
        Alert.alert('Errore Registrazione', error.message || 'Si è verificato un errore. Riprova.');
      }
    } finally { setLoading(false); }
  };

  // ── Schermata "controlla la mail" ─────────────────────────────────────────
  if (emailSent) {
    return (
      <View style={{ flex: 1, backgroundColor: '#080612' }}>
        <LinearGradient colors={['#080612', '#0E0820', '#080612']} style={StyleSheet.absoluteFill} />
        <SafeAreaView style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 }}>
          <View style={{ width: 90, height: 90, borderRadius: 45, backgroundColor: 'rgba(124,58,237,0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 28, borderWidth: 1.5, borderColor: 'rgba(124,58,237,0.3)' }}>
            <Text style={{ fontSize: 44 }}>📧</Text>
          </View>
          <Text style={{ fontSize: 26, fontWeight: '900', color: '#F0EEFF', letterSpacing: -0.5, textAlign: 'center', marginBottom: 14 }}>
            Verifica la tua email
          </Text>
          <Text style={{ fontSize: 15, color: 'rgba(255,255,255,0.45)', textAlign: 'center', lineHeight: 23, marginBottom: 8 }}>
            Abbiamo inviato un link di conferma a:
          </Text>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#A78BFA', textAlign: 'center', marginBottom: 32 }}>
            {registeredEmail}
          </Text>
          <Text style={{ fontSize: 13, color: 'rgba(255,255,255,0.3)', textAlign: 'center', lineHeight: 20, marginBottom: 40 }}>
            Clicca sul link nell'email per attivare il tuo account. Controlla anche la cartella spam.
          </Text>
          <TouchableOpacity
            style={{ width: '100%', borderRadius: 16, overflow: 'hidden', marginBottom: 14 }}
            onPress={() => navigation.navigate('Login')}
            activeOpacity={0.85}
          >
            <LinearGradient colors={['#6D28D9', '#7C3AED', '#A78BFA']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ paddingVertical: 17, alignItems: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 16, fontWeight: '700' }}>Vai al Login</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ paddingVertical: 12 }}
            onPress={async () => {
              try {
                await AuthService.resendVerificationEmail(registeredEmail, data.password);
                Alert.alert('✅ Email inviata', 'Controlla la tua casella di posta.');
              } catch {
                Alert.alert('Errore', 'Impossibile reinviare l\'email. Riprova tra qualche minuto.');
              }
            }}
          >
            <Text style={{ color: 'rgba(255,255,255,0.35)', fontSize: 14 }}>
              Non hai ricevuto nulla?{' '}
              <Text style={{ color: '#7C3AED', fontWeight: '700' }}>Reinvia email</Text>
            </Text>
          </TouchableOpacity>
        </SafeAreaView>
      </View>
    );
  }

  // ─── STEP 1 — Account ─────────────────────────────────────────────────────

  const passwordStrength   = getPasswordStrength(data.password);
  const passwordsMatch     = data.password.length > 0 && data.confirmPassword.length > 0 && data.password === data.confirmPassword;
  const passwordsDontMatch = data.confirmPassword.length > 0 && data.password !== data.confirmPassword;

  const renderStep1 = () => (
    <View style={s.stepContainer}>
      <View style={s.nameRow}>
        <View style={[s.inputBox, { flex: 1 }]}>
          <Ionicons name="person-outline" size={18} color="#7070A0" style={{ marginRight: 10 }} />
          <TextInput
            style={s.input} value={data.firstName}
            onChangeText={v => updateData({ firstName: v })}
            placeholder="Nome" placeholderTextColor="#6B6B8A"
            autoCapitalize="words" autoCorrect={false} textContentType="oneTimeCode"
          />
        </View>
        <View style={[s.inputBox, { flex: 1 }]}>
          <TextInput
            style={s.input} value={data.lastName}
            onChangeText={v => updateData({ lastName: v })}
            placeholder="Cognome" placeholderTextColor="#6B6B8A"
            autoCapitalize="words" autoCorrect={false} textContentType="oneTimeCode"
          />
        </View>
      </View>

      <View style={[s.inputBox, emailAvailable === false && s.inputBoxError, emailAvailable === true && s.inputBoxSuccess]}>
        <Ionicons name="mail-outline" size={18} color={emailAvailable === false ? '#F87171' : emailAvailable === true ? '#34D399' : '#7070A0'} style={{ marginRight: 10 }} />
        <TextInput
          style={s.input} value={data.email}
          onChangeText={v => updateData({ email: v.toLowerCase() })}
          placeholder="Email" placeholderTextColor="#6B6B8A"
          keyboardType="email-address" autoCapitalize="none" autoCorrect={false} textContentType="oneTimeCode"
        />
        {emailAvailable === true  && <Ionicons name="checkmark-circle" size={18} color="#34D399" />}
        {emailAvailable === false && <Ionicons name="close-circle"     size={18} color="#F87171" />}
      </View>
      {emailAvailable === false && <Text style={s.errorText}>Email già in uso o non valida</Text>}

      <View style={s.inputBox}>
        <Ionicons name="lock-closed-outline" size={18} color="#7070A0" style={{ marginRight: 10 }} />
        <TextInput
          style={s.input} value={data.password}
          onChangeText={v => updateData({ password: v })}
          placeholder="Password (min. 6 caratteri)" placeholderTextColor="#6B6B8A"
          secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} textContentType="oneTimeCode"
        />
        <TouchableOpacity onPress={() => setShowPassword(p => !p)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={18} color="#555" />
        </TouchableOpacity>
      </View>

      {data.password.length > 0 && (
        <View style={s.strengthContainer}>
          <View style={s.strengthTrack}>
            <View style={[s.strengthFill, { width: `${passwordStrength.strength}%` as any, backgroundColor: passwordStrength.color }]} />
          </View>
          <Text style={[s.strengthLabel, { color: passwordStrength.color }]}>{passwordStrength.label}</Text>
        </View>
      )}

      <View style={[s.inputBox, passwordsDontMatch && s.inputBoxError, passwordsMatch && s.inputBoxSuccess]}>
        <Ionicons name="checkmark-circle-outline" size={18} color={passwordsDontMatch ? '#F87171' : passwordsMatch ? '#34D399' : '#7070A0'} style={{ marginRight: 10 }} />
        <TextInput
          style={s.input} value={data.confirmPassword}
          onChangeText={v => updateData({ confirmPassword: v })}
          placeholder="Conferma password" placeholderTextColor="#6B6B8A"
          secureTextEntry={!showConfirm} autoCapitalize="none" autoCorrect={false} textContentType="oneTimeCode"
        />
        <TouchableOpacity onPress={() => setShowConfirm(p => !p)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name={showConfirm ? 'eye-off-outline' : 'eye-outline'} size={18} color="#555" />
        </TouchableOpacity>
      </View>
      {passwordsDontMatch && <Text style={s.errorText}>Le password non coincidono</Text>}
      {passwordsMatch     && <Text style={s.successText}>Password confermata ✓</Text>}
    </View>
  );

  // ─── STEP 2 — Profilo (foto + username + data + genere + bio) ─────────────

  const renderStep2 = () => (
    <View style={s.stepContainer}>
      {/* Avatar */}
      <TouchableOpacity style={s.avatarWrapper} onPress={handlePhotoChoice} activeOpacity={0.85}>
        {data.avatarLocalUri ? (
          <Image source={{ uri: data.avatarLocalUri }} style={s.avatarImage} />
        ) : (
          <View style={s.avatarPlaceholder}>
            <Ionicons name="camera" size={32} color="#555" />
            <Text style={s.avatarPlaceholderText}>Aggiungi foto</Text>
          </View>
        )}
        <View style={s.avatarBadge}>
          <Ionicons name="camera" size={14} color="#fff" />
        </View>
      </TouchableOpacity>
      <Text style={s.avatarHint}>Opzionale — puoi aggiungerla anche dopo</Text>

      {/* Username */}
      <SectionLabel>Username</SectionLabel>
      <View style={[s.inputBox, usernameAvailable === false && s.inputBoxError, usernameAvailable === true && s.inputBoxSuccess]}>
        <Text style={s.atSign}>@</Text>
        <TextInput
          style={s.input} value={data.username}
          onChangeText={v => {
            const clean = v.toLowerCase().replace(/[^a-z0-9_]/g, '');
            updateData({ username: clean });
            checkUsernameAvailability(clean);
          }}
          placeholder="iltuousername" placeholderTextColor="#6B6B8A"
          autoCapitalize="none" autoCorrect={false} autoComplete="off"
          textContentType="none" spellCheck={false} keyboardType="ascii-capable" maxLength={20}
        />
        {usernameChecking                                 && <ActivityIndicator size="small" color="#7C3AED" />}
        {!usernameChecking && usernameAvailable === true  && <Ionicons name="checkmark-circle" size={18} color="#34D399" />}
        {!usernameChecking && usernameAvailable === false && <Ionicons name="close-circle"     size={18} color="#F87171" />}
      </View>
      {usernameAvailable === false && <Text style={s.errorText}>Username già preso</Text>}
      {usernameAvailable === true  && <Text style={s.successText}>Username disponibile ✓</Text>}
      {data.username.length > 0 && data.username.length < 3 && <Text style={s.errorText}>Minimo 3 caratteri</Text>}

      {/* Data di nascita */}
      <SectionLabel>Data di nascita</SectionLabel>
      <TouchableOpacity
        style={[s.dateBtn, data.birthdate ? s.dateBtnFilled : null]}
        onPress={() => setShowDatePicker(true)}
      >
        <Ionicons name="calendar-outline" size={18} color={data.birthdate ? '#A78BFA' : '#7070A0'} />
        <Text style={[s.dateBtnText, !data.birthdate && s.dateBtnTextEmpty]}>
          {data.birthdate ? data.birthdate.toLocaleDateString('it-IT') : 'Seleziona data di nascita'}
        </Text>
        {data.birthdate && (
          <View style={s.agePill}>
            <Text style={s.agePillText}>{data.age} anni</Text>
          </View>
        )}
      </TouchableOpacity>
      {showDatePicker && Platform.OS === 'android' && (
        <CustomDatePicker
          value={data.birthdate || new Date(2000, 0, 1)}
          onChange={(date) => {
            setShowDatePicker(false);
            updateData({ birthdate: date, age: calculateAge(date) });
          }}
          maximumDate={new Date()}
          minimumDate={new Date(1940, 0, 1)}
        />
      )}
      {showDatePicker && Platform.OS === 'ios' && (
        <DateTimePicker
          value={data.birthdate || new Date(2000, 0, 1)}
          mode="date"
          display="spinner"
          themeVariant="dark"
          textColor="#F0EEFF"
          onChange={(event, selectedDate) => {
            if (selectedDate) updateData({ birthdate: selectedDate, age: calculateAge(selectedDate) });
          }}
          maximumDate={new Date()}
          minimumDate={new Date(1940, 0, 1)}
        />
      )}
      {data.birthdate && data.age < 18 && (
        <Text style={s.errorText}>⚠️ Devi avere almeno 18 anni per iscriverti</Text>
      )}

      {/* Genere */}
      <SectionLabel>Genere</SectionLabel>
      <View style={s.genderRow}>
        {[
          { id: 'male',       name: 'Uomo',       icon: 'male-outline' },
          { id: 'female',     name: 'Donna',       icon: 'female-outline' },
          { id: 'non-binary', name: 'Non-binario', icon: 'transgender-outline' },
          { id: 'other',      name: 'Altro',       icon: 'ellipsis-horizontal' },
        ].map(g => (
          <TouchableOpacity
            key={g.id}
            style={[s.genderChip, data.gender === g.id && s.genderChipActive]}
            onPress={() => updateData({ gender: g.id as any })}
          >
            <Ionicons name={g.icon as any} size={16} color={data.gender === g.id ? '#A78BFA' : '#8888AA'} />
            <Text style={[s.genderChipText, data.gender === g.id && s.genderChipTextActive]}>{g.name}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Bio */}
      <SectionLabel>
        {'Bio '}
        <Text style={s.optional}>(opzionale)</Text>
      </SectionLabel>
      <View style={[s.inputBox, { alignItems: 'flex-start', paddingTop: 14, paddingBottom: 14 }]}>
        <Ionicons name="create-outline" size={18} color="#444" style={{ marginRight: 10, marginTop: 2 }} />
        <TextInput
          style={[s.input, s.textArea]} value={data.bio}
          onChangeText={v => updateData({ bio: v })}
          placeholder="Raccontaci qualcosa di te..." placeholderTextColor="#6B6B8A"
          multiline numberOfLines={3} maxLength={200}
          autoCorrect={false} textContentType="oneTimeCode"
        />
      </View>
    </View>
  );

  // ─── STEP 3 — Interessi & Lifestyle ───────────────────────────────────────

  const renderStep3 = () => (
    <View style={s.stepContainer}>
      <SectionLabel>
        {'Interessi '}
        <Text style={s.counter}>({data.interests.length} selezionati, min. 3)</Text>
      </SectionLabel>
      <WizChipGrid items={prefs.interests} selected={data.interests} onToggle={id => toggleMulti('interests', id)} cols={3} />

      <SectionLabel>
        {'Stile di vita '}
        {data.lifestyle.length === 0 && <Text style={[s.counter, { color: '#F87171' }]}>(seleziona almeno 1)</Text>}
        {data.lifestyle.length >= 1  && <Text style={[s.counter, { color: '#34D399' }]}>({data.lifestyle.length} ✓)</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.lifestyle} selected={data.lifestyle} onToggle={id => toggleMulti('lifestyle', id)} cols={2} />

      <SectionLabel>
        {'Energia sociale '}
        {!data.socialEnergy && <Text style={[s.counter, { color: '#F87171' }]}>(obbligatorio)</Text>}
        {!!data.socialEnergy && <Text style={[s.counter, { color: '#34D399' }]}>✓</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.socialEnergy} selected={data.socialEnergy} onToggle={id => updateData({ socialEnergy: id as any })} multi={false} cols={3} />

      <SectionLabel>
        {'Weekend vibe '}
        {!data.weekendVibe && <Text style={[s.counter, { color: '#F87171' }]}>(obbligatorio)</Text>}
        {!!data.weekendVibe && <Text style={[s.counter, { color: '#34D399' }]}>✓</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.weekendVibe} selected={data.weekendVibe} onToggle={id => updateData({ weekendVibe: id as any })} multi={false} cols={2} />
    </View>
  );

  // ─── STEP 4 — Obiettivi ───────────────────────────────────────────────────

  const renderStep4 = () => (
    <View style={s.stepContainer}>
      <SectionLabel>
        {'Cosa stai cercando? '}
        {data.lookingFor.length === 0 && <Text style={[s.counter, { color: '#F87171' }]}>(min. 1)</Text>}
        {data.lookingFor.length >= 1  && <Text style={[s.counter, { color: '#34D399' }]}>({data.lookingFor.length} ✓)</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.lookingFor} selected={data.lookingFor} onToggle={id => toggleMulti('lookingFor', id)} cols={2} />

      <SectionLabel>
        {'Preferenza gruppi '}
        {!data.groupPreference && <Text style={[s.counter, { color: '#F87171' }]}>(obbligatorio)</Text>}
        {!!data.groupPreference && <Text style={[s.counter, { color: '#34D399' }]}>✓</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.groupPreference} selected={data.groupPreference} onToggle={id => updateData({ groupPreference: id as any })} multi={false} cols={2} />

      <SectionLabel>
        {'Frequenza incontri '}
        {!data.meetingFrequency && <Text style={[s.counter, { color: '#F87171' }]}>(obbligatorio)</Text>}
        {!!data.meetingFrequency && <Text style={[s.counter, { color: '#34D399' }]}>✓</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.meetingFrequency} selected={data.meetingFrequency} onToggle={id => updateData({ meetingFrequency: id as any })} multi={false} cols={2} />
    </View>
  );

  // ─── STEP 5 — Uscite & Disponibilità ─────────────────────────────────────

  const renderStep5 = () => (
    <View style={s.stepContainer}>
      <SectionLabel>
        {'Tipo di uscite '}
        {data.outingTypes.length === 0 && <Text style={[s.counter, { color: '#F87171' }]}>(min. 2)</Text>}
        {data.outingTypes.length === 1 && <Text style={[s.counter, { color: '#FBBF24' }]}>(1 selezionata, min. 2)</Text>}
        {data.outingTypes.length >= 2  && <Text style={[s.counter, { color: '#34D399' }]}>({data.outingTypes.length} ✓)</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.outingTypes} selected={data.outingTypes} onToggle={id => toggleMulti('outingTypes' as any, id)} cols={3} />

      <SectionLabel>
        {'Budget preferito '}
        {!data.budget && <Text style={[s.counter, { color: '#F87171' }]}>(obbligatorio)</Text>}
        {!!data.budget && <Text style={[s.counter, { color: '#34D399' }]}>✓</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.budget} selected={data.budget} onToggle={id => updateData({ budget: id as any })} multi={false} cols={2} />

      <SectionLabel>
        {'Disponibilità '}
        {data.availability.length === 0 && <Text style={[s.counter, { color: '#F87171' }]}>(min. 1)</Text>}
        {data.availability.length >= 1  && <Text style={[s.counter, { color: '#34D399' }]}>({data.availability.length} ✓)</Text>}
      </SectionLabel>
      <WizChipGrid items={prefs.availability} selected={data.availability} onToggle={id => toggleMulti('availability', id)} cols={2} />
    </View>
  );

  // ─── STEP 6 — Chi sei (personalità + posizione) ───────────────────────────

  const renderStep6 = () => (
    <View style={s.stepContainer}>
      <SectionLabel>Personalità</SectionLabel>
      <View style={s.personalityGrid}>
        {prefs.personality.map(p => {
          const selected = data.personality === p.id;
          const color    = p.color || '#A78BFA';
          return (
            <TouchableOpacity
              key={p.id}
              style={[s.personalityCard, selected && { borderColor: color, backgroundColor: color + '14' }]}
              onPress={() => updateData({ personality: p.id })}
              activeOpacity={0.75}
            >
              <View style={[s.personalityIcon, { backgroundColor: color + '1A' }]}>
                <Ionicons name={p.icon as any} size={26} color={color} />
              </View>
              <Text style={[s.personalityLabel, selected && { color }]}>{p.label || p.name}</Text>
              {selected && (
                <View style={[s.personalityCheck, { backgroundColor: color }]}>
                  <Ionicons name="checkmark" size={10} color="#fff" />
                </View>
              )}
            </TouchableOpacity>
          );
        })}
      </View>

      <SectionLabel>Dove sei?</SectionLabel>
      {data.location ? (
        <View style={s.locationBox}>
          <View style={s.locationIconWrap}>
            <Ionicons name="location" size={20} color="#A78BFA" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.locationCity}>{data.location.city}</Text>
            <Text style={s.locationCoords}>
              {data.location.latitude.toFixed(3)}, {data.location.longitude.toFixed(3)}
            </Text>
          </View>
          <TouchableOpacity onPress={detectLocation} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="refresh" size={18} color="#7C3AED" />
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity style={s.detectBtn} onPress={detectLocation} disabled={locationLoading}>
          {locationLoading
            ? <ActivityIndicator color="#A78BFA" />
            : <>
                <Ionicons name="locate" size={18} color="#A78BFA" />
                <Text style={s.detectBtnText}>Rileva la mia posizione</Text>
              </>
          }
        </TouchableOpacity>
      )}

      <SectionLabel>Raggio di ricerca: {data.maxDistanceKm} km</SectionLabel>
      <Slider
        style={s.slider}
        minimumValue={5} maximumValue={100} step={5}
        value={data.maxDistanceKm}
        onValueChange={v => updateData({ maxDistanceKm: v })}
        minimumTrackTintColor="#7C3AED"
        maximumTrackTintColor="#222230"
        thumbTintColor="#A78BFA"
      />
      <View style={s.sliderLabels}>
        <Text style={s.sliderLabel}>5 km</Text>
        <Text style={s.sliderLabel}>100 km</Text>
      </View>
    </View>
  );

  // ─── Render principale ────────────────────────────────────────────────────

  const renderCurrentStep = () => {
    switch (currentStep) {
      case 1: return renderStep1();
      case 2: return renderStep2();
      case 3: return renderStep3();
      case 4: return renderStep4();
      case 5: return renderStep5();
      case 6: return renderStep6();
      default: return null;
    }
  };

  const progressWidth   = progressAnim.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });
  const currentStepData = STEPS[currentStep - 1];
  const nextEnabled     = canGoNext();

  if (prefsLoading) {
    return (
      <View style={s.loadingScreen}>
        <ActivityIndicator size="large" color="#7C3AED" />
        <Text style={s.loadingText}>Caricamento...</Text>
      </View>
    );
  }

  return (
    <View style={s.container}>
      <LinearGradient colors={['#0E0820', '#070710', '#000']} locations={[0, 0.5, 1]} style={s.gradient}>
        <SafeAreaView style={s.safe} edges={['top']}>

          {/* Header */}
          <View style={s.header}>
            <TouchableOpacity onPress={goBack} style={s.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="arrow-back" size={20} color="#fff" />
            </TouchableOpacity>

            <View style={s.stepDots}>
              {STEPS.map(step => (
                <View
                  key={step.id}
                  style={[
                    s.dot,
                    step.id === currentStep && s.dotActive,
                    step.id < currentStep  && s.dotDone,
                  ]}
                >
                  {step.id < currentStep && (
                    <Ionicons name="checkmark" size={9} color="#fff" />
                  )}
                </View>
              ))}
            </View>

            <Text style={s.stepCounter}>{currentStep}/{TOTAL_STEPS}</Text>
          </View>

          {/* Progress bar */}
          <View style={s.progressTrack}>
            <Animated.View style={[s.progressFill, { width: progressWidth }]} />
          </View>

          {/* Step title */}
          <View style={s.titleArea}>
            <Text style={s.stepTitle}>{currentStepData.title}</Text>
            <Text style={s.stepSubtitle}>{currentStepData.subtitle}</Text>
          </View>

          {/* Content */}
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
            <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
              {/* FIX: nestedScrollEnabled={true} permette scroll annidato su Android */}
              <ScrollView
                ref={scrollRef}
                style={s.scroll}
                contentContainerStyle={s.scrollContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                nestedScrollEnabled={true}
              >
                {renderCurrentStep()}
              </ScrollView>
            </Animated.View>

            {/* Footer */}
            <View style={s.footer}>
              <TouchableOpacity
                style={[s.nextBtn, !nextEnabled && s.nextBtnDisabled]}
                onPress={goNext}
                disabled={!nextEnabled || loading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={nextEnabled ? ['#6D28D9', '#8B5CF6', '#A78BFA'] : ['#1A1A28', '#1A1A28']}
                  start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  style={s.nextBtnGradient}
                >
                  {loading
                    ? <ActivityIndicator color="#fff" />
                    : <>
                        <Text style={[s.nextBtnText, !nextEnabled && s.nextBtnTextDisabled]}>
                          {currentStep === TOTAL_STEPS ? 'Completa registrazione' : 'Continua'}
                        </Text>
                        {nextEnabled && (
                          <Ionicons name="arrow-forward" size={18} color="#fff" style={{ marginLeft: 8 }} />
                        )}
                      </>
                  }
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>

        </SafeAreaView>
      </LinearGradient>
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  // Layout
  container:     { flex: 1, backgroundColor: '#000' },
  gradient:      { flex: 1 },
  safe:          { flex: 1 },
  loadingScreen: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 16 },
  loadingText:   { color: '#8888AA', fontSize: 15 },

  // Header
  header:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  backBtn:     { width: 36, height: 36, borderRadius: 18, backgroundColor: '#ffffff0D', alignItems: 'center', justifyContent: 'center' },
  stepCounter: { fontSize: 13, color: '#8888AA', fontWeight: '600', minWidth: 36, textAlign: 'right' },

  // Step dots
  stepDots:  { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot:       { width: 8, height: 8, borderRadius: 4, backgroundColor: '#222230' },
  dotActive: { width: 24, height: 8, borderRadius: 4, backgroundColor: '#7C3AED' },
  dotDone:   { width: 8, height: 8, borderRadius: 4, backgroundColor: '#5B21B6', alignItems: 'center', justifyContent: 'center' },

  // Progress bar
  progressTrack: { height: 2, backgroundColor: '#111120', marginHorizontal: 20, borderRadius: 1 },
  progressFill:  { height: 2, backgroundColor: '#7C3AED', borderRadius: 1 },

  // Title
  titleArea:    { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 20 },
  stepTitle:    { fontSize: 26, fontWeight: '800', color: '#F0EEFF', letterSpacing: -0.5 },
  stepSubtitle: { fontSize: 14, color: '#8888AA', marginTop: 4 },

  // Scroll
  scroll:        { flex: 1 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 120 },
  stepContainer: { gap: 12 },

  // Labels
  sectionLabel: { fontSize: 11, fontWeight: '700', color: '#8888AA', textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 8 },
  optional:     { fontSize: 11, fontWeight: '400', color: '#7070A0', textTransform: 'none', letterSpacing: 0 },
  counter:      { fontSize: 11, fontWeight: '500', color: '#7C3AED', textTransform: 'none', letterSpacing: 0 },

  // Input
  inputBox:        { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0D0D18', borderRadius: 14, paddingHorizontal: 14, borderWidth: 1.5, borderColor: '#1C1C2E' },
  inputBoxError:   { borderColor: '#7F1D1D' },
  inputBoxSuccess: { borderColor: '#14532D' },
  input:           { flex: 1, paddingVertical: 15, fontSize: 15, color: '#E8E6FF' },
  textArea:        { paddingVertical: 0, height: 72, textAlignVertical: 'top' },
  nameRow:         { flexDirection: 'row', gap: 10 },

  // Feedback
  errorText:   { fontSize: 12, color: '#F87171', marginTop: 2, marginLeft: 2 },
  successText: { fontSize: 12, color: '#34D399', marginTop: 2, marginLeft: 2 },

  // Password strength
  strengthContainer: { gap: 4 },
  strengthTrack:     { height: 4, backgroundColor: '#111120', borderRadius: 2, overflow: 'hidden' },
  strengthFill:      { height: 4, borderRadius: 2 },
  strengthLabel:     { fontSize: 11, fontWeight: '700', marginLeft: 2 },

  // Avatar
  avatarWrapper:         { width: 110, height: 110, borderRadius: 55, alignSelf: 'center', marginBottom: 4, position: 'relative' },
  avatarImage:           { width: 110, height: 110, borderRadius: 55 },
  avatarPlaceholder:     { width: 110, height: 110, borderRadius: 55, backgroundColor: '#0D0D18', borderWidth: 1.5, borderColor: '#1C1C2E', borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', gap: 6 },
  avatarPlaceholderText: { fontSize: 12, color: '#8888AA' },
  avatarBadge:           { position: 'absolute', bottom: 2, right: 2, width: 30, height: 30, borderRadius: 15, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: '#000' },
  avatarHint:            { fontSize: 12, color: '#7070A0', textAlign: 'center', marginBottom: 4 },

  // Username
  atSign: { fontSize: 16, color: '#8888AA', marginRight: 4 },

  // Date picker
  dateBtn:          { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0D0D18', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 15, borderWidth: 1.5, borderColor: '#1C1C2E' },
  dateBtnFilled:    { borderColor: '#3B1F72' },
  dateBtnText:      { flex: 1, fontSize: 15, color: '#A78BFA', fontWeight: '600' },
  dateBtnTextEmpty: { color: '#7070A0', fontWeight: '400' },
  agePill:          { backgroundColor: '#14532D', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
  agePillText:      { fontSize: 12, color: '#34D399', fontWeight: '700' },

  // Gender
  genderRow:            { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genderChip:           { flex: 1, minWidth: 90, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 13, backgroundColor: '#0D0D18', borderRadius: 14, borderWidth: 1.5, borderColor: '#1C1C2E' },
  genderChipActive:     { backgroundColor: '#1E1040', borderColor: '#7C3AED' },
  genderChipText:       { fontSize: 14, color: '#A0A0C0', fontWeight: '600' },
  genderChipTextActive: { color: '#A78BFA' },

  // Location
  locationBox:      { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#0D0D18', borderRadius: 14, padding: 14, borderWidth: 1.5, borderColor: '#3B1F72' },
  locationIconWrap: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1E1040', alignItems: 'center', justifyContent: 'center' },
  locationCity:     { fontSize: 15, fontWeight: '700', color: '#F0EEFF' },
  locationCoords:   { fontSize: 11, color: '#7070A0', marginTop: 2 },
  detectBtn:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, backgroundColor: '#0D0D18', borderRadius: 14, padding: 18, borderWidth: 1.5, borderColor: '#1C1C2E', borderStyle: 'dashed' },
  detectBtnText:    { fontSize: 15, color: '#A78BFA', fontWeight: '600' },

  // Slider
  slider:       { width: '100%', height: 36, marginTop: 4 },
  sliderLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -6 },
  sliderLabel:  { fontSize: 11, color: '#7070A0' },

  // Personality
  personalityGrid:  { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  personalityCard:  { width: (width - 50) / 2, backgroundColor: '#0D0D18', borderWidth: 1.5, borderColor: '#1C1C2E', borderRadius: 16, padding: 16, alignItems: 'center', gap: 8, position: 'relative' },
  personalityIcon:  { width: 54, height: 54, borderRadius: 27, justifyContent: 'center', alignItems: 'center' },
  personalityLabel: { fontSize: 13, fontWeight: '700', color: '#A0A0C0', textAlign: 'center' },
  personalityCheck: { position: 'absolute', top: 8, right: 8, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },

  // Footer
  footer:              { paddingHorizontal: 20, paddingVertical: 16 },
  nextBtn:             { borderRadius: 16, overflow: 'hidden' },
  nextBtnDisabled:     { opacity: 0.4 },
  nextBtnGradient:     { paddingVertical: 17, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  nextBtnText:         { fontSize: 16, fontWeight: '700', color: '#fff' },
  nextBtnTextDisabled: { color: '#666688' },
});