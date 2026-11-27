// chatService.ts — v7 (performance + bug fixes)
// ✅ FIX CRITICO: chat visibile al destinatario appena creata (campo visibleTo)
// ✅ Typing indicator in tempo reale via Firestore subcollection
// ✅ Mark-as-read preciso per messaggio con batch atomico
// ✅ markMessagesDelivered con deliveredTo per stato accurato
// ✅ Performance: subscribeToMessages usa limit(100) e ordine corretto

import {
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
  query, where, orderBy, limit, onSnapshot, serverTimestamp, writeBatch,
  arrayUnion, arrayRemove,
} from 'firebase/firestore';
import { db } from './config';
import { sendPushNotification } from './notificationService';
import { encryptMessage, decryptMessage, initChatE2E } from '@services/chat/e2eService';
import { MissionTracker } from '@services/missionTracker';
import {
  getCachedMessages, saveMessages, deleteCachedMessages,
  markMessageDeletedForMe, markMessageDeletedForAll,
  updateMessageReactions, updateMessageStatus, deleteSingleCachedMessage,
  saveClearedAt, getClearedAt, pruneMessagesBefore,
  getCachedRooms,    saveRooms,    deleteCachedRoom, setCachedRoomArchived,
  getCacheUserId,
} from '@services/chat/chatCacheService';

// Evita initChatE2E ridondante: eseguito solo la prima volta per chat (per sessione)
const e2eInitializedChats = new Set<string>();

// Se l'account cambia (rileva userId diverso dalla cache), svuota il set E2E
const clearE2ECacheIfNeeded = (userId: string) => {
  const cacheUid = getCacheUserId();
  if (cacheUid && cacheUid !== userId) {
    e2eInitializedChats.clear();
  }
};

// ─── Tipi ──────────────────────────────────────────────────────────────────────

export type MessageType = 'text' | 'image' | 'video' | 'audio' | 'file' | 'location' | 'system';
export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read';
export type ChatRequestStatus = 'pending' | 'accepted' | 'rejected';

export interface ChatMessage {
  id: string;
  chatId: string;
  senderId: string;
  senderName?: string;
  type: MessageType;
  content: string;
  duration?: number;
  caption?: string;
  replyToId?: string;
  reactions?: Record<string, string[]>;
  status: MessageStatus;
  readBy: string[];
  deliveredTo?: string[];
  deletedFor?: string[];
  deletedForAll?: boolean;
  createdAt: Date;
  updatedAt?: Date;
  edited?: boolean;
}

export interface ChatRoom {
  id: string;
  type: '1-1' | 'group';
  participants: string[];
  participantNames?: Record<string, string>;
  participantPhotos?: Record<string, string>;
  groupId?: string;
  groupName?: string;
  groupAvatar?: string;
  lastMessage?: string;
  lastMessageEncrypted?: string;
  lastMessageType?: MessageType;
  lastMessageAt?: Date;
  lastSenderId?: string;
  unreadCount: Record<string, number>;
  requestStatus?: Record<string, ChatRequestStatus>;
  visibleTo?: string[];
  clearedAt?: Record<string, Date>;
  // IDs messaggi eliminati per tutti → propagati a tutti i dispositivi via subscribeToChats
  deletedForAllIds?: string[];
  isActive: boolean;
  createdAt: Date;
}

export interface TypingState {
  userId: string;
  userName: string;
  isTyping: boolean;
  updatedAt: Date;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const toDate = (v: any): Date => {
  if (!v) return new Date();
  if (v instanceof Date) return v;
  if (v?.toDate) return v.toDate();
  if (v?.seconds) return new Date(v.seconds * 1000);
  return new Date(v);
};

const convertMessage = (snap: any): ChatMessage => {
  const d = snap.data();
  return {
    id: snap.id,
    chatId: d.chatId,
    senderId: d.senderId,
    senderName: d.senderName,
    type: d.type ?? 'text',
    content: d.content ?? '',
    duration: d.duration,
    caption: d.caption,
    replyToId: d.replyToId,
    reactions: d.reactions ?? {},
    status: d.status ?? 'sent',
    readBy: d.readBy ?? [],
    deliveredTo: d.deliveredTo ?? [],
    deletedFor: d.deletedFor ?? [],
    deletedForAll: d.deletedForAll ?? false,
    createdAt: toDate(d.createdAt),
    updatedAt: d.updatedAt ? toDate(d.updatedAt) : undefined,
    edited: d.edited ?? false,
  };
};

const convertRoom = (snap: any): ChatRoom => {
  const d = snap.data();
  return {
    id: snap.id,
    type: d.type ?? '1-1',
    participants: d.participants ?? [],
    participantNames: d.participantNames ?? {},
    participantPhotos: d.participantPhotos ?? {},
    groupId: d.groupId,
    groupName: d.groupName,
    groupAvatar: d.groupAvatar,
    lastMessage: d.lastMessage,
    lastMessageEncrypted: d.lastMessageEncrypted,
    lastMessageType: d.lastMessageType,
    lastMessageAt: d.lastMessageAt ? toDate(d.lastMessageAt) : undefined,
    lastSenderId: d.lastSenderId,
    unreadCount: d.unreadCount ?? {},
    requestStatus: d.requestStatus ?? {},
    visibleTo: d.visibleTo ?? d.participants ?? [],
    clearedAt: d.clearedAt
      ? Object.fromEntries(
          Object.entries(d.clearedAt).map(([k, v]) => [k, toDate(v)])
        )
      : undefined,
    deletedForAllIds: d.deletedForAllIds ?? [],
    isActive: d.isActive ?? true,
    createdAt: toDate(d.createdAt),
  };
};

// ─── Chat Rooms ────────────────────────────────────────────────────────────────

export const getOrCreateChat = async (
  myId: string,
  otherId: string,
  areFriends: boolean,
  myName?: string,
  myPhoto?: string,
  otherName?: string,
  otherPhoto?: string,
): Promise<ChatRoom> => {
  try {
    const q = query(
      collection(db, 'chats'),
      where('type', '==', '1-1'),
      where('participants', 'array-contains', myId),
    );
    const snap = await getDocs(q);
    const existing = snap.docs.find(d => d.data().participants?.includes(otherId));
    if (existing) return convertRoom(existing);

    const participantNames: Record<string, string> = {};
    const participantPhotos: Record<string, string> = {};
    if (myName) participantNames[myId] = myName;
    if (myPhoto) participantPhotos[myId] = myPhoto;
    if (otherName) participantNames[otherId] = otherName;
    if (otherPhoto) participantPhotos[otherId] = otherPhoto;

    const chatData: Omit<ChatRoom, 'id'> = {
      type: '1-1',
      participants: [myId, otherId],
      participantNames,
      participantPhotos,
      unreadCount: { [myId]: 0, [otherId]: 0 },
      requestStatus: areFriends
        ? { [myId]: 'accepted', [otherId]: 'accepted' }
        : { [myId]: 'accepted', [otherId]: 'pending' },
      // FIX CRITICO: solo il mittente vede la chat finche non invia il primo msg
      visibleTo: [myId],
      isActive: true,
      createdAt: new Date(),
    };

    const ref = await addDoc(collection(db, 'chats'), {
      ...chatData,
      createdAt: serverTimestamp(),
    });
    await initChatE2E(ref.id, [myId, otherId]);
    return { ...chatData, id: ref.id };
  } catch (e) {
    console.error('[chatService] getOrCreateChat:', e);
    throw new Error('Impossibile aprire la chat. Riprova.');
  }
};

export const updateChatParticipantInfo = async (
  chatId: string,
  userId: string,
  displayName: string,
  avatarUrl?: string,
): Promise<void> => {
  try {
    const updates: Record<string, string> = { [`participantNames.${userId}`]: displayName };
    if (avatarUrl) updates[`participantPhotos.${userId}`] = avatarUrl;
    await updateDoc(doc(db, 'chats', chatId), updates);
  } catch (_) {}
};

export const createGroupChat = async (
  groupId: string,
  groupName: string,
  members: string[],
  groupAvatar?: string,
): Promise<ChatRoom> => {
  try {
    const unreadCount: Record<string, number> = {};
    members.forEach(m => { unreadCount[m] = 0; });
    const requestStatus: Record<string, ChatRequestStatus> = {};
    members.forEach(m => { requestStatus[m] = 'accepted'; });

    const chatData = {
      type: 'group',
      groupId,
      groupName,
      groupAvatar: groupAvatar ?? null,
      participants: members,
      visibleTo: members,
      unreadCount,
      requestStatus,
      isActive: true,
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'chats', `group_${groupId}`), chatData);
    const snap = await getDoc(doc(db, 'chats', `group_${groupId}`));
    return convertRoom(snap);
  } catch (e) {
    console.error('[chatService] createGroupChat:', e);
    throw new Error('Impossibile creare la chat di gruppo.');
  }
};

export const getOrCreateGroupChat = async (
  groupId: string,
  groupName: string,
  memberIds: string[],
  groupAvatar?: string,
  currentUserId?: string,
): Promise<ChatRoom> => {
  try {
    const chatDocId = `group_${groupId}`;
    const ref = doc(db, 'chats', chatDocId);
    const snap = await getDoc(ref);

    // Garantisce sempre che il chiamante sia in participants.
    // La regola Firestore richiede request.auth.uid in participants
    // sia per create che per update — senza get() su altri documenti.
    const safeIds = currentUserId
      ? [...new Set([...memberIds, currentUserId])]
      : memberIds;

    if (snap.exists()) {
      const room = convertRoom(snap);
      const current = new Set(room.participants);
      const missing = safeIds.filter(id => !current.has(id));
      console.log('[groupChat] doc exists, participants:', [...current], 'safeIds:', safeIds, 'missing:', missing);
      if (missing.length > 0) {
        const unreadUpdate: Record<string, number> = {};
        missing.forEach(id => { unreadUpdate[`unreadCount.${id}`] = 0; });
        console.log('[groupChat] calling updateDoc — uid in participants:', current.has(safeIds[safeIds.length-1]));
        await updateDoc(ref, {
          participants: arrayUnion(...safeIds),
          visibleTo:    arrayUnion(...safeIds),
          ...unreadUpdate,
        });
      }
      return convertRoom(await getDoc(ref));
    }

    console.log('[groupChat] doc NOT exists — calling setDoc, safeIds:', safeIds);
    const unreadCount: Record<string, number> = {};
    const requestStatus: Record<string, ChatRequestStatus> = {};
    safeIds.forEach(id => {
      unreadCount[id] = 0;
      requestStatus[id] = 'accepted';
    });

    await setDoc(ref, {
      type: 'group',
      groupId,
      groupName,
      groupAvatar: groupAvatar ?? null,
      participants: safeIds,
      visibleTo: safeIds,
      unreadCount,
      requestStatus,
      isActive: true,
      createdAt: serverTimestamp(),
    });
    return convertRoom(await getDoc(ref));
  } catch (e: any) {
    console.error('[chatService] getOrCreateGroupChat:', e?.code, e?.message ?? e);
    throw new Error('Impossibile aprire la chat di gruppo.');
  }
};

export const acceptChatRequest = async (chatId: string, userId: string): Promise<void> => {
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      [`requestStatus.${userId}`]: 'accepted',
    });
  } catch (e) {
    console.error('[chatService] acceptChatRequest:', e);
    throw new Error('Impossibile accettare la richiesta.');
  }
};

export const rejectChatRequest = async (chatId: string, userId: string): Promise<void> => {
  try {
    await updateDoc(doc(db, 'chats', chatId), {
      [`requestStatus.${userId}`]: 'rejected',
      isActive: false,
    });
  } catch (e) {
    console.error('[chatService] rejectChatRequest:', e);
    throw new Error('Impossibile rifiutare la richiesta.');
  }
};

// ─── Typing Indicator ─────────────────────────────────────────────────────────

const TYPING_TIMEOUT_MS = 4000;
const typingTimers: Record<string, ReturnType<typeof setTimeout>> = {};

export const setTyping = async (
  chatId: string,
  userId: string,
  userName: string,
  isTyping: boolean,
): Promise<void> => {
  try {
    const typingRef = doc(db, 'chats', chatId, 'typing', userId);
    if (isTyping) {
      if (typingTimers[chatId]) clearTimeout(typingTimers[chatId]);
      await setDoc(typingRef, { userId, userName, isTyping: true, updatedAt: serverTimestamp() }, { merge: true });
      typingTimers[chatId] = setTimeout(() => {
        setDoc(typingRef, { isTyping: false, updatedAt: serverTimestamp() }, { merge: true }).catch(() => {});
      }, TYPING_TIMEOUT_MS);
    } else {
      if (typingTimers[chatId]) { clearTimeout(typingTimers[chatId]); delete typingTimers[chatId]; }
      await setDoc(typingRef, { isTyping: false, updatedAt: serverTimestamp() }, { merge: true });
    }
  } catch (_) {}
};

export const subscribeToTyping = (
  chatId: string,
  myId: string,
  onUpdate: (typingUsers: TypingState[]) => void,
): (() => void) => {
  const typingCol = collection(db, 'chats', chatId, 'typing');
  return onSnapshot(typingCol, snap => {
    const now = Date.now();
    const typing: TypingState[] = snap.docs
      .map(d => {
        const data = d.data();
        return {
          userId: d.id,
          userName: data.userName ?? 'Utente',
          isTyping: data.isTyping ?? false,
          updatedAt: toDate(data.updatedAt),
        } as TypingState;
      })
      .filter(t =>
        t.userId !== myId &&
        t.isTyping &&
        (now - t.updatedAt.getTime()) < TYPING_TIMEOUT_MS + 5000
      );
    onUpdate(typing);
  }, () => onUpdate([]));
};

// ─── Messaggi ──────────────────────────────────────────────────────────────────

export const sendMessage = async (
  chatId: string,
  senderId: string,
  senderName: string,
  type: MessageType,
  content: string,
  opts?: { duration?: number; caption?: string; replyToId?: string; }
): Promise<ChatMessage> => {
  try {
    // Fetch room una sola volta — usata sia per E2E che per aggiornare unreadCount
    const roomSnap = await getDoc(doc(db, 'chats', chatId));

    // initChatE2E solo la prima volta per questa chat (sessione corrente)
    if (roomSnap.exists() && !e2eInitializedChats.has(chatId)) {
      const participants0: string[] = roomSnap.data().participants ?? [];
      await initChatE2E(chatId, participants0);
      e2eInitializedChats.add(chatId);
    }

    const encryptedContent = await encryptMessage(chatId, senderId, content);
    const encryptedCaption = opts?.caption
      ? await encryptMessage(chatId, senderId, opts.caption)
      : null;

    const msgData = {
      chatId,
      senderId,
      senderName,
      type,
      content: encryptedContent,
      duration: opts?.duration ?? null,
      caption: encryptedCaption,
      replyToId: opts?.replyToId ?? null,
      reactions: {},
      status: 'sent',
      readBy: [senderId],
      deliveredTo: [senderId],
      deletedFor: [],
      deletedForAll: false,
      createdAt: serverTimestamp(),
    };

    const msgRef = await addDoc(collection(db, 'chats', chatId, 'messages'), msgData);

    const encryptedPreview = type === 'text'
      ? await encryptMessage(chatId, senderId, content.substring(0, 80))
      : null;

    const mediaLabel = type === 'image' ? '📷 Foto'
      : type === 'video' ? '📹 Video'
      : type === 'audio' ? '🎤 Vocale'
      : type === 'file' ? '📎 File'
      : type === 'location' ? '📍 Posizione'
      : '💬 Messaggio';
    if (roomSnap.exists()) {
      const room = roomSnap.data();
      const participants: string[] = room.participants ?? [];
      const unreadUpdate: Record<string, any> = {};
      participants.forEach(uid => {
        if (uid !== senderId) {
          unreadUpdate[`unreadCount.${uid}`] = (room.unreadCount?.[uid] ?? 0) + 1;
        }
      });

      await updateDoc(doc(db, 'chats', chatId), {
        // Niente lastMessage in chiaro su Firestore — solo la versione cifrata.
        // La UI lo decifra lato client in subscribeToChats.
        lastMessage: mediaLabel, // solo per media (non contiene testo sensibile)
        lastMessageEncrypted: encryptedPreview, // testo cifrato E2E
        lastMessageType: type,
        lastMessageAt: serverTimestamp(),
        lastSenderId: senderId,
        // Rende la chat visibile a tutti i partecipanti (anche chi aveva eliminato).
        // clearedAt NON viene toccato: i messaggi precedenti alla cancellazione
        // restano nascosti lato client (filtro in subscribeToMessages).
        visibleTo: participants,
        ...unreadUpdate,
      });
    }

    // Reset typing quando il messaggio viene inviato
    setTyping(chatId, senderId, senderName, false).catch(() => {});

    const newSnap = await getDoc(msgRef);
    const msg = convertMessage(newSnap);
    msg.content = content;
    if (opts?.caption) msg.caption = opts.caption;
    return msg;
  } catch (e) {
    console.error('[chatService] sendMessage:', e);
    throw new Error('Messaggio non inviato. Riprova.');
  }
};

export const markChatAsRead = async (chatId: string, userId: string): Promise<void> => {
  try {
    const chatRef = doc(db, 'chats', chatId);
    const snap = await getDoc(chatRef);
    if (!snap.exists()) return;

    await updateDoc(chatRef, { [`unreadCount.${userId}`]: 0 });

    const msgsQuery = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const msgsSnap = await getDocs(msgsQuery);
    const toUpdate = msgsSnap.docs.filter(d => {
      const data = d.data();
      return (
        data.senderId !== userId &&
        !data.deletedForAll &&
        (!data.readBy?.includes(userId) || data.status !== 'read')
      );
    });

    if (toUpdate.length === 0) return;

    const BATCH_SIZE = 400;
    for (let i = 0; i < toUpdate.length; i += BATCH_SIZE) {
      const batch = writeBatch(db);
      toUpdate.slice(i, i + BATCH_SIZE).forEach(d => {
        batch.update(d.ref, { status: 'read', readBy: arrayUnion(userId) });
      });
      await batch.commit();
    }
  } catch (_) {}
};

export const markMessagesDelivered = async (chatId: string, userId: string): Promise<void> => {
  try {
    const msgsQuery = query(
      collection(db, 'chats', chatId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const msgsSnap = await getDocs(msgsQuery);
    const toUpdate = msgsSnap.docs.filter(d => {
      const data = d.data();
      return (
        data.senderId !== userId &&
        data.status === 'sent' &&
        !data.deliveredTo?.includes(userId)
      );
    });

    if (toUpdate.length === 0) return;

    const batch = writeBatch(db);
    toUpdate.forEach(d => {
      batch.update(d.ref, { status: 'delivered', deliveredTo: arrayUnion(userId) });
    });
    await batch.commit();
  } catch (_) {}
};

export const deleteMessageForMe = async (chatId: string, msgId: string, userId: string): Promise<void> => {
  try {
    // Aggiorna SQLite subito (ottimistico) → UI risponde istantaneamente
    markMessageDeletedForMe(msgId, userId).catch(() => {});
    await updateDoc(doc(db, 'chats', chatId, 'messages', msgId), { deletedFor: arrayUnion(userId) });
  } catch (e) {
    console.error('[chatService] deleteMessageForMe:', e);
    throw new Error('Impossibile eliminare il messaggio.');
  }
};

export const deleteMessageForAll = async (
  chatId: string, msgId: string, senderId: string, createdAt: Date,
): Promise<void> => {
  try {
    const elapsed = Date.now() - createdAt.getTime();
    if (elapsed > 60 * 60 * 1000) throw new Error('Puoi eliminare per tutti solo entro 60 minuti.');
    // Aggiorna SQLite subito (ottimistico)
    markMessageDeletedForAll(msgId).catch(() => {});
    // Scrive sia sul messaggio sia sulla room (arrayUnion su deletedForAllIds)
    // → subscribeToChats (sempre attivo su tutti i dispositivi) riceve l'update
    //   e sincronizza SQLite immediatamente, senza dover aprire la chat
    const batch = writeBatch(db);
    batch.update(doc(db, 'chats', chatId, 'messages', msgId), {
      deletedForAll: true,
      content: '',
    });
    batch.update(doc(db, 'chats', chatId), {
      deletedForAllIds: arrayUnion(msgId),
    });
    await batch.commit();
  } catch (e: any) {
    console.error('[chatService] deleteMessageForAll:', e);
    throw new Error(e.message ?? 'Impossibile eliminare il messaggio per tutti.');
  }
};

export const toggleReaction = async (
  chatId: string, msgId: string, userId: string, emoji: string,
): Promise<void> => {
  try {
    const msgRef = doc(db, 'chats', chatId, 'messages', msgId);
    const snap = await getDoc(msgRef);
    if (!snap.exists()) return;
    const reactions: Record<string, string[]> = snap.data().reactions ?? {};
    const current = reactions[emoji] ?? [];
    const isAdding = !current.includes(userId);
    if (isAdding) {
      reactions[emoji] = [...current, userId];
    } else {
      reactions[emoji] = current.filter(u => u !== userId);
      if (reactions[emoji].length === 0) delete reactions[emoji];
    }
    await updateDoc(msgRef, { reactions });
    // Sincronizza reactions in SQLite (in background)
    updateMessageReactions(msgId, reactions).catch(() => {});
    if (isAdding) MissionTracker.reactionGiven(userId).catch(() => {});
  } catch (e) {
    console.error('[chatService] toggleReaction:', e);
  }
};

// ─── Delete / Archive chat ────────────────────────────────────────────────────

/**
 * Elimina la chat solo per l'utente corrente (comportamento WhatsApp):
 * - Scrive clearedAt.<userId> = now su Firestore → i messaggi precedenti
 *   vengono filtrati lato client (non tornano mai, neanche se l'altro riscrive)
 * - Rimuove userId da visibleTo → la chat sparisce dalla lista
 * - Cancella tutti i messaggi e la room dalla cache SQLite locale
 */
export const deleteChatForMe = async (chatId: string, userId: string): Promise<void> => {
  try {
    const now = Date.now();
    await updateDoc(doc(db, 'chats', chatId), {
      visibleTo: arrayRemove(userId),
      [`unreadCount.${userId}`]: 0,
      [`clearedAt.${userId}`]: serverTimestamp(),
    });
    // Cancella fisicamente i messaggi precedenti a ora dalla cache locale
    // (operazione locale sullo stesso dispositivo — sicura, non tocca messaggi futuri)
    pruneMessagesBefore(chatId, now).catch(() => {});
    // Salva il clearedAt per filtrare in lettura (coerente con il valore Firestore)
    saveClearedAt(chatId, userId, now).catch(() => {});
    // Rimuove la room dalla cache
    await deleteCachedRoom(chatId);
  } catch (e) {
    console.error('[chatService] deleteChatForMe:', e);
    throw new Error('Impossibile eliminare la chat.');
  }
};

/**
 * Archivia / de-archivia una chat (solo lato client — campo in SQLite).
 * La chat archiviata non appare nella lista normale ma è accessibile
 * dalla sezione Archivio.
 */
export const setChatArchived = async (
  chatId: string, archived: boolean,
): Promise<void> => {
  await setCachedRoomArchived(chatId, archived);
};

// ─── Subscriptions ─────────────────────────────────────────────────────────────

export const subscribeToChats = (
  userId: string,
  onUpdate: (rooms: ChatRoom[]) => void,
  onError: (e: Error) => void,
): (() => void) => {

  // ── Passo 1: render immediato dalla cache locale (zero rete) ──────────────
  clearE2ECacheIfNeeded(userId);
  getCachedRooms(userId).then(cached => {
    if (cached.length > 0) onUpdate(cached);
  }).catch(() => {});

  const q = query(
    collection(db, 'chats'),
    where('participants', 'array-contains', userId),
    limit(60),
  );

  // Cache in-memory: preview cifrato → testo già decifrato
  // Evita di ri-fare getDoc E2E su ogni update della room (es. invio foto)
  const previewCache = new Map<string, { cipher: string; plain: string }>();

  return onSnapshot(q,
    async snap => {
      // ── Sincronizza deletedForAllIds in SQLite per tutte le chat cambiate ──
      // Questo è il meccanismo che propaga "elimina per tutti" a tutti i dispositivi
      // SENZA dover aprire la chat. subscribeToChats gira sempre in background.
      const changedRooms = snap.docChanges()
        .filter(c => c.type !== 'removed')
        .map(c => convertRoom(c.doc))
        .filter(r => r.deletedForAllIds && r.deletedForAllIds.length > 0);

      for (const room of changedRooms) {
        for (const msgId of room.deletedForAllIds!) {
          markMessageDeletedForAll(msgId).catch(() => {});
        }
      }

      // ── Sincronizza clearedAt in SQLite (multi-device: cancellazione chat) ──
      // Se l'utente cancella la chat su un altro dispositivo, il clearedAt
      // arriva qui e rimuove i messaggi dalla cache SQLite di questo dispositivo
      const roomsWithClearedAt = snap.docChanges()
        .filter(c => c.type !== 'removed')
        .map(c => ({ id: c.doc.id, data: c.doc.data() }))
        .filter(r => r.data.clearedAt?.[userId]);

      for (const r of roomsWithClearedAt) {
        const raw = r.data.clearedAt[userId];
        if (raw) {
          const clearedAtMs = toDate(raw).getTime();
          saveClearedAt(r.id, userId, clearedAtMs).catch(() => {});
        }
      }

      // Rileva le room rimosse dal snapshot (change.type === 'removed')
      // o non più visibili all'utente → elimina dalla cache SQLite
      const removedIds = snap.docChanges()
        .filter(c => c.type === 'removed')
        .map(c => c.doc.id);
      if (removedIds.length > 0) {
        removedIds.forEach(id => deleteCachedRoom(id).catch(() => {}));
      }

      // Rileva anche le room che esistono ancora in Firestore ma
      // non includono più userId in visibleTo → spariscono dalla lista
      const hiddenIds = snap.docChanges()
        .filter(c => c.type !== 'removed')
        .map(c => convertRoom(c.doc))
        .filter(r => r.visibleTo?.length > 0 && !r.visibleTo.includes(userId))
        .map(r => r.id);
      if (hiddenIds.length > 0) {
        hiddenIds.forEach(id => deleteCachedRoom(id).catch(() => {}));
      }

      const rawRooms = snap.docs
        .map(convertRoom)
        .filter(r => r.isActive)
        .filter(r => {
          if (!r.visibleTo || r.visibleTo.length === 0) return true;
          return r.visibleTo.includes(userId);
        })
        .filter(r => r.type === 'group' ? (r.id.startsWith('group_') || r.id.startsWith('event_')) : true)
        .sort((a, b) => (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0));

      // ── Passo 2: applica subito i preview già in cache (zero latenza) ──────
      const withCached = rawRooms.map(room => {
        const cached = room.lastMessageEncrypted
          ? previewCache.get(room.id)
          : null;
        if (cached && cached.cipher === room.lastMessageEncrypted) {
          return { ...room, lastMessage: cached.plain };
        }
        return room;
      });
      onUpdate(withCached);
      saveRooms(withCached).catch(() => {});

      // ── Passo 3: decifra SOLO le room con preview nuovo/non in cache ───────
      const toDecrypt = rawRooms.filter(room => {
        if (!room.lastMessageEncrypted) return false;
        const cached = previewCache.get(room.id);
        return !cached || cached.cipher !== room.lastMessageEncrypted;
      });

      if (toDecrypt.length === 0) return; // niente da fare, tutto già in cache

      const results = await Promise.allSettled(toDecrypt.map(async (room) => {
        try {
          const dec = await decryptMessage(room.id, userId, room.lastMessageEncrypted!);
          previewCache.set(room.id, { cipher: room.lastMessageEncrypted!, plain: dec });
          return { ...room, lastMessage: dec };
        } catch { return room; }
      }));

      // Merge: aggiorna solo le room che sono state decifrate ora
      const decryptedById = new Map(
        results.map((r, i) => [toDecrypt[i].id, r.status === 'fulfilled' ? r.value : toDecrypt[i]])
      );
      const decryptedRooms = withCached.map(r => decryptedById.get(r.id) ?? r);
      onUpdate(decryptedRooms);
      saveRooms(decryptedRooms).catch(() => {});
    },
    err => {
      console.error('[chatService] subscribeToChats:', err);
      onError(new Error('Errore nel caricamento delle chat.'));
    }
  );
};

export const subscribeToMessages = (
  chatId: string,
  uid: string,
  onUpdate: (msgs: ChatMessage[]) => void,
  onError: (e: Error) => void,
): (() => void) => {

  clearE2ECacheIfNeeded(uid);
  let clearedAtMs: number = 0;
  let latestMsgs: ChatMessage[] = [];

  const q = query(
    collection(db, 'chats', chatId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(100),
  );

  // Cache in-memory per evitare ridecriptare ad ogni status/reaction update
  const decryptedCache = new Map<string, ChatMessage>();

  // ── PASSO 1: carica dalla cache SQLite IMMEDIATAMENTE (zero attesa rete) ──
  // Non aspettiamo getDoc — mostriamo subito i messaggi locali
  getCachedMessages(chatId, 100, uid).then(cached => {
    if (cached.length > 0) {
      latestMsgs = cached;
      onUpdate(cached);
    }
  }).catch(() => {});

  // ── PASSO 2: leggi clearedAt in background — se cambia, ri-filtra i cached ──
  getDoc(doc(db, 'chats', chatId)).then(snap => {
    if (snap.exists()) {
      const raw = snap.data()?.clearedAt?.[uid];
      if (raw) {
        clearedAtMs = toDate(raw).getTime();
        // Salva il clearedAt in SQLite per filtrare in lettura (non cancella i messaggi)
        saveClearedAt(chatId, uid, clearedAtMs).catch(() => {});
        // Se i messaggi già mostrati hanno roba precedente al clearedAt, rifiltra
        if (latestMsgs.length > 0 && clearedAtMs > 0) {
          const filtered = latestMsgs.filter(m => m.createdAt.getTime() > clearedAtMs);
          if (filtered.length !== latestMsgs.length) {
            latestMsgs = filtered;
            onUpdate(filtered);
          }
        }
      }
    }
  }).catch(() => {});

  return onSnapshot(q,
    async snap => {
      const changed    = snap.docChanges();
      const toDecrypt: ChatMessage[] = [];
      const metaOnly:  ChatMessage[] = [];

      for (const change of changed) {
        // Documento rimosso da Firestore (hard-delete admin)
        if (change.type === 'removed') {
          decryptedCache.delete(change.doc.id);
          deleteSingleCachedMessage(change.doc.id).catch(() => {});
          continue;
        }

        const msg    = convertMessage(change.doc);
        const cached = decryptedCache.get(msg.id);

        // Eliminato per tutti
        if (msg.deletedForAll) {
          decryptedCache.set(msg.id, msg);
          markMessageDeletedForAll(msg.id).catch(() => {});
          continue;
        }

        // Eliminato per questo utente
        if (msg.deletedFor?.includes(uid)) {
          decryptedCache.set(msg.id, { ...msg, content: cached?.content ?? msg.content });
          markMessageDeletedForMe(msg.id, uid).catch(() => {});
          continue;
        }

        if (cached && cached.content === msg.content && cached.caption === msg.caption) {
          const updated = { ...msg, content: cached.content, caption: cached.caption };
          decryptedCache.set(msg.id, updated);
          metaOnly.push(updated);
        } else {
          toDecrypt.push(msg);
        }
      }

      // Sync metadata-only in SQLite (status, readBy, reactions) senza re-decrypt
      for (const msg of metaOnly) {
        updateMessageStatus(msg.id, msg.status, msg.readBy ?? [], msg.deliveredTo ?? []).catch(() => {});
        if (msg.reactions && Object.keys(msg.reactions).length > 0) {
          updateMessageReactions(msg.id, msg.reactions).catch(() => {});
        }
      }

      // ── Decifra in batch piccoli (max 10 alla volta) per non bloccare il thread ──
      // Invece di Promise.allSettled su 100 msg → processiamo a gruppi
      if (toDecrypt.length > 0) {
        const CHUNK = 10;
        for (let i = 0; i < toDecrypt.length; i += CHUNK) {
          const chunk = toDecrypt.slice(i, i + CHUNK);
          await Promise.allSettled(
            chunk.map(async (msg) => {
              try { msg.content = await decryptMessage(chatId, uid, msg.content); } catch {}
              if (msg.caption) {
                try { msg.caption = await decryptMessage(chatId, uid, msg.caption); } catch {}
              }
              decryptedCache.set(msg.id, msg);
            })
          );
          // Dopo ogni chunk, aggiorna subito la UI con i messaggi disponibili finora
          // Questo evita lo schermo bianco durante la decifrazione di molti messaggi
          if (i + CHUNK < toDecrypt.length) {
            const partialMsgs = snap.docs
              .map(d => decryptedCache.get(d.id) ?? convertMessage(d))
              .filter(Boolean)
              .filter(m => clearedAtMs === 0 || m.createdAt.getTime() > clearedAtMs) as ChatMessage[];
            if (partialMsgs.length > 0) {
              latestMsgs = partialMsgs;
              onUpdate(partialMsgs);
            }
          }
        }
        // Persisti in background
        saveMessages(toDecrypt).catch(() => {});
      }

      const msgs = snap.docs
        .map(d => decryptedCache.get(d.id) ?? convertMessage(d))
        .filter(Boolean)
        .filter(m => clearedAtMs === 0 || m.createdAt.getTime() > clearedAtMs) as ChatMessage[];
      latestMsgs = msgs;
      onUpdate(msgs);
    },
    err => {
      console.error('[chatService] subscribeToMessages:', err);
      onError(new Error('Errore nel caricamento dei messaggi.'));
    }
  );
};

export const subscribeToChatRoom = (
  chatId: string,
  onUpdate: (room: ChatRoom) => void,
  onError: (e: Error) => void,
  onDeleted?: () => void,
): (() => void) => {
  return onSnapshot(doc(db, 'chats', chatId),
    snap => {
      if (snap.exists()) {
        onUpdate(convertRoom(snap));
      } else {
        // Documento eliminato (es. gruppo cancellato dall'admin)
        if (onDeleted) onDeleted();
        else onError(new Error('CHAT_DELETED'));
      }
    },
    err => { console.error('[chatService] subscribeToChatRoom:', err); onError(new Error('Errore nella chat.')); }
  );
};
// ─── Rimuovi partecipante dalla chat di gruppo ────────────────────────────────
export const removeParticipantFromGroupChat = async (
  groupId: string,
  userId: string,
): Promise<void> => {
  const chatId  = `group_${groupId}`;
  const chatRef = doc(db, 'chats', chatId);
  const snap    = await getDoc(chatRef);
  if (!snap.exists()) return;
  await updateDoc(chatRef, {
    participants: arrayRemove(userId),
    visibleTo:   arrayRemove(userId),
  });
};