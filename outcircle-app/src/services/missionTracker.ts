/**
 * missionTracker.ts
 *
 * Traccia il progresso missioni in modo automatico.
 * Quando un target viene raggiunto:
 *   1. Segna la missione completata (arrayUnion)
 *   2. Assegna XP (increment)
 *   3. Ricalcola e aggiorna il livello utente
 *   4. Invia notifica in-app per ogni missione completata
 *   5. Invia notifica "level up" se il livello è aumentato
 */

import {
  doc, updateDoc, increment, getDoc, arrayUnion,
  getDocs, collection, where, query,
} from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { calcLevel } from '@services/firebase/missionService';
import { NotificationFactory } from '@services/firebase/notificationService';

// ── Cache missioni (5 min) ────────────────────────────────────────────────────
let missionCache: { id: string; field: string; target: number; xp: number; title: string }[] | null = null;

async function getMissionTargets() {
  if (missionCache) return missionCache;
  try {
    const snap = await getDocs(
      query(collection(db, 'missions'), where('active', '==', true))
    );
    missionCache = snap.docs.map(d => ({
      id:     d.id,
      field:  d.data().firebaseField as string,
      target: d.data().target as number,
      xp:     d.data().xpReward as number,
      title:  d.data().title as string,
    }));
    setTimeout(() => { missionCache = null; }, 5 * 60 * 1000);
  } catch (err) {
    console.warn('[MissionTracker] impossibile caricare missioni', err);
    missionCache = [];
  }
  return missionCache!;
}

// ── Track ─────────────────────────────────────────────────────────────────────
async function track(userId: string, field: string, amount = 1) {
  const userRef = doc(db, 'users', userId);
  try {
    // 1. Incrementa il contatore in modo atomico
    await updateDoc(userRef, { [field]: increment(amount) });

    // 2. Leggi stato attuale + missioni in parallelo
    const [snap, missionTargets] = await Promise.all([
      getDoc(userRef),
      getMissionTargets(),
    ]);
    if (!snap.exists()) return;

    const data                            = snap.data();
    const newValue: number                = data[field] ?? 0;
    const completedMissions: string[]     = data.completedMissions ?? [];
    const currentXP: number              = data.xp ?? 0;
    const currentLevel: number           = data.level ?? 1;

    // 3. Trova missioni appena completate
    const justCompleted = missionTargets.filter(m =>
      m.field === field &&
      newValue >= m.target &&
      !completedMissions.includes(m.id)
    );
    if (justCompleted.length === 0) return;

    // 4. Calcola XP totali da aggiungere e nuovo livello
    const totalXPGained = justCompleted.reduce((sum, m) => sum + m.xp, 0);
    const newXP         = currentXP + totalXPGained;
    const newLevel      = calcLevel(newXP);
    const leveledUp     = newLevel > currentLevel;
    const newIds        = justCompleted.map(m => m.id);

    // 5. Scrivi tutto in un'unica operazione
    await updateDoc(userRef, {
      completedMissions: arrayUnion(...newIds),
      xp:    increment(totalXPGained),
      level: newLevel,
    });

    console.log('[MissionTracker] Completate:', newIds, `+${totalXPGained} XP, LV ${newLevel}`);

    // 6. Notifiche in-app (non bloccanti)
    for (const m of justCompleted) {
      NotificationFactory.missionCompleted(userId, m.title).catch(() => {});
    }

    // 7. Notifica level up
    if (leveledUp) {
      NotificationFactory.levelUp(userId, newLevel).catch(() => {});
    }

  } catch (err) {
    console.warn(`[MissionTracker] track(${field}) failed:`, err);
  }
}

export const MissionTracker = {
  // ── Messaggi ──────────────────────────────────────────────────────────────
  /** Testo inviato → firebaseField: messagesSent */
  messageSent:      (userId: string) => track(userId, 'messagesSent'),
  /** Vocale inviato → firebaseField: voiceMessagesSent */
  voiceMessageSent: (userId: string) => track(userId, 'voiceMessagesSent'),
  /** Foto inviata (chat o galleria) → firebaseField: photosUploaded */
  photoSent:        (userId: string) => track(userId, 'photosUploaded'),
  /** Video inviato → firebaseField: videosShared */
  videoSent:        (userId: string) => track(userId, 'videosShared'),
  /** Messaggio di gruppo inviato → firebaseField: groupMessagesSent */
  groupMessageSent: (userId: string) => track(userId, 'groupMessagesSent'),
  /** Reazione aggiunta a un messaggio → firebaseField: reactionsGiven */
  reactionGiven:    (userId: string) => track(userId, 'reactionsGiven'),

  // ── Social ────────────────────────────────────────────────────────────────
  eventJoined:   (userId: string) => track(userId, 'eventsJoined'),
  eventCreated:  (userId: string) => track(userId, 'eventsCreated'),
  groupJoined:   (userId: string) => track(userId, 'groupsJoined'),
  groupCreated:  (userId: string) => track(userId, 'groupsCreated'),
  friendAdded:   (userId: string) => track(userId, 'friendsCount'),
  friendRemoved: (userId: string) =>
    updateDoc(doc(db, 'users', userId), { friendsCount: increment(-1) })
      .catch(err => console.warn('[MissionTracker] friendRemoved failed:', err)),
};