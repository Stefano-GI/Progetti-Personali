// HomeScreen.tsx — v3 Premium
// ✅ Design dark premium coerente
// ✅ Foto gruppi nelle card "I miei gruppi" (avatarUrl o fallback gradiente)
// ✅ Hero cards moderne con glassmorphism
// ✅ Layout sezioni più curato

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Animated,
  ActivityIndicator,
  Modal,
  TouchableWithoutFeedback,
  Alert,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { theme } from '@theme';
import { useAuthStore, useGroupStore, useSocialStore, useNotificationStore, useFriendsStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { NotificationFactory, subscribeToNotifications } from '@services/firebase/notificationService';
import { subscribeToUserXP } from '@services/firebase/missionService';
import { subscribeToFriends, subscribeToPendingRequests } from '@services/firebase/profileService';
import { getAllUsersForDiscover, DiscoverUser } from '@services/firebase/friendshipExtensions';
import { ProfileService } from '@services/firebase';
import { subscribeToPresence } from '@services/chat/presenceService';
import type { UserStatus } from '@types';
import { loadMyGroups } from '@services/group/groupService';
import type { FirebaseGroup } from '@services/group/groupService';

const LOCATION_CACHE_KEY = 'scopri_last_location';

interface HomeScreenProps {
  navigation: any;
}

// ─── Palette colori gruppo (fallback se no avatar) ───────────────────────────
const GROUP_GRADIENT_PALETTES: [string, string][] = [
  ['#1A0A4C', '#6C5CE7'],
  ['#0A2A1C', '#10B981'],
  ['#2A0A1A', '#E11D48'],
  ['#0A1A2A', '#3B82F6'],
  ['#1A1A0A', '#F59E0B'],
  ['#1A0A2A', '#D946EF'],
  ['#0A2A2A', '#14B8A6'],
];

const getGroupGradient = (id: string): [string, string] => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) & 0xffffffff;
  return GROUP_GRADIENT_PALETTES[Math.abs(hash) % GROUP_GRADIENT_PALETTES.length];
};

// ─── LivePulse ────────────────────────────────────────────────────────────────
const LivePulse: React.FC = () => {
  const scale   = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(
      Animated.parallel([
        Animated.sequence([
          Animated.timing(scale,   { toValue: 1.8, duration: 900, useNativeDriver: true }),
          Animated.timing(scale,   { toValue: 1,   duration: 900, useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.2, duration: 900, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 1,   duration: 900, useNativeDriver: true }),
        ]),
      ])
    ).start();
  }, []);
  return (
    <View style={lp.wrapper}>
      <Animated.View style={[lp.ring, { transform: [{ scale }], opacity }]} />
      <View style={lp.dot} />
    </View>
  );
};
const lp = StyleSheet.create({
  wrapper: { width: 14, height: 14, alignItems: 'center', justifyContent: 'center' },
  dot:     { width: 8, height: 8, borderRadius: 4, backgroundColor: '#4ADE80', position: 'absolute' },
  ring:    { width: 14, height: 14, borderRadius: 7, backgroundColor: '#4ADE80', position: 'absolute' },
});

// ─── StatusChip ──────────────────────────────────────────────────────────────
const STATUS_MAP: Record<string, { label: string; emoji: string; color: string }> = {
  solo:                { label: 'Sto esplorando', emoji: '👤', color: '#A78BFA' },
  has_group:           { label: 'Ho un gruppo',   emoji: '👥', color: '#34D399' },
  looking_for_friends: { label: 'Cerco amici',    emoji: '✨', color: '#F59E0B' },
  seeking_friends:     { label: 'Cerco amici',    emoji: '✨', color: '#F59E0B' },
};
const StatusChip: React.FC<{ status?: string; onPress: () => void }> = ({ status, onPress }) => {
  const info = STATUS_MAP[status ?? ''] ?? { label: 'Imposta stato', emoji: '❓', color: '#555' };
  return (
    <TouchableOpacity onPress={onPress} style={[sc.chip, { borderColor: info.color + '44' }]}>
      <Text style={sc.emoji}>{info.emoji}</Text>
      <Text style={[sc.label, { color: info.color }]}>{info.label}</Text>
      <Ionicons name="chevron-forward" size={12} color={info.color} style={{ opacity: 0.7 }} />
    </TouchableOpacity>
  );
};
const sc = StyleSheet.create({
  chip:    { flexDirection: 'row', alignItems: 'center', backgroundColor: '#111', borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start', marginTop: 8, gap: 5 },
  emoji:   { fontSize: 13 },
  label:   { fontSize: 12, fontWeight: '600' },
});

// ─── NearbyUserCard ───────────────────────────────────────────────────────────
const NearbyUserCard: React.FC<{ user: DiscoverUser; onPress: () => void }> = ({ user: u, onPress }) => {
  const [isOnline, setIsOnline] = useState(false);
  useEffect(() => {
    const unsub = subscribeToPresence(u.id, p => setIsOnline(p.online));
    return unsub;
  }, [u.id]);

  return (
    <TouchableOpacity style={nuc.card} onPress={onPress} activeOpacity={0.82}>
      {u.avatarUrl ? (
        <Image source={{ uri: u.avatarUrl }} style={nuc.avatar} />
      ) : (
        <LinearGradient colors={['#1A1035', '#2D1B69']} style={[nuc.avatar, nuc.avatarEmpty]}>
          <Text style={nuc.initial}>{u.displayName?.charAt(0)?.toUpperCase() ?? '?'}</Text>
        </LinearGradient>
      )}
      {isOnline && (
        <View style={nuc.onlineDot}>
          <View style={nuc.onlineDotInner} />
        </View>
      )}
      <Text style={nuc.name} numberOfLines={1}>{u.displayName?.split(' ')[0]}</Text>
      <Text style={nuc.dist}>
        {u.distanceKm !== undefined
          ? (u.distanceKm < 1 ? '<1 km' : `${u.distanceKm.toFixed(0)} km`)
          : '📍 ?'}
      </Text>
    </TouchableOpacity>
  );
};
const nuc = StyleSheet.create({
  card:           { alignItems: 'center', gap: 5, width: 76, position: 'relative' },
  avatar:         { width: 60, height: 60, borderRadius: 30, borderWidth: 2, borderColor: '#2D1B69' },
  avatarEmpty:    { alignItems: 'center', justifyContent: 'center' },
  initial:        { fontSize: 22, fontWeight: '800', color: '#B49BFF' },
  onlineDot:      { position: 'absolute', top: 42, right: 5, width: 15, height: 15, borderRadius: 7.5, backgroundColor: '#080808', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#080808' },
  onlineDotInner: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#4ADE80' },
  name:           { fontSize: 12, fontWeight: '700', color: '#F0F0F0', textAlign: 'center', width: 72 },
  dist:           { fontSize: 10.5, color: '#7C5CEF', fontWeight: '600' },
});

// ─── MyGroupCard — con foto + gradiente premium ───────────────────────────────
const MyGroupCard: React.FC<{ group: FirebaseGroup; onPress: () => void }> = ({ group, onPress }) => {
  const memberCount = Array.isArray(group.memberIds) ? group.memberIds.length
    : Array.isArray(group.members) ? group.members.length : 0;
  const interests = Array.isArray(group.collectiveInterests) ? group.collectiveInterests : [];
  const gradColors = getGroupGradient(group.id);

  return (
    <TouchableOpacity style={mgc.card} onPress={onPress} activeOpacity={0.8}>
      {/* Thumbnail gruppo */}
      {group.avatarUrl ? (
        <Image source={{ uri: group.avatarUrl }} style={mgc.thumb} />
      ) : (
        <LinearGradient colors={gradColors} style={mgc.thumbGrad}>
          <Text style={mgc.thumbEmoji}>{group.emoji || '👥'}</Text>
        </LinearGradient>
      )}

      {/* Info */}
      <View style={mgc.info}>
        <Text style={mgc.name} numberOfLines={1}>{group.name}</Text>
        <View style={mgc.meta}>
          <View style={mgc.metaPill}>
            <Ionicons name="people" size={11} color="#A78BFA" />
            <Text style={mgc.metaText}>{memberCount}</Text>
          </View>
          {group.location?.city ? (
            <View style={mgc.metaPill}>
              <Ionicons name="location" size={11} color="#A78BFA" />
              <Text style={mgc.metaText}>{group.location.city}</Text>
            </View>
          ) : null}
        </View>
        {interests.length > 0 && (
          <Text style={mgc.interests} numberOfLines={1}>
            {interests.slice(0, 5).map((i: any) => i.emoji || '').join('  ')}
          </Text>
        )}
      </View>

      <Ionicons name="chevron-forward" size={16} color="#333" />
    </TouchableOpacity>
  );
};
const mgc = StyleSheet.create({
  card:      { flexDirection: 'row', alignItems: 'center', backgroundColor: '#0E0E0E', borderRadius: 18, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#1C1C1C', gap: 12 },
  thumb:     { width: 52, height: 52, borderRadius: 14, borderWidth: 1, borderColor: '#2A2A2A' },
  thumbGrad: { width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  thumbEmoji:{ fontSize: 24 },
  info:      { flex: 1 },
  name:      { fontSize: 15, fontWeight: '800', color: '#F0F0F0', marginBottom: 5, letterSpacing: -0.3 },
  meta:      { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  metaPill:  { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(167,139,250,0.1)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  metaText:  { fontSize: 11, color: '#A78BFA', fontWeight: '600' },
  interests: { fontSize: 14, marginTop: 5 },
});

// ─── SCREEN PRINCIPALE ────────────────────────────────────────────────────────
export const HomeScreen: React.FC<HomeScreenProps> = ({ navigation }) => {
  const { user, setUser }              = useAuthStore();
  const { myGroups, setMyGroups }      = useGroupStore();
  const safeMyGroups                   = Array.isArray(myGroups) ? myGroups : [];
  const { settings, isLoaded: settingsLoaded } = useSettingsStore();
  const maxDistanceKm = settings.maxDistanceKm;

  const [refreshing,       setRefreshing]       = useState(false);
  const [loadingMy,        setLoadingMy]        = useState(true);
  const [showStatusModal,  setShowStatusModal]  = useState(false);
  const [userXP,           setUserXP]           = useState<number>(0);
  const [userLevel,        setUserLevel]        = useState<number>(1);

  const [nearbyUsers,      setNearbyUsers]      = useState<DiscoverUser[]>([]);
  const [loadingNearby,    setLoadingNearby]    = useState(false);
  const [myLocation,       setMyLocation]       = useState<{ latitude: number; longitude: number } | null>(null);
  const [onlineIds,        setOnlineIds]        = useState<Set<string>>(new Set());
  const onlineUnsubsRef = useRef<Map<string, () => void>>(new Map());

  const { unreadCount, setNotifications } = useNotificationStore();
  const { setFriends, setPendingReceived } = useFriendsStore();

  // ── Listeners real-time ────────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    const unsub = subscribeToNotifications(user.id, setNotifications);
    return () => unsub();
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const unsub = subscribeToFriends(user.id, setFriends);
    return () => unsub();
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const unsub = subscribeToPendingRequests(user.id, setPendingReceived);
    return () => unsub();
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    const unsub = subscribeToUserXP(user.id, (xp, lvl) => { setUserXP(xp); setUserLevel(lvl); });
    return () => unsub();
  }, [user?.id]);

  // ── GPS + utenti vicini ────────────────────────────────────────────────────
  const fetchNearby = useCallback(async () => {
    if (!user?.id) return;
    setLoadingNearby(true);
    try {
      let coords: { latitude: number; longitude: number } | null = null;

      const cached = await AsyncStorage.getItem(LOCATION_CACHE_KEY);
      if (cached) { coords = JSON.parse(cached); setMyLocation(coords); }

      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        if (!coords) {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
          await AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(coords));
          setMyLocation(coords);
        } else {
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
            .then(loc => {
              const fresh = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
              AsyncStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(fresh)).catch(() => {});
              setMyLocation(fresh);
            })
            .catch(() => {});
        }
      }

      if (!coords) { setNearbyUsers([]); return; }

      const radiusKm = maxDistanceKm ?? 20;
      const rawUsers = await getAllUsersForDiscover(user.id, coords.latitude, coords.longitude, radiusKm);

      const scored = rawUsers
        .filter(u => u.distanceKm !== undefined)
        .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999))
        .slice(0, 30);

      setNearbyUsers(scored);

      const currentUnsubs = onlineUnsubsRef.current;
      currentUnsubs.forEach(u => u());
      currentUnsubs.clear();
      scored.forEach(u => {
        const unsub = subscribeToPresence(u.id, (p) => {
          setOnlineIds(prev => {
            const next = new Set(prev);
            if (p.online) next.add(u.id);
            else next.delete(u.id);
            return next;
          });
        });
        currentUnsubs.set(u.id, unsub);
      });
    } catch (e) {
      console.log('[HomeScreen] fetchNearby error:', e);
      setNearbyUsers([]);
    } finally {
      setLoadingNearby(false);
    }
  }, [user?.id, maxDistanceKm]);

  const handleStatusChange = async (newStatus: UserStatus) => {
    if (!user?.id) return;
    try {
      await ProfileService.updateUserStatus(user.id, newStatus);
      const updated = await ProfileService.getUserProfile(user.id);
      if (updated) setUser(updated);
    } catch {
      Alert.alert('Errore', 'Impossibile aggiornare lo stato');
    } finally {
      setShowStatusModal(false);
    }
  };

  useEffect(() => {
    if (!user || !settingsLoaded) return;
    fetchMyGroups();
    fetchNearby();
  }, [user, settingsLoaded]);

  useFocusEffect(useCallback(() => {
    if (!user || !settingsLoaded) return;
    fetchMyGroups();
    fetchNearby();
  }, [user, settingsLoaded]));

  const fetchMyGroups = useCallback(async () => {
    if (!user) return;
    setLoadingMy(true);
    try {
      const groups = await loadMyGroups(user.id);
      setMyGroups(groups as any);
    } catch (e) {
      console.log('[HomeScreen] loadMyGroups:', e);
    } finally {
      setLoadingMy(false);
    }
  }, [user]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchMyGroups(), fetchNearby()]);
    setRefreshing(false);
  };

  const getGreeting = () => {
    const h = new Date().getHours();
    if (h < 5)  return 'È tardi 🌙';
    if (h < 12) return 'Buongiorno';
    if (h < 18) return 'Buon pomeriggio';
    return 'Buonasera';
  };

  const hasMyGroups = !loadingMy && safeMyGroups.length > 0;
  const onlineNearby = nearbyUsers.filter(u => onlineIds.has(u.id)).slice(0, 10);

  return (
    <SafeAreaView style={s.container} edges={['top']}>

      {/* ── Modal cambio stato ── */}
      <Modal visible={showStatusModal} transparent animationType="slide" onRequestClose={() => setShowStatusModal(false)}>
        <TouchableWithoutFeedback onPress={() => setShowStatusModal(false)}>
          <View style={s.modalOverlay}>
            <TouchableWithoutFeedback>
              <View style={s.modalSheet}>
                <View style={s.modalHandle} />
                <Text style={s.modalTitle}>Come ti senti oggi?</Text>
                <Text style={s.modalSub}>Lo stato è visibile agli altri utenti</Text>
                {([
                  { status: 'solo'               as UserStatus, emoji: '👤', label: 'Sto esplorando', desc: 'Sono disponibile a nuove esperienze', color: '#A78BFA', bg: 'rgba(139,92,246,0.1)' },
                  { status: 'has_group'           as UserStatus, emoji: '👥', label: 'Ho un gruppo',   desc: 'Ho già la mia compagnia',           color: '#34D399', bg: 'rgba(16,185,129,0.1)' },
                  { status: 'looking_for_friends' as UserStatus, emoji: '✨', label: 'Cerco amici',    desc: 'Aperto a nuove connessioni',        color: '#F59E0B', bg: 'rgba(245,158,11,0.1)' },
                ] as const).map(opt => (
                  <TouchableOpacity
                    key={opt.status}
                    style={[s.modalOption, { backgroundColor: opt.bg }, user?.status === opt.status && { borderColor: opt.color }]}
                    onPress={() => handleStatusChange(opt.status)}
                    activeOpacity={0.8}
                  >
                    <Text style={s.modalOptionEmoji}>{opt.emoji}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.modalOptionLabel, { color: opt.color }]}>{opt.label}</Text>
                      <Text style={s.modalOptionDesc}>{opt.desc}</Text>
                    </View>
                    {user?.status === opt.status && <Ionicons name="checkmark-circle" size={22} color={opt.color} />}
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={s.modalCancel} onPress={() => setShowStatusModal(false)}>
                  <Text style={s.modalCancelText}>Annulla</Text>
                </TouchableOpacity>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#6C5CE7" />}
        contentContainerStyle={s.scrollContent}
      >

        {/* ── Header ── */}
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.greeting}>{getGreeting()}</Text>
            <Text style={s.userName}>{user?.displayName || 'Utente'} 👋</Text>
            <StatusChip status={user?.status} onPress={() => setShowStatusModal(true)} />
          </View>
          <View style={s.headerRight}>
            <TouchableOpacity style={s.xpBadge} onPress={() => navigation.navigate('Missions')}>
              <Text style={s.xpEmoji}>⚡</Text>
              <Text style={s.xpScore}>{userXP.toLocaleString()}</Text>
              <Text style={s.xpLabel}> XP</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.notifBtn} onPress={() => navigation.navigate('Notifications')}>
              <Ionicons name="notifications-outline" size={22} color="#A78BFA" />
              {unreadCount > 0 && (
                <View style={s.notifBadge}>
                  <Text style={s.notifBadgeTxt}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Hero Cards ── */}
        <View style={s.heroPad}>
          <View style={s.heroRow}>

            {/* Itinerario */}
            <TouchableOpacity style={s.heroWrap} onPress={() => navigation.navigate('ItineraryGenerator')} activeOpacity={0.88}>
              <LinearGradient
                colors={['#0D0722', '#1A0A4C', '#3B1A8C']}
                style={s.heroCard}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                {/* Sfere decorative */}
                <View style={[s.heroOrb, { width: 100, height: 100, top: -30, right: -20, backgroundColor: 'rgba(108,92,231,0.35)' }]} />
                <View style={[s.heroOrb, { width: 60, height: 60, bottom: -15, left: 10, backgroundColor: 'rgba(167,139,250,0.2)' }]} />
                {/* Linea accent */}
                <View style={s.heroAccentLine} />
                <View style={s.heroInner}>
                  <View style={s.heroIconWrap}>
                    <Text style={s.heroIcon}>🗺️</Text>
                  </View>
                  <Text style={s.heroTitle}>Itinerario</Text>
                  <Text style={s.heroSub}>{'Pianifica la\nserata perfetta'}</Text>
                  <View style={s.heroCta}>
                    <Text style={s.heroCtaText}>Inizia</Text>
                    <Ionicons name="arrow-forward" size={12} color="#FFF" />
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            {/* Eventi */}
            <TouchableOpacity style={s.heroWrap} onPress={() => navigation.navigate('Events')} activeOpacity={0.88}>
              <LinearGradient
                colors={['#1A0209', '#3A0A1C', '#7B1134']}
                style={s.heroCard}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <View style={[s.heroOrb, { width: 100, height: 100, top: -30, left: -20, backgroundColor: 'rgba(225,29,72,0.3)' }]} />
                <View style={[s.heroOrb, { width: 55, height: 55, bottom: -10, right: 8, backgroundColor: 'rgba(251,113,133,0.15)' }]} />
                <View style={[s.heroAccentLine, { backgroundColor: '#E11D48' }]} />
                <View style={s.heroInner}>
                  <View style={[s.heroIconWrap, { backgroundColor: 'rgba(225,29,72,0.25)' }]}>
                    <Text style={s.heroIcon}>🎉</Text>
                  </View>
                  <Text style={s.heroTitle}>Eventi</Text>
                  <Text style={s.heroSub}>{'Cosa succede\nvicino a te'}</Text>
                  <View style={[s.heroCta, { backgroundColor: 'rgba(225,29,72,0.3)' }]}>
                    <Text style={s.heroCtaText}>Esplora</Text>
                    <Ionicons name="arrow-forward" size={12} color="#FFF" />
                  </View>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Quick Actions */}
          <View style={s.quickRow}>
            <TouchableOpacity style={s.quickBtn} onPress={() => navigation.navigate('SavedItineraries')} activeOpacity={0.8}>
              <LinearGradient colors={['#141420', '#0E0E18']} style={s.quickGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                <View style={s.quickLeft}>
                  <Text style={s.quickEmoji}>🗺️</Text>
                  <Text style={s.quickTitle}>I miei itinerari</Text>
                </View>
                <Ionicons name="chevron-forward" size={14} color="#333" />
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity style={s.quickBtn} onPress={() => navigation.navigate('Missions')} activeOpacity={0.8}>
              <LinearGradient colors={['#141420', '#0E0E18']} style={s.quickGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
                <View style={s.quickLeft}>
                  <Text style={s.quickEmoji}>🎯</Text>
                  <Text style={s.quickTitle}>Missioni</Text>
                </View>
                <Ionicons name="chevron-forward" size={14} color="#333" />
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>

        {/* ── Online vicino a te ── */}
        <View style={s.sectionHeader}>
          <View style={s.sectionTitleRow}>
            {myLocation
              ? <><LivePulse /><Text style={s.sectionTitle}> Online vicino a te</Text></>
              : <><Ionicons name="navigate-outline" size={16} color="#444" /><Text style={[s.sectionTitle, { color: '#444' }]}> Online ora</Text></>
            }
            <TouchableOpacity onPress={() => navigation.navigate('Match')}>
              <Text style={s.sectionLink}>Vedi tutti →</Text>
            </TouchableOpacity>
          </View>
          {myLocation && (
            <Text style={s.sectionSub}>Persone online nei dintorni in questo momento</Text>
          )}
        </View>

        {loadingNearby ? (
          <ActivityIndicator color="#7C5CEF" style={{ marginVertical: 20 }} />
        ) : onlineNearby.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.nearbyScroll}
          >
            {onlineNearby.map(u => (
              <NearbyUserCard
                key={u.id}
                user={u}
                onPress={() => navigation.navigate('UserProfile', { userId: u.id })}
              />
            ))}
            <TouchableOpacity style={s.seeAllCard} onPress={() => navigation.navigate('Match')}>
              <View style={s.seeAllCircle}>
                <Ionicons name="people-outline" size={22} color="#6C5CE7" />
              </View>
              <Text style={s.seeAllTxt}>Vedi{'\n'}tutti</Text>
            </TouchableOpacity>
          </ScrollView>
        ) : (
          <TouchableOpacity style={s.emptyCard} onPress={() => navigation.navigate('Match')}>
            <Text style={s.emptyEmoji}>{myLocation ? '📍' : '🌍'}</Text>
            <View style={{ flex: 1 }}>
              <Text style={s.emptyTitle}>
                {myLocation ? 'Nessuno online nei dintorni' : 'GPS non attivo'}
              </Text>
              <Text style={s.emptySub}>
                {myLocation
                  ? 'Cerca tutti dalla sezione Scopri.'
                  : 'Attiva il GPS per trovare persone vicine'}
              </Text>
            </View>
            <View style={s.emptyArrow}>
              <Ionicons name="arrow-forward" size={16} color="#6C5CE7" />
            </View>
          </TouchableOpacity>
        )}

        {/* ── I miei gruppi ── */}
        {loadingMy ? (
          <ActivityIndicator color="#A78BFA" style={s.loader} />
        ) : (
          <View style={s.groupsSection}>
            <View style={s.sectionHeader}>
              <View style={s.sectionTitleRow}>
                <Text style={s.sectionTitle}>I miei gruppi</Text>
                <TouchableOpacity onPress={() => navigation.navigate('Groups')}>
                  <Text style={s.sectionLink}>
                    {hasMyGroups ? `Vedi tutti (${safeMyGroups.length})` : 'Esplora →'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {hasMyGroups ? (
              <>
                {safeMyGroups.slice(0, 10).map(group => (
                  <MyGroupCard
                    key={group.id}
                    group={group as FirebaseGroup}
                    onPress={() => navigation.navigate('GroupDetail', { groupId: group.id })}
                  />
                ))}
                <TouchableOpacity style={s.addGroupBtn} onPress={() => navigation.navigate('Groups')}>
                  <Ionicons name="add-circle-outline" size={17} color="#A78BFA" />
                  <Text style={s.addGroupText}>Unisciti o crea un gruppo</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity style={s.noGroupCard} onPress={() => navigation.navigate('Groups')} activeOpacity={0.85}>
                <LinearGradient colors={['#0E0E18', '#13101E']} style={s.noGroupGrad}>
                  <View style={s.noGroupContent}>
                    <View style={s.noGroupIcon}>
                      <Text style={{ fontSize: 28 }}>👥</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.noGroupTitle}>Nessun gruppo ancora</Text>
                      <Text style={s.noGroupSub}>Scopri gruppi vicino a te</Text>
                    </View>
                    <View style={s.noGroupArrow}>
                      <Ionicons name="arrow-forward" size={16} color="#6C5CE7" />
                    </View>
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>
        )}

      </ScrollView>
    </SafeAreaView>
  );
};

// ─── STYLES ──────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  container:    { flex: 1, backgroundColor: '#080808' },
  scrollContent:{ paddingBottom: 120 },

  // ── Header ──
  header:        { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20 },
  greeting:      { fontSize: 11, color: '#444', fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  userName:      { fontSize: 26, fontWeight: '900', color: '#FFF', marginTop: 2, letterSpacing: -0.8 },
  headerRight:   { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  notifBtn:      { width: 42, height: 42, backgroundColor: '#0F0F0F', borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1C1C1C' },
  notifBadge:    { position: 'absolute', top: 5, right: 5, backgroundColor: '#EF4444', borderRadius: 10, minWidth: 16, height: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  notifBadgeTxt: { color: '#FFF', fontSize: 9, fontWeight: '800' },
  xpBadge:       { flexDirection: 'row', alignItems: 'center', backgroundColor: '#14120A', borderRadius: 14, paddingHorizontal: 11, paddingVertical: 8, borderWidth: 1, borderColor: '#2A2210' },
  xpEmoji:       { fontSize: 13, marginRight: 4 },
  xpScore:       { fontSize: 14, fontWeight: '900', color: '#FCD34D' },
  xpLabel:       { fontSize: 11, fontWeight: '700', color: '#FCD34D', opacity: 0.65 },

  // ── Hero ──
  heroPad:      { paddingHorizontal: 20, marginBottom: 28 },
  heroRow:      { flexDirection: 'row', gap: 10, marginBottom: 10 },
  heroWrap:     { flex: 1, borderRadius: 24, overflow: 'hidden', shadowColor: '#6C5CE7', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.25, shadowRadius: 16, elevation: 8 },
  heroCard:     { height: 190, borderRadius: 24, position: 'relative', overflow: 'hidden' },
  heroOrb:      { position: 'absolute', borderRadius: 999 },
  heroAccentLine:{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, backgroundColor: 'rgba(108,92,231,0.5)' },
  heroInner:    { flex: 1, padding: 18, justifyContent: 'flex-end' },
  heroIconWrap: { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(108,92,231,0.25)', alignItems: 'center', justifyContent: 'center', marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  heroIcon:     { fontSize: 20 },
  heroTitle:    { fontSize: 22, fontWeight: '900', color: '#FFF', letterSpacing: -0.6, marginBottom: 3 },
  heroSub:      { fontSize: 11, color: 'rgba(255,255,255,0.45)', marginBottom: 12, lineHeight: 16 },
  heroCta:      { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(108,92,231,0.3)', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6, alignSelf: 'flex-start', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  heroCtaText:  { color: '#FFF', fontSize: 11, fontWeight: '700' },

  // ── Quick ──
  quickRow:  { flexDirection: 'row', gap: 10 },
  quickBtn:  { flex: 1, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#1A1A28' },
  quickGrad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 14 },
  quickLeft: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  quickEmoji:{ fontSize: 18 },
  quickTitle:{ fontSize: 13, fontWeight: '700', color: '#C0C0D8' },

  // ── Sezioni ──
  sectionHeader:  { paddingHorizontal: 20, marginBottom: 14 },
  sectionTitleRow:{ flexDirection: 'row', alignItems: 'center', marginBottom: 3 },
  sectionTitle:   { fontSize: 18, fontWeight: '900', color: '#FFF', letterSpacing: -0.4, flex: 1 },
  sectionLink:    { fontSize: 12, fontWeight: '700', color: '#7C5CEF' },
  sectionSub:     { fontSize: 12, color: '#3A3A3A', marginTop: 2 },

  // ── Nearby ──
  nearbyScroll: { paddingLeft: 20, paddingRight: 8, gap: 14, paddingBottom: 4, marginBottom: 28 },
  seeAllCard:   { alignItems: 'center', gap: 5, width: 72, justifyContent: 'center' },
  seeAllCircle: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#0F0F1A', borderWidth: 1.5, borderColor: '#2D1B69', alignItems: 'center', justifyContent: 'center' },
  seeAllTxt:    { fontSize: 11, fontWeight: '700', color: '#6C5CE7', textAlign: 'center' },

  // ── Empty card ──
  emptyCard:  { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#0C0C0C', borderRadius: 18, padding: 16, marginHorizontal: 20, marginBottom: 28, borderWidth: 1, borderColor: '#191919' },
  emptyEmoji: { fontSize: 28 },
  emptyTitle: { fontSize: 13, fontWeight: '700', color: '#CCC', marginBottom: 2 },
  emptySub:   { fontSize: 11, color: '#3A3A3A' },
  emptyArrow: { width: 32, height: 32, borderRadius: 10, backgroundColor: 'rgba(108,92,231,0.12)', alignItems: 'center', justifyContent: 'center' },

  // ── Gruppi ──
  groupsSection:{ marginBottom: 20 },
  loader:       { marginVertical: 24 },
  addGroupBtn:  { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', backgroundColor: '#0C0C0C', borderRadius: 14, paddingVertical: 12, marginTop: 2, marginHorizontal: 20, borderWidth: 1, borderColor: '#191919' },
  addGroupText: { color: '#A78BFA', fontSize: 13, fontWeight: '600' },

  noGroupCard:  { marginHorizontal: 20, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#1A1A28' },
  noGroupGrad:  { padding: 16 },
  noGroupContent:{ flexDirection: 'row', alignItems: 'center', gap: 14 },
  noGroupIcon:  { width: 52, height: 52, borderRadius: 14, backgroundColor: 'rgba(108,92,231,0.1)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(108,92,231,0.2)' },
  noGroupTitle: { fontSize: 15, fontWeight: '700', color: '#DDD', marginBottom: 2 },
  noGroupSub:   { fontSize: 12, color: '#444' },
  noGroupArrow: { width: 34, height: 34, borderRadius: 11, backgroundColor: 'rgba(108,92,231,0.12)', alignItems: 'center', justifyContent: 'center' },

  // ── Modal ──
  modalOverlay:     { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end' },
  modalSheet:       { backgroundColor: '#0C0C0C', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 42, borderTopWidth: 1, borderColor: '#1A1A1A' },
  modalHandle:      { width: 40, height: 4, backgroundColor: '#222', borderRadius: 2, alignSelf: 'center', marginBottom: 22 },
  modalTitle:       { fontSize: 20, fontWeight: '800', color: '#FFF', marginBottom: 4 },
  modalSub:         { fontSize: 13, color: '#444', marginBottom: 20 },
  modalOption:      { flexDirection: 'row', alignItems: 'center', borderRadius: 16, padding: 16, marginBottom: 10, borderWidth: 1.5, borderColor: 'transparent' },
  modalOptionEmoji: { fontSize: 26, marginRight: 14 },
  modalOptionLabel: { fontSize: 15, fontWeight: '700', marginBottom: 2 },
  modalOptionDesc:  { fontSize: 12, color: '#555' },
  modalCancel:      { marginTop: 8, paddingVertical: 14, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 14, borderWidth: 1, borderColor: '#1A1A1A' },
  modalCancelText:  { fontSize: 14, fontWeight: '600', color: '#444' },
});