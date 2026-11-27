// ItineraryGeneratorScreen.tsx — v5 Premium Design
// ✅ Step MODE: hero card con texture di sfondo, icon più grandi, animazione ingresso
// ✅ Step CONFIG: card unificata con sezioni visivamente distinte, profilo utente più rifinito
// ✅ Step RESULT: summary card ridisegnata, stop card con numero prominente
// ✅ Stop Detail Modal: header hero più impattante
// ✅ Palette coerente con il resto dell'app (bg #07060A, viola/ambra)

import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, ActivityIndicator, Dimensions, TextInput,
  KeyboardAvoidingView, Platform, Modal, Pressable, StatusBar,
  Linking, Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { ItineraryService, type GroupPreferenceWeight, type MemberPreference } from '@services/itinerary/itineraryService';
import { useAuthStore, useGroupStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { mockGroups } from '@utils/mockData';
import { getPrefsByIds, type PrefOption } from '@data/preferencesDB';
import type { Itinerary, ItineraryStop, ItineraryPreferences } from '@types';
import * as Location from 'expo-location';
import { app } from '@services/firebase/config';
import { saveItinerary, saveGroupItinerary } from '@services/firebase/savedItinerariesService';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';

const { width, height } = Dimensions.get('window');
interface Props { navigation: any; route?: any }
type Mode = 'solo' | 'group_online';
type BudgetId = 'low' | 'medium' | 'high';

// ── Design Tokens ──────────────────────────────────────────────────────────────
const T = {
  bg:        '#07060A',
  surface:   '#0E0D14',
  card:      '#12111A',
  cardHi:    '#16151F',
  border:    '#1C1A28',
  borderHi:  '#2A2840',
  textPrim:  '#F2EEE8',
  textSec:   '#7A7490',
  textMuted: '#3E3A50',
  green:     '#4ADE80',
  red:       '#F87171',
  solo:      { a: '#A78BFA', b: '#6D28D9' },
  group:     { a: '#FCD34D', b: '#D97706' },
};

const MODE_CONFIG = {
  solo: {
    icon: '🌙', label: 'Serata Solo',
    desc: 'Itinerario costruito sui tuoi interessi. Solo tu decidi.',
    tag: 'DAL TUO PROFILO',
    gradient: ['#130F24', '#0A0912'] as [string, string],
    orb1: 'rgba(139,92,246,0.2)',
    orb2: 'rgba(109,40,217,0.12)',
    accent: T.solo.a, accentB: T.solo.b,
  },
  group_online: {
    icon: '✦', label: 'Serata di Gruppo',
    desc: 'Interessi collettivi del gruppo. Una serata che piace a tutti.',
    tag: 'NOTIFICA AL SALVATAGGIO',
    gradient: ['#171209', '#0A0804'] as [string, string],
    orb1: 'rgba(252,211,77,0.15)',
    orb2: 'rgba(217,119,6,0.1)',
    accent: T.group.a, accentB: T.group.b,
  },
};

const BUDGET_OPTIONS: { id: BudgetId; label: string; sub: string; emoji: string; accent: string }[] = [
  { id: 'low',    label: 'Economico', sub: '< €20',  emoji: '💸', accent: T.green },
  { id: 'medium', label: 'Moderato',  sub: '€20–50', emoji: '💳', accent: T.solo.a },
  { id: 'high',   label: 'Premium',   sub: '> €50',  emoji: '✨', accent: T.group.a },
];

const STOP_COUNT_OPTIONS = [2, 3, 4, 5, 6];
const isValidTime = (t: string) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(t);
const STOP_EMOJI: Record<string, string> = {
  bar: '🍸', restaurant: '🍽️', activity: '🎯',
  park: '🌿', venue: '🎭', other: '📍',
};

// ── Helpers ────────────────────────────────────────────────────────────────────
function normalizeInterestId(i: any): string {
  if (typeof i === 'string') return i;
  if (typeof i === 'object' && i !== null) return i.id ?? i.name ?? '';
  return '';
}
function resolveInterests(ids: any[]): PrefOption[] {
  const cleaned = ids.map(normalizeInterestId).filter(Boolean);
  return getPrefsByIds(cleaned);
}
function buildActivityContext(prefs: PrefOption[]): string {
  return prefs.length ? prefs.map(p => `${p.emoji} ${p.name}`).join(', ') : 'attività generali, cibo, socializzare';
}
function buildGroupPreferenceWeights(list: any[], totalMembers: number): GroupPreferenceWeight[] {
  if (!list?.length || totalMembers === 0) return [];
  return list.map((i: any) => {
    const id = normalizeInterestId(i);
    if (!id) return null;
    const resolved = getPrefsByIds([id]);
    const activityTag = resolved[0]?.activityTag;
    if (!activityTag) return null;
    return { id, name: i.name ?? resolved[0]?.name ?? id, emoji: i.emoji ?? resolved[0]?.emoji ?? '', activityTag, memberCount: i.memberCount ?? 1, totalMembers };
  }).filter(Boolean) as GroupPreferenceWeight[];
}
function buildLocalDescription(stop: ItineraryStop, prefs: PrefOption[]): string {
  const typeLabels: Record<string, string> = { bar: 'Un locale perfetto', restaurant: 'Un ristorante ideale', activity: "Un'attività da non perdere", park: 'Uno spazio verde', venue: 'Una location speciale', other: 'Una tappa interessante' };
  const base = typeLabels[stop.type] ?? 'Una tappa';
  const p2 = prefs.slice(0, 2).map(p => p.name.toLowerCase()).join(' e ');
  const pCtx = p2 ? ` per chi ama ${p2}` : '';
  const isFree = (stop.estimatedCost ?? 0) === 0;
  const cCtx = isFree ? ' Ingresso gratuito.' : ` A circa €${stop.estimatedCost} a persona.`;
  const zone = stop.location?.address?.split(',')[0] ?? 'zona centrale';
  const dur = stop.estimatedDuration >= 60 ? `${Math.round(stop.estimatedDuration / 60 * 10) / 10}h` : `${stop.estimatedDuration}min`;
  return `${base}${pCtx} in ${zone}.${cCtx} Prevedi circa ${dur}.`;
}
async function fetchStopAIDescription(stop: ItineraryStop, allStops: ItineraryStop[], prefs: PrefOption[], extraCtx?: { budget?: string; groupSize?: number; startTime?: string }): Promise<string> {
  const fns = getFunctions(app, 'europe-west1');
  const gen = httpsCallable<any, { description: string }>(fns, 'generateStopDescription');
  const payload = ItineraryService.buildStopDescriptionPayload(stop, allStops, buildActivityContext(prefs), extraCtx?.budget ?? 'medium', extraCtx?.groupSize ?? 1, extraCtx?.startTime ?? '20:00');
  const res = await gen(payload);
  const desc = res.data?.description?.trim();
  if (!desc) throw new Error('empty');
  return desc;
}

// ── Dot Loader ─────────────────────────────────────────────────────────────────
const DotLoader: React.FC<{ color: string }> = ({ color }) => {
  const dots = [useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current, useRef(new Animated.Value(0.3)).current];
  useEffect(() => {
    dots.forEach((a, i) => Animated.loop(Animated.sequence([
      Animated.delay(i * 160),
      Animated.timing(a, { toValue: 1, duration: 380, useNativeDriver: true }),
      Animated.timing(a, { toValue: 0.3, duration: 380, useNativeDriver: true }),
    ])).start());
  }, []);
  return (
    <View style={{ flexDirection: 'row', gap: 5, alignItems: 'center', paddingVertical: 4 }}>
      {dots.map((a, i) => <Animated.View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color, opacity: a }} />)}
    </View>
  );
};

// ── Alert Modal ────────────────────────────────────────────────────────────────
const AlertModal: React.FC<{
  visible: boolean; title: string; message: string; accent?: string;
  onClose: () => void; actions?: { label: string; onPress: () => void; primary?: boolean }[];
}> = ({ visible, title, message, accent = '#A78BFA', onClose, actions }) => {
  const scale = useRef(new Animated.Value(0.88)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.parallel([
      Animated.spring(scale, { toValue: visible ? 1 : 0.88, useNativeDriver: true, tension: 90, friction: 10 }),
      Animated.timing(opacity, { toValue: visible ? 1 : 0, duration: 200, useNativeDriver: true }),
    ]).start();
  }, [visible]);
  const btns = actions ?? [{ label: 'OK', onPress: onClose, primary: true }];
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={al.overlay} onPress={onClose}>
        <Animated.View style={[al.box, { transform: [{ scale }], opacity }]}>
          <Pressable onPress={() => {}}>
            <View style={[al.iconRing, { backgroundColor: accent + '20', borderColor: accent + '40' }]}>
              <Text style={{ fontSize: 22 }}>⚠️</Text>
            </View>
            <Text style={al.title}>{title}</Text>
            <Text style={al.msg}>{message}</Text>
            <View style={[al.divider, { backgroundColor: accent + '20' }]} />
            <View style={al.actions}>
              {btns.map((b, i) => (
                <TouchableOpacity key={i}
                  style={[al.btn, b.primary && { backgroundColor: accent + '18', borderColor: accent + '60' }]}
                  onPress={() => { b.onPress(); onClose(); }} activeOpacity={0.7}>
                  <Text style={[al.btnTxt, b.primary && { color: accent, fontWeight: '800' }]}>{b.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
};
const al = StyleSheet.create({
  overlay:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  box:      { backgroundColor: T.card, borderRadius: 26, padding: 26, width: '100%', borderWidth: 1, borderColor: T.borderHi },
  iconRing: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: 16 },
  title:    { fontSize: 17, fontWeight: '900', color: T.textPrim, textAlign: 'center', marginBottom: 8, letterSpacing: -0.3 },
  msg:      { fontSize: 13, color: T.textSec, textAlign: 'center', lineHeight: 20 },
  divider:  { height: 1, marginVertical: 18 },
  actions:  { flexDirection: 'row', gap: 10 },
  btn:      { flex: 1, borderRadius: 14, paddingVertical: 13, alignItems: 'center', borderWidth: 1, borderColor: T.borderHi },
  btnTxt:   { fontSize: 14, fontWeight: '700', color: T.textSec },
});

// ── OpenBadge ─────────────────────────────────────────────────────────────────
const OpenBadge: React.FC<{ openNow: boolean }> = ({ openNow }) => (
  <View style={[ob.wrap, {
    backgroundColor: openNow ? 'rgba(74,222,128,0.12)' : 'rgba(248,113,113,0.12)',
    borderColor: openNow ? T.green + '50' : T.red + '50',
  }]}>
    <View style={[ob.pulse, { backgroundColor: openNow ? T.green : T.red }]} />
    <Text style={[ob.txt, { color: openNow ? T.green : T.red }]}>
      {openNow ? 'Aperto ora' : 'Chiuso'}
    </Text>
  </View>
);
const ob = StyleSheet.create({
  wrap:  { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  pulse: { width: 6, height: 6, borderRadius: 3 },
  txt:   { fontSize: 10.5, fontWeight: '800', letterSpacing: 0.3 },
});

// ── StopCard ───────────────────────────────────────────────────────────────────
const StopCard: React.FC<{
  stop: ItineraryStop; idx: number; isLast: boolean;
  accent: string; accentB: string;
  aiDesc: string | null; aiLoading: boolean;
  onPress: () => void;
}> = ({ stop, idx, isLast, accent, accentB, aiDesc, aiLoading, onPress }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const s2 = stop as any;
  const isFree = (stop.estimatedCost ?? 0) === 0;
  const durLabel = stop.estimatedDuration >= 60
    ? `${Math.round(stop.estimatedDuration / 60 * 10) / 10}h`
    : `${stop.estimatedDuration}min`;

  return (
    <View style={scc.wrap}>
      {/* Timeline */}
      <View style={scc.tl}>
        <LinearGradient colors={[accent, accentB]} style={scc.num} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <Text style={scc.numTxt}>{idx + 1}</Text>
        </LinearGradient>
        {!isLast && <View style={[scc.connector, { backgroundColor: accent + '25' }]} />}
      </View>

      {/* Card */}
      <Animated.View style={[{ flex: 1 }, { transform: [{ scale }] }]}>
        <TouchableOpacity
          style={scc.card}
          onPress={onPress}
          onPressIn={() => Animated.spring(scale, { toValue: 0.975, useNativeDriver: true, tension: 400, friction: 12 }).start()}
          onPressOut={() => Animated.spring(scale, { toValue: 1, useNativeDriver: true, tension: 400, friction: 12 }).start()}
          activeOpacity={1}
        >
          {/* Top accent line */}
          <LinearGradient colors={[accent + '60', 'transparent']} style={scc.topLine} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />

          <View style={scc.header}>
            <View style={[scc.emojiBox, { backgroundColor: accent + '15' }]}>
              <Text style={{ fontSize: 22 }}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={scc.name} numberOfLines={1}>{stop.name}</Text>
              {s2.openNow != null && <OpenBadge openNow={s2.openNow} />}
            </View>
            <View style={[scc.chevronBox, { backgroundColor: accent + '12' }]}>
              <Ionicons name="chevron-forward" size={13} color={accent} />
            </View>
          </View>

          <View style={scc.pillsRow}>
            <View style={[scc.pill, { backgroundColor: accent + '15', borderColor: accent + '28' }]}>
              <Ionicons name="time-outline" size={11} color={accent} />
              <Text style={[scc.pillTxt, { color: accent }]}>{durLabel}</Text>
            </View>
            <View style={[scc.pill, {
              backgroundColor: isFree ? T.green + '15' : T.cardHi,
              borderColor: isFree ? T.green + '28' : T.border,
            }]}>
              <Ionicons name="wallet-outline" size={11} color={isFree ? T.green : T.textSec} />
              <Text style={[scc.pillTxt, { color: isFree ? T.green : T.textSec }]}>
                {isFree ? 'Gratis' : `€${stop.estimatedCost}`}
              </Text>
            </View>
            {s2.rating != null && (
              <View style={[scc.pill, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B28' }]}>
                <Text style={{ fontSize: 10, color: '#F59E0B' }}>★</Text>
                <Text style={[scc.pillTxt, { color: '#F59E0B' }]}>{s2.rating}</Text>
              </View>
            )}
          </View>

          {aiLoading && <View style={{ marginTop: 8 }}><DotLoader color={accent} /></View>}
          {!aiLoading && aiDesc && (
            <View style={[scc.descWrap, { borderTopColor: T.border }]}>
              <Text style={scc.desc}>{aiDesc}</Text>
            </View>
          )}
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
};
const scc = StyleSheet.create({
  wrap:      { flexDirection: 'row', marginBottom: 12, alignItems: 'flex-start' },
  tl:        { alignItems: 'center', marginRight: 12, width: 28, paddingTop: 16 },
  num:       { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  numTxt:    { fontSize: 12, fontWeight: '900', color: '#fff' },
  connector: { width: 2, flex: 1, minHeight: 16, marginTop: 5, borderRadius: 1 },
  card:      { flex: 1, backgroundColor: T.card, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: T.border, gap: 10, paddingHorizontal: 14, paddingBottom: 14 },
  topLine:   { height: 2, marginBottom: 4 },
  header:    { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  emojiBox:  { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  name:      { fontSize: 15, fontWeight: '800', color: T.textPrim, letterSpacing: -0.2 },
  chevronBox:{ width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 2 },
  pillsRow:  { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  pill:      { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1 },
  pillTxt:   { fontSize: 11, fontWeight: '700' },
  descWrap:  { borderTopWidth: 1, paddingTop: 10 },
  desc:      { fontSize: 13, color: T.textSec, lineHeight: 20 },
});

// ── Stop Detail Modal ──────────────────────────────────────────────────────────
const StopDetailModal: React.FC<{
  stop: ItineraryStop | null; visible: boolean; onClose: () => void;
  accent: string; accentB: string; gradient: [string, string];
  aiDesc: string | null; aiLoading: boolean;
  userPrefs: PrefOption[]; onRegenerateDesc: (stop: ItineraryStop) => void;
}> = ({ stop, visible, onClose, accent, accentB, aiDesc, aiLoading, userPrefs, onRegenerateDesc }) => {
  const slideY    = useRef(new Animated.Value(height)).current;
  const bgOpacity = useRef(new Animated.Value(0)).current;
  const textFade  = useRef(new Animated.Value(0)).current;
  const headerScale = useRef(new Animated.Value(0.96)).current;

  useEffect(() => {
    if (visible && stop) {
      Animated.parallel([
        Animated.spring(slideY,      { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
        Animated.timing(bgOpacity,   { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.spring(headerScale, { toValue: 1, useNativeDriver: true, tension: 80, friction: 10, delay: 80 }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideY,      { toValue: height, duration: 260, useNativeDriver: true }),
        Animated.timing(bgOpacity,   { toValue: 0, duration: 260, useNativeDriver: true }),
        Animated.timing(headerScale, { toValue: 0.96, duration: 200, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, stop]);

  useEffect(() => {
    if (aiDesc && !aiLoading) {
      textFade.setValue(0);
      Animated.timing(textFade, { toValue: 1, duration: 600, useNativeDriver: true }).start();
    }
  }, [aiDesc, aiLoading]);

  if (!stop) return null;
  const s2 = stop as any;
  const isFree     = (stop.estimatedCost ?? 0) === 0;
  const hasPhone   = !!s2.phoneNumber;
  const hasWebsite = !!s2.website;
  const hasRating  = s2.rating != null;
  const durLabel   = stop.estimatedDuration >= 60
    ? `${Math.round(stop.estimatedDuration / 60 * 10) / 10}h`
    : `${stop.estimatedDuration}'`;

  const openPhone   = () => s2.phoneNumber && Linking.openURL(`tel:${s2.phoneNumber}`);
  const openWebsite = () => { const u = s2.website; if (u) Linking.openURL(u.startsWith('http') ? u : `https://${u}`); };
  const openMaps    = () => {
    if (s2.googleMapsUrl) { Linking.openURL(s2.googleMapsUrl); return; }
    if (stop.location?.latitude && stop.location?.longitude) {
      const { latitude, longitude } = stop.location;
      const lbl = encodeURIComponent(stop.name);
      Linking.openURL(Platform.OS === 'ios'
        ? `maps:0,0?q=${lbl}@${latitude},${longitude}`
        : `geo:${latitude},${longitude}?q=${latitude},${longitude}(${lbl})`);
    }
  };
  const openWeb = () => Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(`${stop.name} ${stop.location?.address ?? ''}`)}`);

  const actionBtns = [
    { icon: 'navigate-outline', label: 'Naviga',  color: '#34D399', onPress: openMaps,    enabled: true },
    { icon: 'search-outline',   label: 'Cerca',   color: accent,    onPress: openWeb,     enabled: true },
    { icon: 'call-outline',     label: 'Chiama',  color: '#60A5FA', onPress: openPhone,   enabled: hasPhone },
    { icon: 'globe-outline',    label: 'Sito',    color: '#F59E0B', onPress: openWebsite, enabled: hasWebsite },
  ];

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Animated.View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.92)', opacity: bgOpacity }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View style={[mo.sheet, { transform: [{ translateY: slideY }] }]}>
        <View style={mo.bar} />

        {/* Hero */}
        <Animated.View style={{ transform: [{ scale: headerScale }] }}>
          <LinearGradient
            colors={[accent + '28', accent + '0C', T.surface]}
            style={mo.hero}
            start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}
          >
            {/* Decorative orb */}
            <View style={[mo.heroOrb, { backgroundColor: accent + '20' }]} />

            <View style={mo.heroTopRow}>
              <View style={[mo.typeBadge, { backgroundColor: accent + '20', borderColor: accent + '45' }]}>
                <Text style={{ fontSize: 12 }}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
                <Text style={[mo.typeTxt, { color: accent }]}>{stop.type.toUpperCase()}</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={mo.closeBtn}>
                <Ionicons name="close" size={16} color={T.textSec} />
              </TouchableOpacity>
            </View>

            <View style={mo.heroBody}>
              <View style={mo.heroContent}>
                <Text style={mo.heroName}>{stop.name}</Text>
                <TouchableOpacity style={mo.addrRow} onPress={openMaps} activeOpacity={0.7}>
                  <Ionicons name="location-outline" size={12} color={accent} />
                  <Text style={mo.heroAddr} numberOfLines={2}>{stop.location?.address}</Text>
                  <View style={[mo.addrChip, { backgroundColor: accent + '18', borderColor: accent + '30' }]}>
                    <Ionicons name="open-outline" size={10} color={accent} />
                  </View>
                </TouchableOpacity>
                {s2.openNow != null && <View style={{ marginTop: 10 }}><OpenBadge openNow={s2.openNow} /></View>}
              </View>
              <Text style={mo.heroEmojiDecor}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Stats strip */}
        <View style={mo.statsRow}>
          <View style={mo.statItem}>
            <Ionicons name="time-outline" size={14} color={accent} />
            <Text style={[mo.statVal, { color: accent }]}>{durLabel}</Text>
            <Text style={mo.statLbl}>Durata</Text>
          </View>
          <View style={mo.statDiv} />
          <View style={mo.statItem}>
            <Ionicons name="wallet-outline" size={14} color={isFree ? T.green : accent} />
            <Text style={[mo.statVal, { color: isFree ? T.green : accent }]}>
              {isFree ? 'Gratis' : `€${stop.estimatedCost}`}
            </Text>
            <Text style={mo.statLbl}>A persona</Text>
          </View>
          {hasRating && (<>
            <View style={mo.statDiv} />
            <View style={mo.statItem}>
              <Text style={{ fontSize: 13 }}>⭐</Text>
              <Text style={[mo.statVal, { color: '#F59E0B' }]}>{s2.rating}</Text>
              <Text style={mo.statLbl}>{s2.userRatingsTotal ? `${s2.userRatingsTotal} rec.` : 'Rating'}</Text>
            </View>
          </>)}
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={mo.body} showsVerticalScrollIndicator={false} bounces>
          {/* Actions */}
          <View style={mo.actionsRow}>
            {actionBtns.map(({ icon, label, color, onPress, enabled }) => (
              <TouchableOpacity
                key={label}
                style={[mo.actionBtn, {
                  borderColor: enabled ? color + '50' : T.border,
                  backgroundColor: enabled ? color + '10' : T.card,
                  opacity: enabled ? 1 : 0.28,
                }]}
                onPress={enabled ? onPress : undefined}
                activeOpacity={0.72}
              >
                <View style={[mo.actionIconWrap, { backgroundColor: enabled ? color + '18' : T.cardHi }]}>
                  <Ionicons name={icon as any} size={17} color={enabled ? color : T.textMuted} />
                </View>
                <Text style={[mo.actionTxt, { color: enabled ? color : T.textMuted }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Contacts */}
          {(hasPhone || hasWebsite) && (
            <View style={[mo.sectionCard, { borderColor: T.border, marginBottom: 14 }]}>
              <View style={mo.sectionHeader}>
                <Ionicons name="call-outline" size={11} color={T.textSec} />
                <Text style={mo.sectionTitle}>CONTATTI</Text>
              </View>
              {hasPhone && (
                <TouchableOpacity style={mo.contactRow} onPress={openPhone} activeOpacity={0.7}>
                  <View style={[mo.contactIcon, { backgroundColor: '#60A5FA15', borderColor: '#60A5FA30' }]}>
                    <Ionicons name="call-outline" size={14} color="#60A5FA" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 10, color: T.textMuted, marginBottom: 1 }}>Telefono</Text>
                    <Text style={[mo.contactVal, { color: '#60A5FA' }]}>{s2.phoneNumber}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={13} color="#60A5FA50" />
                </TouchableOpacity>
              )}
              {hasWebsite && (
                <TouchableOpacity style={[mo.contactRow, hasPhone && mo.contactRowBorder]} onPress={openWebsite} activeOpacity={0.7}>
                  <View style={[mo.contactIcon, { backgroundColor: '#F59E0B15', borderColor: '#F59E0B30' }]}>
                    <Ionicons name="globe-outline" size={14} color="#F59E0B" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 10, color: T.textMuted, marginBottom: 1 }}>Sito web</Text>
                    <Text style={[mo.contactVal, { color: '#F59E0B' }]} numberOfLines={1}>
                      {s2.website?.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={13} color="#F59E0B50" />
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* AI Description */}
          <View style={[mo.aiCard, { borderColor: accent + '35' }]}>
            <LinearGradient colors={[accent + '0C', 'transparent']} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} pointerEvents="none" />
            <View style={mo.aiHeader}>
              <View style={[mo.aiOrb, { backgroundColor: accent + '22' }]}>
                <Text style={{ fontSize: 13 }}>✦</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[mo.aiTitle, { color: accent }]}>Descrizione</Text>
                <Text style={mo.aiSubtitle}>personalizzata per te</Text>
              </View>
              {userPrefs.length > 0 && (
                <Text style={{ fontSize: 14, letterSpacing: 3 }}>
                  {userPrefs.slice(0, 3).map(p => p.emoji).join('')}
                </Text>
              )}
            </View>
            {aiLoading && (
              <View style={mo.aiLoadWrap}>
                <DotLoader color={accent} />
                <Text style={mo.loadHint}>Personalizzando per i tuoi interessi…</Text>
              </View>
            )}
            {!aiLoading && !aiDesc && <Text style={mo.errTxt}>Descrizione non disponibile.</Text>}
            {!aiLoading && aiDesc && (
              <Animated.Text style={[mo.aiText, { opacity: textFade }]}>{aiDesc}</Animated.Text>
            )}
            {!aiLoading && (
              <TouchableOpacity
                style={[mo.regenBtn, { borderColor: accent + '35', marginTop: 14 }]}
                onPress={() => onRegenerateDesc(stop)}
                activeOpacity={0.65}
              >
                <Ionicons name="sparkles-outline" size={13} color={accent} />
                <Text style={[mo.regenTxt, { color: accent }]}>Rigenera descrizione</Text>
              </TouchableOpacity>
            )}
          </View>

          {!!stop.description && (
            <View style={[mo.sectionCard, { borderColor: T.border, marginBottom: 14 }]}>
              <View style={mo.sectionHeader}>
                <Ionicons name="information-circle-outline" size={11} color={T.textSec} />
                <Text style={mo.sectionTitle}>INFO AGGIUNTIVE</Text>
              </View>
              <Text style={mo.origDesc}>{stop.description}</Text>
            </View>
          )}
          <View style={{ height: 52 }} />
        </ScrollView>
      </Animated.View>
    </Modal>
  );
};
const mo = StyleSheet.create({
  sheet:           { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: T.surface, borderTopLeftRadius: 36, borderTopRightRadius: 36, maxHeight: height * 0.94, borderWidth: 1, borderColor: T.borderHi, overflow: 'hidden' },
  bar:             { width: 36, height: 4, backgroundColor: T.borderHi, borderRadius: 2, alignSelf: 'center', marginTop: 14, marginBottom: 2 },
  hero:            { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 22, position: 'relative', overflow: 'hidden' },
  heroOrb:         { position: 'absolute', width: 120, height: 120, borderRadius: 60, top: -30, right: -20 },
  heroTopRow:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  heroBody:        { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  heroEmojiDecor:  { fontSize: 72, opacity: 0.12, flexShrink: 0, marginBottom: -8 },
  heroContent:     { flex: 1 },
  typeBadge:       { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 5 },
  typeTxt:         { fontSize: 9, fontWeight: '900', letterSpacing: 1.5 },
  heroName:        { fontSize: 24, fontWeight: '900', color: T.textPrim, lineHeight: 30, marginBottom: 10, letterSpacing: -0.5 },
  addrRow:         { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  heroAddr:        { fontSize: 12, flex: 1, lineHeight: 17, color: T.textSec },
  addrChip:        { width: 22, height: 22, borderRadius: 7, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  closeBtn:        { width: 34, height: 34, borderRadius: 11, backgroundColor: T.card + 'CC', borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  statsRow:        { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderBottomWidth: 1, borderColor: T.border, backgroundColor: T.card },
  statItem:        { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, gap: 3, paddingHorizontal: 4 },
  statVal:         { fontSize: 16, fontWeight: '900' },
  statLbl:         { fontSize: 9, color: T.textSec, fontWeight: '600', letterSpacing: 0.3 },
  statDiv:         { width: 1, height: 32, backgroundColor: T.border },
  body:            { paddingHorizontal: 16, paddingTop: 18 },
  actionsRow:      { flexDirection: 'row', gap: 8, marginBottom: 16 },
  actionBtn:       { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7, paddingVertical: 14, borderRadius: 18, borderWidth: 1 },
  actionIconWrap:  { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  actionTxt:       { fontSize: 10, fontWeight: '800', letterSpacing: 0.2 },
  sectionCard:     { backgroundColor: T.card, borderRadius: 18, padding: 14, borderWidth: 1 },
  sectionHeader:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  sectionTitle:    { fontSize: 10, fontWeight: '800', color: T.textSec, letterSpacing: 1.4 },
  contactRow:      { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  contactRowBorder:{ borderTopWidth: 1, borderColor: T.border, marginTop: 6, paddingTop: 13 },
  contactIcon:     { width: 36, height: 36, borderRadius: 11, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  contactVal:      { flex: 1, fontSize: 13, fontWeight: '700' },
  aiCard:          { backgroundColor: T.card, borderRadius: 22, padding: 18, marginBottom: 14, borderWidth: 1, overflow: 'hidden' },
  aiHeader:        { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16 },
  aiOrb:           { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  aiTitle:         { fontSize: 14, fontWeight: '900', letterSpacing: -0.2 },
  aiSubtitle:      { fontSize: 10, color: T.textMuted, marginTop: 1 },
  aiLoadWrap:      { gap: 6, paddingVertical: 4 },
  loadHint:        { fontSize: 12, color: T.textMuted, fontStyle: 'italic' },
  errTxt:          { fontSize: 13, color: T.textSec, paddingVertical: 8 },
  aiText:          { fontSize: 15, color: T.textPrim, lineHeight: 28, letterSpacing: 0.1 },
  regenBtn:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 1, borderRadius: 13, paddingVertical: 10 },
  regenTxt:        { fontSize: 12, fontWeight: '800', letterSpacing: 0.2 },
  origDesc:        { fontSize: 13, color: T.textSec, lineHeight: 21 },
});

// ── TimePicker ─────────────────────────────────────────────────────────────────
const ALL_HOURS = Array.from({ length: 24 }, (_, i) => `${String(i).padStart(2, '0')}:00`);
const TimePicker: React.FC<{ value: string; onChange: (t: string) => void; accent: string }> = ({ value, onChange, accent }) => {
  const isHourPreset = ALL_HOURS.includes(value);
  const [customOn, setCustomOn] = useState(!isHourPreset);
  const [customInput, setCustomInput] = useState(!isHourPreset ? value : '');
  const [customError, setCustomError] = useState(false);
  const scrollRef = useRef<ScrollView>(null);

  useEffect(() => {
    if (!customOn) {
      const idx = ALL_HOURS.indexOf(value);
      if (idx >= 0) setTimeout(() => scrollRef.current?.scrollTo({ x: idx * 66, animated: true }), 100);
    }
  }, [customOn]);

  const handleCustomChange = (text: string) => {
    setCustomError(false);
    if (text.length === 2 && !text.includes(':') && customInput.length < 2) { setCustomInput(text + ':'); return; }
    setCustomInput(text);
    if (isValidTime(text)) onChange(text);
  };

  return (
    <View>
      {!customOn && (
        <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false}
          style={{ height: 46 }} contentContainerStyle={{ gap: 6, paddingRight: 8, alignItems: 'center' }}>
          {ALL_HOURS.map(t => {
            const sel = value === t;
            return (
              <TouchableOpacity key={t}
                style={[tp.chip, sel && { backgroundColor: accent + '20', borderColor: accent }]}
                onPress={() => onChange(t)} activeOpacity={0.7}>
                <Text style={[tp.chipTxt, sel && { color: accent }]}>{t}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
      {customOn && (
        <View style={[tp.customBox, customError && { borderColor: T.red }, isValidTime(customInput) && { borderColor: accent }]}>
          <Ionicons name="time-outline" size={16} color={customError ? T.red : isValidTime(customInput) ? accent : T.textSec} />
          <TextInput
            style={tp.customInput}
            placeholder="20:30" placeholderTextColor={T.textMuted}
            value={customInput} onChangeText={handleCustomChange}
            onBlur={() => { if (customInput && !isValidTime(customInput)) setCustomError(true); }}
            keyboardType="numbers-and-punctuation" maxLength={5} autoFocus
          />
          {isValidTime(customInput) && <Ionicons name="checkmark-circle" size={16} color={T.green} />}
          {customError && <Text style={{ fontSize: 11, color: T.red, fontWeight: '700' }}>usa HH:MM</Text>}
        </View>
      )}
      <TouchableOpacity style={tp.checkRow} onPress={() => { setCustomOn(v => !v); setCustomInput(''); }} activeOpacity={0.7}>
        <View style={[tp.checkbox, customOn && { backgroundColor: accent, borderColor: accent }]}>
          {customOn && <Ionicons name="checkmark" size={11} color="#000" />}
        </View>
        <Text style={[tp.checkLbl, customOn && { color: accent }]}>Orario personalizzato</Text>
      </TouchableOpacity>
    </View>
  );
};
const tp = StyleSheet.create({
  chip:        { width: 58, height: 38, borderRadius: 11, backgroundColor: T.card, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  chipTxt:     { fontSize: 13, fontWeight: '700', color: T.textSec },
  customBox:   { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: T.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1.5, borderColor: T.border, marginBottom: 6 },
  customInput: { flex: 1, fontSize: 20, fontWeight: '800', letterSpacing: 2, color: T.textPrim },
  checkRow:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  checkbox:    { width: 17, height: 17, borderRadius: 5, borderWidth: 1.5, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  checkLbl:    { fontSize: 12, color: T.textSec, fontWeight: '600' },
});

// ── Result Summary Card ────────────────────────────────────────────────────────
const ResultSummaryCard: React.FC<{
  itinerary: Itinerary; mode: Mode; cfg: typeof MODE_CONFIG[Mode];
  selectedGroup?: any; startTime: string; durationLabel: string;
}> = ({ itinerary, mode, cfg, selectedGroup, startTime, durationLabel }) => (
  <View style={rsc.outer}>
    <LinearGradient colors={[cfg.accent, cfg.accentB]} style={rsc.topLine} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
    {/* Glow background */}
    <LinearGradient colors={[cfg.accent + '10', 'transparent']} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} />
    <View style={rsc.content}>
      <View style={rsc.headerRow}>
        <View style={[rsc.modeBadge, { backgroundColor: cfg.accent + '18', borderColor: cfg.accent + '35' }]}>
          <Text style={{ fontSize: 14 }}>{cfg.icon}</Text>
          <Text style={[rsc.modeTxt, { color: cfg.accent }]}>
            {mode === 'solo' ? 'Serata Solo' : selectedGroup?.name ?? 'Gruppo'}
          </Text>
        </View>
        <View style={rsc.timeBadge}>
          <Ionicons name="time-outline" size={11} color={T.textSec} />
          <Text style={rsc.timeTxt}>dalle {startTime}</Text>
        </View>
      </View>
      <Text style={rsc.title} numberOfLines={2}>{itinerary.title}</Text>
      <View style={rsc.statsRow}>
        {[
          { icon: 'time-outline', val: durationLabel, lbl: 'Durata' },
          { icon: 'location-outline', val: String(itinerary.stops.length), lbl: 'Tappe' },
          { icon: 'wallet-outline', val: `~€${itinerary.estimatedBudget}`, lbl: 'Budget' },
        ].map(({ icon, val, lbl }) => (
          <View key={lbl} style={[rsc.statBox, { borderColor: cfg.accent + '30', backgroundColor: cfg.accent + '0A' }]}>
            <Ionicons name={icon as any} size={16} color={cfg.accent} />
            <Text style={rsc.statVal}>{val}</Text>
            <Text style={rsc.statLbl}>{lbl}</Text>
          </View>
        ))}
      </View>
    </View>
  </View>
);
const rsc = StyleSheet.create({
  outer:     { borderRadius: 24, marginBottom: 24, borderWidth: 1, borderColor: T.borderHi, overflow: 'hidden', backgroundColor: T.card },
  topLine:   { height: 3 },
  content:   { paddingHorizontal: 18, paddingBottom: 18, gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  modeBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1 },
  modeTxt:   { fontSize: 12, fontWeight: '800' },
  timeBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: T.cardHi, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, borderWidth: 1, borderColor: T.border },
  timeTxt:   { fontSize: 12, fontWeight: '600', color: T.textSec },
  title:     { fontSize: 21, fontWeight: '900', color: T.textPrim, letterSpacing: -0.5, lineHeight: 27 },
  statsRow:  { flexDirection: 'row', gap: 8 },
  statBox:   { flex: 1, alignItems: 'center', borderRadius: 16, paddingVertical: 14, paddingHorizontal: 4, borderWidth: 1, gap: 5 },
  statVal:   { fontSize: 17, fontWeight: '900', color: T.textPrim },
  statLbl:   { fontSize: 9, color: T.textSec, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
});

// ── Section label ──────────────────────────────────────────────────────────────
const SecLabel: React.FC<{ label: string; sub?: string }> = ({ label, sub }) => (
  <View style={{ marginBottom: 14 }}>
    <Text style={{ fontSize: 10.5, fontWeight: '800', color: T.textSec, letterSpacing: 1.4 }}>{label}</Text>
    {sub && <Text style={{ fontSize: 11, color: T.textMuted, marginTop: 3 }}>{sub}</Text>}
  </View>
);

// ── Main Screen ────────────────────────────────────────────────────────────────
export const ItineraryGeneratorScreen: React.FC<Props> = ({ navigation, route }) => {
  const initialMode: Mode = route?.params?.mode === 'group_online' ? 'group_online' : 'solo';
  const preGroupId: string | undefined = route?.params?.groupId;
  const presetEvent = route?.params?.event;

  const { user }     = useAuthStore();
  const { myGroups } = useGroupStore();
  const { settings } = useSettingsStore();
  const insets       = useSafeAreaInsets();

  const defaultRadius: number = useMemo(
    () => Math.max(1, (settings as any).itineraryRadiusKm ?? 5),
    [(settings as any).itineraryRadiusKm],
  );

  const groups = (Array.isArray(myGroups) && myGroups.length > 0) ? myGroups : mockGroups;

  const [step,         setStep]         = useState<'mode' | 'config' | 'result'>('mode');
  const [mode,         setMode]         = useState<Mode>(initialMode);
  const [budget,       setBudget]       = useState<BudgetId>('medium');
  const [startTime,    setStartTime]    = useState('19:00');
  const [stopCount,    setStopCount]    = useState(3);
  const [groupId,      setGroupId]      = useState<string | undefined>(preGroupId);
  const [loading,      setLoading]      = useState(false);
  const [itinerary,    setItinerary]    = useState<Itinerary | null>(null);
  const [notifSent,    setNotifSent]    = useState(false);
  const [isSaved,      setIsSaved]      = useState(false);
  const previousPlaceIds = useRef<string[]>([]);

  const [aiDescs,      setAiDescs]      = useState<Record<string, string | null>>({});
  const [aiLoadingIds, setAiLoadingIds] = useState<Set<string>>(new Set());
  const [selectedStop, setSelectedStop] = useState<ItineraryStop | null>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [alertState,   setAlertState]   = useState<{
    visible: boolean; title: string; message: string; accent?: string;
    actions?: { label: string; onPress: () => void; primary?: boolean }[];
  }>({ visible: false, title: '', message: '' });

  const showAlert = useCallback((title: string, message: string, options?: any) => {
    setAlertState({ visible: true, title, message, ...options });
  }, []);

  const fadeAnim = useRef(new Animated.Value(1)).current;
  const animIn   = () => { fadeAnim.setValue(0); Animated.timing(fadeAnim, { toValue: 1, duration: 350, useNativeDriver: true }).start(); };
  const cfg = MODE_CONFIG[mode];

  const selectedGroup = groups.find(g => g.id === groupId);
  const isAdminOrMod  = selectedGroup
    ? (selectedGroup as any).adminId === user?.id ||
      (selectedGroup as any).members?.some((m: any) => m.userId === user?.id && ['admin', 'moderator'].includes(m.role))
    : false;

  const getUserPrefs = useCallback((): PrefOption[] => {
    const rawInterests = mode === 'solo'
      ? (user?.interests ?? [])
      : (() => {
          const g = selectedGroup as any;
          return g?.collectiveInterests?.length > 0 ? g.collectiveInterests : (user?.interests ?? []);
        })();
    return resolveInterests(rawInterests);
  }, [mode, user, selectedGroup]);

  const getActivityTags = useCallback((): string[] => {
    const prefs = getUserPrefs();
    const tags = [...new Set(prefs.map(p => p.activityTag).filter(Boolean))] as string[];
    if (tags.length > 0) return tags.slice(0, 6);
    const rawInterests = mode === 'solo'
      ? (user?.interests ?? [])
      : (() => { const g = selectedGroup as any; return g?.collectiveInterests?.length > 0 ? g.collectiveInterests : (user?.interests ?? []); })();
    const rawTags = rawInterests.map((i: any) => {
      const id = normalizeInterestId(i);
      const direct: Record<string, string> = { food: 'food', cucina: 'food', aperitivo: 'food', pizza: 'food', sushi: 'food', cocktails: 'nightlife', cinema: 'culture', arte: 'art', teatro: 'culture', musei: 'culture', letteratura: 'culture', sport: 'sport', fitness: 'sport', calcio: 'sport', tennis: 'sport', basket: 'sport', palestra: 'sport', gaming: 'social', board_games: 'social', escape_room: 'social', musica: 'music', concerti: 'music', jazz: 'music', karaoke: 'social', viaggi: 'adventure', natura: 'nature', trekking: 'nature', montagna: 'nature', parchi: 'nature', yoga: 'wellness', benessere: 'wellness', meditazione: 'wellness', spa: 'wellness', nightlife: 'nightlife', club: 'nightlife', dancing: 'social', fotografia: 'art', design: 'art', arte_contemp: 'art', tech: 'culture', gaming_vr: 'adventure', hackathon: 'social' };
      return direct[id] ?? null;
    }).filter(Boolean) as string[];
    const uniqueRawTags = [...new Set(rawTags)];
    return uniqueRawTags.length > 0 ? uniqueRawTags.slice(0, 6) : ['food', 'social'];
  }, [getUserPrefs, mode, user, selectedGroup]);

  const resolveUserLocation = async (): Promise<{ latitude: number; longitude: number } | undefined> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
      }
    } catch {}
    if ((user as any)?.location?.latitude && (user as any)?.location?.longitude)
      return { latitude: (user as any).location.latitude, longitude: (user as any).location.longitude };
    return undefined;
  };

  const generateDescForStop = useCallback(async (stop: ItineraryStop, allStopsCtx?: ItineraryStop[]) => {
    const prefs    = getUserPrefs();
    const allStops = allStopsCtx ?? itinerary?.stops ?? [stop];
    const extraCtx = { budget, groupSize: mode === 'group_online' ? ((selectedGroup as any)?.memberIds?.length ?? 2) : 1, startTime };
    setAiLoadingIds(prev => new Set([...prev, stop.id]));
    setAiDescs(prev => ({ ...prev, [stop.id]: null }));
    try {
      const desc = await fetchStopAIDescription(stop, allStops, prefs, extraCtx);
      setAiDescs(prev => ({ ...prev, [stop.id]: desc }));
    } catch {
      const fallback = ((stop as any).description?.trim() || null) ?? buildLocalDescription(stop, prefs);
      setAiDescs(prev => ({ ...prev, [stop.id]: fallback }));
    } finally {
      setAiLoadingIds(prev => { const s = new Set(prev); s.delete(stop.id); return s; });
    }
  }, [getUserPrefs, itinerary, budget, mode, selectedGroup, startTime]);

  const generateAllDescs = useCallback((stops: ItineraryStop[]) => {
    setAiDescs({});
    setAiLoadingIds(new Set(stops.map(s => s.id)));
    stops.forEach(stop => generateDescForStop(stop, stops));
  }, [generateDescForStop]);

  const openStop  = useCallback((stop: ItineraryStop) => { setSelectedStop(stop); setModalVisible(true); }, []);
  const closeStop = useCallback(() => { setModalVisible(false); setTimeout(() => setSelectedStop(null), 300); }, []);

  const buildPrefsAndGenerate = async (opts?: { isRegenerate?: boolean }) => {
    if (mode === 'group_online' && !groupId)      { showAlert('Gruppo mancante', 'Seleziona un gruppo prima di generare.', { accent: cfg.accent }); return; }
    if (mode === 'group_online' && !isAdminOrMod) { showAlert('Permesso negato', "Solo admin o moderatori possono generare l'itinerario.", { accent: T.red }); return; }
    if (!isValidTime(startTime))                  { showAlert('Orario non valido', 'Usa il formato HH:MM (es. 20:30).', { accent: '#F59E0B' }); return; }

    setLoading(true);
    if (!opts?.isRegenerate) setNotifSent(false);
    try {
      const acts       = getActivityTags();
      const size       = mode === 'solo' ? 1 : ((selectedGroup as any)?.memberIds?.length ?? (selectedGroup as any)?.members?.length ?? 4);
      const userCoords = presetEvent?.location
        ? { latitude: presetEvent.location.latitude, longitude: presetEvent.location.longitude }
        : await resolveUserLocation();

      let groupPreferenceWeights: GroupPreferenceWeight[] | undefined;
      let soloUserPreferences: any[] | undefined;
      let memberPrefs: MemberPreference[] | undefined;

      if (mode === 'group_online' && selectedGroup) {
        groupPreferenceWeights = buildGroupPreferenceWeights((selectedGroup as any).collectiveInterests ?? [], size);
      } else if (mode === 'solo' && user) {
        soloUserPreferences = getUserPrefs().filter(p => p.activityTag).map(p => ({ id: p.id, name: p.name, emoji: p.emoji, activityTag: p.activityTag! }));
      }

      const prefs: ItineraryPreferences = {
        date: new Date(), startTime, budget,
        activityTypes: acts, groupSize: size,
        location: presetEvent?.location,
        // @ts-ignore
        stopCount,
      };

      const u = user as any;
      const userProfilePayload = mode === 'solo' && user ? {
        interestIds:  (user.interests ?? []).map((i: any) => typeof i === 'object' ? i.id ?? i : i).filter(Boolean),
        lifestyle:    Array.isArray(u.lifestyle)   ? u.lifestyle   : [],
        outingTypes:  Array.isArray(u.outingTypes) ? u.outingTypes : [],
        personality:  Array.isArray(u.personality) ? u.personality : (u.personality ? [u.personality] : []),
        socialEnergy: u.socialEnergy ?? undefined,
        weekendVibe:  u.weekendVibe  ?? undefined,
      } : undefined;

      const res = await ItineraryService.generateItinerary(
        prefs, user?.id ?? 'guest', defaultRadius, userCoords,
        previousPlaceIds.current, groupPreferenceWeights, soloUserPreferences, memberPrefs, userProfilePayload,
      );

      const newIds = res.stops.map((s: any) => s.googlePlaceId).filter(Boolean) as string[];
      previousPlaceIds.current = [...new Set([...previousPlaceIds.current, ...newIds])].slice(-50);

      if (mode === 'group_online' && selectedGroup) {
        res.title = 'Serata con ' + selectedGroup.name;
        res.description = `Itinerario per ${(selectedGroup as any).emoji ?? ''} ${selectedGroup.name}. ${res.description}`;
      } else if (presetEvent) {
        res.title = 'Serata: ' + presetEvent.title;
        res.description = `Basato su "${presetEvent.title}". ${res.description}`;
      }

      setItinerary(res); setIsSaved(false); setStep('result'); animIn();
      setLoading(false);
      generateAllDescs(res.stops);
      if (mode === 'group_online' && selectedGroup) setTimeout(() => setNotifSent(true), 800);
    } catch (e: any) {
      const msg = e?.message?.includes('not-found')
        ? 'Nessun luogo trovato nelle vicinanze. Prova ad aumentare il raggio nelle Impostazioni.'
        : e?.message?.includes('unauthenticated')
        ? 'Sessione scaduta. Effettua di nuovo il login.'
        : e?.code
        ? `Errore Firebase: ${e.code}`
        : `Errore: ${e?.message ?? 'Riprova tra qualche secondo.'}`;
      showAlert('Generazione fallita', msg, { accent: T.red });
    } finally { setLoading(false); }
  };

  const generate                 = () => buildPrefsAndGenerate();
  const regenerateWithSameConfig = () => buildPrefsAndGenerate({ isRegenerate: true });
  const reset = () => { setStep('mode'); setItinerary(null); setNotifSent(false); setAiDescs({}); setAiLoadingIds(new Set()); animIn(); };

  const mins          = itinerary?.totalDuration ?? 0;
  const hrsDecimal    = Math.round((mins / 60) * 10) / 10;
  const durationLabel = hrsDecimal < 1 ? `${mins}min` : `~${hrsDecimal}h`;
  const goToConfig    = (m: Mode) => { setMode(m); if (m === 'solo') setGroupId(undefined); setStep('config'); animIn(); };
  const userPrefs     = getUserPrefs();

  // ══════════════════ STEP: MODE ════════════════════════════════════════════════
  if (step === 'mode') return (
    <SafeAreaView style={gs.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={gs.hdr}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={gs.backBtn}>
          <Ionicons name="arrow-back" size={20} color={T.textPrim} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={gs.hdrTitle}>Genera Itinerario</Text>
          <Text style={gs.hdrSub}>Scegli il tuo stile di serata</Text>
        </View>
      </View>

      {presetEvent && (
        <View style={gs.presetBanner}>
          <Ionicons name="calendar-outline" size={12} color={T.solo.a} />
          <Text style={gs.presetTxt}>Evento: <Text style={{ color: T.solo.a, fontWeight: '700' }}>{presetEvent.title}</Text></Text>
        </View>
      )}

      <View style={gs.modeContent}>
        <Text style={gs.modeQ}>Come vuoi uscire?</Text>
        <Text style={gs.modeQSub}>Ogni scelta si adatta ai tuoi interessi in modo unico</Text>
        {(Object.entries(MODE_CONFIG) as [Mode, typeof MODE_CONFIG[Mode]][]).map(([key, c]) => (
          <TouchableOpacity key={key} onPress={() => goToConfig(key)} activeOpacity={0.84} style={{ marginBottom: 12 }}>
            <LinearGradient colors={c.gradient} style={gs.modeCard} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
              <LinearGradient colors={[c.accent, c.accentB]} style={gs.modeTopLine} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
              <View style={[gs.modeOrb1, { backgroundColor: c.orb1 }]} />
              <View style={[gs.modeOrb2, { backgroundColor: c.orb2 }]} />
              <View style={gs.modeBody}>
                <View style={[gs.modeIconWrap, { backgroundColor: c.accent + '16', borderColor: c.accent + '28' }]}>
                  <Text style={{ fontSize: 32 }}>{c.icon}</Text>
                </View>
                <View style={[gs.modeTag, { backgroundColor: c.accent + '15', borderColor: c.accent + '25' }]}>
                  <View style={[gs.modeTagDot, { backgroundColor: c.accent }]} />
                  <Text style={[gs.modeTagTxt, { color: c.accent }]}>{c.tag}</Text>
                </View>
                <Text style={gs.modeName}>{c.label}</Text>
                <Text style={gs.modeDesc}>{c.desc}</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );

  // ══════════════════ STEP: CONFIG ══════════════════════════════════════════════
  if (step === 'config') return (
    <SafeAreaView style={gs.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      {/* Header */}
      <View style={gs.hdr}>
        <TouchableOpacity onPress={() => setStep('mode')} style={gs.backBtn}>
          <Ionicons name="arrow-back" size={20} color={T.textPrim} />
        </TouchableOpacity>
        <View style={[gs.cfgIconBox, { backgroundColor: cfg.accent + '18' }]}>
          <Text style={{ fontSize: 18 }}>{cfg.icon}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={gs.hdrTitle}>{cfg.label}</Text>
          <Text style={gs.hdrSub}>Configura la tua serata</Text>
        </View>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Animated.ScrollView style={{ opacity: fadeAnim }} contentContainerStyle={gs.scroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">

          {/* Profilo utente solo */}
          {mode === 'solo' && user && (
            <View style={[gs.profileCard, { borderColor: cfg.accent + '28' }]}>
              <LinearGradient colors={[cfg.accent + '12', 'transparent']} style={gs.profileGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <View style={[gs.profileAvatarBox, { borderColor: cfg.accent + '40' }]}>
                  <Text style={{ fontSize: 22 }}>👤</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={gs.profileName}>Ciao, {user.displayName?.split(' ')[0]}</Text>
                  <Text style={{ fontSize: 16, letterSpacing: 3, marginTop: 2 }}>{userPrefs.slice(0, 5).map(p => p.emoji).join(' ')}</Text>
                </View>
                <TouchableOpacity onPress={() => navigation.navigate('EditProfile')} style={gs.profileEditBtn}>
                  <Ionicons name="create-outline" size={14} color={cfg.accent} />
                </TouchableOpacity>
              </LinearGradient>
            </View>
          )}

          {/* Selezione gruppo */}
          {mode === 'group_online' && (
            <View style={gs.section}>
              <SecLabel label="SELEZIONE GRUPPO" />
              {groups.map(g => {
                const isAdm = (g as any).adminId === user?.id ||
                  (g as any).members?.some((m: any) => m.userId === user?.id && ['admin', 'moderator'].includes(m.role));
                const canSelect = isAdm;
                const sel = groupId === g.id;
                return (
                  <TouchableOpacity key={g.id}
                    style={[gs.groupCard, sel && { borderColor: cfg.accent, backgroundColor: cfg.accent + '08' }, !canSelect && { opacity: 0.35 }]}
                    onPress={() => canSelect && setGroupId(g.id)} activeOpacity={canSelect ? 0.75 : 1}>
                    <View style={[gs.groupEmoji, sel && { backgroundColor: cfg.accent + '18' }]}>
                      <Text style={{ fontSize: 20 }}>{(g as any).emoji ?? '👥'}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={gs.groupName}>{g.name}</Text>
                      <Text style={gs.groupMeta}>{(g as any).memberIds?.length ?? 0} membri</Text>
                    </View>
                    {sel
                      ? <View style={[gs.selCheck, { backgroundColor: cfg.accent }]}><Ionicons name="checkmark" size={13} color="#000" /></View>
                      : !canSelect && <Ionicons name="lock-closed-outline" size={13} color={T.textMuted} />}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Card configurazione */}
          <View style={gs.configCard}>

            {/* Budget */}
            <View style={gs.configBlock}>
              <View style={gs.configBlockHeader}>
                <View style={[gs.configIcon, { backgroundColor: '#16130A' }]}>
                  <Text style={{ fontSize: 16 }}>💰</Text>
                </View>
                <View>
                  <Text style={gs.configLabel}>Budget</Text>
                  <Text style={gs.configSub}>Spesa stimata a persona</Text>
                </View>
              </View>
              <View style={gs.budgetRow}>
                {BUDGET_OPTIONS.map(b => {
                  const sel = budget === b.id;
                  return (
                    <TouchableOpacity key={b.id}
                      style={[gs.budgetBtn, sel && { backgroundColor: b.accent + '18', borderColor: b.accent }]}
                      onPress={() => setBudget(b.id)} activeOpacity={0.75}>
                      <Text style={{ fontSize: 16, marginBottom: 4 }}>{b.emoji}</Text>
                      <Text style={[gs.budgetBtnLabel, sel && { color: b.accent }]}>{b.label}</Text>
                      <Text style={[gs.budgetBtnSub, sel && { color: b.accent + 'BB' }]}>{b.sub}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={gs.configDivider} />

            {/* Tappe */}
            <View style={gs.configBlock}>
              <View style={gs.configBlockHeader}>
                <View style={[gs.configIcon, { backgroundColor: '#0A0F14' }]}>
                  <Text style={{ fontSize: 16 }}>📍</Text>
                </View>
                <View>
                  <Text style={gs.configLabel}>Numero tappe</Text>
                  <Text style={gs.configSub}>Fermate nell'itinerario</Text>
                </View>
              </View>
              <View style={gs.stopRow}>
                {STOP_COUNT_OPTIONS.map(n => {
                  const sel = stopCount === n;
                  return (
                    <TouchableOpacity key={n}
                      style={[gs.stopBtn, sel && { borderColor: cfg.accent, backgroundColor: cfg.accent + '18' }]}
                      onPress={() => setStopCount(n)} activeOpacity={0.75}>
                      {sel && <View style={[gs.stopDot, { backgroundColor: cfg.accent }]} />}
                      <Text style={[gs.stopNum, sel && { color: cfg.accent }]}>{n}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={gs.configDivider} />

            {/* Orario */}
            <View style={[gs.configBlock, { paddingTop: 8 }]}>
              <View style={gs.configBlockHeader}>
                <View style={[gs.configIcon, { backgroundColor: '#0A1214' }]}>
                  <Text style={{ fontSize: 16 }}>🕐</Text>
                </View>
                <View>
                  <Text style={gs.configLabel}>Orario di inizio</Text>
                  <Text style={gs.configSub}>Da quando parte la serata</Text>
                </View>
              </View>
              <TimePicker value={startTime} onChange={setStartTime} accent={cfg.accent} />
            </View>
          </View>

          {/* Interessi */}
          {userPrefs.length > 0 ? (
            <View style={gs.section}>
              <SecLabel label="I TUOI INTERESSI" sub="Saranno usati per personalizzare l'itinerario" />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {userPrefs.slice(0, 10).map(p => (
                  <View key={p.id} style={[gs.interestTag, { borderColor: cfg.accent + '38', backgroundColor: cfg.accent + '0C' }]}>
                    <Text style={{ fontSize: 13 }}>{p.emoji}</Text>
                    <Text style={[gs.interestTagTxt, { color: cfg.accent }]}>{p.name}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <TouchableOpacity style={gs.noPrefsWarn} onPress={() => navigation.navigate('EditProfile')}>
              <Ionicons name="warning-outline" size={14} color="#F59E0B" />
              <Text style={{ fontSize: 12, color: '#F59E0B', flex: 1 }}>
                Nessun interesse nel profilo — l'itinerario sarà generico. Tocca per aggiungerne.
              </Text>
            </TouchableOpacity>
          )}

          {/* Raggio */}
          <View style={gs.radiusRow}>
            <View style={gs.radiusIcon}>
              <Ionicons name="radio-outline" size={14} color={T.textSec} />
            </View>
            <Text style={gs.radiusTxt}>
              Raggio: <Text style={{ color: T.textPrim, fontWeight: '700' }}>{defaultRadius} km</Text>
            </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Settings')} style={gs.radiusSettingsBtn}>
              <Ionicons name="settings-outline" size={13} color={T.textMuted} />
              <Text style={{ fontSize: 11, color: T.textMuted }}>Modifica</Text>
            </TouchableOpacity>
          </View>

          {/* Banner notifica gruppo */}
          {mode === 'group_online' && groupId && isAdminOrMod && (
            <View style={[gs.infoBanner, { borderColor: T.green + '38', backgroundColor: 'rgba(74,222,128,0.06)' }]}>
              <Ionicons name="notifications-outline" size={13} color={T.green} />
              <Text style={[gs.infoBannerTxt, { color: T.green }]}>
                Una notifica verrà inviata a tutti i membri dopo Il Salvataggio Dell'Itinerario.
              </Text>
            </View>
          )}

          {/* Banner evento */}
          {presetEvent && (
            <View style={[gs.infoBanner, { borderColor: cfg.accent + '38', backgroundColor: cfg.accent + '08' }]}>
              <Ionicons name="calendar-outline" size={13} color={cfg.accent} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 9, color: cfg.accent, fontWeight: '800', letterSpacing: 1.2, marginBottom: 2 }}>EVENTO INCLUSO</Text>
                <Text style={{ fontSize: 14, color: T.textPrim, fontWeight: '700' }}>{presetEvent.title}</Text>
              </View>
            </View>
          )}

          {/* CTA */}
          <TouchableOpacity style={gs.cta} onPress={generate} disabled={loading} activeOpacity={0.85}>
            <LinearGradient colors={[cfg.accent, cfg.accentB]} style={gs.ctaInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              {loading
                ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <ActivityIndicator color="#000" size="small" />
                    <Text style={gs.ctaTxt}>Generando…</Text>
                  </View>
                : <>
                    <Text style={{ fontSize: 15 }}>✦</Text>
                    <Text style={gs.ctaTxt}>Genera {stopCount} Tappe</Text>
                  </>
              }
            </LinearGradient>
          </TouchableOpacity>
          <View style={{ height: 40 }} />
        </Animated.ScrollView>
      </KeyboardAvoidingView>
      <AlertModal visible={alertState.visible} title={alertState.title} message={alertState.message}
        accent={alertState.accent ?? cfg.accent} actions={alertState.actions}
        onClose={() => setAlertState(s => ({ ...s, visible: false }))} />
    </SafeAreaView>
  );

  // ══════════════════ STEP: RESULT ══════════════════════════════════════════════
  return (
    <SafeAreaView style={gs.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />

      <View style={gs.hdr}>
        <TouchableOpacity onPress={() => setStep('config')} style={gs.backBtn}>
          <Ionicons name="arrow-back" size={20} color={T.textPrim} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={gs.hdrTitle}>Il tuo itinerario</Text>
          <Text style={gs.hdrSub}>{itinerary?.stops.length ?? 0} tappe · {durationLabel}</Text>
        </View>
        <TouchableOpacity
          style={[gs.iconBtn, { borderColor: cfg.accent + '45' }]}
          onPress={loading ? undefined : regenerateWithSameConfig} activeOpacity={0.75}>
          {loading
            ? <ActivityIndicator size="small" color={cfg.accent} />
            : <Ionicons name="shuffle-outline" size={15} color={cfg.accent} />}
          <Text style={[gs.iconBtnTxt, { color: cfg.accent }]}>{loading ? '…' : 'Rigenera'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[gs.iconBtn, { borderColor: T.border, marginLeft: 6 }]} onPress={reset} activeOpacity={0.75}>
          <Ionicons name="options-outline" size={15} color={T.textSec} />
        </TouchableOpacity>
      </View>

      <Animated.ScrollView style={{ opacity: fadeAnim }} contentContainerStyle={[gs.scroll, { paddingBottom: insets.bottom + 24 }]} showsVerticalScrollIndicator={false}>
        {itinerary && (<>
          {mode === 'group_online' && notifSent && (
            <View style={gs.notifSent}>
              <Ionicons name="checkmark-circle" size={15} color={T.green} />
              <View style={{ flex: 1 }}>
                <Text style={[gs.notifSentTitle, { color: T.green }]}>Clicca Salva Itinerario Per Inviare La Notifica</Text>
                <Text style={gs.notifSentSub}>{selectedGroup?.name} è stato avvisato.</Text>
              </View>
            </View>
          )}

          <ResultSummaryCard
            itinerary={itinerary} mode={mode} cfg={cfg}
            selectedGroup={selectedGroup} startTime={startTime} durationLabel={durationLabel}
          />

          <View style={gs.section}>
            <SecLabel label="IL PERCORSO" />
            {itinerary.stops.map((stop, i) => (
              <StopCard key={stop.id} stop={stop} idx={i}
                isLast={i === itinerary.stops.length - 1}
                accent={cfg.accent} accentB={cfg.accentB}
                aiDesc={aiDescs[stop.id] ?? null}
                aiLoading={aiLoadingIds.has(stop.id)}
                onPress={() => openStop(stop)}
              />
            ))}
          </View>

          <View style={[gs.publishCard, { borderColor: cfg.accent + '28' }]}>
            <LinearGradient colors={[cfg.accent + '0A', 'transparent']} style={StyleSheet.absoluteFill} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Ionicons name="megaphone-outline" size={13} color={cfg.accent} />
              <Text style={[gs.publishTitle, { color: cfg.accent }]}>Pubblica una tappa</Text>
            </View>
            <Text style={gs.publishSub}>
              {mode === 'group_online'
                ? 'Gli utenti vicini potranno vedere dove siete e unirsi'
                : 'Condividi dove sei — altri utenti vicini potranno unirti'}
            </Text>
            <View style={{ height: 12 }} />
            {itinerary.stops.map(stop => (
              <TouchableOpacity key={stop.id}
                style={[gs.publishRow, { borderColor: cfg.accent + '20' }]}
                onPress={() => navigation.navigate('Events', {
                  publishStop: {
                    name:           stop.name,
                    type:           stop.type,
                    itineraryTitle: itinerary.title,
                    latitude:       stop.location?.latitude ?? 0,
                    longitude:      stop.location?.longitude ?? 0,
                    // Costruisci indirizzo: usa quello disponibile o nome + città
                    address:        stop.location?.address
                      ?? [stop.name, stop.location?.city].filter(Boolean).join(', ')
                      ?? stop.name,
                    // Dati gruppo solo se mode === group_online
                    ...(mode === 'group_online' && selectedGroup ? {
                      groupId:    selectedGroup.id,
                      groupName:  selectedGroup.name,
                      groupEmoji: (selectedGroup as any).emoji ?? '👥',
                      memberIds:  (selectedGroup as any).memberIds ?? [],
                    } : {}),
                  }
                })}
                activeOpacity={0.75}
              >
                <View style={[gs.publishStopEmoji, { backgroundColor: cfg.accent + '15' }]}>
                  <Text style={{ fontSize: 18 }}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={gs.publishStopName}>{stop.name}</Text>
                  <Text style={gs.publishStopMeta}>{stop.estimatedDuration}min · {stop.location?.address}</Text>
                </View>
                <View style={[gs.publishStopArrow, { backgroundColor: cfg.accent + '14' }]}>
                  <Ionicons name="megaphone-outline" size={13} color={cfg.accent} />
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Salva — nascosto dopo il primo salvataggio */}
          {!isSaved && <TouchableOpacity style={gs.cta} activeOpacity={0.85}
            onPress={async () => {
              if (!itinerary || !user?.id) return;
              const stopsPayload = itinerary.stops.map(s => {
                const raw = {
                  id:               s.id,
                  name:             s.name,
                  type:             s.type,
                  address:          s.location?.address,
                  estimatedDuration:s.estimatedDuration,
                  estimatedCost:    s.estimatedCost,
                  description:      s.description,
                  latitude:         s.location?.latitude,
                  longitude:        s.location?.longitude,
                  googleMapsUrl:    (s as any).googleMapsUrl,
                  phoneNumber:      (s as any).phoneNumber,
                  website:          (s as any).website,
                  rating:           (s as any).rating,
                  userRatingsTotal: (s as any).userRatingsTotal,
                  openNow:          (s as any).openNow,
                };
                // Firestore rifiuta i campi undefined — li rimuoviamo
                return Object.fromEntries(
                  Object.entries(raw).filter(([, v]) => v !== undefined)
                );
              });
              try {
                if (mode === 'group_online' && selectedGroup) {
                  await saveGroupItinerary(selectedGroup.id, { title: itinerary.title, city: (user as any).location?.city ?? '', stops: stopsPayload, savedBy: user.id, savedByName: user.displayName ?? 'Admin' });
                  // Notifica push a tutti i membri (escluso chi ha salvato)
                  const memberIds: string[] = (selectedGroup as any).memberIds ?? (selectedGroup as any).members?.map((m: any) => m.userId) ?? [];
                  const othersIds = memberIds.filter((id: string) => id !== user.id);
                  await Promise.allSettled(
                    othersIds.map((memberId: string) =>
                      NotificationFactoryExtended.groupItineraryCreated(
                        memberId, user.id, user.displayName ?? 'Admin',
                        selectedGroup.id, selectedGroup.name,
                        itinerary.title, user.avatarUrl,
                      )
                    )
                  );
                  setIsSaved(true);
                  showAlert('Itinerario salvato nel gruppo! 🗺️', 'Tutti i membri hanno ricevuto una notifica.', { accent: cfg.accent });
                } else {
                  await saveItinerary(user.id, { title: itinerary.title, city: (user as any).location?.city ?? '', stops: stopsPayload });
                  setIsSaved(true);
                  showAlert('Itinerario salvato! 🔖', 'Puoi ritrovarlo nel tuo profilo in qualsiasi momento.', { accent: cfg.accent });
                }
              } catch {
                showAlert('Errore', 'Non è stato possibile salvare. Riprova.', { accent: '#F87171' });
              }
            }}
          >
            <LinearGradient colors={[cfg.accent, cfg.accentB]} style={gs.ctaInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Ionicons name="bookmark-outline" size={16} color="#000" />
              <Text style={gs.ctaTxt}>{mode === 'group_online' ? 'Salva per il gruppo' : 'Salva Itinerario'}</Text>
            </LinearGradient>
          </TouchableOpacity>}

          {isSaved && (
            <View style={[gs.cta, { opacity: 0.5 }]}>
              <LinearGradient colors={['#34D399', '#059669']} style={gs.ctaInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                <Ionicons name="bookmark" size={16} color="#000" />
                <Text style={gs.ctaTxt}>Itinerario salvato ✓</Text>
              </LinearGradient>
            </View>
          )}

        </>)}
        <View style={{ height: 40 }} />
      </Animated.ScrollView>

      <StopDetailModal
        stop={selectedStop} visible={modalVisible} onClose={closeStop}
        accent={cfg.accent} accentB={cfg.accentB} gradient={cfg.gradient}
        aiDesc={selectedStop ? (aiDescs[selectedStop.id] ?? null) : null}
        aiLoading={selectedStop ? aiLoadingIds.has(selectedStop.id) : false}
        userPrefs={userPrefs} onRegenerateDesc={generateDescForStop}
      />
      <AlertModal visible={alertState.visible} title={alertState.title} message={alertState.message}
        accent={alertState.accent ?? cfg.accent} actions={alertState.actions}
        onClose={() => setAlertState(s => ({ ...s, visible: false }))} />
    </SafeAreaView>
  );
};

// ── Global Styles ──────────────────────────────────────────────────────────────
const gs = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: T.bg },
  scroll:  { paddingHorizontal: 18, paddingTop: 16 },

  // Header
  hdr:         { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 16 },
  backBtn:     { width: 38, height: 38, borderRadius: 13, backgroundColor: T.card, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  hdrTitle:    { fontSize: 17, fontWeight: '800', color: T.textPrim },
  hdrSub:      { fontSize: 12, color: T.textSec, marginTop: 1 },
  cfgIconBox:  { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  iconBtn:     { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 7 },
  iconBtnTxt:  { fontSize: 12, fontWeight: '700' },
  presetBanner:{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: T.card, paddingHorizontal: 18, paddingVertical: 9, borderBottomWidth: 1, borderColor: T.border },
  presetTxt:   { fontSize: 12, color: T.textSec },

  // Mode cards
  modeContent:  { flex: 1, paddingHorizontal: 18, paddingTop: 8, justifyContent: 'center', paddingBottom: 24 },
  modeQ:        { fontSize: 28, fontWeight: '900', color: T.textPrim, marginBottom: 6, letterSpacing: -0.7, textAlign: 'center' },
  modeQSub:     { fontSize: 13, color: T.textSec, lineHeight: 19, marginBottom: 32, textAlign: 'center' },
  modeCard:     { borderRadius: 22, overflow: 'hidden', borderWidth: 1, borderColor: T.border },
  modeTopLine:  { height: 3 },
  modeOrb1:     { position: 'absolute', width: 160, height: 160, borderRadius: 80, top: -50, right: -30 },
  modeOrb2:     { position: 'absolute', width: 90, height: 90, borderRadius: 45, bottom: -20, left: 20 },
  modeBody:     { alignItems: 'center', paddingVertical: 32, paddingHorizontal: 20, gap: 12 },
  modeIconWrap: { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, marginBottom: 4 },
  modeTag:      { flexDirection: 'row', alignItems: 'center', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, gap: 5 },
  modeTagDot:   { width: 5, height: 5, borderRadius: 3 },
  modeTagTxt:   { fontSize: 9, fontWeight: '900', letterSpacing: 1.2 },
  modeName:     { fontSize: 22, fontWeight: '900', color: T.textPrim, letterSpacing: -0.4, textAlign: 'center' },
  modeDesc:     { fontSize: 13, color: T.textSec, lineHeight: 18, textAlign: 'center' },

  // Config
  section:        { marginBottom: 26 },
  profileCard:    { borderRadius: 20, marginBottom: 22, borderWidth: 1, overflow: 'hidden' },
  profileGrad:    { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 14 },
  profileAvatarBox:{ width: 50, height: 50, borderRadius: 16, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  profileName:    { fontSize: 15, fontWeight: '800', color: T.textPrim, marginBottom: 3 },
  profileEditBtn: { width: 30, height: 30, borderRadius: 10, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border },

  groupCard:  { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: T.card, borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: T.border },
  groupEmoji: { width: 44, height: 44, borderRadius: 13, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' },
  groupName:  { fontSize: 14, fontWeight: '700', color: T.textPrim, marginBottom: 2 },
  groupMeta:  { fontSize: 11, color: T.textSec },
  selCheck:   { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },

  configCard:        { backgroundColor: T.card, borderRadius: 22, borderWidth: 1, borderColor: T.border, marginBottom: 22, overflow: 'hidden' },
  configBlock:       { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16 },
  configBlockHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 },
  configIcon:        { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  configLabel:       { fontSize: 14, fontWeight: '700', color: T.textPrim, marginBottom: 2 },
  configSub:         { fontSize: 11, color: T.textMuted },
  configDivider:     { height: 1, backgroundColor: T.border },

  budgetRow:      { flexDirection: 'row', gap: 8 },
  budgetBtn:      { flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: T.border, backgroundColor: T.cardHi },
  budgetBtnLabel: { fontSize: 12, fontWeight: '800', color: T.textSec, marginBottom: 2 },
  budgetBtnSub:   { fontSize: 10, color: T.textMuted },

  stopRow: { flexDirection: 'row', gap: 8 },
  stopBtn: { flex: 1, height: 46, borderRadius: 13, backgroundColor: T.cardHi, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  stopDot: { position: 'absolute', top: 7, right: 7, width: 5, height: 5, borderRadius: 3 },
  stopNum: { fontSize: 16, fontWeight: '900', color: T.textSec },

  interestTag:    { flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
  interestTagTxt: { fontSize: 12, fontWeight: '700' },
  noPrefsWarn:    { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 14, padding: 13, borderWidth: 1, borderColor: '#F59E0B40', backgroundColor: 'rgba(245,158,11,0.06)', marginBottom: 22 },

  radiusRow:        { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: T.card, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, marginBottom: 14, borderWidth: 1, borderColor: T.border },
  radiusIcon:       { width: 28, height: 28, borderRadius: 9, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center' },
  radiusTxt:        { flex: 1, fontSize: 12, color: T.textSec },
  radiusSettingsBtn:{ flexDirection: 'row', alignItems: 'center', gap: 4 },

  infoBanner:    { flexDirection: 'row', alignItems: 'flex-start', gap: 9, borderRadius: 16, padding: 14, marginBottom: 14, borderWidth: 1 },
  infoBannerTxt: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '600' },

  cta:      { borderRadius: 20, overflow: 'hidden', marginTop: 6 },
  ctaInner: { paddingVertical: 18, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  ctaTxt:   { fontSize: 16, fontWeight: '800', color: '#000' },

  // Result
  notifSent:      { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(74,222,128,0.08)', borderRadius: 16, padding: 13, marginBottom: 16, borderWidth: 1, borderColor: T.green + '35' },
  notifSentTitle: { fontSize: 13, fontWeight: '800', marginBottom: 1 },
  notifSentSub:   { fontSize: 11, color: '#86EFAC' },
  publishCard:      { backgroundColor: T.card, borderRadius: 22, padding: 18, marginBottom: 16, borderWidth: 1, overflow: 'hidden' },
  publishTitle:     { fontSize: 13, fontWeight: '800' },
  publishSub:       { fontSize: 12, color: T.textSec },
  publishRow:       { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1 },
  publishStopEmoji: { width: 38, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  publishStopName:  { fontSize: 13, fontWeight: '700', color: T.textPrim, marginBottom: 2 },
  publishStopMeta:  { fontSize: 11, color: T.textSec },
  publishStopArrow: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
});

export default ItineraryGeneratorScreen;