// src/services/groupService.ts
// Gestione completa gruppi su Firebase con affinità collettiva e ricerca per distanza

import {
  collection,
  doc,
  addDoc,
  getDoc,
  getDocs,
  updateDoc,
  deleteDoc,
  arrayUnion,
  arrayRemove,
  query,
  where,
  limit,
  serverTimestamp,
} from 'firebase/firestore';
import { db, storage } from '../firebase/config';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import type { User } from '@types';
import { removeParticipantFromGroupChat } from '../firebase/chatService';

// ─────────────────────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────────────────────

export interface GroupInterest {
  id: string;
  name: string;
  emoji: string;
  category: string;
  memberCount?: number;
}

export interface GroupMember {
  userId: string;
  displayName: string;
  avatarUrl: string;
  joinedAt: Date;
  role: 'admin' | 'moderator' | 'member';
}

export interface FirebaseGroup {
  id: string;
  name: string;
  description: string;
  emoji: string;
  avatarUrl?: string;

  location: {
    latitude: number;
    longitude: number;
    city: string;
    address?: string;
  };

  collectiveInterests: GroupInterest[];
  avgAge: number;
  ageRange: { min: number; max: number };

  memberIds: string[];
  members: GroupMember[];
  maxMembers: number;
  adminId: string;
  bannedIds: string[];        // utenti bannati — non possono rientrare

  isPrivate: boolean;
  requiresApproval: boolean;
  isActive: boolean;
  type: 'permanent' | 'temporary';

  upcomingOutings: string[];
  pastOutings: string[];

  createdAt: any;
  lastActivityAt: any;
  radiusKm: number;
}

export interface GroupSuggestion extends FirebaseGroup {
  affinityScore: number;
  distanceKm: number;
  affinityBreakdown: {
    interests: number;
    distance: number;
    age: number;
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// INTERESTS MAP
// ─────────────────────────────────────────────────────────────────────────────

const INTERESTS_MAP: Record<string, { name: string; emoji: string }> = {
  food:       { name: 'Food & Drink', emoji: '🍕' },
  cinema:     { name: 'Cinema',       emoji: '🎬' },
  arte:       { name: 'Arte',         emoji: '🎨' },
  sport:      { name: 'Sport',        emoji: '🏃' },
  gaming:     { name: 'Gaming',       emoji: '🎮' },
  lettura:    { name: 'Lettura',      emoji: '📚' },
  musica:     { name: 'Musica',       emoji: '🎵' },
  viaggi:     { name: 'Viaggi',       emoji: '✈️' },
  natura:     { name: 'Natura',       emoji: '🌿' },
  teatro:     { name: 'Teatro',       emoji: '🎭' },
  fotografia: { name: 'Fotografia',   emoji: '📸' },
  cucina:     { name: 'Cucina',       emoji: '👨‍🍳' },
  tech:       { name: 'Tech',         emoji: '💻' },
  fitness:    { name: 'Fitness',      emoji: '💪' },
  yoga:       { name: 'Yoga',         emoji: '🧘' },
  dancing:    { name: 'Ballo',        emoji: '💃' },
};

// ─────────────────────────────────────────────────────────────────────────────
// UTILITY: DISTANZA (Haversine)
// ─────────────────────────────────────────────────────────────────────────────

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITY: CALCOLA INTERESSI COLLETTIVI
// ─────────────────────────────────────────────────────────────────────────────

export function buildCollectiveInterests(members: Partial<User>[]): GroupInterest[] {
  const interestMap = new Map<string, GroupInterest & { memberCount: number }>();

  for (const member of members) {
    const interests = Array.isArray(member.interests) ? member.interests : [];
    for (const interest of interests) {
      const id = typeof interest === 'object' ? (interest as any).id : interest;
      if (!id || typeof id !== 'string') continue;
      const mapped = INTERESTS_MAP[id];
      const name  = mapped?.name  ?? (typeof interest === 'object' ? (interest as any).name  : id);
      const emoji = mapped?.emoji ?? (typeof interest === 'object' ? (interest as any).emoji ?? '' : '');
      if (interestMap.has(id)) {
        interestMap.get(id)!.memberCount += 1;
      } else {
        interestMap.set(id, { id, name, emoji, category: 'general', memberCount: 1 });
      }
    }
  }

  return Array.from(interestMap.values()).sort((a, b) => b.memberCount - a.memberCount);
}

// ─────────────────────────────────────────────────────────────────────────────
// UTILITY: CALCOLA AFFINITÀ UTENTE ↔ GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

export function calculateGroupAffinity(
  user: User,
  group: FirebaseGroup,
  userLat: number,
  userLon: number
): { score: number; breakdown: { interests: number; distance: number; age: number } } {

  const userInterestIds = new Set(
    (Array.isArray(user.interests) ? user.interests : []).map((i: any) =>
      typeof i === 'object' ? i.id : i
    )
  );
  const groupInterestIds = new Set(
    (Array.isArray(group.collectiveInterests) ? group.collectiveInterests : []).map(i => i.id)
  );

  const intersection  = [...userInterestIds].filter(id => groupInterestIds.has(id)).length;
  const union         = new Set([...userInterestIds, ...groupInterestIds]).size;
  const interestsScore = union > 0 ? Math.round((intersection / union) * 100) : 0;

  const distKm      = haversineKm(userLat, userLon, group.location.latitude, group.location.longitude);
  const maxDist     = group.radiusKm || 50;
  const distanceScore = distKm <= maxDist ? Math.round((1 - distKm / maxDist) * 100) : 0;

  const userAge = (user as any).age || 25;
  let ageScore  = 0;
  if (group.ageRange && userAge >= group.ageRange.min && userAge <= group.ageRange.max) {
    ageScore = 100;
  } else if (group.ageRange) {
    const diff = Math.min(Math.abs(userAge - group.ageRange.min), Math.abs(userAge - group.ageRange.max));
    ageScore   = Math.max(0, Math.round((1 - diff / 15) * 100));
  } else {
    ageScore = 70;
  }

  const overall = Math.round(interestsScore * 0.5 + distanceScore * 0.3 + ageScore * 0.2);

  return {
    score: Math.min(100, Math.max(0, overall)),
    breakdown: { interests: interestsScore, distance: distanceScore, age: ageScore },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// HELPER INTERNO: ricalcola interessi collettivi dato un array di GroupMember
// ─────────────────────────────────────────────────────────────────────────────

async function recalculateCollectiveInterests(members: GroupMember[]): Promise<GroupInterest[]> {
  const profiles: Partial<User>[] = [];
  for (const m of members) {
    try {
      const uSnap = await getDoc(doc(db, 'users', m.userId));
      if (uSnap.exists()) profiles.push(uSnap.data() as Partial<User>);
    } catch { /* ignora */ }
  }
  return buildCollectiveInterests(profiles);
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: CREA GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

// Carica foto del gruppo su Firebase Storage e restituisce l'URL pubblico
async function uploadGroupAvatar(groupId: string, imageUri: string): Promise<string> {
  const response = await fetch(imageUri);
  const blob     = await response.blob();
  const storageRef = ref(storage, `groups/${groupId}_${Date.now()}.jpg`);
  await uploadBytes(storageRef, blob, { contentType: 'image/jpeg' });
  return getDownloadURL(storageRef);
}

export async function createGroup(
  creator: User,
  data: {
    name: string;
    description: string;
    emoji: string;
    interests: string[];
    maxMembers: number;
    isPrivate: boolean;
    requiresApproval: boolean;
    radiusKm: number;
    location: { latitude: number; longitude: number; city: string };
    imageUri?: string;
    groupMode?: string;
    localPeople?: string[];
    initialMemberIds?: string[];
  }
): Promise<string> {
  const collectiveInterests = buildCollectiveInterests([creator]);

  const groupData: any = {
    name: data.name.trim(),
    description: data.description.trim(),
    emoji: data.emoji,
    avatarUrl: null, // verrà aggiornato dopo l'upload se presente
    groupMode: data.groupMode ?? 'solo',
    location: data.location,
    collectiveInterests,
    avgAge: (creator as any).age || 25,
    ageRange: {
      min: Math.max(18, ((creator as any).age || 25) - 8),
      max: ((creator as any).age || 25) + 8,
    },
    memberIds: [creator.id, ...(data.initialMemberIds ?? [])],
    members: [
      {
        userId: creator.id,
        displayName: creator.displayName,
        avatarUrl: creator.avatarUrl || '',
        joinedAt: new Date(),
        role: 'admin',
      },
      ...(data.initialMemberIds ?? []).map(id => ({
        userId: id,
        displayName: '',
        avatarUrl: '',
        joinedAt: new Date(),
        role: 'member',
      })),
    ],
    localPeople: data.localPeople ?? [],
    maxMembers: data.maxMembers,
    adminId: creator.id,
    bannedIds: [],
    isPrivate: data.isPrivate,
    requiresApproval: data.requiresApproval,
    isActive: true,
    type: 'permanent',
    upcomingOutings: [],
    pastOutings: [],
    radiusKm: data.radiusKm,
    createdAt: serverTimestamp(),
    lastActivityAt: serverTimestamp(),
  };

  const docRef = await addDoc(collection(db, 'groups'), groupData);

  // Carica foto su Storage se presente (URI locale → URL pubblico)
  if (data.imageUri) {
    try {
      const avatarUrl = await uploadGroupAvatar(docRef.id, data.imageUri);
      await updateDoc(doc(db, 'groups', docRef.id), { avatarUrl });
    } catch (e) {
      console.warn('[groupService] uploadGroupAvatar failed:', e);
    }
  }

  await updateDoc(doc(db, 'users', creator.id), {
    groups: arrayUnion(docRef.id),
  });

  return docRef.id;
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: JOIN GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

export async function joinGroup(user: User, groupId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group = groupSnap.data() as FirebaseGroup;

  if (group.memberIds.includes(user.id)) return;
  if (group.memberIds.length >= group.maxMembers) throw new Error('Gruppo pieno');
  if ((group.bannedIds || []).includes(user.id)) throw new Error('Non puoi unirti a questo gruppo');

  const newMember: GroupMember = {
    userId: user.id,
    displayName: user.displayName,
    avatarUrl: user.avatarUrl || '',
    joinedAt: new Date(),
    role: 'member',
  };

  // Aggiungi all'array e ricalcola interessi
  const updatedMembers       = [...group.members, newMember];
  const newCollectiveInterests = await recalculateCollectiveInterests(updatedMembers);

  const ages      = updatedMembers.map(async m => {
    try {
      const u = await getDoc(doc(db, 'users', m.userId));
      return (u.data() as any)?.age || 0;
    } catch { return 0; }
  });
  const resolvedAges = (await Promise.all(ages)).filter(a => a > 0);
  const newAvgAge    = resolvedAges.length > 0
    ? Math.round(resolvedAges.reduce((s, a) => s + a, 0) / resolvedAges.length)
    : group.avgAge;

  // Usa members riscritto, NON arrayUnion (non funziona con oggetti complessi)
  await updateDoc(groupRef, {
    memberIds: arrayUnion(user.id),
    members: updatedMembers,
    collectiveInterests: newCollectiveInterests,
    avgAge: newAvgAge,
    lastActivityAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'users', user.id), {
    groups: arrayUnion(groupId),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: LASCIA GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

export async function leaveGroup(userId: string, groupId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) return;

  const group          = groupSnap.data() as FirebaseGroup;
  const updatedMembers = group.members.filter(m => m.userId !== userId);
  const newCollective  = await recalculateCollectiveInterests(updatedMembers);

  await updateDoc(groupRef, {
    memberIds: arrayRemove(userId),
    members: updatedMembers,
    collectiveInterests: newCollective,
    lastActivityAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'users', userId), {
    groups: arrayRemove(groupId),
  });

  // Rimuovi anche dalla chat di gruppo
  await removeParticipantFromGroupChat(groupId, userId).catch(() => {});
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: RIMUOVI MEMBRO (kick — può rientrare in futuro)
// ─────────────────────────────────────────────────────────────────────────────

export async function kickMember(groupId: string, targetUserId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group          = groupSnap.data() as FirebaseGroup;
  const updatedMembers = group.members.filter(m => m.userId !== targetUserId);
  const newCollective  = await recalculateCollectiveInterests(updatedMembers);

  await updateDoc(groupRef, {
    memberIds: arrayRemove(targetUserId),
    members: updatedMembers,          // array riscritto senza il membro
    collectiveInterests: newCollective,
    lastActivityAt: serverTimestamp(),
  });

  // Rimuovi il gruppo dal profilo dell'utente rimosso
  await updateDoc(doc(db, 'users', targetUserId), {
    groups: arrayRemove(groupId),
  });

  // Rimuovi dalla chat di gruppo → l'utente sparirà automaticamente dalla sua ChatList
  await removeParticipantFromGroupChat(groupId, targetUserId).catch(() => {});
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: ESPELLI E BANNA (aggiunge a bannedIds — non potrà più rientrare)
// ─────────────────────────────────────────────────────────────────────────────

export async function banMember(groupId: string, targetUserId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group          = groupSnap.data() as FirebaseGroup;
  const updatedMembers = group.members.filter(m => m.userId !== targetUserId);
  const newCollective  = await recalculateCollectiveInterests(updatedMembers);

  await updateDoc(groupRef, {
    memberIds: arrayRemove(targetUserId),
    members: updatedMembers,
    bannedIds: arrayUnion(targetUserId),   // blacklist — arrayUnion funziona su stringhe
    collectiveInterests: newCollective,
    lastActivityAt: serverTimestamp(),
  });

  await updateDoc(doc(db, 'users', targetUserId), {
    groups: arrayRemove(groupId),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: PROMUOVI A MODERATORE
// ─────────────────────────────────────────────────────────────────────────────

export async function promoteMember(groupId: string, targetUserId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group = groupSnap.data() as FirebaseGroup;

  if (!group.memberIds.includes(targetUserId)) {
    throw new Error('L\'utente non è membro del gruppo');
  }

  // Modifica il ruolo nell'array — lettura + map + riscrittura completa
  const updatedMembers = group.members.map(m =>
    m.userId === targetUserId ? { ...m, role: 'moderator' as const } : m
  );

  await updateDoc(groupRef, {
    members: updatedMembers,
    lastActivityAt: serverTimestamp(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: RETROCEDI A MEMBRO NORMALE
// ─────────────────────────────────────────────────────────────────────────────

export async function demoteMember(groupId: string, targetUserId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group = groupSnap.data() as FirebaseGroup;

  const updatedMembers = group.members.map(m =>
    m.userId === targetUserId ? { ...m, role: 'member' as const } : m
  );

  await updateDoc(groupRef, {
    members: updatedMembers,
    lastActivityAt: serverTimestamp(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: RENDI PROPRIETARIO (trasferisce l'ownership del gruppo)
// L'admin attuale diventa membro normale, il target diventa il nuovo admin
// ─────────────────────────────────────────────────────────────────────────────

export async function transferOwnership(
  groupId: string,
  currentAdminId: string,
  newOwnerId: string
): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group = groupSnap.data() as FirebaseGroup;

  if (group.adminId !== currentAdminId) {
    throw new Error('Solo l\'admin può trasferire la proprietà');
  }
  if (!group.memberIds.includes(newOwnerId)) {
    throw new Error('Il nuovo proprietario deve essere membro del gruppo');
  }
  if (newOwnerId === currentAdminId) {
    throw new Error('Sei già il proprietario del gruppo');
  }

  // Aggiorna i ruoli: vecchio admin → member, nuovo owner → admin
  const updatedMembers = group.members.map(m => {
    if (m.userId === currentAdminId) return { ...m, role: 'member' as const };
    if (m.userId === newOwnerId)     return { ...m, role: 'admin'  as const };
    return m;
  });

  await updateDoc(groupRef, {
    adminId: newOwnerId,        // nuovo proprietario
    members: updatedMembers,
    lastActivityAt: serverTimestamp(),
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// ADMIN: ELIMINA GRUPPO
// Rimuove il gruppo dai profili di tutti i membri prima di eliminarlo
// ─────────────────────────────────────────────────────────────────────────────

export async function deleteGroup(groupId: string): Promise<void> {
  const groupRef  = doc(db, 'groups', groupId);
  const groupSnap = await getDoc(groupRef);
  if (!groupSnap.exists()) throw new Error('Gruppo non trovato');

  const group = groupSnap.data() as FirebaseGroup;

  // 1. Rimuovi il gruppo dal profilo di TUTTI i membri in parallelo
  await Promise.all(
    (group.memberIds || []).map(userId =>
      updateDoc(doc(db, 'users', userId), {
        groups: arrayRemove(groupId),
      }).catch(() => {})
    )
  );

  // 2. Elimina la chat di gruppo (svuota participants → tutti escono)
  const chatId  = `group_${groupId}`;
  const chatRef = doc(db, 'chats', chatId);
  const chatSnap = await getDoc(chatRef).catch(() => null);
  if (chatSnap?.exists()) {
    await deleteDoc(chatRef).catch(() => {});
  }

  // 3. Elimina il documento del gruppo
  await deleteDoc(groupRef);
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: CARICA GRUPPI DELL'UTENTE
// ─────────────────────────────────────────────────────────────────────────────

export async function loadMyGroups(userId: string): Promise<FirebaseGroup[]> {
  const q = query(
    collection(db, 'groups'),
    where('memberIds', 'array-contains', userId)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() } as FirebaseGroup))
    .filter(g => g.isActive !== false)
    .sort((a, b) => {
      const ta = a.lastActivityAt?.toMillis?.() ?? a.lastActivityAt?.seconds ?? 0;
      const tb = b.lastActivityAt?.toMillis?.() ?? b.lastActivityAt?.seconds ?? 0;
      return tb - ta;
    });
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: SUGGERIMENTI GRUPPI PER DISTANZA + AFFINITÀ
// ─────────────────────────────────────────────────────────────────────────────

export async function loadSuggestedGroups(
  user: User,
  userLat: number,
  userLon: number,
  radiusKm: number = 30,
  maxResults: number = 20
): Promise<GroupSuggestion[]> {

  const q = query(
    collection(db, 'groups'),
    where('isPrivate', '==', false),
    limit(100)
  );

  const snap     = await getDocs(q);
  const allGroups = snap.docs
    .map(d => ({ id: d.id, ...d.data() } as FirebaseGroup & { groupMode?: string }))
    .filter(g =>
      !g.memberIds.includes(user.id) &&
      !(g.bannedIds || []).includes(user.id) &&
      (g as any).groupMode !== 'locale'   // escludi gruppi locali (per persone senza app)
    );

  const suggestions: GroupSuggestion[] = [];

  for (const group of allGroups) {
    if (!group.location) continue;

    const distKm = haversineKm(userLat, userLon, group.location.latitude, group.location.longitude);
    if (distKm > radiusKm) continue;

    const affinity = calculateGroupAffinity(user, group, userLat, userLon);

    suggestions.push({
      ...group,
      affinityScore: affinity.score,
      distanceKm: Math.round(distKm * 10) / 10,
      affinityBreakdown: affinity.breakdown,
    });
  }

  return suggestions
    .sort((a, b) => b.affinityScore - a.affinityScore)
    .slice(0, maxResults);
}

// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: CARICA SINGOLO GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

export async function loadGroup(groupId: string): Promise<FirebaseGroup | null> {
  const snap = await getDoc(doc(db, 'groups', groupId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() } as FirebaseGroup;
}
// ─────────────────────────────────────────────────────────────────────────────
// FIREBASE: RICERCA GRUPPI (usata da GlobalSearchScreen tab Gruppi)
// Esclude gruppi in modalità "locale" (per persone senza app) e gruppi privati.
// ─────────────────────────────────────────────────────────────────────────────

export async function searchGroups(
  userId: string,
  searchQuery: string,
  maxResults: number = 50
): Promise<FirebaseGroup[]> {
  // Carica tutti i gruppi pubblici non-locale
  const q = query(
    collection(db, 'groups'),
    where('isActive', '==', true),
    limit(200)
  );

  const snap = await getDocs(q);
  let groups = snap.docs
    .map(d => ({ id: d.id, ...d.data() } as FirebaseGroup & { groupMode?: string }))
    .filter(g =>
      // Escludi SOLO i gruppi locali (creati per persone senza app)
      (g as any).groupMode !== 'locale' &&
      // Escludi se bannato
      !(g.bannedIds ?? []).includes(userId)
    );

  // Filtra per query se presente
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    groups = groups.filter(g =>
      g.name?.toLowerCase().includes(q) ||
      g.description?.toLowerCase().includes(q) ||
      g.location?.city?.toLowerCase().includes(q)
    );
  }

  return groups
    .sort((a, b) => (b.memberIds?.length ?? 0) - (a.memberIds?.length ?? 0))
    .slice(0, maxResults);
}
// ─────────────────────────────────────────────────────────────────────────────
// MODIFICA GRUPPO
// ─────────────────────────────────────────────────────────────────────────────

export async function updateGroup(
  groupId: string,
  data: {
    name?: string;
    description?: string;
    maxMembers?: number;
    isPrivate?: boolean;
    requiresApproval?: boolean;
    radiusKm?: number;
    imageUri?: string;
  }
): Promise<void> {
  const groupRef = doc(db, 'groups', groupId);

  const updates: Record<string, any> = {
    lastActivityAt: serverTimestamp(),
  };

  if (data.name        !== undefined) updates.name        = data.name.trim();
  if (data.description !== undefined) updates.description = data.description.trim();
  if (data.maxMembers  !== undefined) updates.maxMembers  = data.maxMembers;
  if (data.isPrivate   !== undefined) updates.isPrivate   = data.isPrivate;
  if (data.requiresApproval !== undefined) updates.requiresApproval = data.requiresApproval;
  if (data.radiusKm    !== undefined) updates.radiusKm    = data.radiusKm;

  if (data.imageUri) {
    try {
      const avatarUrl = await uploadGroupAvatar(groupId, data.imageUri);
      updates.avatarUrl = avatarUrl;
    } catch (e) {
      console.warn('[groupService] uploadGroupAvatar in updateGroup failed:', e);
    }
  }

  await updateDoc(groupRef, updates);
}
