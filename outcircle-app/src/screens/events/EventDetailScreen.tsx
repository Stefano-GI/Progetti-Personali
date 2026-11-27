// EventDetailScreen.tsx — v3
// ✅ Creatore: pulsante "Evento terminato" → completa per tutti + cancella chat
// ✅ Chat evento visibile a creatore + partecipanti
// ✅ Creatore vede sempre il proprio evento indipendentemente dalla distanza
// ✅ Design dark premium

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Animated, ActivityIndicator, Alert, Linking, Platform, Share,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@store';
import {
  loadEvent, joinEvent, leaveEvent, cancelEvent,
  completeEvent, deleteEventChat, getOrCreateEventChat,
  type AppEvent,
} from '@services/firebase/eventService';
import { MissionTracker } from '@services/missionTracker';

interface Props {
  route: { params: { eventId: string } };
  navigation: any;
}

const C = {
  bg:      '#07060A',
  surface: '#0E0D14',
  card:    '#12111A',
  border:  '#1C1A28',
  purple:  '#A78BFA',
  purpleB: '#6D28D9',
  amber:   '#FCD34D',
  green:   '#4ADE80',
  red:     '#F87171',
  text:    '#F2EEE8',
  textSec: '#7A7490',
  textDim: '#3E3A50',
};

export default function EventDetailScreen({ route, navigation }: Props) {
  const { user } = useAuthStore();
  const { eventId } = route.params;

  const [event,       setEvent]       = useState<AppEvent | null>(null);
  const [loading,     setLoading]     = useState(true);
  const [joining,     setJoining]     = useState(false);
  const [completing,  setCompleting]  = useState(false);
  const [chatLoading, setChatLoading] = useState(false);

  const fadeAnim  = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(24)).current;

  const load = useCallback(async () => {
    try {
      const data = await loadEvent(eventId, user?.id ?? '');
      setEvent(data);
    } catch (e) {
      console.warn('[EventDetail] load:', e);
    } finally {
      setLoading(false);
      Animated.parallel([
        Animated.timing(fadeAnim,  { toValue: 1, duration: 380, useNativeDriver: true }),
        Animated.timing(slideAnim, { toValue: 0, duration: 380, useNativeDriver: true }),
      ]).start();
    }
  }, [eventId, user?.id]);

  useEffect(() => { load(); }, [load]);

  if (loading) return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.loadWrap}><ActivityIndicator color={C.purple} size="large" /></View>
    </SafeAreaView>
  );

  if (!event) return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.loadWrap}>
        <Text style={{ color: C.textDim, fontSize: 16 }}>Evento non trovato</Text>
        <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home')} style={{ marginTop: 16 }}>
          <Text style={{ color: C.purple }}>← Torna indietro</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );

  const myId      = user?.id ?? '';
  const isJoined  = event.joinedBy.includes(myId);
  const isMine    = event.createdBy === myId;
  const isFull    = !!event.maxAttendees && event.attendeesCount >= event.maxAttendees;
  const pct       = event.maxAttendees ? Math.min((event.attendeesCount / event.maxAttendees) * 100, 100) : 0;
  const isGroup   = event.source === 'group' || event.source === 'itinerary_stop';
  const accent    = isGroup ? C.amber : C.purple;
  const accentB   = isGroup ? '#D97706' : C.purpleB;
  const spotsLeft = event.maxAttendees ? event.maxAttendees - event.attendeesCount : null;

  // Chi può vedere la chat: creatore + tutti i partecipanti
  const canSeeChat = isMine || isJoined;
  const chatParticipants = [...new Set([event.createdBy, ...event.joinedBy])];

  const handleJoin = async () => {
    if (!user?.id || joining) return;
    setJoining(true);
    const wasJoined = isJoined;
    setEvent(prev => prev ? {
      ...prev,
      joinedBy:       wasJoined ? prev.joinedBy.filter(id => id !== myId) : [...prev.joinedBy, myId],
      attendeesCount: wasJoined ? prev.attendeesCount - 1 : prev.attendeesCount + 1,
    } : prev);
    try {
      if (wasJoined) await leaveEvent(event.id, myId);
      else {
        await joinEvent(event.id, myId);
        MissionTracker.eventJoined(myId);
      }
    } catch (e: any) {
      setEvent(prev => prev ? {
        ...prev,
        joinedBy:       wasJoined ? [...prev.joinedBy, myId] : prev.joinedBy.filter(id => id !== myId),
        attendeesCount: wasJoined ? prev.attendeesCount + 1 : prev.attendeesCount - 1,
      } : prev);
      Alert.alert('Errore', e.message ?? 'Impossibile completare l\'azione.');
    } finally {
      setJoining(false);
    }
  };

  const handleCancel = () => {
    Alert.alert(
      'Cancella evento',
      'L\'evento verrà rimosso per tutti. La chat verrà cancellata.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Cancella', style: 'destructive',
          onPress: async () => {
            try {
              await deleteEventChat(event.id);
              await cancelEvent(event.id, myId);
              navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home');
            } catch (e: any) {
              Alert.alert('Errore', e.message ?? 'Impossibile cancellare.');
            }
          },
        },
      ]
    );
  };

  const handleComplete = () => {
    Alert.alert(
      '🏁 Evento terminato',
      `Vuoi segnare "${event.title}" come concluso? Verrà rimosso per tutti e la chat verrà cancellata.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Termina evento',
          style: 'destructive',
          onPress: async () => {
            setCompleting(true);
            try {
              // completeEvent fa già il soft-delete della chat in batch atomico
              await completeEvent(event.id, myId);
              navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Events');
            } catch (e: any) {
              Alert.alert('Errore', e.message ?? 'Impossibile completare l\'evento.');
              setCompleting(false);
            }
          },
        },
      ]
    );
  };

  const handleOpenChat = async () => {
    if (!user || chatLoading) return;
    // Se l'evento è terminato la chat non esiste più
    if (!event.isActive) {
      Alert.alert('Chat non disponibile', 'Questo evento è terminato e la chat è stata eliminata.');
      return;
    }
    setChatLoading(true);
    try {
      const chatId = await getOrCreateEventChat(
        event.id,
        event.title,
        chatParticipants,
        user.id,
      );
      navigation.navigate('ChatDetail', {
        chatId,
        chatName: `💬 ${event.title}`,
        isGroup:  true,
      });
    } catch (e: any) {
      Alert.alert('Errore', 'Impossibile aprire la chat. Riprova.');
    } finally {
      setChatLoading(false);
    }
  };

  const openMaps = () => {
    const { latitude, longitude } = event;
    const label = encodeURIComponent(event.place);
    const url = Platform.OS === 'ios'
      ? `maps:0,0?q=${label}@${latitude},${longitude}`
      : `geo:${latitude},${longitude}?q=${latitude},${longitude}(${label})`;
    Linking.openURL(url).catch(() => {});
  };

  const handleShare = async () => {
    try {
      await Share.share({ message: `${event.emoji} ${event.title} — ${event.place}, ${event.startTime}\nVieni anche tu!` });
    } catch {}
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 120 }}>

        {/* Hero */}
        <LinearGradient
          colors={[accent + '28', accent + '0C', C.bg]}
          style={s.hero}
          start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }}
        >
          <View style={[s.heroOrb, { backgroundColor: accent + '18' }]} />

          <View style={s.heroNav}>
            <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home')} style={s.backBtn}>
              <Ionicons name="arrow-back" size={20} color={C.text} />
            </TouchableOpacity>
            <View style={{ flex: 1 }} />
            <TouchableOpacity onPress={handleShare} style={s.actionBtn}>
              <Ionicons name="share-outline" size={18} color={C.textSec} />
            </TouchableOpacity>
            {isMine && (
              <TouchableOpacity onPress={handleCancel} style={[s.actionBtn, { borderColor: C.red + '40' }]}>
                <Ionicons name="trash-outline" size={16} color={C.red} />
              </TouchableOpacity>
            )}
          </View>

          <Animated.View style={{ opacity: fadeAnim, transform: [{ translateY: slideAnim }] }}>
            {/* Badge source */}
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              {isGroup ? (
                <View style={[s.sourcePill, { backgroundColor: accent + '18', borderColor: accent + '35' }]}>
                  <Text style={{ fontSize: 13 }}>{event.groupEmoji}</Text>
                  <Text style={[s.sourceTxt, { color: accent }]}>{event.groupName}</Text>
                </View>
              ) : (
                <View style={[s.sourcePill, { backgroundColor: C.purple + '15', borderColor: C.purple + '30' }]}>
                  <View style={[s.sourceDot, { backgroundColor: C.purple }]} />
                  <Text style={[s.sourceTxt, { color: C.purple }]}>Solo</Text>
                </View>
              )}
              {event.itineraryTitle && (
                <View style={[s.sourcePill, { backgroundColor: C.card, borderColor: C.border }]}>
                  <Ionicons name="map-outline" size={11} color={C.textSec} />
                  <Text style={[s.sourceTxt, { color: C.textSec }]}>{event.itineraryTitle}</Text>
                </View>
              )}
              {isMine && (
                <View style={[s.sourcePill, { backgroundColor: accent + '12', borderColor: accent + '25' }]}>
                  <Ionicons name="star-outline" size={10} color={accent} />
                  <Text style={[s.sourceTxt, { color: accent }]}>Tuo evento</Text>
                </View>
              )}
            </View>

            {/* Emoji + titolo */}
            <View style={[s.emojiBox, { backgroundColor: accent + '18', borderColor: accent + '30' }]}>
              <Text style={{ fontSize: 36 }}>{event.emoji}</Text>
            </View>
            <Text style={s.heroTitle}>{event.title}</Text>
            <View style={s.heroMeta}>
              <View style={s.heroPill}>
                <Ionicons name="time-outline" size={12} color={accent} />
                <Text style={[s.heroPillTxt, { color: accent }]}>{event.startTime}{event.endTime ? `–${event.endTime}` : ''}</Text>
              </View>
              <View style={s.heroPill}>
                <Ionicons name="person-outline" size={12} color={C.textSec} />
                <Text style={s.heroPillTxt}>{event.organizerName}</Text>
              </View>
              {event.organizerTrust && (
                <View style={s.heroPill}>
                  <Text style={{ fontSize: 11 }}>⚡</Text>
                  <Text style={s.heroPillTxt}>{event.organizerTrust}</Text>
                </View>
              )}
            </View>
          </Animated.View>
        </LinearGradient>

        <View style={s.body}>

          {/* Info grid */}
          <View style={s.infoGrid}>
            <TouchableOpacity style={s.infoCard} onPress={openMaps} activeOpacity={0.8}>
              <View style={[s.infoIcon, { backgroundColor: accent + '15' }]}>
                <Ionicons name="location-outline" size={18} color={accent} />
              </View>
              <Text style={s.infoLabel}>DOVE</Text>
              <Text style={s.infoVal} numberOfLines={2}>{event.place}</Text>
              {event.address ? <Text style={s.infoSub} numberOfLines={1}>{event.address}</Text> : null}
              <Text style={[s.infoLink, { color: accent }]}>Apri mappa →</Text>
            </TouchableOpacity>

            <View style={s.infoCard}>
              <View style={[s.infoIcon, { backgroundColor: accent + '15' }]}>
                <Ionicons name="calendar-outline" size={18} color={accent} />
              </View>
              <Text style={s.infoLabel}>QUANDO</Text>
              <Text style={s.infoVal}>{event.date}</Text>
              <Text style={s.infoSub}>{event.startTime}{event.endTime ? ` – ${event.endTime}` : ''}</Text>
            </View>
          </View>

          {/* Descrizione */}
          {event.description ? (
            <View style={s.descCard}>
              <Text style={s.descTxt}>{event.description}</Text>
            </View>
          ) : null}

          {/* Progress partecipanti */}
          <View style={s.attendeesCard}>
            <View style={s.attendeesHeader}>
              <Ionicons name="people-outline" size={16} color={accent} />
              <Text style={s.attendeesTitle}>Partecipanti</Text>
              <Text style={[s.attendeesCount, { color: accent }]}>
                {event.attendeesCount}{event.maxAttendees ? `/${event.maxAttendees}` : ''}
              </Text>
            </View>
            {event.maxAttendees ? (
              <>
                <View style={s.progressBg}>
                  <LinearGradient
                    colors={isFull ? [C.red, C.red] : [accent, accentB]}
                    style={[s.progressFill, { width: `${pct}%` as any }]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                  />
                </View>
                <Text style={s.spotsLeft}>
                  {isFull
                    ? 'Evento al completo'
                    : `${spotsLeft} post${spotsLeft === 1 ? 'o' : 'i'} disponibil${spotsLeft === 1 ? 'e' : 'i'}`}
                </Text>
              </>
            ) : null}
          </View>

          {/* Prezzo */}
          <View style={s.priceRow}>
            {event.isFree ? (
              <View style={[s.priceBadge, { backgroundColor: 'rgba(74,222,128,0.08)', borderColor: 'rgba(74,222,128,0.2)' }]}>
                <Ionicons name="checkmark-circle-outline" size={16} color={C.green} />
                <Text style={[s.priceTxt, { color: C.green }]}>Ingresso gratuito</Text>
              </View>
            ) : (
              <View style={[s.priceBadge, { backgroundColor: C.card, borderColor: C.border }]}>
                <Ionicons name="wallet-outline" size={16} color={C.textSec} />
                <Text style={s.priceTxt}>€{event.priceEur} a persona</Text>
              </View>
            )}
          </View>

          {/* ── CHAT EVENTO ─────────────────────────────────────────── */}
          {canSeeChat && (
            <TouchableOpacity
              style={[s.chatCard, { borderColor: accent + '35' }]}
              onPress={handleOpenChat}
              activeOpacity={0.82}
              disabled={chatLoading}
            >
              <LinearGradient
                colors={[accent + '0E', 'transparent']}
                style={StyleSheet.absoluteFill}
                start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              />
              <View style={[s.chatIconWrap, { backgroundColor: accent + '18' }]}>
                {chatLoading
                  ? <ActivityIndicator size="small" color={accent} />
                  : <Ionicons name="chatbubbles-outline" size={22} color={accent} />
                }
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[s.chatTitle, { color: accent }]}>Chat evento</Text>
                <Text style={s.chatSub}>
                  {chatParticipants.length} partecipant{chatParticipants.length === 1 ? 'e' : 'i'} · Solo per questo evento
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={accent + '80'} />
            </TouchableOpacity>
          )}

          {/* ── TERMINA EVENTO (solo creatore) ──────────────────────── */}
          {isMine && (
            <TouchableOpacity
              style={s.completeBtn}
              onPress={handleComplete}
              disabled={completing}
              activeOpacity={0.85}
            >
              {completing ? (
                <ActivityIndicator color={C.green} size="small" />
              ) : (
                <>
                  <Ionicons name="flag-outline" size={16} color={C.green} />
                  <Text style={s.completeBtnTxt}>Segna evento come terminato</Text>
                </>
              )}
            </TouchableOpacity>
          )}

        </View>
      </ScrollView>

      {/* CTA bottom — solo per non-creatori */}
      {!isMine && (
        <View style={s.ctaWrap}>
          <TouchableOpacity
            style={[s.cta, (isFull && !isJoined) && { opacity: 0.4 }]}
            onPress={handleJoin}
            disabled={(isFull && !isJoined) || joining}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={isJoined ? ['rgba(74,222,128,0.12)', 'rgba(74,222,128,0.08)'] : [accent, accentB]}
              style={s.ctaGrad}
              start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
            >
              {joining ? (
                <ActivityIndicator color={isJoined ? C.green : '#000'} size="small" />
              ) : (
                <>
                  <Ionicons
                    name={isJoined ? 'checkmark-circle' : 'add-circle-outline'}
                    size={20}
                    color={isJoined ? C.green : '#000'}
                  />
                  <Text style={[s.ctaTxt, { color: isJoined ? C.green : '#000' }]}>
                    {isFull && !isJoined ? 'Evento al completo' : isJoined ? 'Partecipi — tocca per uscire' : 'Partecipo'}
                  </Text>
                </>
              )}
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe:     { flex: 1, backgroundColor: C.bg },
  loadWrap: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  hero:     { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28, position: 'relative', overflow: 'hidden' },
  heroOrb:  { position: 'absolute', width: 200, height: 200, borderRadius: 100, top: -60, right: -40 },
  heroNav:  { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 20 },
  backBtn:  { width: 38, height: 38, borderRadius: 13, backgroundColor: C.card + 'CC', borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  actionBtn:{ width: 38, height: 38, borderRadius: 13, backgroundColor: C.card + 'CC', borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },

  sourcePill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1 },
  sourceDot:  { width: 6, height: 6, borderRadius: 3 },
  sourceTxt:  { fontSize: 12, fontWeight: '700' },

  emojiBox:   { width: 72, height: 72, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, marginBottom: 16 },
  heroTitle:  { fontSize: 26, fontWeight: '900', color: C.text, letterSpacing: -0.6, lineHeight: 32, marginBottom: 14 },
  heroMeta:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  heroPill:   { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: C.card, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: C.border },
  heroPillTxt:{ fontSize: 12, fontWeight: '600', color: C.textSec },

  body:       { paddingHorizontal: 18, paddingTop: 20 },

  infoGrid:   { flexDirection: 'row', gap: 10, marginBottom: 14 },
  infoCard:   { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: C.border, gap: 4 },
  infoIcon:   { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  infoLabel:  { fontSize: 9, fontWeight: '800', color: C.textDim, letterSpacing: 1.2 },
  infoVal:    { fontSize: 14, fontWeight: '700', color: C.text },
  infoSub:    { fontSize: 11, color: C.textSec },
  infoLink:   { fontSize: 11, fontWeight: '700', marginTop: 4 },

  descCard:   { backgroundColor: C.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.border, marginBottom: 14 },
  descTxt:    { fontSize: 14, color: C.textSec, lineHeight: 22 },

  attendeesCard:   { backgroundColor: C.card, borderRadius: 18, padding: 16, borderWidth: 1, borderColor: C.border, marginBottom: 14, gap: 10 },
  attendeesHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  attendeesTitle:  { flex: 1, fontSize: 14, fontWeight: '700', color: C.text },
  attendeesCount:  { fontSize: 16, fontWeight: '900' },
  progressBg:      { height: 4, backgroundColor: C.border, borderRadius: 2, overflow: 'hidden' },
  progressFill:    { height: '100%', borderRadius: 2 },
  spotsLeft:       { fontSize: 12, color: C.textSec },

  priceRow:   { marginBottom: 14 },
  priceBadge: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, alignSelf: 'flex-start' },
  priceTxt:   { fontSize: 14, fontWeight: '700', color: C.textSec },

  // Chat evento
  chatCard:     { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 18, padding: 16, borderWidth: 1, backgroundColor: C.card, marginBottom: 12, overflow: 'hidden' },
  chatIconWrap: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  chatTitle:    { fontSize: 15, fontWeight: '800', marginBottom: 3 },
  chatSub:      { fontSize: 12, color: C.textSec },

  // Termina evento
  completeBtn:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderRadius: 16, paddingVertical: 15, borderWidth: 1, borderColor: C.green + '40', backgroundColor: 'rgba(74,222,128,0.06)', marginBottom: 8 },
  completeBtnTxt: { fontSize: 14, fontWeight: '800', color: C.green },

  ctaWrap:  { position: 'absolute', bottom: 0, left: 0, right: 0, paddingHorizontal: 18, paddingBottom: 32, paddingTop: 14, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border },
  cta:      { borderRadius: 18, overflow: 'hidden' },
  ctaGrad:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 17 },
  ctaTxt:   { fontSize: 16, fontWeight: '800' },
});