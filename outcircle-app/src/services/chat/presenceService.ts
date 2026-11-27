// presenceService.ts — Firestore (non RTDB)
// RTDB ha regole di sicurezza separate da Firestore — usando Firestore
// basta la singola regola "allow read, write: if request.auth != null" già attiva.

import { doc, setDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { AppState, AppStateStatus } from 'react-native';
import { db } from '@services/firebase/config';

export interface PresenceData {
  online: boolean;
  lastSeen: number | null;
}

let appStateListener: any = null;
let currentUid: string | null = null;
// sessionVersion evita race condition: se initPresence viene richiamato
// (es. cambio account) un setOffline asincrono in volo viene ignorato.
let sessionVersion = 0;

const writePresence = async (uid: string, online: boolean, version: number): Promise<void> => {
  if (version !== sessionVersion) return;
  try {
    await setDoc(
      doc(db, 'presence', uid),
      {
        online,
        lastSeen: online ? null : serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (e) {
    console.error('[presence] write error:', e);
  }
};

/** Chiama al login / avvio app */
export const initPresence = async (uid: string): Promise<void> => {
  sessionVersion++;
  const myVersion = sessionVersion;
  currentUid = uid;

  if (appStateListener) { appStateListener.remove(); appStateListener = null; }

  await writePresence(uid, true, myVersion);

  appStateListener = AppState.addEventListener('change', async (state: AppStateStatus) => {
    if (!currentUid || sessionVersion !== myVersion) return;
    await writePresence(currentUid, state === 'active', myVersion);
  });
};

/** Chiama solo al logout esplicito */
export const setOffline = async (uid: string): Promise<void> => {
  sessionVersion++;
  const myVersion = sessionVersion;
  currentUid = null;
  if (appStateListener) { appStateListener.remove(); appStateListener = null; }
  await writePresence(uid, false, myVersion);
};

/** Ascolta lo stato di un altro utente in real-time */
export const subscribeToPresence = (
  uid: string,
  onChange: (data: PresenceData) => void,
): (() => void) => {
  return onSnapshot(
    doc(db, 'presence', uid),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        const raw = d.lastSeen;
        let lastSeen: number | null = null;
        if (raw?.toDate) lastSeen = raw.toDate().getTime();
        else if (typeof raw === 'number') lastSeen = raw;
        onChange({ online: d.online ?? false, lastSeen });
      } else {
        onChange({ online: false, lastSeen: null });
      }
    },
    () => onChange({ online: false, lastSeen: null }),
  );
};

export const formatLastSeen = (lastSeen: number | null): string => {
  if (!lastSeen) return 'offline';
  const diff = Date.now() - lastSeen;
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  const d = Math.floor(diff / 86400000);
  if (diff < 60000) return 'visto adesso';
  if (m < 60)       return `visto ${m}m fa`;
  if (h < 24)       return `visto ${h}h fa`;
  if (d === 1)      return 'visto ieri';
  return `visto ${d}gg fa`;
};