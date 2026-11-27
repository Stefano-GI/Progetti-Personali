/**
 * MissionsScreen.tsx
 *
 * Features:
 *  - Tab "In Corso" / "Completate"
 *  - Filtro per categoria
 *  - Toast animato quando una missione viene completata in real-time
 *  - Banner livello con barra XP verso il prossimo livello
 *  - Missioni caricate da Firestore (collection "missions")
 *  - Progressi e completamenti in real-time via onSnapshot
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  collection, query, where, getDocs, doc, onSnapshot,
} from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { useAuthStore } from '@store';
import { calcLevel } from '@services/firebase/missionService';

// ── Design tokens ──────────────────────────────────────────────────────────────
const C = {
  bg:       '#07060A',
  surface:  '#0F0E14',
  card:     '#13121A',
  border:   '#1E1C28',
  text:     '#F2EEE8',
  textSec:  '#7A7490',
  textMuted:'#3E3A50',
  purple:   '#A78BFA',
  purpleDk: '#7C3AED',
  gold:     '#F59E0B',
  green:    '#4ADE80',
  red:      '#F87171',
  blue:     '#60A5FA',
};

// ── XP richiesti per livello — deve matchare calcLevel in missionService.ts ──
// Formula: ogni livello costa 100 + livello*60 XP incrementali
function xpForLevel(level: number): number {
  let total = 0;
  for (let l = 1; l < level; l++) total += 100 + l * 60;
  return total;
}
function xpForNextLevel(level: number): number {
  return xpForLevel(level + 1);
}

// ── Tipi ──────────────────────────────────────────────────────────────────────
type Category = 'explorer' | 'social' | 'creator' | 'connector';
type Tab      = 'in_corso' | 'completate';

interface MissionDoc {
  id: string;
  title: string;
  description: string;
  icon: string;
  category: Category;
  difficulty: 'facile' | 'medio' | 'difficile';
  xpReward: number;
  target: number;
  firebaseField: string;
  order?: number;
}

interface Mission extends MissionDoc {
  progress: number;
  isCompleted: boolean;
  completedAt?: number; // timestamp per ordinamento
}

const CAT_COLOR: Record<Category, string> = {
  social:    C.purple,
  explorer:  C.blue,
  creator:   C.gold,
  connector: C.green,
};
const DIFF_COLOR = { facile: C.green, medio: C.gold, difficile: C.red };

// ── Carica definizioni missioni ───────────────────────────────────────────────
async function fetchMissionDefs(): Promise<MissionDoc[]> {
  const snap = await getDocs(
    query(collection(db, 'missions'), where('active', '==', true))
  );
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() } as MissionDoc))
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
}

// ── Toast component ────────────────────────────────────────────────────────────
function CompletionToast({ mission, onHide }: { mission: Mission | null; onHide: () => void }) {
  const opacity   = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(40)).current;

  useEffect(() => {
    if (!mission) return;
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 80, friction: 8 }),
      Animated.timing(opacity, { toValue: 1, duration: 250, useNativeDriver: true }),
    ]).start();

    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(translateY, { toValue: 40, duration: 300, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0, duration: 300, useNativeDriver: true }),
      ]).start(() => onHide());
    }, 3500);
    return () => clearTimeout(timer);
  }, [mission?.id]);

  if (!mission) return null;

  return (
    <Animated.View style={[s.toast, { opacity, transform: [{ translateY }] }]}>
      <LinearGradient
        colors={['#14532D', '#166534']}
        style={s.toastInner}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      >
        <View style={s.toastIcon}>
          <Ionicons name={mission.icon as any} size={22} color={C.green} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.toastTitle}>Missione completata! 🎯</Text>
          <Text style={s.toastBody} numberOfLines={1}>{mission.title}</Text>
        </View>
        <View style={s.toastXP}>
          <Text style={s.toastXPText}>+{mission.xpReward} XP</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

// ── Schermata principale ──────────────────────────────────────────────────────
export default function MissionsScreen({ navigation }: any) {
  const { user }                          = useAuthStore();
  const [missionDefs, setMissionDefs]     = useState<MissionDoc[]>([]);
  const [missions, setMissions]           = useState<Mission[]>([]);
  const [loading, setLoading]             = useState(true);
  const [refreshing, setRefreshing]       = useState(false);
  const [activeTab, setActiveTab]         = useState<Tab>('in_corso');
  const [activeCategory, setActiveCategory] = useState<Category | 'tutte'>('tutte');
  const [totalXP, setTotalXP]             = useState(0);
  const [userLevel, setUserLevel]         = useState(1);
  const [error, setError]                 = useState<string | null>(null);
  const [toastMission, setToastMission]   = useState<Mission | null>(null);

  // Ref per tenere traccia delle missioni già completate (per il toast)
  const prevCompletedRef = useRef<Set<string>>(new Set());

  // ── Carica definizioni missioni (una sola volta) ────────────────────────────
  useEffect(() => {
    fetchMissionDefs()
      .then(defs => { setMissionDefs(defs); })
      .catch(e => { console.error('fetchMissionDefs', e); setError('Impossibile caricare le missioni.'); });
  }, []);

  // ── Listener real-time su users/{uid} ──────────────────────────────────────
  useEffect(() => {
    if (!user?.id || missionDefs.length === 0) return;

    const unsub = onSnapshot(doc(db, 'users', user.id), async (snap) => {
      if (!snap.exists()) { setLoading(false); return; }
      const data = snap.data();

      const xp    = data.xp ?? 0;
      const level = data.level ?? calcLevel(xp);
      setTotalXP(xp);
      setUserLevel(level);

      const completedArr: string[] = data.completedMissions ?? [];
      const completedSet = new Set(completedArr);

      // Calcola progressi anche da subcollection gruppi e amici
      let groupsJoined = data.groupsJoined ?? 0;
      let friendsCount = data.friendsCount ?? 0;
      let profileScore = 0;
      if (data.bio?.trim?.().length > 0) profileScore++;
      if (data.avatarUrl) profileScore++;
      if (data.interests?.length > 0) profileScore++;

      // Arricchisce il campo con le missioni completate (usa i dati del doc utente)
      const built: Mission[] = missionDefs.map(def => {
        const raw         = data[def.firebaseField] ?? 0;
        const fieldValue  = def.firebaseField === 'profileCompletionScore'
          ? profileScore
          : def.firebaseField === 'groupsJoined'
          ? Math.max(groupsJoined, raw)
          : def.firebaseField === 'friendsCount'
          ? Math.max(friendsCount, raw)
          : Number(raw);

        const progress    = Math.min(fieldValue, def.target);
        const isCompleted = completedSet.has(def.id) || progress >= def.target;
        return { ...def, progress, isCompleted };
      });

      // Detect nuove missioni completate → toast
      const newlyCompleted = built.filter(
        m => m.isCompleted && !prevCompletedRef.current.has(m.id)
      );
      if (newlyCompleted.length > 0 && prevCompletedRef.current.size > 0) {
        // Mostra il toast solo dopo il primo caricamento (non al mount)
        setToastMission(newlyCompleted[0]);
      }
      // Aggiorna il set di riferimento
      prevCompletedRef.current = new Set(built.filter(m => m.isCompleted).map(m => m.id));

      setMissions(built);
      setLoading(false);
      setRefreshing(false);
    }, (err) => {
      console.error('MissionsScreen/onSnapshot', err);
      setError('Impossibile caricare i progressi.');
      setLoading(false);
    });

    return () => unsub();
  }, [user?.id, missionDefs]);

  const categories: { id: Category | 'tutte'; label: string }[] = [
    { id: 'tutte',     label: 'Tutte' },
    { id: 'explorer',  label: 'Esploratore' },
    { id: 'social',    label: 'Sociale' },
    { id: 'connector', label: 'Connettore' },
    { id: 'creator',   label: 'Creatore' },
  ];

  const tabMissions  = missions.filter(m => activeTab === 'in_corso' ? !m.isCompleted : m.isCompleted);
  const filtered     = activeCategory === 'tutte' ? tabMissions : tabMissions.filter(m => m.category === activeCategory);
  const sortedFiltered = activeTab === 'in_corso'
    ? [...filtered].sort((a, b) => (b.progress / b.target) - (a.progress / a.target))
    : [...filtered].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0));

  const inCorsoCount    = missions.filter(m => !m.isCompleted).length;
  const completateCount = missions.filter(m => m.isCompleted).length;

  // XP progress verso prossimo livello
  const xpThisLevel = xpForLevel(userLevel);
  const xpNextLevel = xpForNextLevel(userLevel);
  const xpProgress  = xpNextLevel > xpThisLevel
    ? Math.min((totalXP - xpThisLevel) / (xpNextLevel - xpThisLevel), 1)
    : 1;
  const xpToNext    = Math.max(0, xpNextLevel - totalXP);

  if (loading) {
    return (
      <View style={s.loadingContainer}>
        <ActivityIndicator size="large" color={C.purple} />
        <Text style={s.loadingText}>Caricamento missioni...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={s.loadingContainer}>
        <Ionicons name="cloud-offline-outline" size={48} color={C.textMuted} />
        <Text style={[s.loadingText, { textAlign: 'center', marginTop: 12 }]}>{error}</Text>
        <TouchableOpacity style={s.retryBtn} onPress={() => { setLoading(true); setError(null); }}>
          <Text style={s.retryBtnText}>Riprova</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Ionicons name="arrow-back" size={26} color={C.text} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Missioni</Text>
        <View style={s.xpBadge}>
          <Text style={s.xpBadgeText}>⚡ {totalXP.toLocaleString()} XP</Text>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => setRefreshing(true)} tintColor={C.purple} />
        }
      >
        {/* Banner livello */}
        <LinearGradient
          colors={['#3B1FA3', '#6C3AEE', '#A78BFA']}
          style={s.banner}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <View style={s.bannerTopRow}>
            <View>
              <Text style={s.bannerLabel}>LIVELLO CORRENTE</Text>
              <Text style={s.bannerLevel}>LV {userLevel}</Text>
            </View>
            <View style={s.bannerStats}>
              <Text style={s.bannerStatsNum}>{completateCount}</Text>
              <Text style={s.bannerStatsLabel}>completate</Text>
            </View>
          </View>
          {/* Barra XP verso prossimo livello */}
          <View style={s.xpBarWrap}>
            <View style={s.xpBarBg}>
              <Animated.View style={[s.xpBarFill, { width: `${xpProgress * 100}%` }]} />
            </View>
            <Text style={s.xpBarLabel}>
              {xpToNext > 0 ? `${xpToNext.toLocaleString()} XP al LV ${userLevel + 1}` : 'Livello massimo raggiunto!'}
            </Text>
          </View>
        </LinearGradient>

        {/* Tab In Corso / Completate */}
        <View style={s.tabRow}>
          <TouchableOpacity
            style={[s.tab, activeTab === 'in_corso' && s.tabActive]}
            onPress={() => setActiveTab('in_corso')}
          >
            <Text style={[s.tabText, activeTab === 'in_corso' && s.tabTextActive]}>
              In Corso
            </Text>
            <View style={[s.tabBadge, activeTab === 'in_corso' && s.tabBadgeActive]}>
              <Text style={[s.tabBadgeText, activeTab === 'in_corso' && s.tabBadgeTextActive]}>
                {inCorsoCount}
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[s.tab, activeTab === 'completate' && s.tabActiveGreen]}
            onPress={() => setActiveTab('completate')}
          >
            <Text style={[s.tabText, activeTab === 'completate' && s.tabTextActiveGreen]}>
              Completate
            </Text>
            <View style={[s.tabBadge, activeTab === 'completate' && s.tabBadgeActiveGreen]}>
              <Text style={[s.tabBadgeText, activeTab === 'completate' && s.tabBadgeTextActiveGreen]}>
                {completateCount}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Filtri categoria */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.catRow}>
          {categories.map(cat => (
            <TouchableOpacity
              key={cat.id}
              style={[s.catChip, activeCategory === cat.id && s.catChipActive]}
              onPress={() => setActiveCategory(cat.id)}
            >
              <Text style={[s.catChipText, activeCategory === cat.id && s.catChipTextActive]}>
                {cat.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Lista missioni */}
        <View style={s.listContainer}>
          {sortedFiltered.length === 0 ? (
            <View style={s.emptyState}>
              <Ionicons
                name={activeTab === 'completate' ? 'checkmark-done-circle-outline' : 'rocket-outline'}
                size={52}
                color={C.textMuted}
              />
              <Text style={s.emptyText}>
                {activeTab === 'completate'
                  ? 'Nessuna missione completata ancora'
                  : 'Nessuna missione in questa categoria'}
              </Text>
            </View>
          ) : (
            sortedFiltered.map(m => <MissionCard key={m.id} mission={m} />)
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Toast completamento */}
      <CompletionToast
        mission={toastMission}
        onHide={() => setToastMission(null)}
      />
    </SafeAreaView>
  );
}

// ── MissionCard ────────────────────────────────────────────────────────────────
function MissionCard({ mission }: { mission: Mission }) {
  const catColor  = CAT_COLOR[mission.category] ?? C.purple;
  const diffColor = DIFF_COLOR[mission.difficulty] ?? C.gold;
  const pct       = mission.target > 0 ? mission.progress / mission.target : 0;

  return (
    <View style={[s.card, mission.isCompleted && s.cardCompleted]}>
      <LinearGradient
        colors={mission.isCompleted ? [C.green + '33', C.green + '11'] : [catColor + '33', catColor + '11']}
        style={s.iconWrap}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <Ionicons name={mission.icon as any} size={28} color={mission.isCompleted ? C.green : catColor} />
        {mission.isCompleted && (
          <View style={s.completedBadge}>
            <Ionicons name="checkmark-circle" size={18} color={C.green} />
          </View>
        )}
      </LinearGradient>

      <View style={s.cardBody}>
        <View style={s.cardTopRow}>
          <Text style={[s.cardTitle, mission.isCompleted && s.cardTitleDone]} numberOfLines={1}>
            {mission.title}
          </Text>
          <View style={[s.diffChip, { backgroundColor: diffColor + '22', borderColor: diffColor + '55' }]}>
            <Text style={[s.diffChipText, { color: diffColor }]}>{mission.difficulty}</Text>
          </View>
        </View>

        <Text style={s.cardDesc} numberOfLines={2}>{mission.description}</Text>

        {!mission.isCompleted && (
          <>
            <View style={s.progressBar}>
              <View style={[s.progressFill, { width: `${Math.min(pct, 1) * 100}%`, backgroundColor: catColor }]} />
            </View>
            <View style={s.progressRow}>
              <Text style={s.progressLabel}>{mission.progress}/{mission.target}</Text>
              <View style={s.xpChip}>
                <Text style={s.xpChipText}>+{mission.xpReward} XP</Text>
              </View>
            </View>
          </>
        )}

        {mission.isCompleted && (
          <View style={s.progressRow}>
            <Text style={[s.progressLabel, { color: C.green }]}>✓ Completata</Text>
            <View style={s.xpChipDone}>
              <Text style={s.xpChipTextDone}>✓ {mission.xpReward} XP</Text>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

// ── Stili ──────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container:           { flex: 1, backgroundColor: C.bg },
  loadingContainer:    { flex: 1, backgroundColor: C.bg, justifyContent: 'center', alignItems: 'center', gap: 12 },
  loadingText:         { color: C.textSec, fontSize: 14 },
  retryBtn:            { marginTop: 16, backgroundColor: C.purpleDk, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 10 },
  retryBtnText:        { color: '#fff', fontWeight: '700', fontSize: 14 },
  header:              { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16 },
  headerTitle:         { fontSize: 22, fontWeight: '700', color: C.text },
  xpBadge:             { backgroundColor: C.purpleDk + '44', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: C.purple + '66' },
  xpBadgeText:         { color: C.purple, fontWeight: '700', fontSize: 13 },
  banner:              { marginHorizontal: 16, borderRadius: 20, padding: 20, marginBottom: 16 },
  bannerTopRow:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 },
  bannerLabel:         { fontSize: 10, fontWeight: '800', color: 'rgba(255,255,255,0.7)', letterSpacing: 2, marginBottom: 2 },
  bannerLevel:         { fontSize: 32, fontWeight: '900', color: '#fff' },
  bannerStats:         { alignItems: 'flex-end' },
  bannerStatsNum:      { fontSize: 22, fontWeight: '800', color: '#fff' },
  bannerStatsLabel:    { fontSize: 11, color: 'rgba(255,255,255,0.7)' },
  xpBarWrap:           { gap: 6 },
  xpBarBg:             { height: 8, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 4, overflow: 'hidden' },
  xpBarFill:           { height: '100%', backgroundColor: '#fff', borderRadius: 4 },
  xpBarLabel:          { fontSize: 11, color: 'rgba(255,255,255,0.8)' },
  tabRow:              { flexDirection: 'row', marginHorizontal: 16, marginBottom: 12, backgroundColor: C.surface, borderRadius: 14, padding: 4, borderWidth: 1, borderColor: C.border },
  tab:                 { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 10, borderRadius: 10, gap: 6 },
  tabActive:           { backgroundColor: C.purpleDk + '55' },
  tabActiveGreen:      { backgroundColor: C.green + '22' },
  tabText:             { color: C.textSec, fontWeight: '600', fontSize: 14 },
  tabTextActive:       { color: C.purple },
  tabTextActiveGreen:  { color: C.green },
  tabBadge:            { backgroundColor: C.border, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 1 },
  tabBadgeActive:      { backgroundColor: C.purpleDk },
  tabBadgeActiveGreen: { backgroundColor: C.green + '33' },
  tabBadgeText:        { color: C.textMuted, fontSize: 11, fontWeight: '700' },
  tabBadgeTextActive:  { color: '#fff' },
  tabBadgeTextActiveGreen: { color: C.green },
  catRow:              { paddingHorizontal: 16, gap: 8, paddingBottom: 12 },
  catChip:             { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  catChipActive:       { backgroundColor: C.purpleDk + '33', borderColor: C.purple },
  catChipText:         { color: C.textSec, fontSize: 13, fontWeight: '600' },
  catChipTextActive:   { color: C.purple },
  listContainer:       { paddingHorizontal: 16, gap: 12 },
  emptyState:          { alignItems: 'center', paddingVertical: 48, gap: 12 },
  emptyText:           { color: C.textMuted, fontSize: 14, textAlign: 'center' },
  card:                { flexDirection: 'row', backgroundColor: C.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border, gap: 14 },
  cardCompleted:       { borderColor: C.green + '55', backgroundColor: '#0A1A0E' },
  iconWrap:            { width: 60, height: 60, borderRadius: 16, justifyContent: 'center', alignItems: 'center', flexShrink: 0, position: 'relative' },
  completedBadge:      { position: 'absolute', bottom: -4, right: -4 },
  cardBody:            { flex: 1, gap: 4 },
  cardTopRow:          { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle:           { fontSize: 15, fontWeight: '700', color: C.text, flex: 1 },
  cardTitleDone:       { color: C.green },
  diffChip:            { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1 },
  diffChipText:        { fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  cardDesc:            { fontSize: 13, color: C.textSec, lineHeight: 18 },
  progressBar:         { height: 5, backgroundColor: C.border, borderRadius: 3, overflow: 'hidden', marginTop: 6 },
  progressFill:        { height: '100%', borderRadius: 3 },
  progressRow:         { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  progressLabel:       { fontSize: 11, color: C.textMuted },
  xpChip:              { backgroundColor: C.purpleDk + '33', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  xpChipDone:          { backgroundColor: C.green + '22', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  xpChipText:          { color: C.purple, fontSize: 12, fontWeight: '700' },
  xpChipTextDone:      { color: C.green, fontSize: 12, fontWeight: '700' },
  // Toast
  toast:               { position: 'absolute', bottom: 24, left: 16, right: 16, zIndex: 100 },
  toastInner:          { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 14, gap: 12, borderWidth: 1, borderColor: C.green + '55' },
  toastIcon:           { width: 44, height: 44, borderRadius: 12, backgroundColor: C.green + '22', justifyContent: 'center', alignItems: 'center' },
  toastTitle:          { fontSize: 11, fontWeight: '800', color: C.green, letterSpacing: 0.5 },
  toastBody:           { fontSize: 14, fontWeight: '600', color: C.text, marginTop: 1 },
  toastXP:             { backgroundColor: C.green + '22', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  toastXPText:         { color: C.green, fontWeight: '800', fontSize: 13 },
});
