// TonightScreen.tsx — Stasera: uscite spontanee + eventi pubblicati dai gruppi

import React, { useState, useRef, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView,
  TouchableOpacity, Animated, Dimensions, Image, Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@theme';
import { mockUsers } from '@utils/mockData';
import { usePublishedEventsStore } from '@store/publishedEventsStore';

const { width } = Dimensions.get('window');

interface Props { navigation: any }

// ─── Mock statici ─────────────────────────────────────────────────────────────
const AVAILABLE_NOW = mockUsers.slice(0, 4).map((u, i) => ({
  ...u,
  distance:   [0.5, 1.2, 2.3, 3.1][i],
  vibe:       ['Aperitivo 🍹', 'Cena fuori 🍽️', 'Movida 🌙', 'Chill & Talk ✨'][i],
  onlineSince:['2 min fa', '5 min fa', '12 min fa', '20 min fa'][i],
}));

const ACTIVE_GROUPS = [
  { id: 'ag1', name: 'Aperitivo in Centro',  members: 4, max: 6,  time: '19:00', place: 'Piazza del Gesù',     icon: '🍸', dist: 0.8, compat: 94 },
  { id: 'ag2', name: 'Cena Giapponese 🍣',  members: 3, max: 5,  time: '20:30', place: 'Quartieri Spagnoli',  icon: '🍱', dist: 1.4, compat: 87 },
  { id: 'ag3', name: 'Serata Live Music',    members: 6, max: 8,  time: '22:00', place: 'Bourbon Street',      icon: '🎸', dist: 2.1, compat: 79 },
];

const SPONTANEOUS = [
  { id: 's1', emoji: '🍕', title: 'Pizza & Chiacchiere',    desc: '3 persone nelle vicinanze vogliono la stessa cosa', color: '#F59E0B' },
  { id: 's2', emoji: '🚶', title: 'Passeggiata Lungomare',  desc: 'Brezza fresca, cielo stellato — perfetto stasera',  color: '#3B82F6' },
  { id: 's3', emoji: '🎬', title: 'Cinema + Dopocinema',    desc: 'Film tra 2 ore, 2 posti liberi',                    color: '#8B5CF6' },
];

// ─── LiveDot ──────────────────────────────────────────────────────────────────
const LiveDot: React.FC<{ color?: string; size?: number }> = ({ color = '#4ADE80', size = 8 }) => {
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(0.8)).current;
  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.parallel([
        Animated.timing(scale,   { toValue: 1.8, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0,   duration: 700, useNativeDriver: true }),
      ]),
      Animated.parallel([
        Animated.timing(scale,   { toValue: 1,   duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.8, duration: 700, useNativeDriver: true }),
      ]),
    ])).start();
  }, []);
  const ring = size * 1.8;
  return (
    <View style={{ width: ring, height: ring, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: ring, height: ring, borderRadius: ring / 2, backgroundColor: color, opacity, transform: [{ scale }] }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
};

// ─── NowCard ─────────────────────────────────────────────────────────────────
const NowCard: React.FC<{ user: typeof AVAILABLE_NOW[0] }> = ({ user }) => (
  <TouchableOpacity style={nc.card} activeOpacity={0.85}>
    <View style={nc.imgWrap}>
      <Image source={{ uri: user.avatarUrl }} style={nc.img} />
      <View style={nc.liveDot}><LiveDot /></View>
    </View>
    <View style={nc.vibeBadge}><Text style={nc.vibeText}>{user.vibe}</Text></View>
    <Text style={nc.name} numberOfLines={1}>{user.displayName.split(' ')[0]}</Text>
    <Text style={nc.dist}>{user.distance} km • {user.onlineSince}</Text>
    <View style={nc.bar}><View style={[nc.barFill, { width: `${user.trustScore}%` as any }]} /></View>
    <Text style={nc.compat}>{user.trustScore}% affinità</Text>
  </TouchableOpacity>
);
const nc = StyleSheet.create({
  card:      { width: 130, backgroundColor: '#111', borderRadius: 20, padding: 12, alignItems: 'center', marginRight: 12, borderWidth: 1, borderColor: '#1E1E1E' },
  imgWrap:   { position: 'relative', marginBottom: 8 },
  img:       { width: 64, height: 64, borderRadius: 32 },
  liveDot:   { position: 'absolute', bottom: 2, right: 2, backgroundColor: '#111', borderRadius: 10, padding: 2 },
  vibeBadge: { backgroundColor: '#1E1B4B', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 6 },
  vibeText:  { fontSize: 10, fontWeight: '600', color: '#A78BFA' },
  name:      { fontSize: 13, fontWeight: '700', color: '#F0F0F0', marginBottom: 2 },
  dist:      { fontSize: 10, color: '#555', marginBottom: 8, textAlign: 'center' },
  bar:       { height: 3, backgroundColor: '#1A1A1A', borderRadius: 2, width: '100%', overflow: 'hidden', marginBottom: 3 },
  barFill:   { height: '100%', backgroundColor: '#818CF8', borderRadius: 2 },
  compat:    { fontSize: 10, color: '#818CF8', fontWeight: '600' },
});

// ─── GroupTonightCard ─────────────────────────────────────────────────────────
const GroupTonightCard: React.FC<{ group: typeof ACTIVE_GROUPS[0] }> = ({ group }) => (
  <TouchableOpacity style={gtc.card} activeOpacity={0.85}>
    <View style={gtc.left}>
      <View style={gtc.ico}><Text style={{ fontSize: 22 }}>{group.icon}</Text></View>
      <View style={{ flex: 1 }}>
        <Text style={gtc.name} numberOfLines={1}>{group.name}</Text>
        <View style={gtc.meta}>
          <Ionicons name="time-outline" size={12} color="#555" />
          <Text style={gtc.metaTxt}>{group.time}</Text>
          <Ionicons name="location-outline" size={12} color="#555" />
          <Text style={gtc.metaTxt} numberOfLines={1}>{group.place}</Text>
        </View>
        <Text style={gtc.members}>{group.members}/{group.max} persone · {group.dist} km</Text>
      </View>
    </View>
    <View style={gtc.right}>
      <View style={gtc.compatBadge}><Text style={gtc.compatTxt}>{group.compat}%</Text></View>
      <TouchableOpacity style={gtc.joinBtn} activeOpacity={0.85}>
        <Text style={gtc.joinTxt}>Unisciti</Text>
      </TouchableOpacity>
    </View>
  </TouchableOpacity>
);
const gtc = StyleSheet.create({
  card:       { backgroundColor: '#111', borderRadius: 18, padding: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, borderWidth: 1, borderColor: '#1E1E1E' },
  left:       { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  ico:        { width: 48, height: 48, borderRadius: 14, backgroundColor: '#1E1B4B', alignItems: 'center', justifyContent: 'center' },
  name:       { fontSize: 14, fontWeight: '700', color: '#F0F0F0', marginBottom: 3, maxWidth: width * 0.4 },
  meta:       { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4 },
  metaTxt:    { fontSize: 11, color: '#555' },
  members:    { fontSize: 11, color: '#555' },
  right:      { alignItems: 'center', gap: 8 },
  compatBadge:{ backgroundColor: '#14532D', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  compatTxt:  { fontSize: 12, fontWeight: '800', color: '#4ADE80' },
  joinBtn:    { backgroundColor: '#6C5CE7', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 },
  joinTxt:    { fontSize: 12, fontWeight: '700', color: '#fff' },
});

// ─── PublishedEventCard (dagli itinerari dei gruppi) ─────────────────────────
const PubEventCard: React.FC<{
  event: ReturnType<ReturnType<typeof usePublishedEventsStore>['getTonightEvents']>[0];
  onJoin: () => void;
  onPress: () => void;
}> = ({ event, onJoin, onPress }) => {
  const typeEmoji: Record<string, string> = { bar: '🍸', restaurant: '🍽️', activity: '🎯', park: '🌳', venue: '🎭', other: '📍' };
  const isFull = event.attendeesCount >= event.maxAttendees;
  const pct    = Math.min((event.attendeesCount / event.maxAttendees) * 100, 100);

  return (
    <TouchableOpacity style={pec.card} onPress={onPress} activeOpacity={0.85}>
      {/* Badge "Da Itinerario" */}
      <View style={pec.srcBadge}>
        <LiveDot color="#4ADE80" size={6} />
        <Text style={pec.srcTxt}>👥 {event.groupName} · Da Itinerario</Text>
      </View>

      <View style={pec.row}>
        <View style={pec.ico}><Text style={{ fontSize: 26 }}>{typeEmoji[event.stopType] ?? '📍'}</Text></View>
        <View style={{ flex: 1 }}>
          <Text style={pec.title} numberOfLines={2}>{event.title}</Text>
          <View style={pec.meta}>
            <Ionicons name="time-outline"     size={12} color="#555" />
            <Text style={pec.metaTxt}>Stasera {event.startTime}</Text>
            <Ionicons name="location-outline" size={12} color="#555" />
            <Text style={pec.metaTxt} numberOfLines={1}>{event.place}</Text>
          </View>
          <View style={pec.meta}>
            <Ionicons name="navigate-outline" size={12} color="#555" />
            <Text style={pec.metaTxt}>{event.distanceKm.toFixed(1)} km</Text>
          </View>
        </View>
      </View>

      {/* Progress */}
      <View style={pec.progress}>
        <View style={pec.progressBar}>
          <View style={[pec.progressFill, { width: `${pct}%` as any, backgroundColor: isFull ? '#EF4444' : '#4ADE80' }]} />
        </View>
        <Text style={pec.progressTxt}>{event.attendeesCount}/{event.maxAttendees}</Text>
      </View>

      <View style={pec.footer}>
        <View style={pec.freeBadge}><Text style={pec.freeTxt}>GRATIS</Text></View>
        <TouchableOpacity
          style={[pec.joinBtn, event.isJoined && pec.joinBtnDone, isFull && !event.isJoined && pec.joinBtnFull]}
          onPress={onJoin}
          disabled={isFull && !event.isJoined}
          activeOpacity={0.85}
        >
          <Text style={pec.joinTxt}>{event.isJoined ? '✓ Partecipo' : isFull ? 'Completo' : 'Partecipo →'}</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};
const pec = StyleSheet.create({
  card:        { backgroundColor: '#0F0F0F', borderRadius: 18, padding: 14, marginBottom: 12, borderWidth: 1.5, borderColor: '#4ADE8033' },
  srcBadge:    { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  srcTxt:      { fontSize: 11, fontWeight: '700', color: '#4ADE80' },
  row:         { flexDirection: 'row', gap: 12, marginBottom: 12 },
  ico:         { width: 52, height: 52, borderRadius: 16, backgroundColor: '#1A1A1A', alignItems: 'center', justifyContent: 'center' },
  title:       { fontSize: 15, fontWeight: '700', color: '#F0F0F0', marginBottom: 5 },
  meta:        { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  metaTxt:     { fontSize: 11, color: '#666' },
  progress:    { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  progressBar: { flex: 1, height: 4, backgroundColor: '#1A1A1A', borderRadius: 3, overflow: 'hidden' },
  progressFill:{ height: '100%', borderRadius: 3 },
  progressTxt: { fontSize: 11, color: '#666', minWidth: 40 },
  footer:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  freeBadge:   { backgroundColor: '#14532D', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  freeTxt:     { fontSize: 10, fontWeight: '800', color: '#4ADE80' },
  joinBtn:     { backgroundColor: '#6C5CE7', borderRadius: 10, paddingHorizontal: 16, paddingVertical: 7 },
  joinBtnDone: { backgroundColor: '#14532D' },
  joinBtnFull: { backgroundColor: '#1A1A1A' },
  joinTxt:     { fontSize: 12, fontWeight: '700', color: '#fff' },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export const TonightScreen: React.FC<Props> = ({ navigation }) => {
  const [isAvailable, setAvailable]   = useState(true);
  const [filter, setFilter]           = useState<'tutti' | 'vicino' | 'compatibili'>('tutti');
  const pulseAnim                     = useRef(new Animated.Value(1)).current;

  // Store eventi pubblicati
  const { getTonightEvents, toggleJoin } = usePublishedEventsStore();
  const publishedTonight = getTonightEvents();

  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1.04, duration: 1500, useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 1,    duration: 1500, useNativeDriver: true }),
    ])).start();
  }, []);

  const filteredGroups = filter === 'vicino'
    ? ACTIVE_GROUPS.filter(g => g.dist <= 1.5)
    : filter === 'compatibili'
    ? ACTIVE_GROUPS.filter(g => g.compat >= 85)
    : ACTIVE_GROUPS;

  const totalActive = AVAILABLE_NOW.length + ACTIVE_GROUPS.length + publishedTonight.length;

  return (
    <SafeAreaView style={s.safe}>
      {/* Header */}
      <LinearGradient colors={['#1E1B4B', '#312E81']} style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={22} color="#fff" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <View style={s.hRow}>
            <Text style={s.hTitle}>🌙 Stasera</Text>
            <View style={s.liveChip}>
              <LiveDot size={6} />
              <Text style={s.liveChipTxt}>{totalActive} attivi ora</Text>
            </View>
          </View>
          <Text style={s.hSub}>Uscite spontanee nelle vicinanze</Text>
        </View>
      </LinearGradient>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>

        {/* Disponibilità toggle */}
        <View style={s.availWrap}>
          <LinearGradient
            colors={isAvailable ? ['#4C1D95', '#6D28D9'] : ['#1A1A1A', '#222']}
            style={s.availGrad}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.availTitle}>{isAvailable ? '✅ Sei disponibile stasera!' : '💤 Non disponibile'}</Text>
              <Text style={s.availSub}>{isAvailable ? 'Gli altri possono vederti e invitarti' : 'Attiva per comparire nelle ricerche'}</Text>
            </View>
            <Switch
              value={isAvailable}
              onValueChange={setAvailable}
              trackColor={{ false: '#333', true: '#A78BFA' }}
              thumbColor="#fff"
            />
          </LinearGradient>
        </View>

        {/* Idee spontanee */}
        <View style={s.sec}>
          <Text style={s.secTitle}>⚡ Idee Spontanee</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingLeft: 16, gap: 10 }}>
            {SPONTANEOUS.map(idea => (
              <Animated.View key={idea.id} style={{ transform: [{ scale: pulseAnim }] }}>
                <TouchableOpacity activeOpacity={0.85}>
                  <LinearGradient
                    colors={[idea.color + '22', idea.color + '11']}
                    style={[si.card, { borderColor: idea.color + '44' }]}
                  >
                    <Text style={si.emoji}>{idea.emoji}</Text>
                    <Text style={si.title}>{idea.title}</Text>
                    <Text style={si.desc}>{idea.desc}</Text>
                    <View style={[si.btn, { backgroundColor: idea.color }]}>
                      <Text style={si.btnTxt}>Partecipo →</Text>
                    </View>
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            ))}
          </ScrollView>
        </View>

        {/* ── EVENTI PUBBLICATI DAI GRUPPI ── */}
        {publishedTonight.length > 0 && (
          <View style={s.sec}>
            <View style={s.secHeader}>
              <View style={s.secTitleRow}>
                <Text style={s.secTitle}>👥 Uscite dai Gruppi</Text>
                <View style={s.newBadge}><LiveDot size={5} /><Text style={s.newBadgeTxt}>LIVE</Text></View>
              </View>
              <TouchableOpacity onPress={() => navigation.navigate('NearbyEvents')}>
                <Text style={s.seeAll}>Vedi tutti →</Text>
              </TouchableOpacity>
            </View>
            <View style={{ paddingHorizontal: 16 }}>
              {publishedTonight.map(ev => (
                <PubEventCard
                  key={ev.id}
                  event={ev}
                  onJoin={() => toggleJoin(ev.id)}
                  onPress={() => navigation.navigate('NearbyEvents')}
                />
              ))}
            </View>
          </View>
        )}

        {/* Persone disponibili ora */}
        <View style={s.sec}>
          <View style={s.secHeader}>
            <Text style={s.secTitle}>👥 Disponibili ora</Text>
            <TouchableOpacity><Text style={s.seeAll}>Vedi tutti</Text></TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingLeft: 16 }}>
            {AVAILABLE_NOW.map(u => <NowCard key={u.id} user={u} />)}
          </ScrollView>
        </View>

        {/* Gruppi attivi */}
        <View style={s.sec}>
          <View style={s.secHeader}>
            <Text style={s.secTitle}>🎯 Gruppi Attivi</Text>
          </View>
          <View style={s.filterRow}>
            {(['tutti', 'vicino', 'compatibili'] as const).map(f => (
              <TouchableOpacity
                key={f}
                style={[s.filterChip, filter === f && s.filterChipActive]}
                onPress={() => setFilter(f)}
              >
                <Text style={[s.filterTxt, filter === f && s.filterTxtActive]}>
                  {f === 'tutti' ? 'Tutti' : f === 'vicino' ? '📍 Vicino' : '✨ Compatibili'}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={{ paddingHorizontal: 16 }}>
            {filteredGroups.map(g => <GroupTonightCard key={g.id} group={g} />)}
            {filteredGroups.length === 0 && (
              <View style={s.empty}>
                <Text style={s.emptyTxt}>Nessun gruppo con questi filtri</Text>
              </View>
            )}
          </View>
        </View>

        {/* CTA crea uscita */}
        <View style={{ paddingHorizontal: 16 }}>
          <TouchableOpacity activeOpacity={0.85}>
            <LinearGradient colors={['#1E1B4B', '#4C1D95']} style={s.createBtn} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
              <Ionicons name="add-circle-outline" size={22} color="#fff" />
              <View>
                <Text style={s.createTitle}>Crea Uscita Stasera</Text>
                <Text style={s.createSub}>Spontanea, semplice, reale</Text>
              </View>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const si = StyleSheet.create({
  card:  { width: 170, borderRadius: 18, padding: 16, borderWidth: 1.5, gap: 6 },
  emoji: { fontSize: 30 },
  title: { fontSize: 14, fontWeight: '700', color: '#F0F0F0' },
  desc:  { fontSize: 11, color: '#888', lineHeight: 16 },
  btn:   { paddingVertical: 8, borderRadius: 10, alignItems: 'center', marginTop: 4 },
  btnTxt:{ fontSize: 12, fontWeight: '700', color: '#fff' },
});

const s = StyleSheet.create({
  safe:      { flex: 1, backgroundColor: '#080808' },
  header:    { paddingTop: 8, paddingBottom: 20, paddingHorizontal: 20, flexDirection: 'row', alignItems: 'center', gap: 14 },
  backBtn:   { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.15)' },
  hRow:      { flexDirection: 'row', alignItems: 'center', gap: 10 },
  hTitle:    { fontSize: 20, fontWeight: '800', color: '#fff' },
  liveChip:  { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#4ADE8022', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  liveChipTxt:{ fontSize: 11, fontWeight: '700', color: '#4ADE80' },
  hSub:      { fontSize: 13, color: 'rgba(255,255,255,0.6)', marginTop: 3 },

  availWrap: { margin: 16, borderRadius: 20, overflow: 'hidden' },
  availGrad: { padding: 18, flexDirection: 'row', alignItems: 'center', gap: 16 },
  availTitle:{ fontSize: 15, fontWeight: '700', color: '#fff', marginBottom: 3 },
  availSub:  { fontSize: 12, color: 'rgba(255,255,255,0.65)' },

  sec:       { marginBottom: 24 },
  secHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12 },
  secTitleRow:{ flexDirection: 'row', alignItems: 'center', gap: 8 },
  secTitle:  { fontSize: 17, fontWeight: '700', color: '#F0F0F0', paddingHorizontal: 16, marginBottom: 12 },
  newBadge:  { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#4ADE8022', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1, borderColor: '#4ADE8033' },
  newBadgeTxt:{ fontSize: 9, fontWeight: '800', color: '#4ADE80' },
  seeAll:    { fontSize: 13, fontWeight: '600', color: '#818CF8' },

  filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 12 },
  filterChip:{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: '#111', borderWidth: 1.5, borderColor: '#1E1E1E' },
  filterChipActive: { backgroundColor: '#6C5CE7', borderColor: '#6C5CE7' },
  filterTxt: { fontSize: 13, fontWeight: '600', color: '#666' },
  filterTxtActive:  { color: '#fff' },

  empty:     { paddingVertical: 24, alignItems: 'center' },
  emptyTxt:  { fontSize: 13, color: '#555' },

  createBtn:  { borderRadius: 20, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14 },
  createTitle:{ fontSize: 15, fontWeight: '800', color: '#fff' },
  createSub:  { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
});

export default TonightScreen;
