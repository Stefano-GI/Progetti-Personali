// eventService.ts
// Servizio Firebase per la gestione degli eventi pubblicabili
// ✅ Pubblicazione SOLO (utente singolo, posizione GPS)
// ✅ Pubblicazione GRUPPO (da itinerario, notifica ai membri)
// ✅ Join / leave evento
// ✅ Caricamento eventi per raggio

import {
  collection, doc, addDoc, updateDoc, deleteDoc, getDoc, getDocs,
  query, where, orderBy, limit, arrayUnion, arrayRemove,
  serverTimestamp, Timestamp, GeoPoint, writeBatch, setDoc,
} from 'firebase/firestore';
import { db } from './config';

const EVENTS = 'events';

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export type EventSource   = 'solo' | 'group' | 'itinerary_stop';
export type EventCategory = 'food' | 'culture' | 'nature' | 'sport' | 'nightlife' | 'social' | 'art' | 'wellness';
export type EventVisibility = 'public' | 'friends_only' | 'group_only';

export interface AppEvent {
  id: string;
  title: string;
  description: string;
  emoji: string;
  category: EventCategory;
  source: EventSource;

  // Location
  place: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceKm?: number; // calcolato lato client

  // Timing
  date: string;         // es. "Stasera", "Dom 10:00"
  startTime: string;    // "20:00"
  endTime?: string;     // "23:00"
  expiresAt?: Date;     // scade automaticamente

  // Organizzatore
  createdBy: string;    // userId
  organizerName: string;
  organizerAvatar?: string;
  organizerTrust?: number;

  // Gruppo (solo se source === 'group' | 'itinerary_stop')
  groupId?: string;
  groupName?: string;
  groupEmoji?: string;
  itineraryTitle?: string;
  stopType?: string;

  // Partecipanti
  joinedBy: string[];   // userId[]
  attendeesCount: number;
  maxAttendees?: number;

  // Immagine copertina
  imageUrl?: string;

  // Costi
  isFree: boolean;
  priceEur?: number;

  // Visibilità
  visibility: EventVisibility;
  isActive: boolean;

  // Meta
  createdAt: Date;
}

export type CreateEventPayload = Omit<AppEvent, 'id' | 'joinedBy' | 'attendeesCount' | 'isActive' | 'createdAt'>;

// ─── Haversine ────────────────────────────────────────────────────────────────

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toR = (d: number) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─── Date helpers ─────────────────────────────────────────────────────────────

function todayLabel(startTime: string): string {
  const h = new Date().getHours();
  return h < 6 ? `Stanotte ${startTime}` : `Stasera`;
}

function expiresIn(hours: number): Date {
  return new Date(Date.now() + hours * 3600 * 1000);
}

// ─── Pubblica evento SOLO ─────────────────────────────────────────────────────
// L'utente singolo pubblica "Sono qui, si unisce qualcuno?"

export async function publishSoloEvent(params: {
  userId: string;
  userName: string;
  userAvatar?: string;
  userTrust?: number;
  title: string;
  description: string;
  category: EventCategory;
  emoji: string;
  place: string;
  address: string;
  latitude: number;
  longitude: number;
  startTime: string;
  maxAttendees?: number;
  isFree: boolean;
  priceEur?: number;
  imageUrl?: string;
  visibility: EventVisibility;
}): Promise<string> {
  const ref = await addDoc(collection(db, EVENTS), {
    title:          params.title,
    description:    params.description,
    category:       params.category,
    emoji:          params.emoji,
    source:         'solo' as EventSource,
    place:          params.place,
    address:        params.address,
    latitude:       params.latitude,
    longitude:      params.longitude,
    geoPoint:       new GeoPoint(params.latitude, params.longitude),
    date:           todayLabel(params.startTime),
    startTime:      params.startTime,
    expiresAt:      Timestamp.fromDate(expiresIn(6)), // scade dopo 6h
    createdBy:      params.userId,
    organizerName:  params.userName,
    organizerAvatar:params.userAvatar ?? null,
    organizerTrust: params.userTrust ?? null,
    joinedBy:       [params.userId],
    attendeesCount: 1,
    maxAttendees:   params.maxAttendees ?? null,
    isFree:         params.isFree,
    priceEur:       params.priceEur ?? null,
    imageUrl:       params.imageUrl ?? null,
    visibility:     params.visibility,
    isActive:       true,
    createdAt:      serverTimestamp(),
  });
  return ref.id;
}

// ─── Pubblica evento GRUPPO da itinerario ─────────────────────────────────────

export async function publishGroupEvent(params: {
  userId: string;
  userName: string;
  userAvatar?: string;
  userTrust?: number;
  groupId: string;
  groupName: string;
  groupEmoji: string;
  memberIds: string[];
  title: string;
  description: string;
  category: EventCategory;
  emoji: string;
  stopType: string;
  place: string;
  address: string;
  latitude: number;
  longitude: number;
  startTime: string;
  maxAttendees?: number;
  isFree: boolean;
  priceEur?: number;
  itineraryTitle?: string;
  imageUrl?: string;
  visibility: EventVisibility;
}): Promise<string> {
  const ref = await addDoc(collection(db, EVENTS), {
    title:           params.title,
    description:     params.description,
    category:        params.category,
    emoji:           params.emoji,
    source:          'group' as EventSource,
    stopType:        params.stopType,
    place:           params.place,
    address:         params.address,
    latitude:        params.latitude,
    longitude:       params.longitude,
    geoPoint:        new GeoPoint(params.latitude, params.longitude),
    date:            todayLabel(params.startTime),
    startTime:       params.startTime,
    expiresAt:       Timestamp.fromDate(expiresIn(8)),
    createdBy:       params.userId,
    organizerName:   params.userName,
    organizerAvatar: params.userAvatar ?? null,
    organizerTrust:  params.userTrust ?? null,
    groupId:         params.groupId,
    groupName:       params.groupName,
    groupEmoji:      params.groupEmoji,
    itineraryTitle:  params.itineraryTitle ?? null,
    joinedBy:        params.memberIds,      // tutti i membri sono "dentro"
    attendeesCount:  params.memberIds.length,
    maxAttendees:    params.maxAttendees ?? null,
    isFree:          params.isFree,
    priceEur:        params.priceEur ?? null,
    imageUrl:        params.imageUrl ?? null,
    visibility:      params.visibility,
    isActive:        true,
    createdAt:       serverTimestamp(),
  });
  return ref.id;
}

// ─── Carica eventi per raggio ─────────────────────────────────────────────────

export async function loadEventsNearby(
  userLat: number,
  userLon: number,
  radiusKm: number,
  currentUserId: string,
  limitN = 60,
): Promise<AppEvent[]> {
  const snap = await getDocs(
    query(
      collection(db, EVENTS),
      where('isActive', '==', true),
      orderBy('createdAt', 'desc'),
      limit(limitN),
    ),
  );

  return snap.docs
    .map(d => {
      const data = d.data();
      const dist = haversineKm(userLat, userLon, data.latitude ?? 0, data.longitude ?? 0);
      return {
        id:              d.id,
        title:           data.title ?? 'Evento',
        description:     data.description ?? '',
        emoji:           data.emoji ?? '✨',
        category:        data.category ?? 'social',
        source:          data.source ?? 'solo',
        place:           data.place ?? '',
        address:         data.address ?? '',
        latitude:        data.latitude ?? 0,
        longitude:       data.longitude ?? 0,
        distanceKm:      Math.round(dist * 10) / 10,
        date:            data.date ?? 'In programma',
        startTime:       data.startTime ?? '19:00',
        endTime:         data.endTime,
        expiresAt:       data.expiresAt?.toDate(),
        createdBy:       data.createdBy ?? '',
        organizerName:   data.organizerName ?? '',
        organizerAvatar: data.organizerAvatar,
        organizerTrust:  data.organizerTrust,
        groupId:         data.groupId,
        groupName:       data.groupName,
        groupEmoji:      data.groupEmoji,
        itineraryTitle:  data.itineraryTitle,
        stopType:        data.stopType,
        joinedBy:        data.joinedBy ?? [],
        attendeesCount:  data.attendeesCount ?? 0,
        maxAttendees:    data.maxAttendees,
        isFree:          data.isFree ?? true,
        priceEur:        data.priceEur,
        imageUrl:        data.imageUrl,
        visibility:      data.visibility ?? 'public',
        isActive:        data.isActive ?? true,
        createdAt:       data.createdAt?.toDate() ?? new Date(),
      } as AppEvent;
    })
    .filter(e => e.distanceKm! <= radiusKm)
    .sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
}

// ─── Join / Leave ─────────────────────────────────────────────────────────────

export async function joinEvent(eventId: string, userId: string): Promise<void> {
  const ref = doc(db, EVENTS, eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data();
  const joined = data.joinedBy ?? [];
  if (joined.includes(userId)) return;
  const max = data.maxAttendees;
  if (max && joined.length >= max) throw new Error('Evento al completo');
  await updateDoc(ref, {
    joinedBy: arrayUnion(userId),
    attendeesCount: joined.length + 1,
  });
}

export async function leaveEvent(eventId: string, userId: string): Promise<void> {
  const ref = doc(db, EVENTS, eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const data = snap.data();
  const joined = data.joinedBy ?? [];
  if (!joined.includes(userId)) return;
  await updateDoc(ref, {
    joinedBy: arrayRemove(userId),
    attendeesCount: Math.max(0, joined.length - 1),
  });
}

// ─── Cancella evento (solo il creatore) ──────────────────────────────────────

export async function cancelEvent(eventId: string, userId: string): Promise<void> {
  const ref = doc(db, EVENTS, eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  if (snap.data().createdBy !== userId) throw new Error('Non autorizzato');

  // Batch: cancella evento + soft-delete chat
  const batch = writeBatch(db);
  batch.delete(ref);
  const chatRef = doc(db, 'chats', `event_${eventId}`);
  const chatSnap = await getDoc(chatRef);
  if (chatSnap.exists()) {
    batch.update(chatRef, {
      isActive:  false,
      visibleTo: [],
      deletedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

// ─── Carica singolo evento ────────────────────────────────────────────────────

export async function loadEvent(eventId: string, currentUserId: string): Promise<AppEvent | null> {
  const snap = await getDoc(doc(db, EVENTS, eventId));
  if (!snap.exists()) return null;
  const data = snap.data();
  return {
    id:              snap.id,
    title:           data.title ?? 'Evento',
    description:     data.description ?? '',
    emoji:           data.emoji ?? '✨',
    category:        data.category ?? 'social',
    source:          data.source ?? 'solo',
    place:           data.place ?? '',
    address:         data.address ?? '',
    latitude:        data.latitude ?? 0,
    longitude:       data.longitude ?? 0,
    date:            data.date ?? 'In programma',
    startTime:       data.startTime ?? '19:00',
    endTime:         data.endTime,
    createdBy:       data.createdBy ?? '',
    organizerName:   data.organizerName ?? '',
    organizerAvatar: data.organizerAvatar,
    organizerTrust:  data.organizerTrust,
    groupId:         data.groupId,
    groupName:       data.groupName,
    groupEmoji:      data.groupEmoji,
    itineraryTitle:  data.itineraryTitle,
    stopType:        data.stopType,
    joinedBy:        data.joinedBy ?? [],
    attendeesCount:  data.attendeesCount ?? 0,
    maxAttendees:    data.maxAttendees,
    isFree:          data.isFree ?? true,
    priceEur:        data.priceEur,
    imageUrl:        data.imageUrl,
    visibility:      data.visibility ?? 'public',
    isActive:        data.isActive ?? true,
    createdAt:       data.createdAt?.toDate() ?? new Date(),
  };
}

// ─── Completa evento (solo il creatore) ──────────────────────────────────────
// Marca isActive = false e imposta completedAt.
// La chat event_{eventId} viene cancellata fisicamente.

export async function completeEvent(eventId: string, userId: string): Promise<void> {
  const ref = doc(db, EVENTS, eventId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  if (snap.data().createdBy !== userId) throw new Error('Non autorizzato');

  // Batch atomico:
  //   1. Cancella il documento evento (il creatore ha il permesso per regola)
  //   2. Soft-delete della chat → sparisce da tutti i dispositivi in tempo reale
  const batch = writeBatch(db);
  batch.delete(ref);
  const chatRef = doc(db, 'chats', `event_${eventId}`);
  const chatSnap = await getDoc(chatRef);
  if (chatSnap.exists()) {
    batch.update(chatRef, {
      isActive:  false,
      visibleTo: [],
      deletedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

// ─── Elimina la chat di un evento ────────────────────────────────────────────
export async function deleteEventChat(eventId: string): Promise<void> {
  try {
    const chatRef = doc(db, 'chats', `event_${eventId}`);
    const snap    = await getDoc(chatRef);
    if (!snap.exists()) return;

    // Non cancelliamo fisicamente (le regole Firestore vietano delete dal client).
    // Impostiamo isActive=false e visibleTo=[] → subscribeToChats filtra queste
    // chat e le rimuove dalla lista di TUTTI i dispositivi in tempo reale.
    // Il campo deletedAt permette di pulire il DB in futuro con una Cloud Function.
    await updateDoc(chatRef, {
      isActive:  false,
      visibleTo: [],
      deletedAt: serverTimestamp(),
    });
  } catch (e) {
    console.warn('[deleteEventChat]', e);
  }
}

// ─── Crea/ottieni la chat di un evento ───────────────────────────────────────
export async function getOrCreateEventChat(
  eventId: string,
  eventTitle: string,
  participants: string[],
  currentUserId?: string,
): Promise<string> {
  const chatId  = `event_${eventId}`;
  const chatRef = doc(db, 'chats', chatId);
  const snap    = await getDoc(chatRef);

  // Il chiamante deve essere in participants — regola Firestore semplice:
  // allow create/update if request.auth.uid in participants
  const safe = currentUserId
    ? [...new Set([...participants, currentUserId])]
    : participants;

  if (snap.exists()) {
    const existingParts: string[] = snap.data().participants ?? [];
    const missing = safe.filter(uid => !existingParts.includes(uid));
    if (missing.length > 0) {
      const unreadPatch:  Record<string, number> = {};
      const statusPatch:  Record<string, string> = {};
      safe.forEach(uid => {
        unreadPatch[`unreadCount.${uid}`]   = 0;
        statusPatch[`requestStatus.${uid}`] = 'accepted';
      });
      await updateDoc(chatRef, {
        participants: arrayUnion(...safe),
        visibleTo:    arrayUnion(...safe),
        ...unreadPatch,
        ...statusPatch,
      });
    }
    return chatId;
  }

  const unreadCount:   Record<string, number> = {};
  const requestStatus: Record<string, string> = {};
  safe.forEach(uid => {
    unreadCount[uid]   = 0;
    requestStatus[uid] = 'accepted';
  });

  await setDoc(chatRef, {
    type:        'group',
    eventId,
    groupName:   eventTitle,
    participants: safe,
    visibleTo:   safe,
    unreadCount,
    requestStatus,
    isActive:    true,
    createdAt:   serverTimestamp(),
  });
  return chatId;
}

// ─── Carica eventi creati dall'utente (sempre visibili) ──────────────────────
export async function loadMyCreatedEvents(userId: string): Promise<AppEvent[]> {
  const snap = await getDocs(
    query(
      collection(db, EVENTS),
      where('createdBy', '==', userId),
      where('isActive',  '==', true),
      orderBy('createdAt', 'desc'),
      limit(20),
    )
  );
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id:              d.id,
      title:           data.title          ?? 'Evento',
      description:     data.description    ?? '',
      emoji:           data.emoji          ?? '✨',
      category:        data.category       ?? 'social',
      source:          data.source         ?? 'solo',
      place:           data.place          ?? '',
      address:         data.address        ?? '',
      latitude:        data.latitude       ?? 0,
      longitude:       data.longitude      ?? 0,
      date:            data.date           ?? 'In programma',
      startTime:       data.startTime      ?? '19:00',
      endTime:         data.endTime,
      createdBy:       data.createdBy      ?? '',
      organizerName:   data.organizerName  ?? '',
      organizerAvatar: data.organizerAvatar,
      organizerTrust:  data.organizerTrust,
      groupId:         data.groupId,
      groupName:       data.groupName,
      groupEmoji:      data.groupEmoji,
      itineraryTitle:  data.itineraryTitle,
      stopType:        data.stopType,
      joinedBy:        data.joinedBy       ?? [],
      attendeesCount:  data.attendeesCount ?? 0,
      maxAttendees:    data.maxAttendees,
      isFree:          data.isFree         ?? true,
      priceEur:        data.priceEur,
      imageUrl:        data.imageUrl,
      visibility:      data.visibility     ?? 'public',
      isActive:        data.isActive       ?? true,
      createdAt:       data.createdAt?.toDate() ?? new Date(),
    } as AppEvent;
  });
}