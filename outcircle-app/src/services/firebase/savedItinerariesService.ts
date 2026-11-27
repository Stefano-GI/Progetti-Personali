/**
 * savedItinerariesService.ts
 * Itinerari salvati — sia personali che di gruppo.
 *
 * Personali  → users/{userId}/savedItineraries
 * Gruppo     → groups/{groupId}/itineraries
 *              completedAt: null = attivo | Date = completato (sparisce dalla lista)
 */

import {
  collection, addDoc, getDocs, deleteDoc, doc,
  serverTimestamp, orderBy, query, updateDoc, where,
  onSnapshot, type Unsubscribe,
} from 'firebase/firestore';
import { db } from './config';

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export interface SavedStop {
  id: string;
  name: string;
  type: string;
  address?: string;
  estimatedDuration?: number;
  estimatedCost?: number;
  description?: string;
  // Campi rich per StopDetailModal
  latitude?: number;
  longitude?: number;
  googleMapsUrl?: string;
  phoneNumber?: string;
  website?: string;
  rating?: number;
  userRatingsTotal?: number;
  openNow?: boolean;
}

export interface SavedItinerary {
  id: string;
  title: string;
  city: string;
  stops: SavedStop[];
  savedAt: Date;
}

export interface GroupItinerary {
  id: string;
  title: string;
  city: string;
  stops: SavedStop[];
  savedAt: Date;
  savedBy: string;
  savedByName: string;
  completedAt: Date | null;
  completedBy: string | null;
  completedStops: string[]; // array di stop.id già completati
}

// ─── PERSONALI ────────────────────────────────────────────────────────────────

/** Rimuove i campi undefined da ogni stop (Firestore non li accetta) */
function cleanStops(stops: SavedStop[]): Record<string, any>[] {
  return stops.map(s =>
    Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined))
  );
}

export async function saveItinerary(
  userId: string,
  data: { title: string; city: string; stops: SavedStop[] }
): Promise<string> {
  const ref = await addDoc(
    collection(db, 'users', userId, 'savedItineraries'),
    {
      title:   data.title,
      city:    data.city,
      stops:   cleanStops(data.stops),
      savedAt: serverTimestamp(),
    }
  );
  return ref.id;
}

export async function loadSavedItineraries(userId: string): Promise<SavedItinerary[]> {
  const snap = await getDocs(
    query(
      collection(db, 'users', userId, 'savedItineraries'),
      orderBy('savedAt', 'desc')
    )
  );
  return snap.docs.map(d => {
    const data = d.data();
    return {
      id:      d.id,
      title:   data.title ?? 'Itinerario',
      city:    data.city  ?? '',
      stops:   data.stops ?? [],
      savedAt: data.savedAt?.toDate?.() ?? new Date(),
    };
  });
}

export async function deleteSavedItinerary(userId: string, itineraryId: string): Promise<void> {
  await deleteDoc(doc(db, 'users', userId, 'savedItineraries', itineraryId));
}

// ─── GRUPPO ───────────────────────────────────────────────────────────────────

export async function saveGroupItinerary(
  groupId: string,
  data: {
    title: string;
    city: string;
    stops: SavedStop[];
    savedBy: string;
    savedByName: string;
  }
): Promise<string> {
  const ref = await addDoc(
    collection(db, 'groups', groupId, 'itineraries'),
    {
      title:       data.title,
      city:        data.city,
      stops:       cleanStops(data.stops),
      savedBy:     data.savedBy,
      savedByName: data.savedByName,
      savedAt:     serverTimestamp(),
      completedAt: null,
      completedBy: null,
    }
  );
  return ref.id;
}

export async function loadGroupItineraries(groupId: string): Promise<GroupItinerary[]> {
  const snap = await getDocs(
    query(
      collection(db, 'groups', groupId, 'itineraries'),
      orderBy('savedAt', 'desc')
    )
  );
  return snap.docs
    .map(d => parseGroupItinerary(d.id, d.data()))
    .filter(it => it.completedAt === null);
}

export function subscribeGroupItineraries(
  groupId: string,
  callback: (items: GroupItinerary[]) => void
): Unsubscribe {
  // Usa solo orderBy('savedAt') — niente where() su completedAt.
  // Il filtro composito (completedAt == null + orderBy savedAt) richiederebbe
  // un indice Firestore che non è garantito esista. Filtrare lato client è
  // sicuro perché i gruppi hanno tipicamente pochi itinerari (<50).
  return onSnapshot(
    query(
      collection(db, 'groups', groupId, 'itineraries'),
      orderBy('savedAt', 'desc')
    ),
    snap => callback(
      snap.docs
        .map(d => parseGroupItinerary(d.id, d.data()))
        .filter(it => it.completedAt === null)
    ),
    err  => console.warn('[subscribeGroupItineraries]', err)
  );
}

export async function markGroupItineraryCompleted(
  groupId: string,
  itineraryId: string,
  completedByUserId: string
): Promise<void> {
  await updateDoc(
    doc(db, 'groups', groupId, 'itineraries', itineraryId),
    {
      completedAt: serverTimestamp(),
      completedBy: completedByUserId,
    }
  );
}

/** Aggiorna la lista di tappe completate (solo admin/mod) */
export async function updateGroupItineraryCompletedStops(
  groupId: string,
  itineraryId: string,
  completedStops: string[]
): Promise<void> {
  await updateDoc(
    doc(db, 'groups', groupId, 'itineraries', itineraryId),
    { completedStops }
  );
}

export async function deleteGroupItinerary(
  groupId: string,
  itineraryId: string
): Promise<void> {
  await deleteDoc(doc(db, 'groups', groupId, 'itineraries', itineraryId));
}

function parseGroupItinerary(id: string, data: any): GroupItinerary {
  return {
    id,
    title:          data.title          ?? 'Itinerario',
    city:           data.city           ?? '',
    stops:          data.stops          ?? [],
    savedAt:        data.savedAt?.toDate?.()    ?? new Date(),
    savedBy:        data.savedBy        ?? '',
    savedByName:    data.savedByName    ?? '',
    completedAt:    data.completedAt?.toDate?.() ?? null,
    completedBy:    data.completedBy    ?? null,
    completedStops: data.completedStops ?? [],
  };
}

// ─── TIPO UNIFICATO per "I miei itinerari" ────────────────────────────────────

export type UnifiedItinerary =
  | (SavedItinerary & { source: 'personal'; groupId?: undefined; groupName?: undefined; isAdmin?: undefined; isMod?: undefined; completedStops?: undefined })
  | (GroupItinerary & { source: 'group'; groupId: string; groupName: string; isAdmin: boolean; isMod: boolean });

/**
 * Carica tutti gli itinerari attivi dell'utente:
 * - personali (users/{uid}/savedItineraries)
 * - di gruppo  (groups/{gid}/itineraries dove completedAt == null)
 * per tutti i gruppi di cui l'utente è membro.
 */
export async function loadAllItinerariesForUser(
  userId: string
): Promise<UnifiedItinerary[]> {
  // 1. Itinerari personali
  const personalSnap = await getDocs(
    query(collection(db, 'users', userId, 'savedItineraries'), orderBy('savedAt', 'desc'))
  );
  const personal: UnifiedItinerary[] = personalSnap.docs.map(d => {
    const data = d.data();
    return {
      source:  'personal' as const,
      id:      d.id,
      title:   data.title ?? 'Itinerario',
      city:    data.city  ?? '',
      stops:   data.stops ?? [],
      savedAt: data.savedAt?.toDate?.() ?? new Date(),
    };
  });

  // 2. Gruppi di cui fa parte
  const groupsSnap = await getDocs(
    query(collection(db, 'groups'), where('memberIds', 'array-contains', userId))
  );
  const activeGroups = groupsSnap.docs
    .map(d => ({ id: d.id, ...d.data() } as any))
    .filter((g: any) => g.isActive !== false);

  // 3. Itinerari di gruppo (solo completedAt == null)
  const groupResults = await Promise.allSettled(
    activeGroups.map(async (group: any) => {
      const snap = await getDocs(
        query(
          collection(db, 'groups', group.id, 'itineraries'),
          orderBy('savedAt', 'desc')
        )
      );
      const isAdmin = group.adminId === userId;
      const isMod   = (group.members ?? []).some(
        (m: any) => m.userId === userId && m.role === 'moderator'
      );
      return snap.docs
        .map(d => {
          const data = d.data();
          return {
            source:         'group' as const,
            id:             d.id,
            groupId:        group.id,
            groupName:      group.name ?? 'Gruppo',
            groupEmoji:     group.emoji ?? '👥',
            isAdmin,
            isMod,
            title:          data.title          ?? 'Itinerario',
            city:           data.city           ?? '',
            stops:          data.stops          ?? [],
            savedAt:        data.savedAt?.toDate?.()     ?? new Date(),
            savedBy:        data.savedBy        ?? '',
            savedByName:    data.savedByName    ?? '',
            completedAt:    data.completedAt?.toDate?.() ?? null,
            completedBy:    data.completedBy    ?? null,
            completedStops: data.completedStops ?? [],
          } as UnifiedItinerary;
        })
        .filter((it: any) => it.completedAt === null);
    })
  );

  const groupItins: UnifiedItinerary[] = groupResults
    .filter((r): r is PromiseFulfilledResult<UnifiedItinerary[]> => r.status === 'fulfilled')
    .flatMap(r => r.value);

  // 4. Merge: personali prima, poi gruppo — ordinati per data desc
  return [...personal, ...groupItins].sort(
    (a, b) => b.savedAt.getTime() - a.savedAt.getTime()
  );
}