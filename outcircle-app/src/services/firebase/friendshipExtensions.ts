// friendshipExtensions.ts
// Estensioni al profileService: blocco utente, rimozione amico, ricerca avanzata
// Da aggiungere/sostituire in profileService.ts

import {
  doc, getDoc, setDoc, updateDoc, getDocs, addDoc, deleteDoc,
  collection, query, where, serverTimestamp, writeBatch, arrayUnion, arrayRemove,
} from 'firebase/firestore';
import { db } from './config';

const USERS_COLLECTION = 'users';
const FRIEND_REQUESTS_COLLECTION = 'friendRequests';
const BLOCKS_COLLECTION = 'blocks';

// ─── Rimuovi amico ─────────────────────────────────────────────────────────────

/**
 * Rimuove amicizia reciproca
 */
export const removeFriend = async (myId: string, friendId: string): Promise<void> => {
  try {
    // Aggiorna entrambi i documenti separatamente con arrayRemove atomico.
    // La regola Firestore permette di modificare SOLO il campo connections
    // sull'altrui documento (hasOnly(['connections','friendsCount','lastActive'])).
    await updateDoc(doc(db, USERS_COLLECTION, myId),     { connections: arrayRemove(friendId) });
    await updateDoc(doc(db, USERS_COLLECTION, friendId), { connections: arrayRemove(myId) });

    // Cleanup friendRequests — non bloccante, fallimenti ignorati
    const reqId1 = `${myId}_${friendId}`;
    const reqId2 = `${friendId}_${myId}`;
    // reqId1: myId è fromUserId → create o update permessi
    setDoc(doc(db, FRIEND_REQUESTS_COLLECTION, reqId1), { status: 'removed' }, { merge: true })
      .catch(() => {});
    // reqId2: aggiorna solo se esiste (myId è toUserId → update permesso)
    getDoc(doc(db, FRIEND_REQUESTS_COLLECTION, reqId2))
      .then(s => { if (s.exists()) updateDoc(s.ref, { status: 'removed' }).catch(() => {}); })
      .catch(() => {});

    console.log('✅ Friend removed');
  } catch (e) {
    console.error('❌ removeFriend:', e);
    throw new Error('Impossibile rimuovere l\'amico. Riprova.');
  }
};

// ─── Blocca utente ─────────────────────────────────────────────────────────────

/**
 * Blocca un utente: rimuove amicizia + aggiunge al blocklist
 */
export const blockUser = async (myId: string, targetId: string): Promise<void> => {
  try {
    const batch = writeBatch(db);

    // Rimuovi amicizia se esiste
    batch.update(doc(db, USERS_COLLECTION, myId), {
      connections: arrayRemove(targetId),
    });
    batch.update(doc(db, USERS_COLLECTION, targetId), {
      connections: arrayRemove(myId),
    });

    // Segna richieste come blocked
    const reqId1 = `${myId}_${targetId}`;
    const reqId2 = `${targetId}_${myId}`;
    batch.set(doc(db, FRIEND_REQUESTS_COLLECTION, reqId1), { status: 'blocked' }, { merge: true });
    batch.set(doc(db, FRIEND_REQUESTS_COLLECTION, reqId2), { status: 'blocked' }, { merge: true });

    // Aggiungi al blocklist
    batch.set(doc(db, BLOCKS_COLLECTION, `${myId}_${targetId}`), {
      blockerId: myId,
      blockedId: targetId,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    console.log('✅ User blocked');
  } catch (e) {
    console.error('❌ blockUser:', e);
    throw new Error('Impossibile bloccare l\'utente. Riprova.');
  }
};

/**
 * Sblocca un utente
 */
export const unblockUser = async (myId: string, targetId: string): Promise<void> => {
  try {
    await deleteDoc(doc(db, BLOCKS_COLLECTION, `${myId}_${targetId}`));
    console.log('✅ User unblocked');
  } catch (e) {
    console.error('❌ unblockUser:', e);
    throw new Error('Impossibile sbloccare l\'utente.');
  }
};

/**
 * Controlla se l'utente è bloccato (in entrambe le direzioni)
 */
export const isBlocked = async (myId: string, otherId: string): Promise<boolean> => {
  try {
    const [snap1, snap2] = await Promise.all([
      getDoc(doc(db, BLOCKS_COLLECTION, `${myId}_${otherId}`)),
      getDoc(doc(db, BLOCKS_COLLECTION, `${otherId}_${myId}`)),
    ]);
    return snap1.exists() || snap2.exists();
  } catch (e) {
    console.error('❌ isBlocked:', e);
    return false;
  }
};

/**
 * Lista degli utenti bloccati da me
 */
export const getBlockedUsers = async (myId: string): Promise<string[]> => {
  try {
    const q = query(collection(db, BLOCKS_COLLECTION), where('blockerId', '==', myId));
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data().blockedId as string);
  } catch (e) {
    console.error('❌ getBlockedUsers:', e);
    return [];
  }
};

// ─── Segnala utente ────────────────────────────────────────────────────────────

export const reportUser = async (
  reporterId: string,
  reportedId: string,
  reason: string,
): Promise<void> => {
  try {
    await addDoc(collection(db, 'reports'), {
      reporterId,
      reportedId,
      reason,
      createdAt: serverTimestamp(),
      status: 'pending',
    });
    console.log('✅ User reported');
  } catch (e) {
    console.error('❌ reportUser:', e);
    throw new Error('Impossibile inviare la segnalazione.');
  }
};

// ─── Ricerca utenti con filtro bloccati ───────────────────────────────────────

/**
 * Ricerca utenti per nome/username, escludendo bloccati
 */
export const searchUsersFiltered = async (
  myId: string,
  query_str: string,
  limitCount = 20,
): Promise<{ id: string; displayName: string; username: string; avatarUrl?: string; bio?: string }[]> => {
  try {
    if (!query_str.trim()) return [];

    const blocked = await getBlockedUsers(myId);
    const q = collection(db, USERS_COLLECTION);
    const snap = await getDocs(q);

    const lower = query_str.toLowerCase();
    const results: any[] = [];

    snap.docs.forEach(d => {
      const data = d.data();
      if (d.id === myId) return;
      if (blocked.includes(d.id)) return;
      const name = (data.displayName ?? '').toLowerCase();
      const uname = (data.username ?? '').toLowerCase();
      const bio = (data.bio ?? '').toLowerCase();
      if (name.includes(lower) || uname.includes(lower) || bio.includes(lower)) {
        results.push({
          id: d.id,
          displayName: data.displayName ?? '',
          username: data.username ?? '',
          avatarUrl: data.avatarUrl,
          bio: data.bio,
          trustScore: data.trustScore ?? 50,
          interests: data.interests ?? [],
        });
      }
    });

    return results.slice(0, limitCount);
  } catch (e) {
    console.error('❌ searchUsersFiltered:', e);
    throw new Error('Ricerca non riuscita. Controlla la connessione.');
  }
};

// ─── Utenti vicini (per Scopri) ────────────────────────────────────────────────

/**
 * Restituisce utenti ordinati per distanza dall'ultima posizione nota
 * Filtrando i bloccati
 */
export const getNearbyUsers = async (
  myId: string,
  myLat: number,
  myLng: number,
  maxKm = 50,
): Promise<{ id: string; displayName: string; username: string; avatarUrl?: string;
             distanceKm: number; interests: any[]; trustScore: number; isAvailableTonight: boolean; status: string }[]> => {
  try {
    const blocked = await getBlockedUsers(myId);
    const snap = await getDocs(collection(db, USERS_COLLECTION));
    const results: any[] = [];

    snap.docs.forEach(d => {
      if (d.id === myId) return;
      if (blocked.includes(d.id)) return;
      const data = d.data();
      if (!data.location?.latitude || !data.isLocationShared) return;
      const dist = haversineKm(myLat, myLng, data.location.latitude, data.location.longitude);
      if (dist > maxKm) return;
      results.push({
        id: d.id,
        displayName: data.displayName ?? '',
        username: data.username ?? '',
        avatarUrl: data.avatarUrl,
        distanceKm: Math.round(dist * 10) / 10,
        interests: data.interests ?? [],
        trustScore: data.trustScore ?? 50,
        isAvailableTonight: data.isAvailableTonight ?? false,
        status: data.status ?? 'solo',
        location: data.location,
      });
    });

    return results.sort((a, b) => a.distanceKm - b.distanceKm);
  } catch (e) {
    console.error('❌ getNearbyUsers:', e);
    throw new Error('Impossibile caricare le persone vicine.');
  }
};

// ─── Utilità distanza ──────────────────────────────────────────────────────────

export const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export interface DiscoverUser {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
  bio?: string;
  distanceKm?: number;        // undefined = posizione non condivisa
  interests: any[];
  trustScore: number;
  isAvailableTonight: boolean;
  status: string;
  location?: { latitude: number; longitude: number };
  isLocationShared: boolean;
  lastActive?: any;
  age?: number;
  [key: string]: any;
}

// ─── getAllUsersForDiscover ────────────────────────────────────────────────────
//
// COMPORTAMENTO:
//   Con GPS:
//     • GRUPPO A: utenti con posizione condivisa entro maxKm → ordinati per distanza
//     • GRUPPO B: utenti senza posizione condivisa (o oltre maxKm) → ordinati per lastActive
//     • Risultato: A + B (mai lista vuota solo perché nessuno ha GPS attivo)
//   Senza GPS (myLat/myLng undefined):
//     • Include TUTTI gli utenti (nessun filtro raggio)
//     • Ordina per lastActive desc (più recenti prima)
//
// Il chiamante (MatchScreen) applica poi il filtro per score/affinità.

export const getAllUsersForDiscover = async (
  myId: string,
  myLat?: number,
  myLng?: number,
  maxKm = 20,
): Promise<DiscoverUser[]> => {
  try {
    const blocked = await getBlockedUsers(myId);
    const snap = await getDocs(collection(db, USERS_COLLECTION));
    const hasGps = myLat !== undefined && myLng !== undefined;

    // Gruppo A: con posizione nota + entro raggio (o comunque con coordinate)
    const nearby:   Array<DiscoverUser & { _dist: number }> = [];
    // Gruppo B: senza posizione condivisa, o fuori raggio
    const noCoords: Array<DiscoverUser & { _dist: number }> = [];

    snap.docs.forEach(d => {
      if (d.id === myId) return;
      if (blocked.includes(d.id)) return;
      const data = d.data();
      if (!data.displayName) return;

      let distanceKm: number | undefined;
      let dist = Infinity;

      // Calcola sempre la distanza se abbiamo GPS e l'utente ha coordinate
      if (hasGps && data.location?.latitude && data.location?.longitude) {
        dist = haversineKm(myLat!, myLng!, data.location.latitude, data.location.longitude);
        // Mostra la distanza solo se: l'utente ha scelto di condividerla E è dentro il raggio
        if (data.isLocationShared && dist <= maxKm) {
          distanceKm = Math.round(dist * 10) / 10;
        }
      }

      const user: DiscoverUser & { _dist: number } = {
        id: d.id,
        displayName: data.displayName ?? '',
        username: data.username ?? '',
        avatarUrl: data.avatarUrl,
        bio: data.bio,
        distanceKm,          // undefined se non ha condiviso posizione
        interests: data.interests ?? [],
        trustScore: data.trustScore ?? 50,
        isAvailableTonight: data.isAvailableTonight ?? false,
        status: data.status ?? 'solo',
        location: data.location,
        isLocationShared: !!data.isLocationShared,
        lastActive: data.lastActive,
        age: data.age,
        _dist: dist,         // distanza reale (anche senza isLocationShared)
      };

      if (hasGps) {
        if (dist <= maxKm) {
          // Entro il raggio → Gruppo A (anche se non ha condiviso posizione)
          nearby.push(user);
        } else {
          // Fuori raggio → Gruppo B, distanceKm nascosta
          noCoords.push({ ...user, distanceKm: undefined });
        }
      } else {
        // Senza GPS: tutti nel gruppo B (ordinati per lastActive)
        noCoords.push(user);
      }
    });

    // Ordina Gruppo A per distanza crescente
    nearby.sort((a, b) => a._dist - b._dist);

    // Ordina Gruppo B per lastActive desc
    noCoords.sort((a, b) => {
      const ta = a.lastActive?.seconds ?? 0;
      const tb = b.lastActive?.seconds ?? 0;
      return tb - ta;
    });

    // Se abbiamo GPS e un raggio definito (> 0): mostra SOLO chi è entro il raggio (Gruppo A).
    // Il Gruppo B (fuori raggio / senza coords) viene aggiunto solo se non c'è GPS,
    // così raggio = 0 significa "nessuno", raggio = 20 significa "solo entro 20km".
    if (hasGps && maxKm > 0) {
      return nearby.map(({ _dist, ...rest }) => rest);
    }

    // Senza GPS: tutti gli utenti (ordinati per lastActive)
    return [...nearby, ...noCoords].map(({ _dist, ...rest }) => rest);
  } catch (e) {
    console.error('❌ getAllUsersForDiscover:', e);
    throw new Error('Impossibile caricare le persone vicine.');
  }
};