// MatchScreen.tsx — v5
// ✅ Mostra TUTTI gli utenti (non solo disponibili stasera)
// ✅ Ordinati per distanza: chi è più vicino appare per primo
// ✅ Chi non ha posizione condivisa va in fondo (non escluso)
// ✅ GPS acquisito ad ogni focus, salvato su Firebase
// ✅ Ricerca: nome, username, bio, interessi con debounce

import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Image, Dimensions, Animated, TextInput, RefreshControl,
  StatusBar, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore, useFriendsStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { ProfileService } from '@services/firebase';
import { getOrCreateChat } from '@services/firebase/chatService';
import { getAllUsersForDiscover } from '@services/firebase/friendshipExtensions';
import { updateUserLocation } from '@services/firebase/profileService';
import { MatchingService } from '@services/matching/matchingService';
import { subscribeToPresence } from '@services/chat/presenceService';
import type { User } from '@types';

const LOCATION_CACHE_KEY = 'scopri_last_location';
const { width } = Dimensions.get('window');
const CARD_W = (width - 48) / 2;

// ─── Palette ───────────────────────────────────────────────────────────────────
const C = {
  bg:        '#06060A',
  surface:   '#0E0E16',
  card:      '#12121C',
  border:    '#1E1E2E',
  purple:    '#7C5CEF',
  purpleHi:  '#B49BFF',
  purpleDim: 'rgba(124,92,239,0.12)',
  gold:      '#F59E0B',
  goldDim:   'rgba(245,158,11,0.12)',
  green:     '#34D399',
  greenDim:  'rgba(52,211,153,0.12)',
  text:      '#F4F0FF',
  textSub:   '#6B6B8A',
  textMute:  '#2A2A3E',
  red:       '#F87171',
};

const STATUS: Record<string, { label: string; color: string; bg: string }> = {
  solo:                { label: 'Disponibile',  color: '#B49BFF', bg: 'rgba(124,92,239,0.15)' },
  has_group:           { label: 'In gruppo',    color: '#34D399', bg: 'rgba(52,211,153,0.12)' },
  looking_for_friends: { label: 'Cerca amici',  color: '#F59E0B', bg: 'rgba(245,158,11,0.12)' },
  seeking_friends:     { label: 'Cerca amici',  color: '#F59E0B', bg: 'rgba(245,158,11,0.12)' },
};

type FriendState = 'none' | 'sent' | 'friends';
interface Scored { user: User; score: number; distanceKm?: number; friendState: FriendState; }

const scoreColor = (v: number) => v >= 75 ? C.green : v >= 50 ? C.gold : C.purpleHi;
const scoreBg    = (v: number) => v >= 75 ? C.greenDim : v >= 50 ? C.goldDim : C.purpleDim;

// ─── LiveRing ──────────────────────────────────────────────────────────────────
const LiveRing: React.FC<{ size?: number }> = ({ size = 10 }) => {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 1000, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 1000, useNativeDriver: true }),
    ])).start();
  }, []);
  const ring = size * 2.6;
  return (
    <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{
        position: 'absolute', width: ring, height: ring, borderRadius: ring / 2,
        backgroundColor: C.green,
        opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.35] }),
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) }],
      }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: C.green }} />
    </View>
  );
};

// ─── ScoreBadge ────────────────────────────────────────────────────────────────
const ScoreBadge: React.FC<{ score: number }> = ({ score }) => {
  const color = scoreColor(score);
  const bg    = scoreBg(score);
  return (
    <View style={[sb.wrap, { backgroundColor: bg, borderColor: color + '55' }]}>
      <Text style={[sb.txt, { color }]}>{score}<Text style={sb.pct}>%</Text></Text>
    </View>
  );
};
const sb = StyleSheet.create({
  wrap: { borderRadius: 10, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1 },
  txt:  { fontSize: 12, fontWeight: '900' },
  pct:  { fontSize: 9, fontWeight: '700' },
});

// ─── GridCard ──────────────────────────────────────────────────────────────────
const GridCard: React.FC<{
  item: Scored; onPress: () => void; onMessage: () => void; index: number;
}> = ({ item, onPress, onMessage, index }) => {
  const { user: u, score, distanceKm, friendState } = item;
  const status = STATUS[u.status ?? ''];
  const anim = useRef(new Animated.Value(0)).current;
  const [isOnline, setIsOnline] = useState(false);

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1, duration: 380, delay: index * 55, useNativeDriver: true,
    }).start();
  }, []);

  useEffect(() => {
    const unsub = subscribeToPresence(u.id, p => setIsOnline(p.online));
    return unsub;
  }, [u.id]);

  return (
    <Animated.View style={{
      width: CARD_W,
      opacity: anim,
      transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }],
    }}>
      <TouchableOpacity style={gc.card} onPress={onPress} activeOpacity={0.85}>
        {u.avatarUrl
          ? <Image source={{ uri: u.avatarUrl }} style={gc.avatar} />
          : (
            <LinearGradient colors={['#1A1035', '#2D1B69']} style={[gc.avatar, gc.avatarEmpty]}>
              <Text style={gc.initial}>{u.displayName?.charAt(0)?.toUpperCase() ?? '?'}</Text>
            </LinearGradient>
          )
        }
        <LinearGradient
          colors={['transparent', 'rgba(6,6,10,0.5)', 'rgba(6,6,10,0.97)']}
          style={gc.overlay}
        />
        {/* Top row */}
        <View style={gc.topRow}>
          {isOnline
            ? <View style={gc.onlineDot} />
            : u.isAvailableTonight ? <LiveRing size={7} /> : null
          }
          <View style={{ flex: 1 }} />
          <ScoreBadge score={score} />
        </View>
        {/* Distance */}
        {distanceKm !== undefined && (
          <View style={gc.distBadge}>
            <Ionicons name="navigate" size={9} color={C.purpleHi} />
            <Text style={gc.distTxt}>{distanceKm < 1 ? '<1' : distanceKm.toFixed(1)} km</Text>
          </View>
        )}
        {/* Info */}
        <View style={gc.info}>
          <Text style={gc.name} numberOfLines={1}>{u.displayName}</Text>
          {u.username ? (
            <Text style={gc.username} numberOfLines={1}>@{u.username}</Text>
          ) : null}
          {status && (
            <View style={[gc.statusPill, { backgroundColor: status.bg }]}>
              <Text style={[gc.statusTxt, { color: status.color }]}>{status.label}</Text>
            </View>
          )}
          {friendState === 'friends' && (
            <TouchableOpacity style={gc.msgBtn} onPress={onMessage}>
              <Ionicons name="chatbubble-ellipses" size={11} color={C.purpleHi} />
              <Text style={gc.msgBtnTxt}>Messaggio</Text>
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const gc = StyleSheet.create({
  card:       { borderRadius: 20, overflow: 'hidden', backgroundColor: C.card, borderWidth: 1, borderColor: C.border },
  avatar:     { width: '100%', aspectRatio: 0.75 },
  avatarEmpty:{ alignItems: 'center', justifyContent: 'center' },
  initial:    { fontSize: 44, fontWeight: '900', color: C.purpleHi },
  overlay:    { position: 'absolute', left: 0, right: 0, bottom: 0, height: '70%' },
  topRow:     { position: 'absolute', top: 10, left: 10, right: 10, flexDirection: 'row', alignItems: 'center' },
  onlineDot:  { width: 10, height: 10, borderRadius: 5, backgroundColor: C.green, borderWidth: 1.5, borderColor: 'rgba(0,0,0,0.5)', shadowColor: C.green, shadowOpacity: 0.8, shadowRadius: 4, elevation: 4 },
  distBadge:  { position: 'absolute', bottom: 96, left: 10, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(6,6,10,0.78)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1, borderColor: 'rgba(124,92,239,0.25)' },
  distTxt:    { fontSize: 9.5, color: C.purpleHi, fontWeight: '700' },
  info:       { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 11 },
  name:       { fontSize: 14, fontWeight: '800', color: '#fff', letterSpacing: -0.3 },
  username:   { fontSize: 10.5, color: C.textSub, marginTop: 1, marginBottom: 5 },
  statusPill: { alignSelf: 'flex-start', borderRadius: 7, paddingHorizontal: 7, paddingVertical: 2, marginBottom: 6 },
  statusTxt:  { fontSize: 10, fontWeight: '700' },
  msgBtn:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(124,92,239,0.2)', borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5, alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(124,92,239,0.35)' },
  msgBtnTxt:  { fontSize: 11, fontWeight: '700', color: C.purpleHi },
});

// ─── Main ──────────────────────────────────────────────────────────────────────
export const MatchScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user }             = useAuthStore();
  const { friends }          = useFriendsStore();
  const { settings, isLoaded: settingsLoaded } = useSettingsStore();
  const maxDistanceKm = settings.maxDistanceKm;
  const friendIds            = useMemo(() => new Set(friends.map(f => f.id)), [friends]);
  const friendIdsRef         = useRef(friendIds);

  const [users, setUsers]               = useState<Scored[]>([]);
  const [loading, setLoading]           = useState(true);
  const [refreshing, setRefreshing]     = useState(false);
  const [search, setSearch]             = useState('');
  const [error, setError]               = useState<string | null>(null);
  const [locationDenied, setLocationDenied] = useState(false);
  const [myLocation, setMyLocation]     = useState<{ latitude: number; longitude: number } | null>(null);
  const [usernameResults, setUsernameResults] = useState<User[] | null>(null);
  const [searchingUsername, setSearchingUsername] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [onlineIds, setOnlineIds]       = useState<Set<string>>(new Set());
  const onlineUnsubsRef                 = useRef<Map<string, () => void>>(new Map());

  // Mantieni ref aggiornato senza triggerare re-render di loadUsers
  useEffect(() => { friendIdsRef.current = friendIds; }, [friendIds]);

  // Sottoscrivi presenza per ogni utente caricato
  useEffect(() => {
    const currentUnsubs = onlineUnsubsRef.current;
    const currentIds = new Set(currentUnsubs.keys());
    const newIds = new Set(users.map(u => u.user.id));

    // Rimuovi subscriptions per utenti non più presenti
    currentIds.forEach(id => {
      if (!newIds.has(id)) {
        currentUnsubs.get(id)?.();
        currentUnsubs.delete(id);
      }
    });

    // Aggiungi subscriptions per nuovi utenti
    users.forEach(({ user: u }) => {
      if (!currentUnsubs.has(u.id)) {
        const unsub = subscribeToPresence(u.id, (p) => {
          setOnlineIds(prev => {
            const next = new Set(prev);
            if (p.online) next.add(u.id);
            else next.delete(u.id);
            return next;
          });
        });
        currentUnsubs.set(u.id, unsub);
      }
    });

    return () => {
      currentUnsubs.forEach(unsub => unsub());
      currentUnsubs.clear();
    };
  }, [users]);

  const headerFade       = useRef(new Animated.Value(0)).current;
  const listFade         = useRef(new Animated.Value(0)).current;
  const usernameDebounce = useRef<ReturnType<typeof setTimeout>>();

  // ── GPS: sempre fresco ad ogni focus ──────────────────────────────────────
  const acquireLocation = async (): Promise<{ latitude: number; longitude: number } | null> => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationDenied(true);
        const cached = await AsyncStorage.getItem(LOCATION_CACHE_KEY);
        if (cached) {
          const coords = JSON.parse(cached);
          setMyLocation(coords);
          return coords;
        }
        return null;
      }
      setLocationDenied(false);

      // Prova dalla cache prima (mostra subito i risultati senza aspettare GPS)
      const cached = await AsyncStorage.getItem(LOCATION_CACHE_KEY);
      if (cached) {
        const cachedCoords = JSON.parse(cached);
        setMyLocation(cachedCoords);
        // Aggiorna in background con posizione fresca
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
          .then(loc => {
            const fresh = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
            setMyLocation(fresh);
            AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
            if (user?.id) updateUserLocation(user.id, fresh.latitude, fresh.longitude).catch(() => {});
          })
          .catch(() => {});
        return cachedCoords;
      }

      // Prima volta: aspetta il GPS
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      await AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(coords));
      setMyLocation(coords);
      if (user?.id) updateUserLocation(user.id, coords.latitude, coords.longitude).catch(() => {});
      return coords;
    } catch {
      try {
        const cached = await AsyncStorage.getItem(LOCATION_CACHE_KEY);
        if (cached) {
          const coords = JSON.parse(cached);
          setMyLocation(coords);
          return coords;
        }
      } catch {}
      return null;
    }
  };

  // ── Ricerca username con debounce ──────────────────────────────────────────
  useEffect(() => {
    if (usernameDebounce.current) clearTimeout(usernameDebounce.current);
    const q = search.trim();
    if (!q || !user?.id) { setUsernameResults(null); return; }
    setSearchingUsername(true);
    usernameDebounce.current = setTimeout(async () => {
      try {
        const res = await ProfileService.searchAllUsers(q, user.id, 30);
        setUsernameResults(res);
      } catch { setUsernameResults(null); }
      finally { setSearchingUsername(false); }
    }, 350);
    return () => { if (usernameDebounce.current) clearTimeout(usernameDebounce.current); };
  }, [search, user?.id]);

  // ── Carica utenti ──────────────────────────────────────────────────────────
  const loadUsers = useCallback(async () => {
    if (!user?.id || !settingsLoaded) return;
    setLoading(true); setError(null);
    try {
      const coords   = await acquireLocation();
      const radiusKm = maxDistanceKm ?? 20;

      // Con GPS: vicini prima, poi tutti gli altri
      // Senza GPS: tutti, ordinati per lastActive
      const rawUsers = await getAllUsersForDiscover(
        user.id,
        coords?.latitude,
        coords?.longitude,
        radiusKm,
      );

      // Calcola affinità
      const scored: Scored[] = rawUsers.map(u => {
        const sc = MatchingService.calculateUserCompatibility(user as any, u as any);
        const friendState: FriendState = friendIdsRef.current.has(u.id) ? 'friends' : 'none';
        return { user: u as any, score: sc.overall, distanceKm: u.distanceKm, friendState };
      });

      setUsers(scored);

      Animated.parallel([
        Animated.timing(headerFade, { toValue: 1, duration: 280, useNativeDriver: true }),
        Animated.timing(listFade,   { toValue: 1, duration: 400, delay: 80, useNativeDriver: true }),
      ]).start();
    } catch (e: any) {
      setError(e.message ?? 'Errore nel caricamento.');
    } finally {
      setLoading(false); setRefreshing(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, settingsLoaded, maxDistanceKm]);  // ← maxDistanceKm: riesegue quando cambia il raggio

  useFocusEffect(useCallback(() => {
    headerFade.setValue(0); listFade.setValue(0);
    loadUsers();
  }, [loadUsers]));

  const onRefresh = () => { setRefreshing(true); loadUsers(); };

  // ── Messaggio diretto ──────────────────────────────────────────────────────
  const handleDirectMessage = async (target: User) => {
    if (!user?.id) return;
    try {
      const chat = await getOrCreateChat(user.id, target.id, true);
      navigation.navigate('ChatDetail', {
        chatId: chat.id, chatName: target.displayName,
        otherUserId: target.id, otherUserAvatar: target.avatarUrl, isFriend: true,
      });
    } catch (e: any) { setError(e.message); }
  };

  // ── Filtered — home: solo vicini; ricerca: tutti ─────────────────────────
  const filtered = useMemo(() => {
    const q = search.trim();

    if (q) {
      // RICERCA ATTIVA → cerca su TUTTI, indipendentemente dallo stato online
      if (usernameResults !== null) {
        return usernameResults.map(u => {
          const ex = users.find(s => s.user.id === u.id);
          if (ex) return ex;
          const sc = MatchingService.calculateUserCompatibility(user as any, u as any);
          return { user: u, score: sc.overall, distanceKm: undefined, friendState: (friendIdsRef.current.has(u.id) ? 'friends' : 'none') as FriendState };
        });
      }
      const lower = q.toLowerCase();
      return users.filter(({ user: u }) =>
        u.displayName?.toLowerCase().includes(lower) ||
        u.username?.toLowerCase().includes(lower) ||
        u.bio?.toLowerCase().includes(lower) ||
        u.interests?.some((i: any) => i.name?.toLowerCase().includes(lower))
      );
    }

    // HOME (nessuna ricerca) → solo chi è ONLINE e ha posizione (vicini)
    if (myLocation) {
      return users.filter(u => u.distanceKm !== undefined && onlineIds.has(u.user.id));
    }

    // GPS non attivo → solo chi è ONLINE
    return users.filter(u => onlineIds.has(u.user.id));
  }, [users, search, usernameResults, myLocation, friendIds, user, onlineIds]);

  const isSearching  = search.trim().length > 0;
  const radiusKm     = maxDistanceKm ?? 20;
  // Utenti disponibili stasera — mostrati come strip orizzontale in cima, ma
  // nella griglia principale compaiono tutti (ordinati per distanza)
  const available    = filtered.filter(u => u.user.isAvailableTonight);
  const withLocation = filtered.filter(u => u.distanceKm !== undefined);
  const noLocation   = filtered.filter(u => u.distanceKm === undefined);

  // ── Grid ───────────────────────────────────────────────────────────────────
  const renderGrid = (list: Scored[], offset = 0) => {
    const rows: Scored[][] = [];
    for (let i = 0; i < list.length; i += 2) rows.push(list.slice(i, i + 2));
    return rows.map((row, ri) => (
      <View key={ri} style={s.gridRow}>
        {row.map((item, ci) => (
          <GridCard
            key={item.user.id} item={item}
            index={offset + ri * 2 + ci}
            onPress={() => navigation.navigate('UserProfile', { userId: item.user.id })}
            onMessage={() => handleDirectMessage(item.user)}
          />
        ))}
        {row.length === 1 && <View style={{ width: CARD_W }} />}
      </View>
    ));
  };

  // ── Loading screen ─────────────────────────────────────────────────────────
  if (loading && !refreshing) return (
    <View style={s.loaderWrap}>
      <StatusBar barStyle="light-content" />
      <View style={s.loaderInner}>
        <ActivityIndicator color={C.purple} size="large" />
        <Text style={s.loaderTxt}>{locationDenied ? 'Carico utenti…' : 'Cerco persone vicine…'}</Text>
        <View style={s.loaderRadius}>
          <Ionicons name="navigate" size={11} color={C.purpleHi} />
          <Text style={s.loaderRadiusTxt}>Raggio preferito: {radiusKm} km</Text>
        </View>
      </View>
    </View>
  );

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" />

      {/* ── HEADER ── */}
      <Animated.View style={[s.header, { opacity: headerFade }]}>
        <View style={s.headerTop}>
          <View style={s.headerLeft}>
            <Text style={s.title}>Scopri</Text>
            <View style={s.metaRow}>
              <Ionicons
                name={myLocation ? 'navigate' : 'navigate-outline'}
                size={10}
                color={myLocation ? C.green : C.textSub}
              />
              <Text style={[s.metaTxt, myLocation && { color: C.green }]}>
                {myLocation
                  ? `${filtered.length} online vicino a te`
                  : 'GPS non attivo'}
              </Text>
              {!myLocation && <Text style={s.metaDot}>·</Text>}
              {!myLocation && <Text style={s.metaTxt}>{users.length} persone</Text>}
              {available.length > 0 && (
                <>
                  <Text style={s.metaDot}>·</Text>
                  <View style={s.livePill}>
                    <LiveRing size={5} />
                    <Text style={s.livePillTxt}>{available.length} stasera</Text>
                  </View>
                </>
              )}
            </View>
          </View>
          <TouchableOpacity style={s.refreshBtn} onPress={loadUsers}>
            <Ionicons name="location-outline" size={18} color={myLocation ? C.green : C.textSub} />
          </TouchableOpacity>
        </View>

        {/* Banners */}
        {error && (
          <View style={s.errorBar}>
            <Ionicons name="warning-outline" size={12} color={C.red} />
            <Text style={s.errorTxt}>{error}</Text>
            <TouchableOpacity onPress={() => setError(null)}>
              <Ionicons name="close" size={12} color={C.red} />
            </TouchableOpacity>
          </View>
        )}
        {locationDenied && (
          <View style={s.infoBanner}>
            <Ionicons name="location-outline" size={12} color={C.gold} />
            <Text style={s.infoBannerTxt}>GPS non disponibile — mostro tutti gli utenti, abilita il GPS per vedere i più vicini prima</Text>
          </View>
        )}

        {/* Search */}
        <View style={[s.searchBox, searchFocused && s.searchBoxFocused]}>
          {searchingUsername
            ? <ActivityIndicator size="small" color={C.purple} style={{ marginRight: 10 }} />
            : <Ionicons
                name="search-outline" size={16}
                color={searchFocused ? C.purpleHi : C.textSub}
                style={{ marginRight: 10 }}
              />
          }
          <TextInput
            style={s.searchInput}
            placeholder="Nome, username, interessi…"
            placeholderTextColor={C.textSub}
            value={search}
            onChangeText={setSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            selectionColor={C.purple}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(''); setUsernameResults(null); }}>
              <Ionicons name="close-circle" size={16} color={C.textSub} />
            </TouchableOpacity>
          )}
        </View>
      </Animated.View>

      {/* ── CONTENT ── */}
      <Animated.ScrollView
        style={{ opacity: listFade }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.purple} />}
      >
        {filtered.length === 0 ? (
          <View style={s.empty}>
            <Text style={s.emptyEmoji}>{isSearching ? '🔍' : myLocation ? '📍' : '🧭'}</Text>
            <Text style={s.emptyTitle}>
              {isSearching ? 'Nessun risultato' : myLocation ? 'Nessuno online vicino a te' : 'Nessuno online'}
            </Text>
            <Text style={s.emptySub}>
              {isSearching
                ? `Nessun utente trovato per "${search.trim()}"`
                : myLocation
                  ? `Nessuno online nelle vicinanze.\nProva ad aumentare il raggio nelle Impostazioni\no cerca tutti gli utenti dalla barra qui sopra.`
                  : 'Nessun utente online al momento.\nCerca un utente specifico dalla barra di ricerca.'
              }
            </Text>
            {!isSearching && (
              <TouchableOpacity style={s.settingsLink} onPress={() => navigation.navigate('Settings')}>
                <Ionicons name="settings-outline" size={14} color={C.purpleHi} />
                <Text style={s.settingsLinkTxt}>
                  {myLocation ? 'Aumenta il raggio' : 'Apri Impostazioni'}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          <>
            {/* ── VICINI A TE (strip orizzontale dei disponibili stasera) ── */}
            {available.length > 0 && !isSearching && (
              <View style={s.tonightSection}>
                <View style={s.sectionHeader}>
                  <LiveRing size={7} />
                  <Text style={s.sectionTitle}>Disponibili stasera</Text>
                  <View style={s.countBadge}>
                    <Text style={s.countBadgeTxt}>{available.length}</Text>
                  </View>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tonightScroll}>
                  {available.map(item => (
                    <TouchableOpacity
                      key={item.user.id}
                      style={s.tonightCard}
                      onPress={() => navigation.navigate('UserProfile', { userId: item.user.id })}
                      activeOpacity={0.85}
                    >
                      {item.user.avatarUrl ? (
                        <Image source={{ uri: item.user.avatarUrl }} style={s.tonightAvatar} />
                      ) : (
                        <LinearGradient colors={['#1A1035', '#2D1B69']} style={[s.tonightAvatar, { alignItems: 'center', justifyContent: 'center' }]}>
                          <Text style={{ fontSize: 20, fontWeight: '800', color: C.purpleHi }}>
                            {item.user.displayName?.charAt(0)?.toUpperCase() ?? '?'}
                          </Text>
                        </LinearGradient>
                      )}
                      <View style={s.tonightOnline} />
                      <Text style={s.tonightName} numberOfLines={1}>{item.user.displayName?.split(' ')[0]}</Text>
                      {item.distanceKm !== undefined
                        ? <Text style={s.tonightSub}>{item.distanceKm < 1 ? '<1km' : `${item.distanceKm.toFixed(0)}km`}</Text>
                        : <Text style={[s.tonightSub, { color: C.green }]}>Vicino</Text>
                      }
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            {/* ── GRIGLIA PRINCIPALE: tutti, ordinati per distanza ── */}
            <View style={s.othersSection}>
              <View style={s.sectionHeader}>
                <Ionicons name="navigate" size={14} color={myLocation ? C.green : C.textSub} />
                <Text style={s.sectionTitle}>
                  {isSearching
                    ? `Risultati ricerca · ${filtered.length}`
                    : myLocation
                      ? `Online vicino a te · ${filtered.length}`
                      : `Online ora · ${filtered.length}`}
                </Text>
                {!isSearching && (
                  <TouchableOpacity style={s.settingsBtn} onPress={() => navigation.navigate('Settings')}>
                    <Ionicons name="options-outline" size={13} color={C.textSub} />
                  </TouchableOpacity>
                )}
              </View>

              {/* Nota quando non c'è GPS */}
              {!myLocation && !locationDenied && !isSearching && (
                <View style={s.noGpsBanner}>
                  <Ionicons name="information-circle-outline" size={14} color={C.textSub} />
                  <Text style={s.noGpsBannerTxt}>Abilita il GPS per vedere prima le persone vicine a te</Text>
                </View>
              )}

              {renderGrid(filtered)}
            </View>
          </>
        )}
      </Animated.ScrollView>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:         { flex: 1, backgroundColor: C.bg },

  loaderWrap:   { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  loaderInner:  { alignItems: 'center', gap: 14 },
  loaderTxt:    { fontSize: 15, color: C.textSub, fontWeight: '600' },
  loaderRadius: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: C.purpleDim, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: C.purple + '30' },
  loaderRadiusTxt: { fontSize: 12, color: C.purpleHi, fontWeight: '700' },

  header:       { paddingTop: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.border, paddingHorizontal: 20 },
  headerTop:    { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 12 },
  headerLeft:   { flex: 1 },
  title:        { fontSize: 34, fontWeight: '900', color: C.text, letterSpacing: -1, lineHeight: 38 },
  metaRow:      { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  metaTxt:      { fontSize: 11.5, color: C.textSub, fontWeight: '600' },
  metaDot:      { fontSize: 11, color: C.textMute },
  livePill:     { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.greenDim, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: C.green + '30' },
  livePillTxt:  { fontSize: 10.5, color: C.green, fontWeight: '700' },
  refreshBtn:   { width: 40, height: 40, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center', marginTop: 2 },

  errorBar:     { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1A080A', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10, borderWidth: 1, borderColor: '#3A1010' },
  errorTxt:     { flex: 1, fontSize: 12, color: C.red },
  infoBanner:   { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#1A1200', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 10, borderWidth: 1, borderColor: '#3A2A00' },
  infoBannerTxt:{ fontSize: 12, color: C.gold, flex: 1 },
  noGpsBanner:  { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: C.surface, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, marginHorizontal: 20, marginBottom: 16, borderWidth: 1, borderColor: C.border },
  noGpsBannerTxt:{ fontSize: 12, color: C.textSub, flex: 1, lineHeight: 17 },

  searchBox:        { flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: C.border },
  searchBoxFocused: { borderColor: C.purple + '70', backgroundColor: '#100E1E' },
  searchInput:      { flex: 1, fontSize: 14.5, color: C.text, fontWeight: '500' },

  tonightSection: { paddingTop: 24, paddingBottom: 8 },
  othersSection:  { paddingTop: 20 },
  sectionHeader:  { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, marginBottom: 16 },
  sectionTitle:   { fontSize: 15, fontWeight: '800', color: C.text, flex: 1, letterSpacing: -0.3 },
  countBadge:     { backgroundColor: C.surface, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: C.border },
  countBadgeTxt:  { fontSize: 11, fontWeight: '700', color: C.textSub },
  settingsBtn:    { width: 28, height: 28, borderRadius: 14, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },

  tonightScroll:  { paddingHorizontal: 20, gap: 14, paddingTop: 4, paddingBottom: 4 },
  tonightCard:    { alignItems: 'center', gap: 6, width: 72, position: 'relative' },
  tonightAvatar:  { width: 56, height: 56, borderRadius: 28, borderWidth: 2.5, borderColor: C.green + '80' },
  tonightOnline:  { position: 'absolute', top: 40, right: 5, width: 13, height: 13, borderRadius: 6.5, backgroundColor: C.green, borderWidth: 2.5, borderColor: C.bg },
  tonightName:    { fontSize: 11.5, fontWeight: '700', color: C.text, textAlign: 'center', width: 68 },
  tonightSub:     { fontSize: 10, color: C.textSub, fontWeight: '600', textAlign: 'center' },

  gridRow:        { flexDirection: 'row', gap: 12, paddingHorizontal: 20, marginBottom: 12 },

  dividerRow:     { flexDirection: 'row', alignItems: 'center', marginHorizontal: 20, marginBottom: 16, gap: 10 },
  dividerLine:    { flex: 1, height: 1, backgroundColor: C.border },
  dividerTxt:     { fontSize: 11, color: C.textSub, fontWeight: '600' },

  empty:          { alignItems: 'center', paddingTop: 80, paddingHorizontal: 40, gap: 12 },
  emptyEmoji:     { fontSize: 54, marginBottom: 4 },
  emptyTitle:     { fontSize: 20, fontWeight: '800', color: C.text, textAlign: 'center', letterSpacing: -0.5 },
  emptySub:       { fontSize: 13.5, color: C.textSub, textAlign: 'center', lineHeight: 21 },
});

export default MatchScreen;