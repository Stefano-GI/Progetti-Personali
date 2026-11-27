// GroupsScreen.tsx — v2
// ✅ Foto gruppo al posto delle emoji
// ✅ "I miei gruppi" divisi in Locali e Gruppi
// ✅ Suggeriti: gruppi locali di altri esclusi

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { useAuthStore, useGroupStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { loadMyGroups, loadSuggestedGroups, joinGroup } from '@services/group/groupService';
import { MissionTracker } from '@services/missionTracker';
import type { FirebaseGroup, GroupSuggestion } from '@services/group/groupService';

interface Props { navigation: any }

// ─── Palette ──────────────────────────────────────────────────────────────────
const C = {
  bg:       '#07070F',
  surface:  '#0E0E1A',
  card:     '#111120',
  border:   'rgba(255,255,255,0.06)',
  purple:   '#7C3AED',
  purpleHi: '#A78BFA',
  purpleDim:'rgba(124,58,237,0.15)',
  orange:   '#FB923C',
  green:    '#34D399',
  yellow:   '#FBBF24',
  red:      '#F87171',
  text:     '#F0EEF8',
  sub:      '#3A3A5C',
  muted:    '#252540',
};

// ─── Avatar gruppo (foto o fallback gradient) ─────────────────────────────────
const GroupAvatar: React.FC<{
  group: any; size?: number; radius?: number;
}> = ({ group, size = 52, radius }) => {
  const [err, setErr] = useState(false);
  const r = radius ?? size / 2;
  const src = group.avatarUrl || group.imageUrl || group.imageUri;

  if (src && !err) {
    return (
      <Image
        source={{ uri: src }}
        style={{ width: size, height: size, borderRadius: r }}
        onError={() => setErr(true)}
      />
    );
  }
  return (
    <LinearGradient
      colors={group.groupMode === 'locale' ? ['#7C2D12','#C2410C'] : ['#1E1B4B','#4C1D95']}
      style={{ width: size, height: size, borderRadius: r, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons
        name={group.groupMode === 'locale' ? 'people' : 'people-outline'}
        size={size * 0.42}
        color={group.groupMode === 'locale' ? '#FED7AA' : '#A78BFA'}
      />
    </LinearGradient>
  );
};

// ─── Sezione header ───────────────────────────────────────────────────────────
const SectionHeader: React.FC<{ title: string; count: number; accent?: string }> = ({ title, count, accent = C.sub }) => (
  <View style={sh.row}>
    <View style={[sh.dot, { backgroundColor: accent }]} />
    <Text style={sh.title}>{title}</Text>
    <View style={[sh.badge, { borderColor: accent + '40' }]}>
      <Text style={[sh.badgeTxt, { color: accent }]}>{count}</Text>
    </View>
  </View>
);
const sh = StyleSheet.create({
  row:      { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10, marginTop: 20 },
  dot:      { width: 6, height: 6, borderRadius: 3 },
  title:    { fontSize: 10.5, fontWeight: '800', color: C.sub, letterSpacing: 1.2, textTransform: 'uppercase', flex: 1 },
  badge:    { borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  badgeTxt: { fontSize: 11, fontWeight: '700' },
});

export const GroupsScreen: React.FC<Props> = ({ navigation }) => {
  const { user }              = useAuthStore();
  const { myGroups, setMyGroups } = useGroupStore();
  const { settings }          = useSettingsStore();

  const [activeTab, setActiveTab]         = useState<'my' | 'suggested'>('my');
  const [suggested, setSuggested]         = useState<GroupSuggestion[]>([]);
  const [loadingMy, setLoadingMy]         = useState(false);
  const [loadingSuggested, setLoadingSuggested] = useState(false);
  const [joiningId, setJoiningId]         = useState<string | null>(null);
  const [refreshing, setRefreshing]       = useState(false);
  const [userLocation, setUserLocation]   = useState<{ lat: number; lon: number } | null>(null);
  const locationCacheRef = useRef<{ lat: number; lon: number } | null>(null);

  const radiusKm = settings.maxDistanceKm;

  useEffect(() => { initLocation(); }, []);
  useEffect(() => { if (user) loadMy(); }, [user]);
  useEffect(() => {
    if (activeTab === 'suggested' && user) {
      const loc = locationCacheRef.current;
      if (loc) loadSuggested(loc);
    }
  }, [activeTab, user]);
  useEffect(() => {
    if (userLocation && activeTab === 'suggested' && user) loadSuggested(userLocation);
  }, [userLocation]);

  const initLocation = async () => {
    const loc = await getFreshLocation(false);
    locationCacheRef.current = loc;
    setUserLocation(loc);
  };

  const getFreshLocation = async (forceAccurate = false): Promise<{ lat: number; lon: number }> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        if (!forceAccurate) {
          const last = await Location.getLastKnownPositionAsync({});
          if (last) return { lat: last.coords.latitude, lon: last.coords.longitude };
        }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        return { lat: loc.coords.latitude, lon: loc.coords.longitude };
      }
    } catch {}
    return { lat: 41.9028, lon: 12.4964 };
  };

  const loadMy = async () => {
    if (!user) return;
    setLoadingMy(true);
    try {
      const groups = await loadMyGroups(user.id);
      setMyGroups(groups as any);
    } catch (e) { console.log('[GroupsScreen] loadMyGroups:', e); }
    finally { setLoadingMy(false); }
  };

  const loadSuggested = async (loc: { lat: number; lon: number }) => {
    if (!user) return;
    setLoadingSuggested(true);
    try {
      const results = await loadSuggestedGroups(user as any, loc.lat, loc.lon, radiusKm);
      setSuggested(results);
    } catch (e) { console.log('[GroupsScreen] loadSuggested:', e); }
    finally { setLoadingSuggested(false); }
  };

  const handleJoin = async (group: GroupSuggestion) => {
    if (!user) return;
    setJoiningId(group.id);
    try {
      await joinGroup(user as any, group.id);
      setSuggested(prev => prev.filter(g => g.id !== group.id));
      await loadMy();
      setActiveTab('my');
      MissionTracker.groupJoined(user.id);
    } catch (e: any) { console.log('[GroupsScreen] join:', e.message); }
    finally { setJoiningId(null); }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const freshLoc = await getFreshLocation(true);
    locationCacheRef.current = freshLoc;
    setUserLocation(freshLoc);
    await loadMy();
    if (activeTab === 'suggested') await loadSuggested(freshLoc);
    setRefreshing(false);
  }, [activeTab, user, radiusKm]);

  const safeGroups = Array.isArray(myGroups) ? myGroups : [];

  // Dividi i miei gruppi in locali e non
  const localGroups    = safeGroups.filter((g: any) => g.groupMode === 'locale');
  const regularGroups  = safeGroups.filter((g: any) => g.groupMode !== 'locale');

  // ── Card "I miei" ──────────────────────────────────────────────────────────
  const renderMyCard = (group: any) => {
    const memberCount = Array.isArray(group.memberIds) ? group.memberIds.length
      : Array.isArray(group.members) ? group.members.length : 0;
    const interests = Array.isArray(group.collectiveInterests) ? group.collectiveInterests : [];
    const isLocale = group.groupMode === 'locale';

    return (
      <TouchableOpacity
        key={group.id}
        style={s.myCard}
        onPress={() => navigation.navigate('GroupDetail', { groupId: group.id })}
        activeOpacity={0.82}
      >
        <GroupAvatar group={group} size={54} radius={16} />
        <View style={s.myCardBody}>
          <View style={s.myCardTop}>
            <Text style={s.myCardName} numberOfLines={1}>{group.name}</Text>
            {isLocale && (
              <View style={s.localBadge}>
                <Ionicons name="location" size={9} color={C.orange} />
                <Text style={s.localBadgeTxt}>Locale</Text>
              </View>
            )}
          </View>
          <View style={s.myCardMeta}>
            <Ionicons name="people-outline" size={12} color={C.sub} />
            <Text style={s.myCardMetaTxt}>{memberCount} membri</Text>
            {group.location?.city && (
              <>
                <Text style={s.metaDot}>·</Text>
                <Ionicons name="location-outline" size={12} color={C.sub} />
                <Text style={s.myCardMetaTxt}>{group.location.city}</Text>
              </>
            )}
          </View>
          {interests.length > 0 && (
            <Text style={s.myCardInterests} numberOfLines={1}>
              {interests.slice(0, 4).map((i: any) => i.emoji || '').join(' ')}
            </Text>
          )}
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.muted} />
      </TouchableOpacity>
    );
  };

  // ── Card suggerita ─────────────────────────────────────────────────────────
  const renderSuggestedCard = (group: GroupSuggestion) => {
    const memberCount = Array.isArray(group.memberIds) ? group.memberIds.length : 0;
    const interests   = Array.isArray(group.collectiveInterests) ? group.collectiveInterests : [];
    const isJoining   = joiningId === group.id;
    const score       = group.affinityScore;
    const scoreColor  = score >= 70 ? C.green : score >= 40 ? C.yellow : C.red;

    return (
      <TouchableOpacity
        key={group.id}
        style={s.sugCard}
        onPress={() => navigation.navigate('GroupDetail', { groupId: group.id })}
        activeOpacity={0.85}
      >
        {/* Header */}
        <View style={s.sugHeader}>
          <GroupAvatar group={group} size={56} radius={18} />
          <View style={s.sugHeaderInfo}>
            <View style={s.sugTitleRow}>
              <Text style={s.sugName} numberOfLines={1}>{group.name}</Text>
              <View style={[s.scoreBadge, { borderColor: scoreColor + '50' }]}>
                <Text style={[s.scoreTxt, { color: scoreColor }]}>{score}%</Text>
              </View>
            </View>
            <View style={s.sugMeta}>
              <Ionicons name="people-outline" size={12} color={C.sub} />
              <Text style={s.sugMetaTxt}>{memberCount}/{group.maxMembers}</Text>
              <Text style={s.metaDot}>·</Text>
              <Ionicons name="location-outline" size={12} color={C.sub} />
              <Text style={s.sugMetaTxt}>{group.distanceKm}km · {group.location?.city || '–'}</Text>
            </View>
          </View>
        </View>

        {!!group.description && (
          <Text style={s.sugDesc} numberOfLines={2}>{group.description}</Text>
        )}

        {interests.length > 0 && (
          <View style={s.sugChips}>
            {interests.slice(0, 4).map((i: any) => (
              <View key={i.id} style={s.sugChip}>
                <Text style={s.sugChipTxt}>{i.emoji} {i.name}</Text>
                {i.memberCount > 1 && <Text style={s.sugChipCount}>{i.memberCount}</Text>}
              </View>
            ))}
          </View>
        )}

        {/* Footer */}
        <View style={s.sugFooter}>
          {/* Breakdown affinità */}
          <View style={s.breakdown}>
            {[
              { label: 'Interessi', value: group.affinityBreakdown?.interests ?? 0 },
              { label: 'Distanza',  value: group.affinityBreakdown?.distance  ?? 0 },
              { label: 'Età',       value: group.affinityBreakdown?.age       ?? 0 },
            ].map(item => (
              <View key={item.label} style={s.bdRow}>
                <Text style={s.bdLabel}>{item.label}</Text>
                <View style={s.bdBar}>
                  <View style={[s.bdFill, { width: `${item.value}%` as any, backgroundColor: scoreColor }]} />
                </View>
                <Text style={s.bdValue}>{item.value}%</Text>
              </View>
            ))}
          </View>

          {/* Bottone unisciti */}
          <TouchableOpacity
            style={s.joinBtn}
            onPress={() => handleJoin(group)}
            disabled={isJoining}
          >
            {isJoining ? (
              <ActivityIndicator size="small" color="#fff" style={{ paddingHorizontal: 18 }} />
            ) : (
              <LinearGradient
                colors={[C.purple, '#9D5FF5']}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                style={s.joinGrad}
              >
                <Ionicons name="person-add-outline" size={14} color="#fff" />
                <Text style={s.joinTxt}>Unisciti</Text>
              </LinearGradient>
            )}
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <View>
          <Text style={s.title}>Gruppi</Text>
          {userLocation && (
            <Text style={s.locHint}>
              📍 entro {radiusKm}km
            </Text>
          )}
        </View>
        <TouchableOpacity style={s.createBtn} onPress={() => navigation.navigate('CreateGroup')}>
          <Ionicons name="add" size={18} color={C.purpleHi} />
          <Text style={s.createTxt}>Crea</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={s.tabBar}>
        {([
          { key: 'my',        label: `I miei (${safeGroups.length})` },
          { key: 'suggested', label: 'Suggeriti' },
        ] as const).map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[s.tab, activeTab === tab.key && s.tabActive]}
            onPress={() => setActiveTab(tab.key)}
          >
            <Text style={[s.tabTxt, activeTab === tab.key && s.tabTxtActive]}>
              {tab.label}
            </Text>
            {activeTab === tab.key && <View style={s.tabBar2} />}
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.purpleHi} />}
      >
        {activeTab === 'my' ? (
          loadingMy ? (
            <ActivityIndicator color={C.purpleHi} style={{ marginTop: 60 }} />
          ) : safeGroups.length === 0 ? (
            <View style={s.empty}>
              <Text style={{ fontSize: 56, marginBottom: 16 }}>👥</Text>
              <Text style={s.emptyTitle}>Nessun gruppo ancora</Text>
              <Text style={s.emptySub}>Crea il tuo primo gruppo o unisciti a uno suggerito!</Text>
              <TouchableOpacity style={s.emptyBtn} onPress={() => setActiveTab('suggested')}>
                <Text style={s.emptyBtnTxt}>Esplora gruppi vicini</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {/* Gruppi normali */}
              {regularGroups.length > 0 && (
                <>
                  <SectionHeader title="Gruppi" count={regularGroups.length} accent={C.purpleHi} />
                  {regularGroups.map(g => renderMyCard(g))}
                </>
              )}

              {/* Gruppi locali */}
              {localGroups.length > 0 && (
                <>
                  <SectionHeader title="Locali" count={localGroups.length} accent={C.orange} />
                  {localGroups.map(g => renderMyCard(g))}
                </>
              )}
            </>
          )
        ) : (
          <>
            <View style={s.radiusInfo}>
              <Ionicons name="navigate-outline" size={13} color={C.sub} />
              <Text style={s.radiusInfoTxt}>
                Gruppi entro {radiusKm}km ·{' '}
                <Text style={{ color: C.purpleHi }} onPress={() => navigation.navigate('Settings')}>
                  modifica
                </Text>
              </Text>
            </View>

            {loadingSuggested ? (
              <ActivityIndicator color={C.purpleHi} style={{ marginTop: 60 }} />
            ) : suggested.length > 0 ? (
              suggested.map(g => renderSuggestedCard(g))
            ) : (
              <View style={s.empty}>
                <Text style={{ fontSize: 56, marginBottom: 16 }}>🔍</Text>
                <Text style={s.emptyTitle}>Nessun gruppo trovato</Text>
                <Text style={s.emptySub}>Prova ad allargare il raggio di ricerca</Text>
                <TouchableOpacity style={s.emptyBtn} onPress={() => {
                  const loc = locationCacheRef.current ?? { lat: 41.9028, lon: 12.4964 };
                  loadSuggested(loc);
                }}>
                  <Text style={s.emptyBtnTxt}>Ricarica</Text>
                </TouchableOpacity>
              </View>
            )}
          </>
        )}
        <View style={{ height: 120 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:   { flex: 1, backgroundColor: C.bg },

  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  title:  { fontSize: 30, fontWeight: '900', color: C.text, letterSpacing: -0.8 },
  locHint:{ fontSize: 12, color: C.sub, marginTop: 2 },
  createBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.purpleDim, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 22, borderWidth: 1, borderColor: C.purple + '60' },
  createTxt: { color: C.purpleHi, fontSize: 14, fontWeight: '700' },

  tabBar:      { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 20 },
  tab:         { flex: 1, paddingVertical: 14, alignItems: 'center', position: 'relative' },
  tabActive:   {},
  tabTxt:      { fontSize: 14, color: C.sub, fontWeight: '600' },
  tabTxtActive:{ color: C.text, fontWeight: '700' },
  tabBar2:     { position: 'absolute', bottom: 0, left: '15%', right: '15%', height: 2, backgroundColor: C.purpleHi, borderRadius: 1 },

  scroll:        { flex: 1 },
  scrollContent: { paddingHorizontal: 18, paddingTop: 6, paddingBottom: 140 },

  // My group card
  myCard:        { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderRadius: 18, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  myCardBody:    { flex: 1, minWidth: 0 },
  myCardTop:     { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 5 },
  myCardName:    { fontSize: 16, fontWeight: '700', color: C.text, flex: 1 },
  localBadge:    { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: C.orange + '18', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1, borderColor: C.orange + '40' },
  localBadgeTxt: { fontSize: 9.5, fontWeight: '800', color: C.orange },
  myCardMeta:    { flexDirection: 'row', alignItems: 'center', gap: 4 },
  myCardMetaTxt: { fontSize: 12, color: C.sub },
  metaDot:       { color: C.muted, fontSize: 12 },
  myCardInterests:{ fontSize: 13, marginTop: 5 },

  // Suggested card
  sugCard:       { backgroundColor: C.card, borderRadius: 20, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: C.border },
  sugHeader:     { flexDirection: 'row', gap: 14, marginBottom: 12 },
  sugHeaderInfo: { flex: 1, minWidth: 0, justifyContent: 'center' },
  sugTitleRow:   { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sugName:       { fontSize: 17, fontWeight: '700', color: C.text, flex: 1 },
  scoreBadge:    { borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  scoreTxt:      { fontSize: 13, fontWeight: '800' },
  sugMeta:       { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sugMetaTxt:    { fontSize: 12, color: C.sub },
  sugDesc:       { fontSize: 13, color: '#5A5A7A', lineHeight: 19, marginBottom: 12 },
  sugChips:      { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 14 },
  sugChip:       { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.purpleDim, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 18, borderWidth: 1, borderColor: C.purple + '30' },
  sugChipTxt:    { fontSize: 11.5, color: C.purpleHi, fontWeight: '600' },
  sugChipCount:  { fontSize: 10, color: C.purple, fontWeight: '800', backgroundColor: C.purple + '30', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },

  sugFooter:     { flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.border },
  breakdown:     { flex: 1, gap: 5 },
  bdRow:         { flexDirection: 'row', alignItems: 'center', gap: 7 },
  bdLabel:       { fontSize: 10.5, color: C.sub, width: 52 },
  bdBar:         { flex: 1, height: 3, backgroundColor: C.muted, borderRadius: 2 },
  bdFill:        { height: 3, borderRadius: 2 },
  bdValue:       { fontSize: 10.5, color: C.sub, width: 28, textAlign: 'right' },

  joinBtn:  { borderRadius: 18, overflow: 'hidden' },
  joinGrad: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 11 },
  joinTxt:  { color: '#fff', fontSize: 13, fontWeight: '700' },

  radiusInfo:    { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 14, paddingTop: 6 },
  radiusInfoTxt: { fontSize: 12.5, color: C.sub, flex: 1 },

  empty:      { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 32 },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: '#302C50', marginBottom: 8, textAlign: 'center' },
  emptySub:   { fontSize: 14, color: '#1E1C36', textAlign: 'center', marginBottom: 24, lineHeight: 20 },
  emptyBtn:   { backgroundColor: C.purpleDim, paddingHorizontal: 26, paddingVertical: 13, borderRadius: 22, borderWidth: 1, borderColor: C.purple + '55' },
  emptyBtnTxt:{ color: C.purpleHi, fontSize: 14, fontWeight: '700' },
});

export default GroupsScreen;
