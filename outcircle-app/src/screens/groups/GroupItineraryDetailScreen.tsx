// GroupItineraryDetailScreen.tsx — v2
// ✅ Admin/mod possono marcare tappe come completate
// ✅ Bottone "Itinerario completato" → rimuove da tutti i miei itinerari
// ✅ Stato real-time via onSnapshot
// ✅ Membri vedono il progresso in sola lettura

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Alert, ActivityIndicator, Animated, Platform, Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@services/firebase/config';
import {
  markGroupItineraryCompleted,
  updateGroupItineraryCompletedStops,
  type GroupItinerary,
  type SavedStop,
} from '@services/firebase/savedItinerariesService';
import { useAuthStore } from '@store';

interface Props {
  route: {
    params: {
      itinerary: GroupItinerary;
      groupName: string;
      groupId: string;
      isAdmin: boolean;
      isMod: boolean;
    };
  };
  navigation: any;
}

const C = {
  bg:      '#07060A',
  surface: '#0E0D14',
  card:    '#111019',
  cardHi:  '#16151F',
  border:  '#1C1A2A',
  amber:   '#FCD34D',
  amberB:  '#D97706',
  green:   '#4ADE80',
  red:     '#F87171',
  text:    '#F0EEF8',
  textSec: '#6A6880',
  textDim: '#2E2C3E',
  purple:  '#A78BFA',
};

const TYPE_EMOJI: Record<string, string> = {
  bar: '🍸', restaurant: '🍽️', activity: '🎯',
  park: '🌳', venue: '🎭', other: '📍',
};

export default function GroupItineraryDetailScreen({ route, navigation }: Props) {
  const { itinerary: rawItinerary, groupName, groupId, isAdmin, isMod } = route.params;
  const { user } = useAuthStore();
  const canManage = isAdmin || isMod;

  // Ripristina i Date serializzati come ISO string dalla navigation
  const deserializeItinerary = (raw: any): GroupItinerary => ({
    ...raw,
    savedAt:     raw.savedAt     ? new Date(raw.savedAt)     : new Date(),
    completedAt: raw.completedAt ? new Date(raw.completedAt) : null,
    completedStops: raw.completedStops ?? [],
  });

  const initialItinerary = deserializeItinerary(rawItinerary);

  // Stato locale sincronizzato con Firestore in real-time
  const [itinerary, setItinerary]       = useState<GroupItinerary>(initialItinerary);
  const [completedStops, setCompleted]  = useState<string[]>(initialItinerary.completedStops ?? []);
  const [saving, setSaving]             = useState(false);
  const [completing, setCompleting]     = useState(false);
  const [isCompleted, setIsCompleted]   = useState(!!initialItinerary.completedAt);

  // Animazione progress bar
  const progressAnim = useRef(new Animated.Value(0)).current;

  // Sottoscrizione real-time
  useEffect(() => {
    const ref = doc(db, 'groups', groupId, 'itineraries', initialItinerary.id);
    const unsub = onSnapshot(ref, snap => {
      if (!snap.exists()) {
        // Itinerario eliminato o completato — torna indietro
        navigation.goBack();
        return;
      }
      const data = snap.data();
      const cs: string[] = data.completedStops ?? [];
      setCompleted(cs);
      if (data.completedAt) {
        setIsCompleted(true);
        // Piccolo delay poi torna indietro
        setTimeout(() => navigation.goBack(), 1800);
      }
    });
    return () => unsub();
  }, [groupId, initialItinerary.id]);

  // Anima progress bar
  useEffect(() => {
    const total = itinerary.stops.length;
    const done  = completedStops.length;
    const pct   = total > 0 ? done / total : 0;
    Animated.spring(progressAnim, {
      toValue: pct,
      useNativeDriver: false,
      tension: 60,
      friction: 10,
    }).start();
  }, [completedStops, itinerary.stops.length]);

  const toggleStop = useCallback(async (stopId: string) => {
    if (!canManage || saving) return;
    const next = completedStops.includes(stopId)
      ? completedStops.filter(id => id !== stopId)
      : [...completedStops, stopId];
    setCompleted(next); // ottimistico
    setSaving(true);
    try {
      await updateGroupItineraryCompletedStops(groupId, initialItinerary.id, next);
    } catch {
      setCompleted(completedStops); // rollback
      Alert.alert('Errore', 'Impossibile aggiornare la tappa. Riprova.');
    } finally {
      setSaving(false);
    }
  }, [canManage, saving, completedStops, groupId, initialItinerary.id]);

  const handleComplete = () => {
    const total = itinerary.stops.length;
    const done  = completedStops.length;
    const allDone = done >= total;

    Alert.alert(
      'Completa itinerario',
      allDone
        ? `Tutte le tappe sono completate! Vuoi segnare "${itinerary.title}" come concluso? Verrà rimosso per tutti i membri.`
        : `Hai completato ${done}/${total} tappe. Vuoi comunque segnare l'itinerario come concluso? Verrà rimosso per tutti i membri.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Sì, completa',
          style: 'destructive',
          onPress: async () => {
            if (!user?.id) return;
            setCompleting(true);
            try {
              await markGroupItineraryCompleted(groupId, initialItinerary.id, user.id);
              // onSnapshot intercetterà completedAt e tornerà indietro
            } catch {
              Alert.alert('Errore', 'Impossibile completare l\'itinerario. Riprova.');
              setCompleting(false);
            }
          },
        },
      ]
    );
  };

  const openMaps = (stop: SavedStop) => {
    if ((stop as any).googleMapsUrl) { Linking.openURL((stop as any).googleMapsUrl); return; }
    if (stop.latitude && stop.longitude) {
      const lbl = encodeURIComponent(stop.name);
      Linking.openURL(Platform.OS === 'ios'
        ? `maps:0,0?q=${lbl}@${stop.latitude},${stop.longitude}`
        : `geo:${stop.latitude},${stop.longitude}?q=${stop.latitude},${stop.longitude}(${lbl})`);
    } else if (stop.address) {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address)}`);
    }
  };

  const totalDuration = itinerary.stops.reduce((acc, s) => acc + (s.estimatedDuration ?? 0), 0);
  const hours   = Math.floor(totalDuration / 60);
  const minutes = totalDuration % 60;
  const durationStr = hours > 0 ? `${hours}h${minutes > 0 ? ` ${minutes}min` : ''}` : `${minutes}min`;
  const totalStops = itinerary.stops.length;
  const doneCount  = completedStops.length;
  const allDone    = doneCount >= totalStops && totalStops > 0;

  if (isCompleted) {
    return (
      <SafeAreaView style={s.safe} edges={['top']}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
          <Text style={{ fontSize: 56 }}>🎉</Text>
          <Text style={{ fontSize: 20, fontWeight: '900', color: C.green }}>Itinerario completato!</Text>
          <Text style={{ fontSize: 13, color: C.textSec }}>Torna alla schermata precedente…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe} edges={['top']}>

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color={C.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={s.headerTitle} numberOfLines={1}>{itinerary.title}</Text>
          <Text style={s.headerSub}>{groupName} · {itinerary.savedByName}</Text>
        </View>
        {saving && <ActivityIndicator size="small" color={C.amber} style={{ marginRight: 4 }} />}
      </View>

      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>

        {/* Info card + progress */}
        <LinearGradient colors={['#1A1200', '#0D0900']} style={s.infoCard} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
          <View style={s.infoRow}>
            <View style={s.infoPill}>
              <Ionicons name="map-outline" size={14} color={C.amber} />
              <Text style={s.infoPillTxt}>{totalStops} tappe</Text>
            </View>
            {totalDuration > 0 && (
              <View style={s.infoPill}>
                <Ionicons name="time-outline" size={14} color={C.amber} />
                <Text style={s.infoPillTxt}>{durationStr}</Text>
              </View>
            )}
            {itinerary.city ? (
              <View style={s.infoPill}>
                <Ionicons name="location-outline" size={14} color={C.amber} />
                <Text style={s.infoPillTxt}>{itinerary.city}</Text>
              </View>
            ) : null}
            {/* Progresso */}
            <View style={[s.infoPill, { backgroundColor: C.green + '18', borderColor: C.green + '40' }]}>
              <Ionicons name="checkmark-circle-outline" size={14} color={C.green} />
              <Text style={[s.infoPillTxt, { color: C.green }]}>{doneCount}/{totalStops}</Text>
            </View>
          </View>

          {/* Barra di progresso */}
          <View style={s.progressTrack}>
            <Animated.View
              style={[
                s.progressFill,
                {
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                  backgroundColor: allDone ? C.green : C.amber,
                },
              ]}
            />
          </View>
          {canManage && (
            <Text style={s.progressHint}>
              {allDone ? '✅ Tutte le tappe completate!' : `Tocca una tappa per segnarla come completata`}
            </Text>
          )}
          {!canManage && (
            <Text style={s.progressHint}>Solo admin e moderatori possono gestire le tappe</Text>
          )}
        </LinearGradient>

        {/* Tappe */}
        <View style={s.stopsWrap}>
          {itinerary.stops.map((stop, idx) => {
            const isLast   = idx === itinerary.stops.length - 1;
            const isDone   = completedStops.includes(stop.id);
            const hasPhone = !!(stop as any).phoneNumber;
            const hasWeb   = !!(stop as any).website;

            return (
              <TouchableOpacity
                key={stop.id}
                style={s.stopRow}
                onPress={() => toggleStop(stop.id)}
                activeOpacity={canManage ? 0.75 : 1}
                disabled={!canManage}
              >
                {/* Timeline */}
                <View style={s.timeline}>
                  <View style={[
                    s.timelineDot,
                    { backgroundColor: isDone ? C.green : C.amber },
                    isDone && s.timelineDotDone,
                  ]}>
                    {isDone && <Ionicons name="checkmark" size={9} color="#000" />}
                  </View>
                  {!isLast && (
                    <View style={[s.timelineLine, { backgroundColor: isDone ? C.green + '50' : C.amber + '30' }]} />
                  )}
                </View>

                {/* Card tappa */}
                <View style={[
                  s.stopCard,
                  isLast && { marginBottom: 0 },
                  isDone && s.stopCardDone,
                ]}>
                  <View style={s.stopHeader}>
                    <View style={[
                      s.stopEmoji,
                      { backgroundColor: isDone ? C.green + '18' : C.amber + '15' },
                    ]}>
                      {isDone
                        ? <Ionicons name="checkmark-circle" size={22} color={C.green} />
                        : <Text style={{ fontSize: 20 }}>{TYPE_EMOJI[stop.type] ?? '📍'}</Text>
                      }
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.stopName, isDone && s.stopNameDone]} numberOfLines={1}>
                        {stop.name}
                      </Text>
                      <View style={s.stopMeta}>
                        {stop.estimatedDuration ? (
                          <View style={s.stopMetaPill}>
                            <Ionicons name="time-outline" size={11} color={isDone ? C.green : C.amber} />
                            <Text style={[s.stopMetaTxt, { color: isDone ? C.green : C.amber }]}>
                              {stop.estimatedDuration}min
                            </Text>
                          </View>
                        ) : null}
                        {stop.address ? (
                          <View style={s.stopMetaPill}>
                            <Ionicons name="location-outline" size={11} color={C.textDim} />
                            <Text style={[s.stopMetaTxt, { color: C.textSec }]} numberOfLines={1}>
                              {stop.address}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    {/* Numero + checkbox */}
                    <View style={[
                      s.stopNum,
                      isDone
                        ? { backgroundColor: C.green + '20', borderColor: C.green + '40' }
                        : { backgroundColor: C.amber + '18', borderColor: C.amber + '30' },
                    ]}>
                      {isDone
                        ? <Ionicons name="checkmark" size={13} color={C.green} />
                        : <Text style={s.stopNumTxt}>{idx + 1}</Text>
                      }
                    </View>
                  </View>

                  {/* Azioni rapide: mappa + telefono + sito */}
                  <View style={s.stopActions}>
                    <TouchableOpacity
                      style={[s.stopActionBtn, { borderColor: C.green + '40' }]}
                      onPress={() => openMaps(stop)}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="navigate-outline" size={13} color={C.green} />
                      <Text style={[s.stopActionTxt, { color: C.green }]}>Naviga</Text>
                    </TouchableOpacity>
                    {hasPhone && (
                      <TouchableOpacity
                        style={[s.stopActionBtn, { borderColor: '#60A5FA40' }]}
                        onPress={() => Linking.openURL(`tel:${(stop as any).phoneNumber}`)}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="call-outline" size={13} color="#60A5FA" />
                        <Text style={[s.stopActionTxt, { color: '#60A5FA' }]}>Chiama</Text>
                      </TouchableOpacity>
                    )}
                    {hasWeb && (
                      <TouchableOpacity
                        style={[s.stopActionBtn, { borderColor: '#F59E0B40' }]}
                        onPress={() => {
                          const u = (stop as any).website;
                          Linking.openURL(u.startsWith('http') ? u : `https://${u}`);
                        }}
                        activeOpacity={0.75}
                      >
                        <Ionicons name="globe-outline" size={13} color="#F59E0B" />
                        <Text style={[s.stopActionTxt, { color: '#F59E0B' }]}>Sito</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Descrizione */}
                  {stop.description ? (
                    <Text style={[s.stopDesc, isDone && { opacity: 0.5 }]}>{stop.description}</Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* CTA "Itinerario completato" — solo admin/mod */}
        {canManage && (
          <TouchableOpacity
            style={[s.completeCta, allDone && s.completeCtaReady]}
            onPress={handleComplete}
            disabled={completing}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={allDone ? [C.green, '#059669'] : ['#1A1A0A', '#111108']}
              style={s.completeCtaGrad}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            >
              {completing ? (
                <ActivityIndicator color={allDone ? '#000' : C.textSec} size="small" />
              ) : (
                <>
                  <Ionicons
                    name={allDone ? 'checkmark-circle' : 'flag-outline'}
                    size={18}
                    color={allDone ? '#000' : C.textSec}
                  />
                  <Text style={[s.completeCtaTxt, allDone && { color: '#000' }]}>
                    {allDone ? 'Completa itinerario 🎉' : `Completa itinerario (${doneCount}/${totalStops})`}
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        )}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: C.bg },

  header:      { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: C.border },
  backBtn:     { width: 38, height: 38, borderRadius: 13, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  headerTitle: { fontSize: 18, fontWeight: '900', color: C.text, letterSpacing: -0.4 },
  headerSub:   { fontSize: 11, color: C.textDim, marginTop: 2 },

  scroll:    { paddingHorizontal: 18, paddingTop: 16 },

  infoCard:    { borderRadius: 18, padding: 16, marginBottom: 24, borderWidth: 1, borderColor: C.amber + '25' },
  infoRow:     { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  infoPill:    { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.amber + '12', borderRadius: 20, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: C.amber + '28' },
  infoPillTxt: { fontSize: 12, fontWeight: '700', color: C.amber },

  progressTrack: { height: 6, backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 3, overflow: 'hidden', marginBottom: 8 },
  progressFill:  { height: '100%', borderRadius: 3 },
  progressHint:  { fontSize: 11, color: C.textSec, fontWeight: '600' },

  stopsWrap: { paddingLeft: 6 },

  stopRow:   { flexDirection: 'row', gap: 14 },
  timeline:  { alignItems: 'center', width: 14, paddingTop: 18 },
  timelineDot:     { width: 14, height: 14, borderRadius: 7, flexShrink: 0, alignItems: 'center', justifyContent: 'center' },
  timelineDotDone: { width: 16, height: 16, borderRadius: 8 },
  timelineLine:    { width: 2, flex: 1, marginTop: 4 },

  stopCard:     { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  stopCardDone: { backgroundColor: '#0A140A', borderColor: C.green + '30' },
  stopHeader:   { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 10 },
  stopEmoji:    { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  stopName:     { fontSize: 15, fontWeight: '800', color: C.text, letterSpacing: -0.3, marginBottom: 6 },
  stopNameDone: { color: C.textSec, textDecorationLine: 'line-through' },
  stopMeta:     { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stopMetaPill: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stopMetaTxt:  { fontSize: 11, fontWeight: '600' },
  stopNum:      { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center', borderWidth: 1, flexShrink: 0 },
  stopNumTxt:   { fontSize: 11, fontWeight: '800', color: C.amber },

  stopActions:   { flexDirection: 'row', gap: 8, marginBottom: 6 },
  stopActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  stopActionTxt: { fontSize: 11, fontWeight: '700' },

  stopDesc:   { fontSize: 13, color: C.textSec, lineHeight: 20, borderTopWidth: 1, borderTopColor: C.border, paddingTop: 10 },

  completeCta:      { borderRadius: 18, overflow: 'hidden', marginTop: 24, borderWidth: 1, borderColor: C.border },
  completeCtaReady: { borderColor: C.green + '60' },
  completeCtaGrad:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 16 },
  completeCtaTxt:   { fontSize: 15, fontWeight: '800', color: C.textSec },
});