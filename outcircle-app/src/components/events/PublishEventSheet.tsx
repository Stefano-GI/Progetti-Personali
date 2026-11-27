// PublishEventSheet.tsx — riscritta v3
import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal,
  TextInput, ScrollView, Switch, ActivityIndicator, Image,
  Animated, Pressable, Platform, Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { getStorage, ref as storageRef, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { useAuthStore } from '@store';
import { publishSoloEvent, publishGroupEvent, EventCategory, EventVisibility } from '@services/firebase/eventService';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';
import { MissionTracker } from '@services/missionTracker';

const T = {
  bg: '#07060A', surface: '#0E0D14', card: '#12111A',
  border: '#1C1A28', purple: '#A78BFA', purpleB: '#6D28D9',
  amber: '#FCD34D', amberB: '#D97706', green: '#4ADE80',
  text: '#F2EEE8', textSec: '#7A7490', textMute: '#3E3A50',
};

const STOP_EMOJI: Record<string, string> = {
  bar: '🍸', restaurant: '🍽️', activity: '🎯', park: '🌳', venue: '🎭', other: '📍',
};

const CATS: { id: EventCategory; label: string; emoji: string }[] = [
  { id: 'social', label: 'Social', emoji: '🤝' },
  { id: 'food', label: 'Food', emoji: '🍕' },
  { id: 'nightlife', label: 'Serata', emoji: '🌙' },
  { id: 'art', label: 'Arte', emoji: '🎨' },
  { id: 'culture', label: 'Cultura', emoji: '🏛️' },
  { id: 'nature', label: 'Natura', emoji: '🌿' },
  { id: 'sport', label: 'Sport', emoji: '⚽' },
  { id: 'wellness', label: 'Relax', emoji: '🧘' },
];

export interface SoloPublishParams {
  mode: 'solo';
  stopName?: string; stopType?: string; itineraryTitle?: string;
  latitude?: number; longitude?: number; address?: string;
}
export interface GroupPublishParams {
  mode: 'group';
  groupId: string; groupName: string; groupEmoji: string; memberIds: string[];
  stopName: string; stopType: string; itineraryTitle?: string;
  latitude?: number; longitude?: number; address?: string;
}
export type PublishParams = SoloPublishParams | GroupPublishParams;

interface Props {
  visible: boolean;
  params: PublishParams | null;
  onClose: () => void;
  onPublished: (eventId: string) => void;
}

export const PublishEventSheet: React.FC<Props> = ({ visible, params, onClose, onPublished }) => {
  const { user } = useAuthStore();
  const slideY    = useRef(new Animated.Value(800)).current;
  const bgOpacity = useRef(new Animated.Value(0)).current;
  const paramsRef = useRef<PublishParams | null>(null);

  // Cleanup timer on unmount
  useEffect(() => () => { if (resetTimerRef.current) clearTimeout(resetTimerRef.current); }, []);

  const isGroup = params?.mode === 'group';
  const gp = isGroup ? (params as GroupPublishParams) : null;
  const sp = !isGroup ? (params as SoloPublishParams) : null;
  const accentA = isGroup ? T.amber : T.purple;
  const accentB = isGroup ? T.amberB : T.purpleB;
  // Aggiorna sempre la ref con l'ultimo params — evita stale closure
  paramsRef.current = params;

  const [title,      setTitle]      = useState('');
  const [category,   setCategory]   = useState<EventCategory>('social');
  const [startTime,  setStartTime]  = useState('20:00');
  const [maxPeople,  setMaxPeople]  = useState(6);
  const [isFree,     setIsFree]     = useState(true);
  const [price,      setPrice]      = useState('');
  const [place,      setPlace]      = useState('');
  const [address,    setAddress]    = useState('');
  const [lat,        setLat]        = useState<number | null>(null);
  const [lon,        setLon]        = useState<number | null>(null);
  const [locLoading, setLocLoading] = useState(false);
  const [locMode,    setLocMode]    = useState<'manual' | 'gps' | 'itinerary' | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [imageUri,   setImageUri]   = useState<string | null>(null);
  const [imgUploading, setImgUploading] = useState(false);

  // Pre-fill helper — chiamato esplicitamente sia all'apertura che al cambio params
  const applyParams = (p: PublishParams | null) => {
    if (!p) {
      setTitle(''); setMaxPeople(6);
      setPlace(''); setAddress(''); setLat(null); setLon(null);
      setLocMode(null);
      return;
    }
    if (p.mode === 'group') {
      const g = p as GroupPublishParams;
      setTitle(g.stopName ?? '');
      setMaxPeople(10);
      setPlace(g.address ?? g.stopName ?? '');
      setAddress(g.address ?? g.stopName ?? '');
      setLat(g.latitude ?? 0);
      setLon(g.longitude ?? 0);
      setLocMode('itinerary');
    } else {
      const s = p as SoloPublishParams;
      if (s.stopName) {
        setTitle(s.stopName);
        setMaxPeople(6);
        setPlace(s.address ?? s.stopName ?? '');
        setAddress(s.address ?? s.stopName ?? '');
        setLat(s.latitude ?? 0);
        setLon(s.longitude ?? 0);
        setLocMode('itinerary');
      } else {
        setTitle(''); setMaxPeople(6);
        setPlace(''); setAddress(''); setLat(null); setLon(null);
        setLocMode(null);
      }
    }
  };

  // Apertura/chiusura + pre-fill sincronizzati
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible && paramsRef.current) {
      // Cancella qualsiasi reset pendente prima di applicare i params
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      applyParams(paramsRef.current);
      Animated.parallel([
        Animated.spring(slideY, { toValue: 0, useNativeDriver: true, tension: 65, friction: 11 }),
        Animated.timing(bgOpacity, { toValue: 1, duration: 280, useNativeDriver: true }),
      ]).start();
    } else if (!visible) {
      Animated.parallel([
        Animated.timing(slideY, { toValue: 800, duration: 260, useNativeDriver: true }),
        Animated.timing(bgOpacity, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]).start();
      // Schedula il reset solo se il modale rimane chiuso
      resetTimerRef.current = setTimeout(() => {
        resetTimerRef.current = null;
        setTitle(''); setPlace(''); setAddress('');
        setLat(null); setLon(null); setPublishing(false); setPrice('');
        setImageUri(null); setLocMode(null);
      }, 350);
    }
  }, [visible, params]);

  const autoGPS = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLat(pos.coords.latitude);
      setLon(pos.coords.longitude);
      const [geo] = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude, longitude: pos.coords.longitude,
      });
      if (geo) {
        // Costruisci indirizzo leggibile (via + numero + città)
        const streetParts = [geo.street, geo.streetNumber].filter(Boolean).join(' ');
        const fullAddress = [streetParts, geo.city, geo.region]
          .filter(s => s && s.trim().length > 0)
          .join(', ');
        setAddress(fullAddress);

        // Per il campo "posto" usa il nome del quartiere/distretto/città
        // evitando geo.name che su Android è spesso solo il numero civico
        const placeName =
          geo.district ||
          geo.subregion ||
          geo.neighborhood ||
          (streetParts.length > 2 ? streetParts : null) ||
          geo.city ||
          'Posizione attuale';
        if (!place) setPlace(placeName);
      }
    } catch {}
    finally { setLocLoading(false); }
  };

  const canPublish = title.trim().length > 0 && place.trim().length > 0;

  const pickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'] as ImagePicker.MediaType[],
      allowsEditing: true, aspect: [16, 9], quality: 0.8,
    });
    if (!result.canceled && result.assets[0]) {
      setImageUri(result.assets[0].uri);
    }
  };

  const uploadImage = async (uri: string): Promise<string> => {
    const storage = getStorage();
    const blob = await new Promise<Blob>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.onload = () => resolve(xhr.response);
      xhr.onerror = () => reject(new Error('Upload fallito'));
      xhr.responseType = 'blob';
      xhr.open('GET', uri, true);
      xhr.send(null);
    });
    const ref = storageRef(storage, `events/${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`);
    await uploadBytesResumable(ref, blob, { contentType: 'image/jpeg' });
    return getDownloadURL(ref);
  };

  const handlePublish = async () => {
    if (!canPublish || !user || publishing) return;
    setPublishing(true);
    try {
      // In modalità manual senza GPS usiamo 0,0 (l'evento sarà visibile ma senza distanza)
      if (locMode === 'manual' && !lat) { setLat(0); setLon(0); }
      let uploadedImageUrl: string | undefined;
      if (imageUri) {
        setImgUploading(true);
        try { uploadedImageUrl = await uploadImage(imageUri); } catch {}
        setImgUploading(false);
      }

      let eventId: string;
      if (isGroup && gp) {
        eventId = await publishGroupEvent({
          userId: user.id, userName: user.displayName ?? 'Utente',
          userAvatar: user.avatarUrl, userTrust: user.trustScore,
          groupId: gp.groupId, groupName: gp.groupName, groupEmoji: gp.groupEmoji,
          memberIds: gp.memberIds, title: title.trim(),
          description: `${gp.groupName} è a ${gp.stopName}. Unisciti!`,
          category, emoji: STOP_EMOJI[gp.stopType] ?? '📍',
          stopType: gp.stopType, place: place.trim(), address: address.trim(),
          latitude: lat!, longitude: lon!, startTime, maxAttendees: maxPeople,
          isFree, priceEur: isFree ? undefined : parseFloat(price) || undefined,
          itineraryTitle: gp.itineraryTitle, imageUrl: uploadedImageUrl,
          visibility: 'public',
        });
        const others = gp.memberIds.filter(id => id !== user.id);
        await Promise.allSettled(others.map(memberId =>
          NotificationFactoryExtended.groupEventPublished(
            memberId, user.id, user.displayName ?? 'Admin',
            gp.groupId, gp.groupName, eventId, title.trim(), place.trim(), user.avatarUrl,
          )
        ));
      } else {
        eventId = await publishSoloEvent({
          userId: user.id, userName: user.displayName ?? 'Utente',
          userAvatar: user.avatarUrl, userTrust: user.trustScore,
          title: title.trim(),
          description: `${user.displayName ?? 'Utente'} è a ${place.trim()}.`,
          category, emoji: CATS.find(c => c.id === category)?.emoji ?? '✨',
          place: place.trim(), address: address.trim(),
          latitude: lat!, longitude: lon!, startTime, maxAttendees: maxPeople,
          isFree, priceEur: isFree ? undefined : parseFloat(price) || undefined,
          imageUrl: uploadedImageUrl, visibility: 'public',
        });
      }
      if (user.id) MissionTracker.eventCreated(user.id);
      onPublished(eventId);
      onClose();
    } catch (e: any) {
      Alert.alert('Errore', e.message ?? 'Impossibile pubblicare. Riprova.');
    } finally { setPublishing(false); }
  };

  if (!params) return null;

  const stopName = gp?.stopName ?? sp?.stopName;
  const stopType = gp?.stopType ?? sp?.stopType ?? 'other';
  const itiTitle = gp?.itineraryTitle ?? sp?.itineraryTitle;

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      {/* Overlay */}
      <Animated.View
        style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(0,0,0,0.75)', opacity: bgOpacity }]}
        pointerEvents="none"
      />

      {/* Struttura: area superiore tap-to-close + sheet SEMPRE ancorato in basso */}
      <View style={{ flex: 1 }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />

          <Animated.View style={[s.sheet, { transform: [{ translateY: slideY }] }]}>

            {/* Handle */}
            <View style={s.handle} />

            {/* Header fisso */}
            <View style={s.header}>
              <View style={[s.hIcon, { backgroundColor: accentA + '18', borderColor: accentA + '30' }]}>
                <Text style={{ fontSize: 22 }}>{isGroup ? (gp?.groupEmoji ?? '👥') : '📣'}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.hTitle}>{isGroup ? `Pubblica per ${gp?.groupName}` : 'Pubblica dove sei'}</Text>
                <Text style={s.hSub}>{isGroup ? `Notifica ${gp?.memberIds.length ?? 0} membri` : 'Visibile agli utenti vicini'}</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={s.closeBtn}>
                <Ionicons name="close" size={16} color={T.textSec} />
              </TouchableOpacity>
            </View>

            {/* Corpo scrollabile */}
            <ScrollView
              contentContainerStyle={s.body}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              bounces={false}
            >

              {/* Badge tappa */}
              {stopName ? (
                <View style={[s.stopBadge, { borderColor: accentA + '28', backgroundColor: accentA + '0A' }]}>
                  <Text style={{ fontSize: 20 }}>{STOP_EMOJI[stopType] ?? '📍'}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[s.stopBadgeName, { color: accentA }]}>{stopName}</Text>
                    {itiTitle ? <Text style={s.stopBadgeIti}>da "{itiTitle}"</Text> : null}
                  </View>
                </View>
              ) : null}

              {/* FOTO COPERTINA */}
              <Text style={s.label}>FOTO COPERTINA</Text>
              <TouchableOpacity style={s.photoBox} onPress={pickImage} activeOpacity={0.8}>
                {imageUri ? (
                  <>
                    <Image source={{ uri: imageUri }} style={s.photoImg} resizeMode="cover" />
                    <View style={s.photoOverlay}>
                      <Ionicons name="camera-outline" size={20} color="#fff" />
                      <Text style={s.photoChangeTxt}>Cambia foto</Text>
                    </View>
                  </>
                ) : (
                  <View style={s.photoPlaceholder}>
                    <Ionicons name="image-outline" size={28} color={T.textMute} />
                    <Text style={s.photoPlaceholderTxt}>Aggiungi una foto</Text>
                    <Text style={s.photoPlaceholderSub}>Rende il tuo evento più attraente</Text>
                  </View>
                )}
              </TouchableOpacity>

              {/* TITOLO */}
              <Text style={s.label}>TITOLO</Text>
              {locMode === 'itinerary' ? (
                /* ── Titolo pre-compilato dall'itinerario: bloccato ── */
                <View style={[s.inputBox, s.rowBox, { borderColor: accentA + '40' }]}>
                  <Ionicons name="text-outline" size={15} color={accentA} />
                  <Text style={[s.inputTxt, { flex: 1, color: accentA }]} numberOfLines={1}>{title}</Text>
                  <Ionicons name="lock-closed-outline" size={13} color={T.textMute} />
                </View>
              ) : (
                /* ── Titolo libero: creazione manuale ── */
                <View style={[s.inputBox, title.length > 0 && { borderColor: accentA + '55' }]}>
                  <TextInput
                    style={s.inputTxt}
                    value={title}
                    onChangeText={setTitle}
                    placeholder="Cosa stai facendo?"
                    placeholderTextColor={T.textMute}
                    selectionColor={accentA}
                    maxLength={80}
                  />
                </View>
              )}

              {/* DOVE SEI */}
              <Text style={s.label}>{locMode === 'itinerary' ? 'DOVE SI TROVA' : 'DOVE SEI'}</Text>

              {/* MODALITÀ ITINERARIO — luogo pre-compilato dalla tappa: BLOCCATO */}
              {locMode === 'itinerary' && (
                <View style={[s.inputBox, s.rowBox, { borderColor: accentA + '40' }]}>
                  <Ionicons name="location" size={15} color={accentA} />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.inputTxt, { color: accentA }]} numberOfLines={1}>{place}</Text>
                    {address.length > 0 && (
                      <Text style={s.addrHint} numberOfLines={1}>{address}</Text>
                    )}
                  </View>
                  <Ionicons name="lock-closed-outline" size={13} color={T.textMute} />
                </View>
              )}

              {/* MODALITÀ MANUALE — campo libero + tasto GPS */}
              {(locMode === null || locMode === 'manual') && (
                <View style={[s.inputBox, s.rowBox, place.length > 0 && { borderColor: accentA + '55' }]}>
                  <Ionicons name="location-outline" size={15} color={place.length > 0 ? accentA : T.textSec} />
                  <TextInput
                    style={[s.inputTxt, { flex: 1 }]}
                    value={place}
                    onChangeText={t => { setPlace(t); setLocMode('manual'); if (!lat) { setLat(0); setLon(0); } }}
                    placeholder="Es. Bar Roma, Via Toledo 14…"
                    placeholderTextColor={T.textMute}
                    selectionColor={accentA}
                  />
                  <TouchableOpacity
                    onPress={async () => { setLocMode('gps'); await autoGPS(); }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={s.gpsBtn}
                  >
                    <Ionicons name="navigate-outline" size={15} color={T.textSec} />
                    <Text style={s.gpsBtnTxt}>GPS</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* MODALITÀ GPS — in caricamento o completata */}
              {locMode === 'gps' && (
                <>
                  {locLoading ? (
                    <View style={[s.inputBox, s.rowBox]}>
                      <ActivityIndicator size="small" color={accentA} />
                      <Text style={s.locTxt}>Rilevando posizione…</Text>
                    </View>
                  ) : lat ? (
                    <View style={[s.inputBox, s.rowBox, { borderColor: accentA + '55' }]}>
                      <Ionicons name="location" size={15} color={accentA} />
                      <Text style={[s.inputTxt, { flex: 1 }]} numberOfLines={1}>{place || address}</Text>
                      <TouchableOpacity onPress={() => { setLocMode(null); setPlace(''); setAddress(''); setLat(null); setLon(null); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Ionicons name="close-circle" size={16} color={T.textSec} />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity style={[s.inputBox, s.rowBox, { borderColor: T.red + '50' }]} onPress={autoGPS}>
                      <Ionicons name="alert-circle-outline" size={15} color={T.red} />
                      <Text style={[s.locTxt, { color: T.red, flex: 1 }]}>GPS non disponibile. Riprova</Text>
                    </TouchableOpacity>
                  )}
                  {address.length > 0 && lat && (
                    <Text style={s.addrHint} numberOfLines={1}>{address}</Text>
                  )}
                </>
              )}

              {/* CATEGORIA */}
              <Text style={s.label}>CATEGORIA</Text>
              <View style={s.catWrap}>
                {CATS.map(c => {
                  const sel = category === c.id;
                  return (
                    <TouchableOpacity
                      key={c.id}
                      style={[s.catChip, sel && { backgroundColor: accentA + '18', borderColor: accentA }]}
                      onPress={() => setCategory(c.id)}
                      activeOpacity={0.75}
                    >
                      <Text style={{ fontSize: 13 }}>{c.emoji}</Text>
                      <Text style={[s.catTxt, sel && { color: accentA }]}>{c.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* ORARIO + POSTI */}
              <View style={s.twoCol}>
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>ORARIO</Text>
                  <View style={[s.inputBox, s.rowBox]}>
                    <Ionicons name="time-outline" size={14} color={T.textSec} />
                    <TextInput
                      style={[s.inputTxt, { flex: 1 }]}
                      value={startTime}
                      onChangeText={setStartTime}
                      placeholder="20:00"
                      placeholderTextColor={T.textMute}
                      keyboardType="numbers-and-punctuation"
                      maxLength={5}
                      selectionColor={accentA}
                    />
                  </View>
                </View>
                <View style={{ width: 12 }} />
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>POSTI MAX</Text>
                  <View style={s.numRow}>
                    {(isGroup ? [5, 8, 10, 15, 20] : [2, 4, 6, 8, 10]).map(n => (
                      <TouchableOpacity
                        key={n}
                        style={[s.numChip, maxPeople === n && { backgroundColor: accentA + '18', borderColor: accentA }]}
                        onPress={() => setMaxPeople(n)}
                      >
                        <Text style={[s.numTxt, maxPeople === n && { color: accentA }]}>{n}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              </View>

              {/* INGRESSO */}
              <View style={s.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[s.toggleTitle, { color: T.text }]}>{isFree ? 'Ingresso gratuito' : 'A pagamento'}</Text>
                  <Text style={s.toggleSub}>{isFree ? 'Nessun costo' : 'Costo a persona'}</Text>
                </View>
                <Switch
                  value={!isFree}
                  onValueChange={v => setIsFree(!v)}
                  trackColor={{ false: T.border, true: accentA + '80' }}
                  thumbColor={!isFree ? accentA : '#555'}
                />
              </View>
              {!isFree && (
                <View style={[s.inputBox, s.rowBox]}>
                  <Text style={{ color: T.textSec, fontSize: 14, marginRight: 4 }}>€</Text>
                  <TextInput
                    style={[s.inputTxt, { flex: 1 }]}
                    value={price}
                    onChangeText={setPrice}
                    placeholder="0.00"
                    placeholderTextColor={T.textMute}
                    keyboardType="decimal-pad"
                    selectionColor={accentA}
                  />
                </View>
              )}

              {/* CTA */}
              <TouchableOpacity
                style={[s.cta, !canPublish && { opacity: 0.38 }]}
                onPress={handlePublish}
                disabled={!canPublish || publishing}
                activeOpacity={0.85}
              >
                <LinearGradient colors={[accentA, accentB]} style={s.ctaGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  {publishing
                    ? <ActivityIndicator color="#000" size="small" />
                    : <>
                        <Ionicons name="megaphone-outline" size={17} color="#000" />
                        <Text style={s.ctaTxt}>
                          {isGroup ? `Pubblica e notifica ${gp?.memberIds.length ?? ''} membri` : 'Pubblica evento'}
                        </Text>
                      </>
                  }
                </LinearGradient>
              </TouchableOpacity>

              <View style={{ height: 24 }} />
            </ScrollView>
          </Animated.View>
      </View>
    </Modal>
  );
};

const s = StyleSheet.create({
  sheet:     { backgroundColor: T.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: '90%', borderTopWidth: 1, borderColor: '#22203A' },
  handle:    { width: 36, height: 4, backgroundColor: '#2A2840', borderRadius: 2, alignSelf: 'center', marginTop: 12, marginBottom: 2 },

  header:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingTop: 10, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#1A1830' },
  hIcon:     { width: 48, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1, flexShrink: 0 },
  hTitle:    { fontSize: 15, fontWeight: '800', color: T.text, marginBottom: 2 },
  hSub:      { fontSize: 12, color: T.textSec },
  closeBtn:  { width: 30, height: 30, borderRadius: 9, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: T.border },

  body:      { paddingHorizontal: 18, paddingTop: 14 },

  stopBadge:     { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, borderWidth: 1, marginBottom: 18 },
  stopBadgeName: { fontSize: 14, fontWeight: '800', marginBottom: 2 },
  stopBadgeIti:  { fontSize: 11, color: T.textSec },

  label:     { fontSize: 10, fontWeight: '800', color: T.textMute, letterSpacing: 1.3, marginBottom: 8, marginTop: 16 },

  inputBox:  { backgroundColor: T.card, borderRadius: 13, paddingHorizontal: 13, paddingVertical: 12, borderWidth: 1, borderColor: T.border, marginBottom: 4 },
  rowBox:    { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputTxt:  { fontSize: 14, color: T.text, padding: 0 },
  locTxt:    { fontSize: 13, color: T.textSec },
  addrHint:  { fontSize: 11, color: T.textMute, paddingHorizontal: 4, marginBottom: 4 },

  catWrap:   { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  catChip:   { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: T.card, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7, borderWidth: 1, borderColor: T.border },
  catTxt:    { fontSize: 12, fontWeight: '600', color: T.textSec },

  twoCol:    { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 4 },
  numRow:    { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  numChip:   { width: 40, height: 40, borderRadius: 11, backgroundColor: T.card, borderWidth: 1, borderColor: T.border, alignItems: 'center', justifyContent: 'center' },
  numTxt:    { fontSize: 13, fontWeight: '700', color: T.textSec },

  toggleRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: T.card, borderRadius: 13, padding: 13, borderWidth: 1, borderColor: T.border, marginTop: 16, marginBottom: 14 },
  toggleTitle: { fontSize: 14, fontWeight: '700', marginBottom: 2 },
  toggleSub:   { fontSize: 11, color: T.textSec },

  cta:       { borderRadius: 16, overflow: 'hidden', marginTop: 14 },
  ctaGrad:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingVertical: 15 },
  ctaTxt:    { fontSize: 15, fontWeight: '800', color: '#000' },

  locChoice:     { flexDirection: 'row', gap: 10, marginBottom: 4 },
  locChoiceBtn:  { flex: 1, borderRadius: 14, borderWidth: 1, padding: 14, alignItems: 'center', gap: 6 },
  locChoiceTxt:  { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  locChoiceSub:  { fontSize: 10, color: T.textMute, textAlign: 'center' },

  gpsBtn:        { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: T.card, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, borderWidth: 1, borderColor: T.border },
  gpsBtnTxt:     { fontSize: 10, fontWeight: '700', color: T.textSec, letterSpacing: 0.5 },

  photoBox:            { height: 140, borderRadius: 14, overflow: 'hidden', marginBottom: 4, borderWidth: 1, borderColor: T.border },
  photoImg:            { ...StyleSheet.absoluteFillObject },
  photoOverlay:        { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoChangeTxt:      { fontSize: 13, fontWeight: '700', color: '#fff' },
  photoPlaceholder:    { flex: 1, backgroundColor: T.card, alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoPlaceholderTxt: { fontSize: 13, fontWeight: '700', color: T.textSec },
  photoPlaceholderSub: { fontSize: 11, color: T.textMute },
});

export default PublishEventSheet;