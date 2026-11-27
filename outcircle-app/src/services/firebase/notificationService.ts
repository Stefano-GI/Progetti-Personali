// notificationService.ts — Servizio notifiche con integrazione Push Expo
import {
  collection,
  query,
  where,
  getDocs,
  addDoc,
  updateDoc,
  doc,
  getDoc,
  writeBatch,
  onSnapshot,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from './config';
import type { Notification } from '@types';

const NOTIFICATIONS_COLLECTION = 'notifications';

// ── Push fisica tramite Expo ───────────────────────────────────────────────────
export const sendPushNotification = async (
  expoPushToken: string,
  title: string,
  body: string,
  data?: any,
) => {
  try {
    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ to: expoPushToken, sound: 'default', title, body, data: data || {} }),
    });
  } catch (error) {
    console.error('[PushService] Errore invio push:', error);
  }
};

const convertDoc = (docSnap: any): Notification => {
  const d = docSnap.data();
  return {
    id: docSnap.id,
    userId: d.userId,
    type: d.type,
    title: d.title,
    body: d.body,
    actionType: d.actionType,
    actionData: d.actionData,
    isRead: d.isRead ?? false,
    status: d.status ?? null,   // 'accepted' | 'rejected' | null
    createdAt:
      d.createdAt instanceof Timestamp
        ? d.createdAt.toDate()
        : d.createdAt?.seconds
        ? new Date(d.createdAt.seconds * 1000)
        : new Date(d.createdAt ?? Date.now()),
    fromUserId: d.fromUserId,
    fromUserName: d.fromUserName,
    fromUserAvatar: d.fromUserAvatar,
    groupId: d.groupId,
    eventId: d.eventId,
  } as any;
};

export const loadNotifications = async (userId: string): Promise<Notification[]> => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('userId', '==', userId));
    const snap = await getDocs(q);
    return snap.docs
      .map(convertDoc)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 50);
  } catch (e) {
    console.error('[notificationService] loadNotifications:', e);
    return [];
  }
};

export const subscribeToNotifications = (
  userId: string,
  onUpdate: (notifications: Notification[]) => void,
) => {
  const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('userId', '==', userId));
  return onSnapshot(q, (snap) => {
    const sorted = snap.docs
      .map(convertDoc)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 50);
    onUpdate(sorted);
  });
};

export const markNotificationRead = async (notificationId: string): Promise<void> => {
  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notificationId), { isRead: true });
  } catch (e) {
    console.error('[notificationService] markAsRead:', e);
  }
};

/**
 * Segna una notifica come "azionata" (accettata o rifiutata).
 * Scrive status + isRead su Firestore → persiste anche dopo uscita dalla schermata.
 */
export const markNotificationActioned = async (
  notificationId: string,
  status: 'accepted' | 'rejected',
): Promise<void> => {
  try {
    await updateDoc(doc(db, NOTIFICATIONS_COLLECTION, notificationId), {
      isRead: true,
      status,
    });
  } catch (e) {
    console.error('[notificationService] markActioned:', e);
  }
};

export const markAllNotificationsRead = async (userId: string): Promise<void> => {
  try {
    const q = query(
      collection(db, NOTIFICATIONS_COLLECTION),
      where('userId', '==', userId),
      where('isRead', '==', false),
    );
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.update(d.ref, { isRead: true }));
    await batch.commit();
  } catch (e) {
    console.error('[notificationService] markAllRead:', e);
  }
};

export const deleteNotification = async (notificationId: string): Promise<void> => {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, NOTIFICATIONS_COLLECTION, notificationId));
    await batch.commit();
  } catch (e) {
    console.error('[notificationService] delete:', e);
  }
};

export const deleteAllNotifications = async (userId: string): Promise<void> => {
  try {
    const q = query(collection(db, NOTIFICATIONS_COLLECTION), where('userId', '==', userId));
    const snap = await getDocs(q);
    if (snap.empty) return;
    // Firestore batch max 500 doc — dividi se necessario
    const chunks: typeof snap.docs[] = [];
    for (let i = 0; i < snap.docs.length; i += 499) {
      chunks.push(snap.docs.slice(i, i + 499));
    }
    for (const chunk of chunks) {
      const batch = writeBatch(db);
      chunk.forEach(d => batch.delete(d.ref));
      await batch.commit();
    }
  } catch (e) {
    console.error('[notificationService] deleteAll:', e);
    throw e;
  }
};

export const createNotification = async (
  data: Omit<Notification, 'id' | 'createdAt' | 'isRead'> & {
    fromUserId?: string;
    fromUserName?: string;
    fromUserAvatar?: string;
    groupId?: string;
    eventId?: string;
  },
): Promise<string | null> => {
  try {
    const ref = await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
      ...data,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    const userSnap = await getDoc(doc(db, 'users', data.userId));
    const userData = userSnap.data();
    if (userData?.pushToken) {
      await sendPushNotification(userData.pushToken, data.title, data.body, data.actionData);
    }
    return ref.id;
  } catch (e) {
    console.error('[notificationService] create:', e);
    return null;
  }
};

// ── Factory ───────────────────────────────────────────────────────────────────
// IMPORTANTE: connectionRequest e connectionAccepted sono tipi DIVERSI.
// connectionRequest  → richiesta ricevuta   (mostra Accetta/Rifiuta)
// connectionAccepted → conferma accettazione (solo informativa, NESSUNA azione)
// Questo evita il loop: accetto → invio "richiesta" → l'altro vede Accetta → loop.

export const NotificationFactory = {
  // Richiesta di amicizia in arrivo — mostra bottoni Accetta/Rifiuta
  connectionRequest: (
    toUserId: string,
    fromUserId: string,
    fromUserName: string,
    fromUserAvatar?: string,
  ) =>
    createNotification({
      userId: toUserId,
      type: 'connection_request',
      title: 'Nuova richiesta di amicizia',
      body: `${fromUserName} vuole diventare tuo amico`,
      fromUserId,
      fromUserName,
      fromUserAvatar,
      actionType: 'navigate',
      actionData: { screen: 'UserProfile', params: { userId: fromUserId } },
    }),

  // Conferma accettazione — solo informativa, tipo diverso → NESSUN Accetta/Rifiuta
  connectionAccepted: (
    toUserId: string,
    fromUserId: string,
    fromUserName: string,
    fromUserAvatar?: string,
  ) =>
    createNotification({
      userId: toUserId,
      type: 'connection_accepted',
      title: 'Richiesta accettata! 🎉',
      body: `${fromUserName} ha accettato la tua richiesta di amicizia`,
      fromUserId,
      fromUserName,
      fromUserAvatar,
      actionType: 'navigate',
      actionData: { screen: 'UserProfile', params: { userId: fromUserId } },
    }),

  groupInvitation: (
    toUserId: string,
    fromUserName: string,
    groupName: string,
    groupId: string,
  ) =>
    createNotification({
      userId: toUserId,
      type: 'group_invitation',
      title: 'Invito a un gruppo',
      body: `${fromUserName} ti ha invitato al gruppo "${groupName}"`,
      groupId,
      actionType: 'navigate',
      actionData: { screen: 'GroupDetail', params: { groupId } },
    }),

  outingInvitation: (toUserId: string, groupName: string, eventId: string) =>
    createNotification({
      userId: toUserId,
      type: 'outing_invitation',
      title: "Invito a un'uscita",
      body: `Il gruppo "${groupName}" organizza un'uscita stasera`,
      eventId,
      actionType: 'navigate',
      actionData: { screen: 'EventDetail', params: { eventId } },
    }),

  matchFound: (
    toUserId: string,
    matchUserName: string,
    matchUserId: string,
    score: number,
  ) =>
    createNotification({
      userId: toUserId,
      type: 'match_found',
      title: 'Nuovo match trovato! 🎉',
      body: `Hai un ${score}% di compatibilità con ${matchUserName}`,
      fromUserId: matchUserId,
      fromUserName: matchUserName,
      actionType: 'navigate',
      actionData: { screen: 'Match' },
    }),

  badgeEarned: (toUserId: string, badgeName: string) =>
    createNotification({
      userId: toUserId,
      type: 'badge_earned',
      title: 'Nuovo badge sbloccato! 🏆',
      body: `Hai guadagnato il badge "${badgeName}"`,
      actionType: 'navigate',
      actionData: { screen: 'Badges' },
    }),

  missionCompleted: (toUserId: string, missionName: string) =>
    createNotification({
      userId: toUserId,
      type: 'mission_completed',
      title: 'Missione completata! 🎯',
      body: `Hai completato la missione "${missionName}"`,
      actionType: 'navigate',
      actionData: { screen: 'Missions' },
    }),

  levelUp: (toUserId: string, newLevel: number) =>
    createNotification({
      userId: toUserId,
      type: 'level_up',
      title: `Sei salito al livello ${newLevel}! 🚀`,
      body: `Complimenti! Sei ora al livello ${newLevel}. Continua così!`,
      actionType: 'navigate',
      actionData: { screen: 'Profile' },
    }),
};

export default {
  loadNotifications,
  subscribeToNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  deleteAllNotifications,
  createNotification,
  NotificationFactory,
};