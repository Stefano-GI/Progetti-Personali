// LocalModeScreen.tsx (DiscoverScreen)
// Fusione: Scopri (nuovo) + tab Eventi dal vecchio LocalModeScreen
// Esporta sia DiscoverScreen (usato dal navigator) che LocalModeScreen (alias)

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, Dimensions, Image, RefreshControl, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { mockGroups } from '@utils/mockData';
import { getNearbyUsers } from '@services/firebase/friendshipExtensions';
import { ProfileService } from '@services/firebase';
import { updateUserLocation } from '@services/firebase/profileService';
import { MatchingService } from '@services/matching/matchingService';
import type { User } from '@types';

const LOCATION_CACHE_KEY = 'scopri_last_location';
const { width } = Dimensions.get('window');

interface Props { navigation: any }

// ─── Dati mock ────────────────────────────────────────────────────────────────
const VIBE_TAGS = [
  { id: 'aperitivo', label: 'Aperitivo', emoji: '🍹', color: '#F59E0B', active: 23 },
  { id: 'sport',     label: 'Sport',     emoji: '⚽', color: '#3B82F6', active: 14 },
  { id: 'cultura',   label: 'Cultura',   emoji: '🏛️', color: '#8B5CF6', active: 8  },
  { id: 'musica',    label: 'Musica',    emoji: '🎵', color: '#EC4899', active: 19 },
  { id: 'food',      label: 'Food',      emoji: '🍕', color: '#EF4444', active: 31 },
  { id: 'natura',    label: 'Natura',    emoji: '🌿', color: '#10B981', active: 7  },
  { id: 'gaming',    label: 'Gaming',    emoji: '🎮', color: '#6366F1', active: 11 },
  { id: 'concerti',  label: 'Concerti',  emoji: '🎸', color: '#F97316', active: 5  },
];

const HOT_SPOTS = [
  { id: 'hs1', name: 'Piazza Bellini',     emoji: '🌿', vibe: 'Aperitivo vibes',    active: 38, dist: '0.6km', tags: ['aperitivo','social'] },
  { id: 'hs2', name: 'Lungomare',          emoji: '🌊', vibe: 'Passeggiata serale', active: 52, dist: '1.2km', tags: ['natura','rilassato'] },
  { id: 'hs3', name: 'Quartieri Spagnoli', emoji: '🎸', vibe: 'Live music & street', active: 29, dist: '0.8km', tags: ['musica','urban'] },
  { id: 'hs4', name: 'Chiaia',             emoji: '🍷', vibe: 'Food & wine lovers', active: 44, dist: '1.5km', tags: ['food','raffinato'] },
  { id: 'hs5', name: 'Vomero',             emoji: '☕', vibe: 'Chill & caffè',      active: 17, dist: '2.1km', tags: ['chill','cultura'] },
];

const LOCAL_SPOTS = [
  { id: 'ls1', name: 'Caffè Letterario',    type: 'bar',        emoji: '☕', dist: 0.3, vibe: 'Chill & Talk',         active: 3,  rating: 4.8, tags: ['quieto','cultura'] },
  { id: 'ls2', name: 'Piazza Bellini',      type: 'park',       emoji: '🌿', dist: 0.6, vibe: "Aperitivo all'aperto", active: 8,  rating: 4.9, tags: ['aperitivo','social'] },
  { id: 'ls3', name: 'La Bodeguita',        type: 'restaurant', emoji: '🍷', dist: 0.9, vibe: 'Cena & Vino',          active: 2,  rating: 4.6, tags: ['food','wine'] },
  { id: 'ls4', name: 'Bourbon Street',      type: 'venue',      emoji: '🎸', dist: 1.2, vibe: 'Live Music',           active: 15, rating: 4.7, tags: ['musica','live'] },
  { id: 'ls5', name: 'Lungomare Caracciolo',type: 'park',       emoji: '🌊', dist: 1.8, vibe: 'Passeggiata serale',   active: 21, rating: 5.0, tags: ['natura','romantico'] },
];

const TRENDING_GROUPS = mockGroups.slice(0, 3).map((g, i) => ({
  ...g,
  trendRank: i + 1,
  newMembers: [3, 7, 2][i],
}));

const INSPIRATIONS = [
  { id: 'ins1', title: 'Aperitivo in terrazza', desc: 'Vista sul golfo + drink', emoji: '🍹', gradient: ['#7C3AED','#4C1D95'] as [string,string], badge: '🔥 HOT' },
  { id: 'ins2', title: 'Serata live music',     desc: 'Quartieri Spagnoli',     emoji: '🎸', gradient: ['#DC2626','#7F1D1D'] as [string,string], badge: '🎵 LIVE' },
  { id: 'ins3', title: 'Trekking Vesuvio',      desc: "Domenica all'alba",      emoji: '⛰️', gradient: ['#065F46','#064E3B'] as [string,string], badge: '🌅 MATTINA' },
  { id: 'ins4', title: 'Giro in kayak',         desc: 'Costa di Posillipo',     emoji: '🛶', gradient: ['#0369A1','#0C4A6E'] as [string,string], badge: '💧 OUTDOOR' },
];

// ─── LiveDot ──────────────────────────────────────────────────────────────────
const LiveDot: React.FC<{color?:string}> = ({ color = '#4ADE80' }) => {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.6, duration: 800, useNativeDriver: true }),
        Animated.timing(scale, { toValue: 1,   duration: 800, useNativeDriver: true }),
      ])
    ).start();
  }, []);
  return (
    <View style={{ width:10, height:10, alignItems:'center', justifyContent:'center' }}>
      <Animated.View style={{ width:10, height:10, borderRadius:5, backgroundColor:color, opacity:0.4, transform:[{scale}], position:'absolute' }} />
      <View style={{ width:6, height:6, borderRadius:3, backgroundColor:color }} />
    </View>
  );
};

const SectionTitle: React.FC<{emoji:string;title:string;onMore?:()=>void}> = ({emoji,title,onMore}) => (
  <View style={stt.row}>
    <Text style={stt.emoji}>{emoji}</Text>
    <Text style={stt.title}>{title}</Text>
    {onMore && <TouchableOpacity onPress={onMore}><Text style={stt.more}>Vedi tutti ›</Text></TouchableOpacity>}
  </View>
);
const stt = StyleSheet.create({
  row:   { flexDirection:'row', alignItems:'center', marginBottom:14, gap:8 },
  emoji: { fontSize:20 },
  title: { flex:1, fontSize:17, fontWeight:'800', color:'#F0F0F0' },
  more:  { fontSize:13, color:'#818CF8', fontWeight:'700' },
});

// ─── SpotCard (per tab eventi) ────────────────────────────────────────────────
const SpotCard: React.FC<{
  spot: typeof LOCAL_SPOTS[0];
  publishedCount?: number;
  onEventPress?: () => void;
}> = ({ spot, publishedCount = 0, onEventPress }) => (
  <TouchableOpacity style={spc.card} activeOpacity={0.85}>
    <View style={spc.header}>
      <View style={spc.icoWrap}><Text style={{ fontSize: 22 }}>{spot.emoji}</Text></View>
      <View style={spc.liveCount}>
        <View style={spc.liveDot} />
        <Text style={spc.liveText}>{spot.active} qui ora</Text>
      </View>
    </View>
    <Text style={spc.name}>{spot.name}</Text>
    <Text style={spc.vibe}>{spot.vibe}</Text>
    <View style={spc.tagRow}>
      {spot.tags.map(t => <View key={t} style={spc.tag}><Text style={spc.tagTxt}>#{t}</Text></View>)}
    </View>
    {publishedCount > 0 && (
      <TouchableOpacity style={spc.eventBadge} onPress={onEventPress} activeOpacity={0.85}>
        <Ionicons name="megaphone-outline" size={11} color="#4ADE80" />
        <Text style={spc.eventBadgeTxt}>{publishedCount} uscita in corso qui</Text>
        <Ionicons name="chevron-forward" size={11} color="#4ADE80" />
      </TouchableOpacity>
    )}
    <View style={spc.footer}>
      <View style={spc.footerL}>
        <Ionicons name="location-outline" size={12} color="#555" />
        <Text style={spc.dist}>{spot.dist} km</Text>
        <Ionicons name="star" size={12} color="#F59E0B" />
        <Text style={spc.rating}>{spot.rating}</Text>
      </View>
      <TouchableOpacity style={spc.goBtn} activeOpacity={0.85}>
        <Text style={spc.goTxt}>Ci vado →</Text>
      </TouchableOpacity>
    </View>
  </TouchableOpacity>
);
const spc = StyleSheet.create({
  card:        { width: (width - 48) / 2, backgroundColor: '#111', borderRadius: 18, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#1E1E1E' },
  header:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  icoWrap:     { width: 44, height: 44, borderRadius: 14, backgroundColor: '#1E1B4B', alignItems: 'center', justifyContent: 'center' },
  liveCount:   { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#14532D', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  liveDot:     { width: 6, height: 6, borderRadius: 3, backgroundColor: '#4ADE80' },
  liveText:    { fontSize: 10, fontWeight: '700', color: '#4ADE80' },
  name:        { fontSize: 14, fontWeight: '700', color: '#F0F0F0', marginBottom: 3 },
  vibe:        { fontSize: 12, color: '#818CF8', fontWeight: '500', marginBottom: 8 },
  tagRow:      { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: 8 },
  tag:         { backgroundColor: '#1A1A1A', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  tagTxt:      { fontSize: 10, color: '#666' },
  eventBadge:  { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#14532D', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginBottom: 8, borderWidth: 1, borderColor: '#4ADE8044' },
  eventBadgeTxt:{ fontSize: 10, fontWeight: '700', color: '#4ADE80', flex: 1 },
  footer:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  footerL:     { flexDirection: 'row', alignItems: 'center', gap: 3 },
  dist:        { fontSize: 11, color: '#555', marginRight: 6 },
  rating:      { fontSize: 11, fontWeight: '700', color: '#F59E0B' },
  goBtn:       { backgroundColor: '#059669', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  goTxt:       { fontSize: 11, fontWeight: '700', color: '#fff' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────
export const DiscoverScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuthStore();
  const { getMaxDistanceKm } = useSettingsStore();
  const [selectedVibe, setSelectedVibe]   = useState<string | null>(null);
  const [refreshing, setRefreshing]       = useState(false);
  const [activeMainTab, setActiveMainTab] = useState<'scopri'>('scopri');
  const [userSearch, setUserSearch]       = useState('');
  const [showUserSearch, setShowUserSearch] = useState(false);
  // Utenti reali dalla posizione
  const [nearbyUsers, setNearbyUsers]     = useState<any[]>([]);

  // nearbyEventsCount: placeholder badge, will come from real data later
  const nearbyEventsCount = 3;

  const scrollY = useRef(new Animated.Value(0)).current;

  // ── Carica utenti reali per posizione ─────────────────────────────────────
  const loadNearbyUsers = useCallback(async () => {
    if (!user?.id) return;
    try {
      // Mostra subito risultati dalla cache mentre acquisisce GPS fresco
      const cached = await AsyncStorage.getItem(LOCATION_CACHE_KEY);
      let coords: { latitude: number; longitude: number } | null = null;

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        // Usa HIGH accuracy per posizione attuale, non quella salvata la prima volta
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });
        coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        // Aggiorna la cache locale
        await AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(coords));
        // Aggiorna Firebase così gli altri ti trovano
        await updateUserLocation(user.id, coords.latitude, coords.longitude);
      } else if (cached) {
        // GPS non disponibile — usa la cache come fallback
        coords = JSON.parse(cached);
      }

      const radiusKm = getMaxDistanceKm() || 20;
      let rawUsers: any[] = [];

      if (coords) {
        rawUsers = await getNearbyUsers(user.id, coords.latitude, coords.longitude, radiusKm);
      } else {
        rawUsers = await ProfileService.getDiscoverUsers(user.id, 50);
      }

      const scored = rawUsers.map(u => {
        const sc = MatchingService.calculateUserCompatibility(user as any, u as any);
        return { ...u, compatPct: sc.overall };
      }).sort((a, b) => {
        if (a.isAvailableTonight !== b.isAvailableTonight) return a.isAvailableTonight ? -1 : 1;
        if (a.distanceKm !== undefined && b.distanceKm !== undefined) return a.distanceKm - b.distanceKm;
        return b.compatPct - a.compatPct;
      });

      setNearbyUsers(scored);
    } catch (e) {
      console.error('DiscoverScreen loadNearbyUsers:', e);
    }
  }, [user?.id, getMaxDistanceKm]);

  useFocusEffect(useCallback(() => {
    loadNearbyUsers();
  }, [loadNearbyUsers]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadNearbyUsers();
    setRefreshing(false);
  }, [loadNearbyUsers]);

  const headerOpacity = scrollY.interpolate({ inputRange: [0, 80], outputRange: [0, 1], extrapolate: 'clamp' });

  const filteredUsers = selectedVibe
    ? nearbyUsers.filter(u => {
        const vibe = VIBE_TAGS.find(v => v.id === selectedVibe);
        return u.interests?.some((i: any) => vibe && (i.category === vibe.id || i.name?.toLowerCase().includes(vibe.id)));
      })
    : nearbyUsers;

  // Ricerca utenti nella tab Scopri
  const searchedUsers = userSearch.trim().length >= 2
    ? nearbyUsers.filter(u => {
        const q = userSearch.toLowerCase();
        return (
          u.displayName?.toLowerCase().includes(q) ||
          u.username?.toLowerCase().includes(q) ||
          u.lookingFor?.toLowerCase().includes(q) ||
          u.nowAt?.toLowerCase().includes(q)
        );
      })
    : filteredUsers;

  return (
    <SafeAreaView style={s.safe}>
      {/* Sticky header */}
      <Animated.View style={[s.stickyHeader, { opacity: headerOpacity }]}>
        <Text style={s.stickyTitle}>Scopri</Text>
      </Animated.View>

      {/* Main tab switcher */}
      <View style={s.mainTabBar}>
        <TouchableOpacity
          style={[s.mainTab, activeMainTab === 'scopri' && s.mainTabActive]}
          onPress={() => setActiveMainTab('scopri')}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={[s.mainTabTxt, activeMainTab === 'scopri' && s.mainTabTxtActive]}>🔍 Scopri</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.mainTab, s.mainTabExplore]}
          onPress={() => navigation.navigate('Explore')}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Text style={s.mainTabTxtExplore}>
            📍 Luoghi & Eventi{nearbyEventsCount > 0 ? ` (${nearbyEventsCount})` : ''}
          </Text>
        </TouchableOpacity>
      </View>

      {/* ══════════ TAB: SCOPRI (unico tab attivo) ══════════ */}
      {activeMainTab === 'scopri' && (
        <Animated.ScrollView
          onScroll={Animated.event([{nativeEvent:{contentOffset:{y:scrollY}}}], {useNativeDriver:true})}
          scrollEventThrottle={16}
          contentContainerStyle={s.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#818CF8" />}
        >
          {/* Hero */}
          <View style={s.hero}>
            <LinearGradient colors={['#1E1B4B','#312E81']} style={s.heroBg}>
              <View style={s.heroLive}>
                <LiveDot />
                <Text style={s.heroLiveTxt}>{nearbyUsers.length > 0 ? `${nearbyUsers.length} persone attive nella tua zona` : 'Cerco persone vicino a te…'}</Text>
              </View>
              <Text style={s.heroTitle}>Cosa succede{' '}
                <Text style={{color:'#818CF8'}}>vicino a te</Text>?
              </Text>
              <Text style={s.heroSub}>Esplora vibe, luoghi e persone compatibili in questo momento</Text>
              <View style={s.heroActions}>
                <TouchableOpacity style={s.heroBtn} onPress={() => navigation.navigate('ItineraryGenerator')}>
                  <Ionicons name="sparkles" size={16} color="#fff" />
                  <Text style={s.heroBtnText}>Genera un'uscita</Text>
                </TouchableOpacity>
                <TouchableOpacity style={s.heroSearchBtn} onPress={() => setShowUserSearch(v => !v)}>
                  <Ionicons name="search" size={16} color="#fff" />
                </TouchableOpacity>
              </View>

              {/* Barra ricerca utenti */}
              {showUserSearch && (
                <View style={s.userSearchBar}>
                  <Ionicons name="person-outline" size={14} color="#888" />
                  <TextInput
                    style={s.userSearchInput}
                    placeholder="Cerca persone vicino a te..."
                    placeholderTextColor="#555"
                    value={userSearch}
                    onChangeText={setUserSearch}
                    autoFocus
                    returnKeyType="search"
                  />
                  {userSearch.length > 0 && (
                    <TouchableOpacity onPress={() => setUserSearch('')}>
                      <Ionicons name="close-circle" size={16} color="#555" />
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </LinearGradient>
          </View>

          {/* Vibe del momento */}
          <View style={s.section}>
            <SectionTitle emoji="🔥" title="Vibe del momento" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10,paddingRight:4}}>
              {VIBE_TAGS.map(tag => {
                const sel = selectedVibe === tag.id;
                return (
                  <TouchableOpacity key={tag.id}
                    style={[s.vibeTag, sel && { backgroundColor: tag.color, borderColor: tag.color }]}
                    onPress={() => setSelectedVibe(sel ? null : tag.id)}
                    activeOpacity={0.8}
                  >
                    <Text style={{fontSize:18}}>{tag.emoji}</Text>
                    <Text style={[s.vibeTagLabel, sel && {color:'#fff'}]}>{tag.label}</Text>
                    <View style={[s.vibeCount, { backgroundColor: sel ? 'rgba(255,255,255,0.3)' : tag.color+'22' }]}>
                      <LiveDot color={sel ? '#fff' : tag.color} />
                      <Text style={[s.vibeCountTxt, { color: sel ? '#fff' : tag.color }]}>{tag.active}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Persone compatibili */}
          <View style={s.section}>
            <SectionTitle emoji="👤" title={userSearch.trim().length >= 2 ? `Risultati per "${userSearch}"` : 'Persone compatibili'} onMore={userSearch.trim().length >= 2 ? undefined : () => navigation.navigate('Match')} />
            {userSearch.trim().length >= 2 && searchedUsers.length === 0 ? (
              <View style={s.userSearchEmpty}>
                <Text style={{fontSize:28,marginBottom:8}}>🔍</Text>
                <Text style={s.userSearchEmptyTxt}>Nessuna persona trovata per "{userSearch}"</Text>
              </View>
            ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingRight:4}}>
              {searchedUsers.map(u => (
                <TouchableOpacity key={u.id} style={s.userCard} activeOpacity={0.85} onPress={() => navigation.navigate('Match')}>
                  <View style={s.userCardTop}>
                    <View style={s.userAvatar}>
                      {u.avatarUrl
                        ? <Image source={{ uri: u.avatarUrl }} style={s.userAvatarImg} />
                        : <LinearGradient colors={['#2D1B69','#1E1B4B']} style={s.userAvatarImg}>
                            <Text style={{color:'#A78BFA',fontWeight:'800',fontSize:18}}>{u.displayName?.[0]}</Text>
                          </LinearGradient>
                      }
                    </View>
                    <View style={[s.compatBadge, { backgroundColor: u.compatPct >= 90 ? '#4ADE80' : u.compatPct >= 75 ? '#FBBF24' : '#818CF8' }]}>
                      <Text style={s.compatTxt}>{u.compatPct}%</Text>
                    </View>
                  </View>
                  <Text style={s.userName} numberOfLines={1}>{u.displayName}</Text>
                  <Text style={s.userDist}>📍 {u.distanceKm != null ? `${u.distanceKm}km` : '–'} · {u.nowAt ?? ''}</Text>
                  <View style={s.userLooking}>
                    <Text style={s.userLookingTxt} numberOfLines={1}>{u.lookingFor}</Text>
                  </View>
                </TouchableOpacity>
              ))}
          </ScrollView>
            )}
          </View>

          {/* Hot spots */}
          <View style={s.section}>
            <SectionTitle emoji="📍" title="Hot spots ora" onMore={() => navigation.navigate('Explore')} />
            {HOT_SPOTS.slice(0, 3).map(spot => (
              <TouchableOpacity key={spot.id} style={s.spotCard} activeOpacity={0.8}
                onPress={() => navigation.navigate('Explore')}
              >
                <View style={s.spotIco}><Text style={{fontSize:22}}>{spot.emoji}</Text></View>
                <View style={{flex:1}}>
                  <Text style={s.spotName}>{spot.name}</Text>
                  <Text style={s.spotVibe}>{spot.vibe}</Text>
                  <View style={s.spotTags}>
                    {spot.tags.map(t => <View key={t} style={s.spotTag}><Text style={s.spotTagTxt}>#{t}</Text></View>)}
                  </View>
                </View>
                <View style={s.spotRight}>
                  <View style={s.spotActive}><LiveDot /><Text style={s.spotActiveTxt}>{spot.active}</Text></View>
                  <Text style={s.spotDist}>{spot.dist}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>

          {/* Gruppi in tendenza */}
          <View style={s.section}>
            <SectionTitle emoji="📈" title="Gruppi in tendenza" onMore={() => navigation.navigate('Groups')} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:12,paddingRight:4}}>
              {TRENDING_GROUPS.map(g => (
                <TouchableOpacity key={g.id} style={s.trendCard} activeOpacity={0.85}
                  onPress={() => navigation.navigate('GroupDetail', { groupId: g.id })}
                >
                  <View style={s.trendRank}><Text style={s.trendRankTxt}>#{g.trendRank}</Text></View>
                  <Text style={{fontSize:28,marginBottom:8}}>{(g as any).emoji ?? '👥'}</Text>
                  <Text style={s.trendName} numberOfLines={2}>{g.name}</Text>
                  <View style={s.trendMeta}>
                    <Ionicons name="people-outline" size={12} color="#555" />
                    <Text style={s.trendMetaTxt}>{Array.isArray((g as any).memberIds) ? (g as any).memberIds.length : 0} membri</Text>
                  </View>
                  <View style={s.trendNew}><Text style={s.trendNewTxt}>+{g.newMembers} oggi</Text></View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Ispirazioni */}
          <View style={s.section}>
            <SectionTitle emoji="💡" title="Ispirazioni per stasera" />
            <View style={s.inspGrid}>
              {INSPIRATIONS.map((ins, i) => (
                <TouchableOpacity key={ins.id}
                  style={[s.inspCard, i % 3 === 0 && s.inspCardWide]}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('ItineraryGenerator')}
                >
                  <LinearGradient colors={ins.gradient} style={s.inspGrad}>
                    <View style={s.inspBadge}><Text style={s.inspBadgeTxt}>{ins.badge}</Text></View>
                    <Text style={{fontSize: i % 3 === 0 ? 36 : 28, marginBottom:8}}>{ins.emoji}</Text>
                    <Text style={s.inspTitle}>{ins.title}</Text>
                    <Text style={s.inspDesc}>{ins.desc}</Text>
                    <View style={s.inspAction}><Text style={s.inspActionTxt}>Genera →</Text></View>
                  </LinearGradient>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          <View style={{height:100}} />
        </Animated.ScrollView>
      )}

    </SafeAreaView>
  );
};

// Alias per compatibilità
export const LocalModeScreen = DiscoverScreen;
export default DiscoverScreen;

const s = StyleSheet.create({
  safe:          { flex:1, backgroundColor:'#080808' },
  stickyHeader:  { position:'absolute', top:0, left:0, right:0, zIndex:10, paddingTop:50, paddingBottom:10, paddingHorizontal:20, backgroundColor:'rgba(8,8,8,0.95)' },
  stickyTitle:   { fontSize:18, fontWeight:'800', color:'#fff' },
  mainTabBar:    { flexDirection:'row', backgroundColor:'#111', marginHorizontal:16, borderRadius:14, padding:3, marginBottom:4, marginTop:8 },
  mainTab:       { flex:1, paddingVertical:12, alignItems:'center', borderRadius:11, minHeight:44 },
  mainTabActive: { backgroundColor:'#1E1E1E' },
  mainTabExplore:{ flex:1, paddingVertical:12, alignItems:'center', borderRadius:11, minHeight:44, backgroundColor:'#0F2D1F', borderWidth:1, borderColor:'#4ADE8033' },
  mainTabTxt:    { fontSize:13, fontWeight:'600', color:'#555' },
  mainTabTxtActive:{ color:'#F0F0F0' },
  mainTabTxtExplore:{ fontSize:13, fontWeight:'700', color:'#4ADE80' },
  scroll:        { paddingTop:16 },
  hero:          { marginHorizontal:16, marginBottom:20, borderRadius:24, overflow:'hidden' },
  heroBg:        { padding:24 },
  heroLive:      { flexDirection:'row', alignItems:'center', gap:8, marginBottom:12 },
  heroLiveTxt:   { fontSize:12, color:'#4ADE80', fontWeight:'700' },
  heroTitle:     { fontSize:26, fontWeight:'800', color:'#fff', marginBottom:8, lineHeight:32 },
  heroSub:       { fontSize:14, color:'rgba(255,255,255,0.55)', lineHeight:20, marginBottom:18 },
  heroBtn:       { flexDirection:'row', alignItems:'center', gap:8, backgroundColor:'rgba(255,255,255,0.15)', borderRadius:14, paddingHorizontal:16, paddingVertical:12, alignSelf:'flex-start', borderWidth:1, borderColor:'rgba(255,255,255,0.2)' },
  heroBtnText:   { fontSize:14, fontWeight:'700', color:'#fff' },
  section:       { marginBottom:28, paddingHorizontal:16 },
  vibeTag:       { flexDirection:'row', alignItems:'center', gap:7, paddingHorizontal:14, paddingVertical:10, borderRadius:24, backgroundColor:'#141414', borderWidth:1.5, borderColor:'#222' },
  vibeTagLabel:  { fontSize:14, fontWeight:'700', color:'#888' },
  vibeCount:     { flexDirection:'row', alignItems:'center', gap:4, borderRadius:10, paddingHorizontal:8, paddingVertical:3 },
  vibeCountTxt:  { fontSize:11, fontWeight:'800' },
  userCard:      { width:140, backgroundColor:'#111', borderRadius:18, padding:14, borderWidth:1, borderColor:'#1E1E1E' },
  userCardTop:   { position:'relative', marginBottom:10 },
  userAvatar:    { width:56, height:56, borderRadius:28, overflow:'hidden' },
  userAvatarImg: { width:56, height:56, borderRadius:28, alignItems:'center', justifyContent:'center' },
  compatBadge:   { position:'absolute', bottom:-4, right:-4, borderRadius:10, paddingHorizontal:6, paddingVertical:2, borderWidth:2, borderColor:'#111' },
  compatTxt:     { fontSize:10, fontWeight:'900', color:'#000' },
  userName:      { fontSize:14, fontWeight:'700', color:'#F0F0F0', marginBottom:3 },
  userDist:      { fontSize:11, color:'#555', marginBottom:6 },
  userLooking:   { backgroundColor:'#1A1A1A', borderRadius:8, paddingHorizontal:8, paddingVertical:4 },
  userLookingTxt:{ fontSize:11, color:'#888' },
  spotCard:      { flexDirection:'row', alignItems:'center', gap:14, backgroundColor:'#111', borderRadius:18, padding:16, marginBottom:10, borderWidth:1, borderColor:'#1E1E1E' },
  spotIco:       { width:50, height:50, borderRadius:16, backgroundColor:'#1E1B4B', alignItems:'center', justifyContent:'center' },
  spotName:      { fontSize:15, fontWeight:'700', color:'#F0F0F0', marginBottom:3 },
  spotVibe:      { fontSize:12, color:'#818CF8', marginBottom:6 },
  spotTags:      { flexDirection:'row', gap:6 },
  spotTag:       { backgroundColor:'#1A1A1A', borderRadius:6, paddingHorizontal:6, paddingVertical:2 },
  spotTagTxt:    { fontSize:10, color:'#555' },
  spotRight:     { alignItems:'flex-end', gap:6 },
  spotActive:    { flexDirection:'row', alignItems:'center', gap:4 },
  spotActiveTxt: { fontSize:13, fontWeight:'700', color:'#4ADE80' },
  spotDist:      { fontSize:11, color:'#555' },
  trendCard:     { width:150, backgroundColor:'#111', borderRadius:18, padding:16, borderWidth:1, borderColor:'#1E1E1E' },
  trendRank:     { backgroundColor:'#A78BFA22', borderRadius:8, paddingHorizontal:8, paddingVertical:3, alignSelf:'flex-start', marginBottom:10 },
  trendRankTxt:  { fontSize:11, fontWeight:'800', color:'#A78BFA' },
  trendName:     { fontSize:13, fontWeight:'700', color:'#F0F0F0', marginBottom:8, lineHeight:18 },
  trendMeta:     { flexDirection:'row', alignItems:'center', gap:4, marginBottom:8 },
  trendMetaTxt:  { fontSize:12, color:'#555' },
  trendNew:      { backgroundColor:'#14532D', borderRadius:8, paddingHorizontal:8, paddingVertical:3, alignSelf:'flex-start' },
  trendNewTxt:   { fontSize:10, fontWeight:'700', color:'#4ADE80' },
  inspGrid:      { flexDirection:'row', flexWrap:'wrap', gap:10 },
  inspCard:      { width:(width - 42) / 2, borderRadius:20, overflow:'hidden' },
  inspCardWide:  { width:width - 32 },
  inspGrad:      { padding:18, minHeight:140 },
  inspBadge:     { backgroundColor:'rgba(255,255,255,0.18)', borderRadius:7, paddingHorizontal:8, paddingVertical:3, alignSelf:'flex-start', marginBottom:10 },
  inspBadgeTxt:  { fontSize:9, fontWeight:'800', color:'#fff', letterSpacing:0.5 },
  inspTitle:     { fontSize:15, fontWeight:'800', color:'#fff', marginBottom:4 },
  inspDesc:      { fontSize:12, color:'rgba(255,255,255,0.5)', marginBottom:12 },
  inspAction:    { alignSelf:'flex-start', backgroundColor:'rgba(255,255,255,0.15)', borderRadius:10, paddingHorizontal:10, paddingVertical:5 },
  inspActionTxt: { fontSize:12, fontWeight:'700', color:'#fff' },
  // Tab eventi styles
  evControls:    { backgroundColor:'#080808', paddingHorizontal:16, paddingTop:12, paddingBottom:4 },
  searchBar:     { flexDirection:'row', alignItems:'center', gap:8, backgroundColor:'#111', borderRadius:14, paddingHorizontal:14, paddingVertical:10, borderWidth:1, borderColor:'#1E1E1E', marginBottom:10 },
  searchInput:   { flex:1, fontSize:14, color:'#F0F0F0' },
  radiusRow:     { flexDirection:'row', alignItems:'center', gap:6, marginBottom:6 },
  radiusLabel:   { fontSize:13, fontWeight:'600', color:'#888', marginRight:4 },
  rChip:         { paddingHorizontal:12, paddingVertical:6, borderRadius:16, backgroundColor:'#111', borderWidth:1.5, borderColor:'#1E1E1E' },
  rChipActive:   { backgroundColor:'#065F46', borderColor:'#059669' },
  rTxt:          { fontSize:12, fontWeight:'600', color:'#666' },
  rTxtActive:    { color:'#fff' },
  evContent:     { paddingHorizontal:16, paddingTop:16 },
  catChip:       { flexDirection:'row', alignItems:'center', gap:5, paddingHorizontal:12, paddingVertical:7, borderRadius:16, backgroundColor:'#111', borderWidth:1.5, borderColor:'#1E1E1E' },
  catChipActive: { backgroundColor:'#059669', borderColor:'#059669' },
  catTxt:        { fontSize:12, fontWeight:'600', color:'#666' },
  catTxtActive:  { color:'#fff' },
  catBadge:      { backgroundColor:'#4ADE8033', borderRadius:8, paddingHorizontal:5, paddingVertical:1 },
  catBadgeTxt:   { fontSize:9, fontWeight:'800', color:'#4ADE80' },
  grid:          { flexDirection:'row', flexWrap:'wrap', gap:12 },
  eventsBanner:      { flexDirection:'row', alignItems:'center', gap:10, backgroundColor:'#0F3D1F', borderRadius:14, padding:14, marginTop:12, borderWidth:1, borderColor:'#4ADE8033' },
  eventsBannerDot:   { width:10, height:10, borderRadius:5, backgroundColor:'#4ADE80' },
  eventsBannerTitle: { fontSize:13, fontWeight:'700', color:'#4ADE80', marginBottom:2 },
  eventsBannerSub:   { fontSize:11, color:'#4ADE8099' },
  empty:         { alignItems:'center', paddingVertical:48 },
  heroActions:   { flexDirection:'row', alignItems:'center', gap:10 },
  heroSearchBtn: { width:40, height:40, borderRadius:20, backgroundColor:'rgba(255,255,255,0.15)', alignItems:'center', justifyContent:'center', borderWidth:1, borderColor:'rgba(255,255,255,0.2)' },
  userSearchBar: { flexDirection:'row', alignItems:'center', gap:8, backgroundColor:'rgba(0,0,0,0.35)', borderRadius:14, paddingHorizontal:12, paddingVertical:10, marginTop:12, borderWidth:1, borderColor:'rgba(255,255,255,0.1)' },
  userSearchInput: { flex:1, fontSize:14, color:'#F0F0F0' },
  userSearchEmpty: { alignItems:'center', paddingVertical:28 },
  userSearchEmptyTxt: { fontSize:13, color:'#555', textAlign:'center' },
  emptyTitle:    { fontSize:15, fontWeight:'700', color:'#888', marginBottom:4 },
  emptySub:      { fontSize:12, color:'#555', marginBottom:16, textAlign:'center' },
  emptyBtn:      { backgroundColor:'#1E1B4B', borderRadius:12, paddingHorizontal:16, paddingVertical:10 },
  emptyBtnTxt:   { fontSize:13, fontWeight:'700', color:'#818CF8' },
});