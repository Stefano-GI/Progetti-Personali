// src/services/firebase/missionService.ts
// Servizio missioni su Firestore — ogni account ha i propri progressi e XP

import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  query,
  where,
} from 'firebase/firestore';
import { db } from './config';

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export interface MissionData {
  id: string;
  title: string;
  description: string;
  icon: string;           // emoji
  color: string;          // colore hex per l'iconCircle
  gradient: string[];     // array di 2 colori per LinearGradient
  difficulty: 'easy' | 'medium' | 'hard';
  type: string;           // es. 'social', 'event', 'profile', ecc.
  target: number;         // quante volte / quanto raggiungere
  targetLabel: string;    // etichetta unità (es. "gruppi", "messaggi")
  xpReward: number;
  badgeReward?: string;   // nome del badge, opzionale
  timeLimit?: number;     // ore, opzionale
  // Campi che arrivano dai progressi utente (non da Firestore missions):
  status: 'available' | 'in_progress' | 'completed';
  current: number;        // progresso attuale
  progress: number;       // percentuale 0–100
}

export interface BadgeData {
  id: string;
  name: string;
  description: string;
  icon: string;           // emoji
  earned: boolean;
  earnedAt?: Date;
}

export interface UserMissionProgress {
  missionId: string;
  status: 'available' | 'in_progress' | 'completed';
  current: number;
  progress: number;
  startedAt?: Date;
  completedAt?: Date;
}

// ─── Helper conversione Timestamp ────────────────────────────────────────────

const toDate = (val: any): Date =>
  val instanceof Timestamp
    ? val.toDate()
    : val?.seconds
      ? new Date(val.seconds * 1000)
      : new Date(val ?? Date.now());

// ─── Fetch missioni globali (template — uguali per tutti) ─────────────────────
// Collezione Firestore: "missions"
// Ogni documento = una missione con tutti i campi di MissionData (esclusi status/current/progress)

export const fetchGlobalMissions = async (): Promise<MissionData[]> => {
  try {
    const snap = await getDocs(collection(db, 'missions'));
    return snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        title: data.title ?? 'Missione senza titolo',
        description: data.description ?? '',
        icon: data.icon ?? '🎯',
        color: data.color ?? '#6C5CE7',
        gradient: data.gradient ?? [data.color ?? '#6C5CE7', data.color ?? '#6C5CE7'],
        difficulty: data.difficulty ?? 'easy',
        type: data.type ?? 'generic',
        target: data.target ?? 1,
        targetLabel: data.targetLabel ?? '',
        xpReward: data.xpReward ?? 100,
        badgeReward: data.badgeReward,
        timeLimit: data.timeLimit,
        // Defaults — verranno sovrascritti dal merge con i progressi utente
        status: 'available',
        current: 0,
        progress: 0,
      } as MissionData;
    });
  } catch (e) {
    console.error('[missionService] fetchGlobalMissions:', e);
    return [];
  }
};

// ─── Fetch progressi personali utente ────────────────────────────────────────
// Collezione Firestore: "userMissions/{userId}/progress"
// Ogni documento = un progresso su una singola missione (id doc = missionId)

export const fetchUserMissionProgress = async (
  userId: string
): Promise<Record<string, UserMissionProgress>> => {
  try {
    const snap = await getDocs(
      collection(db, 'userMissions', userId, 'progress')
    );
    const result: Record<string, UserMissionProgress> = {};
    snap.docs.forEach(d => {
      const data = d.data();
      result[d.id] = {
        missionId: d.id,
        status: data.status ?? 'available',
        current: data.current ?? 0,
        progress: data.progress ?? 0,
        startedAt: data.startedAt ? toDate(data.startedAt) : undefined,
        completedAt: data.completedAt ? toDate(data.completedAt) : undefined,
      };
    });
    return result;
  } catch (e) {
    console.error('[missionService] fetchUserMissionProgress:', e);
    return {};
  }
};

// ─── Fetch badge utente ───────────────────────────────────────────────────────
// Collezione Firestore: "userBadges/{userId}/badges"
// Ogni documento = un badge (guadagnato o meno)

export const fetchUserBadges = async (userId: string): Promise<BadgeData[]> => {
  try {
    const snap = await getDocs(
      collection(db, 'userBadges', userId, 'badges')
    );
    return snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name ?? 'Badge',
        description: data.description ?? '',
        icon: data.icon ?? '🏆',
        earned: data.earned ?? false,
        earnedAt: data.earnedAt ? toDate(data.earnedAt) : undefined,
      } as BadgeData;
    });
  } catch (e) {
    console.error('[missionService] fetchUserBadges:', e);
    return [];
  }
};

// ─── Fetch XP e livello utente ────────────────────────────────────────────────
// Documento Firestore: "users/{userId}" — campi: xp (number), level (number)

export const fetchUserXPAndLevel = async (
  userId: string
): Promise<{ xp: number; level: number }> => {
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return { xp: 0, level: 1 };
    const data = snap.data();
    return {
      xp: data.xp ?? 0,
      level: data.level ?? 1,
    };
  } catch (e) {
    console.error('[missionService] fetchUserXPAndLevel:', e);
    return { xp: 0, level: 1 };
  }
};

// ─── Avvia una missione ───────────────────────────────────────────────────────

export const startMission = async (
  userId: string,
  missionId: string
): Promise<void> => {
  try {
    const ref = doc(db, 'userMissions', userId, 'progress', missionId);
    await setDoc(
      ref,
      {
        missionId,
        status: 'in_progress',
        current: 0,
        progress: 0,
        startedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (e) {
    console.error('[missionService] startMission:', e);
  }
};

// ─── Aggiorna progressi missione ──────────────────────────────────────────────
// Chiamato da altri servizi quando avviene un'azione rilevante (es. nuovo evento, connessione, ecc.)

export const updateMissionProgress = async (
  userId: string,
  missionId: string,
  current: number,
  target: number
): Promise<void> => {
  try {
    const progress = Math.min(100, Math.round((current / target) * 100));
    const status: UserMissionProgress['status'] =
      current >= target ? 'completed' : 'in_progress';

    const ref = doc(db, 'userMissions', userId, 'progress', missionId);
    const updateData: any = { current, progress, status };
    if (status === 'completed') {
      updateData.completedAt = serverTimestamp();
    }
    await updateDoc(ref, updateData);
  } catch (e) {
    console.error('[missionService] updateMissionProgress:', e);
  }
};

// ─── Completa missione + assegna XP + badge ───────────────────────────────────

export const completeMission = async (
  userId: string,
  mission: Pick<MissionData, 'id' | 'xpReward' | 'badgeReward' | 'title'>
): Promise<void> => {
  try {
    // 1. Segna la missione come completata
    await setDoc(
      doc(db, 'userMissions', userId, 'progress', mission.id),
      { status: 'completed', progress: 100, completedAt: serverTimestamp() },
      { merge: true }
    );

    // 2. Aggiorna XP utente
    const userRef = doc(db, 'users', userId);
    const userSnap = await getDoc(userRef);
    const currentXP = userSnap.exists() ? (userSnap.data().xp ?? 0) : 0;
    const currentLevel = userSnap.exists() ? (userSnap.data().level ?? 1) : 1;
    const newXP = currentXP + mission.xpReward;
    const newLevel = calcLevel(newXP);
    await updateDoc(userRef, { xp: newXP, level: newLevel });

    // 3. Assegna badge (se previsto)
    if (mission.badgeReward) {
      await setDoc(
        doc(db, 'userBadges', userId, 'badges', mission.id),
        {
          name: mission.badgeReward,
          earned: true,
          earnedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  } catch (e) {
    console.error('[missionService] completeMission:', e);
  }
};

// ─── Calcola livello da XP ────────────────────────────────────────────────────
// Formula: ogni livello richiede 100 + (livello * 60) XP incrementali
// LV 2 = 220 XP | LV 5 = 1.300 XP | LV 10 = 4.950 XP | LV 20 = 15.800 XP

export const calcLevel = (totalXP: number): number => {
  let level = 1;
  let xpRequired = 0;
  while (true) {
    xpRequired += 100 + level * 60;
    if (totalXP < xpRequired) break;
    level++;
    if (level > 100) break;
  }
  return level;
};

// ─── Listener real-time: progressi missioni ───────────────────────────────────

export const subscribeToMissionProgress = (
  userId: string,
  onUpdate: (progress: Record<string, UserMissionProgress>) => void
): (() => void) => {
  const ref = collection(db, 'userMissions', userId, 'progress');
  return onSnapshot(ref, snap => {
    const result: Record<string, UserMissionProgress> = {};
    snap.docs.forEach(d => {
      const data = d.data();
      result[d.id] = {
        missionId: d.id,
        status: data.status ?? 'available',
        current: data.current ?? 0,
        progress: data.progress ?? 0,
        startedAt: data.startedAt ? toDate(data.startedAt) : undefined,
        completedAt: data.completedAt ? toDate(data.completedAt) : undefined,
      };
    });
    onUpdate(result);
  });
};

// ─── Listener real-time: badge utente ────────────────────────────────────────

export const subscribeToBadges = (
  userId: string,
  onUpdate: (badges: BadgeData[]) => void
): (() => void) => {
  const ref = collection(db, 'userBadges', userId, 'badges');
  return onSnapshot(ref, snap => {
    const badges = snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        name: data.name ?? 'Badge',
        description: data.description ?? '',
        icon: data.icon ?? '🏆',
        earned: data.earned ?? false,
        earnedAt: data.earnedAt ? toDate(data.earnedAt) : undefined,
      } as BadgeData;
    });
    onUpdate(badges);
  });
};

// ─── Listener real-time: XP e livello utente ─────────────────────────────────

export const subscribeToUserXP = (
  userId: string,
  onUpdate: (xp: number, level: number) => void
): (() => void) => {
  const ref = doc(db, 'users', userId);
  return onSnapshot(ref, snap => {
    if (!snap.exists()) {
      onUpdate(0, 1);
      return;
    }
    const data = snap.data();
    onUpdate(data.xp ?? 0, data.level ?? 1);
  });
};

export default {
  fetchGlobalMissions,
  fetchUserMissionProgress,
  fetchUserBadges,
  fetchUserXPAndLevel,
  startMission,
  updateMissionProgress,
  completeMission,
  subscribeToMissionProgress,
  subscribeToBadges,
  subscribeToUserXP,
  calcLevel,
};