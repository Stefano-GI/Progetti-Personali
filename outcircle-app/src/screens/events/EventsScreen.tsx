// EventsScreen.tsx — v5
// Feed unico, card con copertina foto/gradiente, niente filtri

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Animated, ActivityIndicator, RefreshControl, Image, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuthStore } from '@store';
import { useSettingsStore } from '@store/settingsStore';
import { MissionTracker } from '@services/missionTracker';
import {
  loadEventsNearby, loadMyCreatedEvents, joinEvent, leaveEvent,
  type AppEvent, type EventCategory,
} from '@services/firebase/eventService';
import { PublishEventSheet, type PublishParams } from '../../components/events/PublishEventSheet';

const { width: SW } = Dimensions.get('window');
const LOC_KEY = 'events_last_location';
interface Props { navigation: any; route?: any; }

const C = {
  bg:      '#07060A',
  surface: '#0E0D14',
  card:    '#111019',
  border:  '#1C1A2A',
  purple:  '#A78BFA',
  purpleB: '#6D28D9',
  amber:   '#FCD34D',
  green:   '#4ADE80',
  red:     '#F87171',
  text:    '#F0EEF8',
  textSec: '#6A6880',
  textDim: '#2E2C3E',
};

// Gradiente per categoria quando non c'è foto
const CAT_GRADIENT: Record<string, [string, string]> = {
  food:      ['#1A0800', '#2A1000'],
  culture:   ['#001020', '#001A30'],
  nature:    ['#001A08', '#002810'],
  sport:     ['#001A1A', '#00181A'],
  nightlife: ['#0A0018', '#140028'],
  social:    ['#180010', '#200018'],
  art:       ['#180A00', '#281400'],
  wellness:  ['#001018', '#001A20'],
};

const CAT_EMOJI: Record<string, string> = {
  food:'🍕', culture:'🏛️', nature:'🌿', sport:'⚽',
  nightlife:'🌙', social:'🤝', art:'🎨', wellness:'🧘',
};

// LivePulse
const LivePulse: React.FC = () => {
  const s = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(s, { toValue: 1.8, duration: 900, useNativeDriver: true }),
      Animated.timing(s, { toValue: 1,   duration: 900, useNativeDriver: true }),
    ])).start();
  }, []);
  return (
    <View style={{ width: 10, height: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: 10, height: 10, borderRadius: 5, backgroundColor: C.green, transform: [{ scale: s }], opacity: 0.25 }} />
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: C.green }} />
    </View>
  );
};

// ─── EventCard ────────────────────────────────────────────────────────────────
const EventCard: React.FC<{
  event: AppEvent; myId: string;
  onToggleJoin: () => void; onPress: () => void;
}> = ({ event, myId, onToggleJoin, onPress }) => {
  const isGroup  = event.source === 'group' || event.source === 'itinerary_stop';
  const isMine   = event.createdBy === myId;
  const isJoined = event.joinedBy.includes(myId);
  const isFull   = !!event.maxAttendees && event.attendeesCount >= event.maxAttendees;
  const accent   = isGroup ? C.amber : C.purple;
  const grad     = CAT_GRADIENT[event.category] ?? ['#0A0A14', '#111019'];
  const emoji    = CAT_EMOJI[event.category] ?? '✨';

  return (
    <TouchableOpacity style={ec.card} onPress={onPress} activeOpacity={0.88}>

      {/* Copertina */}
      <View style={ec.cover}>
        {event.imageUrl ? (
          <Image source={{ uri: event.imageUrl }} style={ec.coverImg} resizeMode="cover" />
        ) : (
          <LinearGradient colors={grad} style={ec.coverGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
            <Text style={ec.coverEmoji}>{emoji}</Text>
          </LinearGradient>
        )}
        {/* Overlay gradiente in basso */}
        <LinearGradient
          colors={['transparent', 'rgba(10,8,16,0.85)']}
          style={ec.coverFade}
          start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}
        />
        {/* Orario in alto a destra */}
        <View style={[ec.timeBadge, { backgroundColor: accent + 'E6' }]}>
          <Text style={ec.timeTxt}>{event.startTime}</Text>
        </View>
        {/* Badge MINE */}
        {isMine && (
          <View style={ec.mineBadge}>
            <Text style={ec.mineTxt}>TUO</Text>
          </View>
        )}
        {/* Distanza in basso a sinistra sulla cover */}
        {event.distanceKm !== undefined && (
          <View style={ec.kmBadge}>
            <Ionicons name="location-outline" size={10} color="#fff" />
            <Text style={ec.kmTxt}>{event.distanceKm} km</Text>
          </View>
        )}
      </View>

      {/* Corpo */}
      <View style={ec.body}>
        {/* Badge gruppo/solo */}
        <View style={ec.topRow}>
          {isGroup && event.groupName ? (
            <View style={[ec.sourcePill, { backgroundColor: C.amber + '15', borderColor: C.amber + '30' }]}>
              <Text style={{ fontSize: 11 }}>{event.groupEmoji}</Text>
              <Text style={[ec.sourceTxt, { color: C.amber }]} numberOfLines={1}>{event.groupName}</Text>
            </View>
          ) : (
            <View style={[ec.sourcePill, { backgroundColor: C.purple + '12', borderColor: C.purple + '28' }]}>
              <LivePulse />
              <Text style={[ec.sourceTxt, { color: C.purple }]}>Solo</Text>
            </View>
          )}
        </View>

        {/* Titolo */}
        <Text style={ec.title} numberOfLines={2}>{event.title}</Text>

        {/* Luogo */}
        <View style={ec.placeRow}>
          <Ionicons name="map-outline" size={11} color={C.textDim} />
          <Text style={ec.placeTxt} numberOfLines={1}>{event.place}</Text>
        </View>

        {/* Footer */}
        <View style={ec.footer}>
          {/* Partecipanti + prezzo */}
          <View style={ec.footLeft}>
            {event.maxAttendees ? (
              <Text style={ec.footMeta}>{event.attendeesCount}/{event.maxAttendees} persone</Text>
            ) : (
              <Text style={ec.footMeta}>{event.attendeesCount} persone</Text>
            )}
            {!event.isFree && event.priceEur && (
              <View style={ec.pricePill}>
                <Text style={ec.priceTxt}>€{event.priceEur}</Text>
              </View>
            )}
            {event.isFree && (
              <View style={ec.freePill}>
                <Text style={ec.freeTxt}>gratis</Text>
              </View>
            )}
          </View>

          {/* CTA */}
          {!isMine && (
            <TouchableOpacity
              style={[
                ec.joinBtn,
                isJoined
                  ? { backgroundColor: 'rgba(74,222,128,0.12)', borderColor: C.green + '45' }
                  : isFull
                  ? { backgroundColor: C.surface, borderColor: C.border }
                  : { backgroundColor: accent + '18', borderColor: accent + '45' },
              ]}
              onPress={e => { (e as any).stopPropagation?.(); onToggleJoin(); }}
              disabled={isFull && !isJoined}
              activeOpacity={0.75}
            >
              <Text style={[
                ec.joinTxt,
                { color: isJoined ? C.green : isFull ? C.textDim : accent },
              ]}>
                {isJoined ? '✓ Partecipo' : isFull ? 'Completo' : '+ Partecipo'}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );
};

const ec = StyleSheet.create({
  card:      { backgroundColor: C.card, borderRadius: 20, marginBottom: 14, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  cover:     { height: 160, position: 'relative' },
  coverImg:  { ...StyleSheet.absoluteFillObject },
  coverGrad: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  coverEmoji:{ fontSize: 52, opacity: 0.5 },
  coverFade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 80 },
  timeBadge: { position: 'absolute', top: 12, right: 12, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  timeTxt:   { fontSize: 11, fontWeight: '800', color: '#000' },
  mineBadge: { position: 'absolute', top: 12, left: 12, backgroundColor: 'rgba(167,139,250,0.9)', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  mineTxt:   { fontSize: 9, fontWeight: '900', color: '#000', letterSpacing: 0.8 },
  kmBadge:   { position: 'absolute', bottom: 10, left: 12, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  kmTxt:     { fontSize: 10, fontWeight: '700', color: '#fff' },
  body:      { padding: 14, gap: 8 },
  topRow:    { flexDirection: 'row' },
  sourcePill:{ flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, alignSelf: 'flex-start' },
  sourceTxt: { fontSize: 11, fontWeight: '700', maxWidth: 120 },
  title:     { fontSize: 17, fontWeight: '900', color: C.text, letterSpacing: -0.4, lineHeight: 23 },
  placeRow:  { flexDirection: 'row', alignItems: 'center', gap: 5 },
  placeTxt:  { fontSize: 12, color: C.textSec, flex: 1 },
  footer:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 10, borderTopWidth: 1, borderTopColor: C.border },
  footLeft:  { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footMeta:  { fontSize: 12, color: C.textDim },
  freePill:  { backgroundColor: 'rgba(74,222,128,0.08)', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: 'rgba(74,222,128,0.2)' },
  freeTxt:   { fontSize: 10, fontWeight: '800', color: C.green },
  pricePill: { backgroundColor: C.surface, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3, borderWidth: 1, borderColor: C.border },
  priceTxt:  { fontSize: 10, fontWeight: '700', color: C.textSec },
  joinBtn:   { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, borderWidth: 1 },
  joinTxt:   { fontSize: 13, fontWeight: '800' },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export const EventsScreen: React.FC<Props> = ({ navigation, route }) => {
  const { user }     = useAuthStore();
  const { settings } = useSettingsStore();
  const radius       = (settings as any).eventsRadiusKm ?? 30;

  const publishStop = route?.params?.publishStop as {
    name: string; type: string; itineraryTitle?: string;
    groupId?: string; groupName?: string; groupEmoji?: string; memberIds?: string[];
    latitude?: number; longitude?: number; address?: string;
  } | undefined;

  const [events,     setEvents]     = useState<AppEvent[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [myLocation, setMyLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [publishVisible, setPublishVisible] = useState(false);
  const [publishParams,  setPublishParams]  = useState<PublishParams | null>(null);
  const headerAnim = useRef(new Animated.Value(0)).current;

  const loadEvents = useCallback(async (silent = false) => {
    if (!user?.id) return;
    if (!silent) setLoading(true);
    let coords: { latitude: number; longitude: number } | null = null;
    try {
      const cached = await AsyncStorage.getItem(LOC_KEY);
      if (cached) { coords = JSON.parse(cached); setMyLocation(coords); }
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        if (!coords) {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
          await AsyncStorage.setItem(LOC_KEY, JSON.stringify(coords));
          setMyLocation(coords);
        } else {
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced })
            .then(pos => {
              const f = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
              AsyncStorage.setItem(LOC_KEY, JSON.stringify(f)).catch(() => {});
              setMyLocation(f);
            }).catch(() => {});
        }
      }
      if (coords) {
        const [nearby, mine] = await Promise.all([
          loadEventsNearby(coords.latitude, coords.longitude, radius, user.id),
          loadMyCreatedEvents(user.id),
        ]);
        // Merge: gli eventi miei vengono sempre inclusi, deduplicati per id
        const merged = [...nearby];
        for (const e of mine) {
          if (!merged.find(x => x.id === e.id)) merged.unshift(e);
        }
        setEvents(merged);
      }
    } catch (e) { console.warn('[EventsScreen]', e); }
    finally { setLoading(false); setRefreshing(false); }
  }, [user?.id, radius]);

  const openPublishFromRoute = useCallback((stop: typeof publishStop) => {
    if (!stop) return;
    if (stop.groupId && stop.groupName && stop.groupEmoji && stop.memberIds) {
      setPublishParams({
        mode: 'group', groupId: stop.groupId, groupName: stop.groupName,
        groupEmoji: stop.groupEmoji, memberIds: stop.memberIds,
        stopName: stop.name, stopType: stop.type, itineraryTitle: stop.itineraryTitle,
        latitude: stop.latitude, longitude: stop.longitude, address: stop.address,
      });
    } else {
      setPublishParams({
        mode: 'solo', stopName: stop.name, stopType: stop.type,
        itineraryTitle: stop.itineraryTitle,
        latitude: stop.latitude, longitude: stop.longitude, address: stop.address,
      });
    }
    setPublishVisible(true);
  }, []);

  useEffect(() => {
    Animated.timing(headerAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
    loadEvents();
  }, []);

  useFocusEffect(useCallback(() => { loadEvents(true); }, [loadEvents]));
  useEffect(() => { if (publishStop) openPublishFromRoute(publishStop); }, [publishStop]);

  const handleToggleJoin = async (event: AppEvent) => {
    if (!user?.id) return;
    const isJoined = event.joinedBy.includes(user.id);
    const isFull   = !!event.maxAttendees && event.attendeesCount >= event.maxAttendees;
    if (isFull && !isJoined) return;
    setEvents(prev => prev.map(e =>
      e.id === event.id ? {
        ...e,
        joinedBy:       isJoined ? e.joinedBy.filter(id => id !== user.id) : [...e.joinedBy, user.id],
        attendeesCount: isJoined ? e.attendeesCount - 1 : e.attendeesCount + 1,
      } : e
    ));
    try {
      if (isJoined) await leaveEvent(event.id, user.id);
      else { await joinEvent(event.id, user.id); MissionTracker.eventJoined(user.id); }
    } catch { setEvents(prev => prev.map(ev => ev.id === event.id ? event : ev)); }
  };

  const liveCount = events.filter(e =>
    e.date.includes('Stasera') || e.date.includes('Oggi') || e.date.includes('Stanotte')
  ).length;
  const myId = user?.id ?? '';

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <PublishEventSheet
        visible={publishVisible} params={publishParams}
        onClose={() => { setPublishVisible(false); setTimeout(() => setPublishParams(null), 350); }}
        onPublished={() => loadEvents(true)}
      />

      {/* Header */}
      <Animated.View style={[s.header, { opacity: headerAnim }]}>
        <View style={s.headerRow}>
          {navigation.canGoBack() && (
            <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
              <Ionicons name="arrow-back" size={20} color={C.text} />
            </TouchableOpacity>
          )}
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Eventi</Text>
            {myLocation && (
              <Text style={s.subtitle}>{events.length} nei dintorni · {radius} km</Text>
            )}
          </View>
          {liveCount > 0 && (
            <View style={s.livePill}>
              <LivePulse />
              <Text style={s.liveTxt}>{liveCount} live</Text>
            </View>
          )}
          <TouchableOpacity
            style={s.addBtn}
            onPress={() => { setPublishParams({ mode: 'solo' }); setPublishVisible(true); }}
            activeOpacity={0.8}
          >
            <LinearGradient colors={[C.purple, C.purpleB]} style={s.addGrad}>
              <Ionicons name="add" size={22} color="#000" />
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </Animated.View>

      {/* Feed */}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.feed}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => { setRefreshing(true); loadEvents(); }}
            tintColor={C.purple}
          />
        }
      >
        {loading && <ActivityIndicator color={C.purple} style={{ marginTop: 60 }} />}

        {!loading && events.length === 0 && (
          <View style={s.empty}>
            <LinearGradient colors={['#1A1030', '#0D0920']} style={s.emptyIcon}>
              <Text style={{ fontSize: 40 }}>🔭</Text>
            </LinearGradient>
            <Text style={s.emptyTitle}>Nessun evento qui vicino</Text>
            <Text style={s.emptySub}>Sii il primo a pubblicare!</Text>
            <TouchableOpacity
              style={s.emptyBtn}
              onPress={() => { setPublishParams({ mode: 'solo' }); setPublishVisible(true); }}
              activeOpacity={0.85}
            >
              <LinearGradient colors={[C.purple, C.purpleB]} style={s.emptyBtnGrad}>
                <Text style={s.emptyBtnTxt}>+ Pubblica un evento</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        )}

        {events.map(e => (
          <EventCard
            key={e.id} event={e} myId={myId}
            onToggleJoin={() => handleToggleJoin(e)}
            onPress={() => navigation.navigate('EventDetail', { eventId: e.id })}
          />
        ))}

        {/* Strip pubblica in fondo */}
        {!loading && events.length > 0 && (
          <TouchableOpacity
            style={s.pubStrip}
            onPress={() => { setPublishParams({ mode: 'solo' }); setPublishVisible(true); }}
            activeOpacity={0.85}
          >
            <View style={s.pubIcon}><Text style={{ fontSize: 18 }}>📣</Text></View>
            <View style={{ flex: 1 }}>
              <Text style={s.pubTitle}>Sei fuori stasera?</Text>
              <Text style={s.pubSub}>Pubblica dove sei · invita chi è vicino</Text>
            </View>
            <Ionicons name="arrow-forward" size={16} color={C.purple} />
          </TouchableOpacity>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

export default EventsScreen;

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: C.bg },
  header:  { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 13, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  title:   { fontSize: 26, fontWeight: '900', color: C.text, letterSpacing: -0.7 },
  subtitle:{ fontSize: 11, color: C.textDim, marginTop: 1 },
  livePill:{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(74,222,128,0.07)', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(74,222,128,0.18)' },
  liveTxt: { fontSize: 11, fontWeight: '700', color: C.green },
  addBtn:  { width: 38, height: 38, borderRadius: 13, overflow: 'hidden' },
  addGrad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  feed:    { paddingHorizontal: 14, paddingTop: 16 },
  empty:        { alignItems: 'center', paddingTop: 70, paddingHorizontal: 32 },
  emptyIcon:    { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', marginBottom: 20, borderWidth: 1, borderColor: C.purple + '28' },
  emptyTitle:   { fontSize: 18, fontWeight: '800', color: C.textSec, marginBottom: 8 },
  emptySub:     { fontSize: 13, color: C.textDim, marginBottom: 24 },
  emptyBtn:     { borderRadius: 16, overflow: 'hidden' },
  emptyBtnGrad: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 13 },
  emptyBtnTxt:  { fontSize: 14, fontWeight: '800', color: '#000' },
  pubStrip:  { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.surface, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.purple + '22', marginBottom: 10 },
  pubIcon:   { width: 40, height: 40, borderRadius: 12, backgroundColor: C.purple + '14', alignItems: 'center', justifyContent: 'center' },
  pubTitle:  { fontSize: 13, fontWeight: '800', color: C.text, marginBottom: 2 },
  pubSub:    { fontSize: 11, color: C.textSec },
});