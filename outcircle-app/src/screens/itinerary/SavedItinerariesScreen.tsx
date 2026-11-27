// SavedItinerariesScreen.tsx — v4
// ✅ Mostra itinerari personali E di gruppo in un'unica lista
// ✅ Badge gruppo / personale per distinguerli
// ✅ Tap su tappa → StopDetailModal completo
// ✅ Itinerari di gruppo → naviga a GroupItineraryDetail

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, RefreshControl, Alert, Animated,
  Modal, Pressable, Platform, Linking, Dimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '@store';
import {
  loadAllItinerariesForUser,
  deleteSavedItinerary,
  type UnifiedItinerary,
  type SavedStop,
} from '@services/firebase/savedItinerariesService';

interface Props { navigation: any }

const { height } = Dimensions.get('window');

const T = {
  bg:        '#07060A',
  surface:   '#0E0D14',
  card:      '#12111A',
  cardHi:    '#16151F',
  border:    '#1C1A28',
  purple:    '#A78BFA',
  purpleB:   '#6D28D9',
  amber:     '#FCD34D',
  amberB:    '#D97706',
  text:      '#F2EEE8',
  textSec:   '#7A7490',
  textMute:  '#3E3A50',
  textMuted: '#3E3A50',
  green:     '#4ADE80',
};

const STOP_EMOJI: Record<string, string> = {
  bar: '🍸', restaurant: '🍽️', activity: '🎯',
  park: '🌳', venue: '🎭', other: '📍',
};

const CARD_ACCENTS = [
  { a: '#A78BFA', b: '#6D28D9' },
  { a: '#FCD34D', b: '#D97706' },
  { a: '#34D399', b: '#059669' },
  { a: '#60A5FA', b: '#1D4ED8' },
  { a: '#F87171', b: '#B91C1C' },
];
const getAccent = (idx: number) => CARD_ACCENTS[idx % CARD_ACCENTS.length];

const formatDate = (d: Date) => {
  try { return d.toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' }); }
  catch { return ''; }
};

// ── OpenBadge ─────────────────────────────────────────────────────────────────
const OpenBadge: React.FC<{ openNow: boolean }> = ({ openNow }) => (
  <View style={[ob.pill, {
    backgroundColor: openNow ? '#4ADE8018' : '#F8717118',
    borderColor:     openNow ? '#4ADE8040' : '#F8717140',
  }]}>
    <View style={[ob.dot, { backgroundColor: openNow ? '#4ADE80' : '#F87171' }]} />
    <Text style={[ob.txt, { color: openNow ? '#4ADE80' : '#F87171' }]}>
      {openNow ? 'Aperto ora' : 'Chiuso'}
    </Text>
  </View>
);
const ob = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, alignSelf: 'flex-start' },
  dot:  { width: 6, height: 6, borderRadius: 3 },
  txt:  { fontSize: 11, fontWeight: '700' },
});

// ── StopDetailModal ───────────────────────────────────────────────────────────
const StopDetailModal: React.FC<{
  stop: SavedStop | null; visible: boolean; onClose: () => void;
  accent: string; accentB: string;
}> = ({ stop, visible, onClose, accent }) => {
  const slideY      = useRef(new Animated.Value(height)).current;
  const bgOpacity   = useRef(new Animated.Value(0)).current;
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

  if (!stop) return null;

  const isFree     = (stop.estimatedCost ?? 0) === 0;
  const hasPhone   = !!stop.phoneNumber;
  const hasWebsite = !!stop.website;
  const hasRating  = stop.rating != null;
  const durLabel   = stop.estimatedDuration
    ? (stop.estimatedDuration >= 60
        ? `${Math.round(stop.estimatedDuration / 60 * 10) / 10}h`
        : `${stop.estimatedDuration}'`)
    : null;

  const openPhone   = () => stop.phoneNumber && Linking.openURL(`tel:${stop.phoneNumber}`);
  const openWebsite = () => { const u = stop.website; if (u) Linking.openURL(u.startsWith('http') ? u : `https://${u}`); };
  const openMaps    = () => {
    if (stop.googleMapsUrl) { Linking.openURL(stop.googleMapsUrl); return; }
    if (stop.latitude && stop.longitude) {
      const lbl = encodeURIComponent(stop.name);
      Linking.openURL(Platform.OS === 'ios'
        ? `maps:0,0?q=${lbl}@${stop.latitude},${stop.longitude}`
        : `geo:${stop.latitude},${stop.longitude}?q=${stop.latitude},${stop.longitude}(${lbl})`);
    } else if (stop.address) {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address)}`);
    }
  };
  const openWeb = () =>
    Linking.openURL(`https://www.google.com/search?q=${encodeURIComponent(`${stop.name} ${stop.address ?? ''}`)}`);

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
        <Animated.View style={{ transform: [{ scale: headerScale }] }}>
          <LinearGradient colors={[accent + '28', accent + '0C', T.surface]} style={mo.hero} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}>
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
                  <Text style={mo.heroAddr} numberOfLines={2}>{stop.address ?? 'Indirizzo non disponibile'}</Text>
                  <View style={[mo.addrChip, { backgroundColor: accent + '18', borderColor: accent + '30' }]}>
                    <Ionicons name="open-outline" size={10} color={accent} />
                  </View>
                </TouchableOpacity>
                {stop.openNow != null && <View style={{ marginTop: 10 }}><OpenBadge openNow={stop.openNow} /></View>}
              </View>
              <Text style={mo.heroEmojiDecor}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
            </View>
          </LinearGradient>
        </Animated.View>

        <View style={mo.statsRow}>
          {durLabel && (<>
            <View style={mo.statItem}>
              <Ionicons name="time-outline" size={14} color={accent} />
              <Text style={[mo.statVal, { color: accent }]}>{durLabel}</Text>
              <Text style={mo.statLbl}>Durata</Text>
            </View>
            <View style={mo.statDiv} />
          </>)}
          <View style={mo.statItem}>
            <Ionicons name="wallet-outline" size={14} color={isFree ? T.green : accent} />
            <Text style={[mo.statVal, { color: isFree ? T.green : accent }]}>{isFree ? 'Gratis' : `€${stop.estimatedCost}`}</Text>
            <Text style={mo.statLbl}>A persona</Text>
          </View>
          {hasRating && (<>
            <View style={mo.statDiv} />
            <View style={mo.statItem}>
              <Text style={{ fontSize: 13 }}>⭐</Text>
              <Text style={[mo.statVal, { color: '#F59E0B' }]}>{stop.rating}</Text>
              <Text style={mo.statLbl}>{stop.userRatingsTotal ? `${stop.userRatingsTotal} rec.` : 'Rating'}</Text>
            </View>
          </>)}
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={mo.body} showsVerticalScrollIndicator={false} bounces>
          <View style={mo.actionsRow}>
            {actionBtns.map(({ icon, label, color, onPress, enabled }) => (
              <TouchableOpacity key={label} style={[mo.actionBtn, { borderColor: enabled ? color + '50' : T.border, backgroundColor: enabled ? color + '10' : T.card, opacity: enabled ? 1 : 0.28 }]} onPress={enabled ? onPress : undefined} activeOpacity={0.72}>
                <View style={[mo.actionIconWrap, { backgroundColor: enabled ? color + '18' : T.cardHi }]}>
                  <Ionicons name={icon as any} size={17} color={enabled ? color : T.textMuted} />
                </View>
                <Text style={[mo.actionTxt, { color: enabled ? color : T.textMuted }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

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
                    <Text style={[mo.contactVal, { color: '#60A5FA' }]}>{stop.phoneNumber}</Text>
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
                      {stop.website?.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={13} color="#F59E0B50" />
                </TouchableOpacity>
              )}
            </View>
          )}
          {stop.description ? (
            <View style={[mo.sectionCard, { borderColor: T.border }]}>
              <View style={mo.sectionHeader}>
                <Ionicons name="information-circle-outline" size={11} color={T.textSec} />
                <Text style={mo.sectionTitle}>INFO</Text>
              </View>
              <Text style={mo.descTxt}>{stop.description}</Text>
            </View>
          ) : null}
          <View style={{ height: 32 }} />
        </ScrollView>
      </Animated.View>
    </Modal>
  );
};

const mo = StyleSheet.create({
  sheet:           { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: T.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '88%', borderTopWidth: 1, borderColor: '#22203A' },
  bar:             { width: 36, height: 4, backgroundColor: '#2A2840', borderRadius: 2, alignSelf: 'center', marginTop: 12, marginBottom: 2 },
  hero:            { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 20, overflow: 'hidden' },
  heroOrb:         { position: 'absolute', width: 180, height: 180, borderRadius: 90, top: -60, right: -40 },
  heroTopRow:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 },
  typeBadge:       { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  typeTxt:         { fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  closeBtn:        { width: 30, height: 30, borderRadius: 10, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border },
  heroBody:        { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroContent:     { flex: 1 },
  heroName:        { fontSize: 22, fontWeight: '900', color: T.text, letterSpacing: -0.5, marginBottom: 8 },
  addrRow:         { flexDirection: 'row', alignItems: 'center', gap: 5 },
  heroAddr:        { fontSize: 12, color: T.textSec, flex: 1 },
  addrChip:        { width: 18, height: 18, borderRadius: 5, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  heroEmojiDecor:  { fontSize: 48, opacity: 0.15, marginTop: -6 },
  statsRow:        { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: T.border, paddingHorizontal: 20 },
  statItem:        { flex: 1, alignItems: 'center', gap: 3 },
  statVal:         { fontSize: 16, fontWeight: '900' },
  statLbl:         { fontSize: 10, color: T.textSec, fontWeight: '600' },
  statDiv:         { width: 1, height: 36, backgroundColor: T.border },
  body:            { paddingHorizontal: 18, paddingTop: 18 },
  actionsRow:      { flexDirection: 'row', gap: 10, marginBottom: 18 },
  actionBtn:       { flex: 1, alignItems: 'center', gap: 7, borderRadius: 16, paddingVertical: 14, borderWidth: 1 },
  actionIconWrap:  { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  actionTxt:       { fontSize: 11, fontWeight: '700' },
  sectionCard:     { backgroundColor: T.card, borderRadius: 16, padding: 14, borderWidth: 1 },
  sectionHeader:   { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 12 },
  sectionTitle:    { fontSize: 10, fontWeight: '800', color: T.textSec, letterSpacing: 1.2 },
  contactRow:      { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  contactRowBorder:{ borderTopWidth: 1, borderTopColor: T.border },
  contactIcon:     { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  contactVal:      { fontSize: 13, fontWeight: '700' },
  descTxt:         { fontSize: 13, color: T.textSec, lineHeight: 20 },
});

// ── ItineraryCard ─────────────────────────────────────────────────────────────
const ItineraryCard: React.FC<{
  itin: UnifiedItinerary;
  idx: number;
  onComplete: () => void;
  onStopPress: (stop: SavedStop, accent: string, accentB: string) => void;
  onPress: () => void;
  onPublishStop: (stop: SavedStop, itin: UnifiedItinerary) => void;
}> = ({ itin, idx, onComplete, onStopPress, onPress, onPublishStop }) => {
  const isGroup  = itin.source === 'group';
  const canManage = isGroup && ((itin as any).isAdmin || (itin as any).isMod);
  // Può pubblicare tappe: admin/mod di gruppo OPPURE itinerario personale
  const canPublish = canManage || itin.source === 'personal';
  const { a, b } = isGroup
    ? { a: T.amber, b: T.amberB }
    : getAccent(idx);

  const completedStops: string[] = isGroup ? ((itin as any).completedStops ?? []) : [];
  const doneCount = completedStops.length;
  const totalStops = itin.stops.length;
  const hasProgress = isGroup && totalStops > 0;

  return (
    <TouchableOpacity style={s.card} onPress={onPress} activeOpacity={isGroup ? 0.88 : 1}>
      <LinearGradient colors={[a, b]} style={s.cardTopLine} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} />
      <LinearGradient colors={[a + '0A', 'transparent']} style={StyleSheet.absoluteFill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} pointerEvents="none" />

      <View style={s.cardHeader}>
        <View style={[s.cardIconWrap, { backgroundColor: a + '18', borderColor: a + '30' }]}>
          <Text style={{ fontSize: 22 }}>{isGroup ? '👥' : '🗺️'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle} numberOfLines={1}>{itin.title}</Text>
          <View style={s.metaRow}>
            {/* Badge source */}
            {isGroup ? (
              <View style={[s.metaChip, { backgroundColor: a + '18', borderColor: a + '30' }]}>
                <Text style={{ fontSize: 9 }}>{(itin as any).groupEmoji ?? '👥'}</Text>
                <Text style={[s.metaChipTxt, { color: a }]}>{(itin as any).groupName}</Text>
              </View>
            ) : (
              <View style={s.metaChip}>
                <Ionicons name="person-outline" size={9} color={T.textSec} />
                <Text style={s.metaChipTxt}>Personale</Text>
              </View>
            )}
            {itin.city ? (
              <View style={s.metaChip}>
                <Ionicons name="location-outline" size={10} color={T.textSec} />
                <Text style={s.metaChipTxt}>{itin.city}</Text>
              </View>
            ) : null}
            <View style={s.metaChip}>
              <Ionicons name="calendar-outline" size={10} color={T.textSec} />
              <Text style={s.metaChipTxt}>{formatDate(itin.savedAt)}</Text>
            </View>
            <View style={[s.metaChip, { backgroundColor: a + '12', borderColor: a + '25' }]}>
              <Ionicons name="flag-outline" size={10} color={a} />
              <Text style={[s.metaChipTxt, { color: a }]}>{totalStops} tappe</Text>
            </View>
          </View>
        </View>
        {/* Gruppo: badge progresso — Personale: niente */}
        {isGroup && (
          <View style={[s.progressBadge, { borderColor: a + '40', backgroundColor: a + '12' }]}>
            <Text style={[s.progressBadgeTxt, { color: a }]}>{doneCount}/{totalStops}</Text>
          </View>
        )}
      </View>

      {/* Barra progresso per itinerari di gruppo */}
      {hasProgress && (
        <View style={s.progressTrackWrap}>
          <View style={s.progressTrack}>
            <View style={[s.progressFill, {
              width: `${Math.round((doneCount / totalStops) * 100)}%`,
              backgroundColor: doneCount === totalStops ? T.green : a,
            }]} />
          </View>
          <Text style={[s.progressLabel, { color: T.textMute }]}>
            {doneCount === totalStops ? '✅ Pronto per completare' : `${Math.round((doneCount / totalStops) * 100)}% completato`}
          </Text>
        </View>
      )}

      {/* Timeline tappe */}
      {itin.stops.length > 0 && (
        <View style={s.timeline}>
          {itin.stops.map((stop, i) => {
            const isDone = isGroup && completedStops.includes(stop.id);
            return (
              <TouchableOpacity
                key={stop.id}
                style={s.stopRow}
                onPress={e => { e.stopPropagation(); onStopPress(stop, a, b); }}
                activeOpacity={0.72}
              >
                <View style={s.tlCol}>
                  <View style={[s.tlDot, { backgroundColor: isDone ? T.green : a }]}>
                    {isDone && <Ionicons name="checkmark" size={7} color="#000" />}
                  </View>
                  {i < itin.stops.length - 1 && (
                    <LinearGradient colors={[a + '40', a + '10']} style={s.tlLine} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} />
                  )}
                </View>
                <View style={[s.stopContent, { backgroundColor: a + '06', borderColor: isDone ? T.green + '30' : a + '18' }]}>
                  <View style={[s.stopEmojiBox, { borderColor: a + '25' }]}>
                    {isDone
                      ? <Ionicons name="checkmark-circle" size={16} color={T.green} />
                      : <Text style={{ fontSize: 14 }}>{STOP_EMOJI[stop.type] ?? '📍'}</Text>
                    }
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.stopName, isDone && { color: T.textSec, textDecorationLine: 'line-through' }]} numberOfLines={1}>{stop.name}</Text>
                    {stop.address ? <Text style={s.stopAddr} numberOfLines={1}>{stop.address}</Text> : null}
                  </View>
                  <View style={s.stopRight}>
                    {stop.estimatedDuration ? (
                      <View style={s.stopDurChip}>
                        <Text style={s.stopDurTxt}>{stop.estimatedDuration}min</Text>
                      </View>
                    ) : null}
                    {/* Pulsante pubblica — solo admin/mod gruppo o itinerario personale */}
                    {canPublish && (
                      <TouchableOpacity
                        style={[s.publishBtn, { borderColor: a + '50', backgroundColor: a + '12' }]}
                        onPress={e => { e.stopPropagation(); onPublishStop(stop, itin); }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="megaphone-outline" size={13} color={a} />
                      </TouchableOpacity>
                    )}
                    <Ionicons name="chevron-forward" size={12} color={a + '80'} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Footer — solo admin/mod gruppo o personale */}
      {isGroup && canManage && (
        <View style={s.cardFooter}>
          <TouchableOpacity style={[s.regenBtn, { borderColor: a + '35' }]} activeOpacity={0.8} onPress={onPress}>
            <LinearGradient colors={[a + '14', a + '06']} style={StyleSheet.absoluteFill} />
            <Ionicons name="checkmark-circle-outline" size={13} color={a} />
            <Text style={[s.regenTxt, { color: a }]}>Gestisci tappe</Text>
          </TouchableOpacity>
        </View>
      )}
      {!isGroup && (
        <View style={s.cardFooter}>
          <TouchableOpacity
            style={[s.regenBtn, { borderColor: T.green + '40', backgroundColor: T.green + '08' }]}
            activeOpacity={0.8}
            onPress={e => { e.stopPropagation(); onComplete(); }}
          >
            <Ionicons name="checkmark-done-outline" size={13} color={T.green} />
            <Text style={[s.regenTxt, { color: T.green }]}>Itinerario completato</Text>
          </TouchableOpacity>
        </View>
      )}
    </TouchableOpacity>
  );
};

// ── Screen ────────────────────────────────────────────────────────────────────
export const SavedItinerariesScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuthStore();
  const [itineraries,      setItineraries]      = useState<UnifiedItinerary[]>([]);
  const [loading,          setLoading]          = useState(true);
  const [refreshing,       setRefreshing]       = useState(false);
  const [selectedStop,     setSelectedStop]     = useState<SavedStop | null>(null);
  const [stopModalVisible, setStopModalVisible] = useState(false);
  const [stopAccent,       setStopAccent]       = useState(T.purple);
  const [stopAccentB,      setStopAccentB]      = useState(T.purpleB);

  const load = useCallback(async () => {
    if (!user?.id) return;
    try {
      const data = await loadAllItinerariesForUser(user.id);
      setItineraries(data);
    } catch (e) {
      console.warn('[SavedItineraries] load error:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);
  const onRefresh = () => { setRefreshing(true); load(); };

  const handleComplete = (id: string, title: string) => {
    Alert.alert(
      'Itinerario completato',
      `Vuoi rimuovere "${title}" dai tuoi itinerari?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Completa ✓', style: 'destructive',
          onPress: async () => {
            if (!user?.id) return;
            try {
              await deleteSavedItinerary(user.id, id);
              setItineraries(prev => prev.filter(i => i.id !== id));
            } catch {}
          },
        },
      ]
    );
  };

  const handleStopPress = (stop: SavedStop, accent: string, accentB: string) => {
    setSelectedStop(stop);
    setStopAccent(accent);
    setStopAccentB(accentB);
    setStopModalVisible(true);
  };

  const handlePublishStop = (stop: SavedStop, itin: UnifiedItinerary) => {
    const gi = itin as any;
    navigation.navigate('Events', {
      publishStop: {
        name:           stop.name,
        type:           stop.type,
        itineraryTitle: itin.title,
        latitude:       stop.latitude ?? 0,
        longitude:      stop.longitude ?? 0,
        address:        stop.address ?? stop.name,
        // Dati gruppo solo se itinerario di gruppo
        ...(itin.source === 'group' && gi.groupId ? {
          groupId:    gi.groupId,
          groupName:  gi.groupName,
          groupEmoji: gi.groupEmoji ?? '👥',
          memberIds:  gi.memberIds ?? [],
        } : {}),
      },
    });
  };

  const handleCardPress = (itin: UnifiedItinerary) => {
    if (itin.source !== 'group') return;
    const gi = itin as any;
    navigation.navigate('GroupItineraryDetail', {
      itinerary: {
        ...gi,
        savedAt:     gi.savedAt instanceof Date     ? gi.savedAt.toISOString()     : gi.savedAt,
        completedAt: gi.completedAt instanceof Date ? gi.completedAt.toISOString() : gi.completedAt,
      },
      groupName: gi.groupName,
      groupId:   gi.groupId,
      isAdmin:   gi.isAdmin,
      isMod:     gi.isMod,
    });
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color={T.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>I miei Itinerari</Text>
          {!loading && (
            <Text style={s.sub}>
              {itineraries.length === 0 ? 'Nessun itinerario' : `${itineraries.length} salvat${itineraries.length === 1 ? 'o' : 'i'}`}
            </Text>
          )}
        </View>
        <TouchableOpacity style={s.newBtn} onPress={() => navigation.navigate('ItineraryGenerator')}>
          <LinearGradient colors={[T.purple, T.purpleB]} style={s.newBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
            <Ionicons name="add" size={16} color="#000" />
            <Text style={s.newBtnTxt}>Nuovo</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator color={T.purple} style={{ marginTop: 60 }} />
      ) : (
        <ScrollView
          contentContainerStyle={s.list}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.purple} />}
        >
          {itineraries.length === 0 ? (
            <View style={s.empty}>
              <View style={s.emptyIconWrap}>
                <LinearGradient colors={['#1C1030', '#0E0920']} style={s.emptyIconGrad}>
                  <Text style={{ fontSize: 44 }}>🗺️</Text>
                </LinearGradient>
              </View>
              <Text style={s.emptyTitle}>Nessun itinerario salvato</Text>
              <Text style={s.emptySub}>Genera un itinerario personalizzato e salvalo per ritrovarlo qui in qualsiasi momento.</Text>
              <TouchableOpacity style={s.emptyBtn} onPress={() => navigation.navigate('ItineraryGenerator')} activeOpacity={0.85}>
                <LinearGradient colors={[T.purple, T.purpleB]} style={s.emptyBtnGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Ionicons name="map-outline" size={16} color="#000" />
                  <Text style={s.emptyBtnTxt}>Genera il tuo itinerario</Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          ) : (
            itineraries.map((itin, idx) => (
              <ItineraryCard
                key={`${itin.source}-${itin.id}`}
                itin={itin}
                idx={idx}
                onComplete={() => itin.source === 'personal' && handleComplete(itin.id, itin.title)}
                onStopPress={handleStopPress}
                onPress={() => handleCardPress(itin)}
                onPublishStop={handlePublishStop}
              />
            ))
          )}
          <View style={{ height: 100 }} />
        </ScrollView>
      )}

      <StopDetailModal
        stop={selectedStop}
        visible={stopModalVisible}
        onClose={() => { setStopModalVisible(false); setTimeout(() => setSelectedStop(null), 300); }}
        accent={stopAccent}
        accentB={stopAccentB}
      />
    </SafeAreaView>
  );
};

export default SavedItinerariesScreen;

const s = StyleSheet.create({
  safe:   { flex: 1, backgroundColor: T.bg },
  header:     { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 16 },
  backBtn:    { width: 38, height: 38, borderRadius: 13, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border },
  title:      { fontSize: 22, fontWeight: '900', color: T.text, letterSpacing: -0.5 },
  sub:        { fontSize: 11, color: T.textMute, marginTop: 2, fontWeight: '600' },
  newBtn:     { borderRadius: 20, overflow: 'hidden' },
  newBtnGrad: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 9 },
  newBtnTxt:  { fontSize: 13, fontWeight: '800', color: '#000' },
  list: { paddingHorizontal: 16, paddingTop: 12 },
  card:        { backgroundColor: T.card, borderRadius: 22, marginBottom: 16, borderWidth: 1, borderColor: T.border, overflow: 'hidden' },
  cardTopLine: { height: 2.5 },
  cardHeader:  { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, paddingBottom: 12 },
  cardIconWrap:{ width: 50, height: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 1, flexShrink: 0 },
  cardTitle:   { fontSize: 16, fontWeight: '800', color: T.text, marginBottom: 7, letterSpacing: -0.3 },
  metaRow:     { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip:    { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.surface, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, borderWidth: 1, borderColor: T.border },
  metaChipTxt: { fontSize: 10.5, color: T.textSec, fontWeight: '600' },
  progressBadge:    { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  progressBadgeTxt: { fontSize: 11, fontWeight: '800' },
  progressTrackWrap:{ paddingHorizontal: 16, paddingBottom: 10 },
  progressTrack:    { height: 5, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 3, overflow: 'hidden', marginBottom: 5 },
  progressFill:     { height: '100%', borderRadius: 3 },
  progressLabel:    { fontSize: 10, fontWeight: '600' },
  timeline:     { paddingHorizontal: 16, paddingBottom: 4 },
  stopRow:      { flexDirection: 'row', gap: 0, minHeight: 52 },
  tlCol:        { width: 24, alignItems: 'center' },
  tlDot:        { width: 10, height: 10, borderRadius: 5, marginTop: 16, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  tlLine:       { flex: 1, width: 2, marginVertical: 3, borderRadius: 1 },
  stopContent:  { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, marginLeft: 8, marginBottom: 6, borderRadius: 12, borderWidth: 1 },
  stopEmojiBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: T.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border, flexShrink: 0 },
  stopName:     { fontSize: 13, fontWeight: '700', color: '#D0D0E0' },
  stopAddr:     { fontSize: 11, color: T.textMute, marginTop: 1 },
  stopRight:    { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stopDurChip:  { backgroundColor: T.surface, borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3, borderWidth: 1, borderColor: T.border },
  stopDurTxt:   { fontSize: 10, fontWeight: '700', color: T.textSec },
  publishBtn:   { width: 28, height: 28, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  cardFooter:   { paddingHorizontal: 16, paddingBottom: 14, paddingTop: 4 },
  regenBtn:     { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1, overflow: 'hidden' },
  regenTxt:     { fontSize: 12, fontWeight: '700' },
  empty:        { alignItems: 'center', paddingTop: 70, paddingHorizontal: 30 },
  emptyIconWrap:{ marginBottom: 24 },
  emptyIconGrad:{ width: 100, height: 100, borderRadius: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(167,139,250,0.3)' },
  emptyTitle:   { fontSize: 20, fontWeight: '900', color: '#2A2545', marginBottom: 10, letterSpacing: -0.4 },
  emptySub:     { fontSize: 13, color: '#1A1730', textAlign: 'center', lineHeight: 20, marginBottom: 30 },
  emptyBtn:     { borderRadius: 18, overflow: 'hidden' },
  emptyBtnGrad: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 15 },
  emptyBtnTxt:  { fontSize: 15, fontWeight: '800', color: '#000' },
});