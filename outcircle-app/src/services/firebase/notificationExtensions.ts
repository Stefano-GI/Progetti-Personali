// notificationExtensions.ts — v3
// ✅ FIX NOTIFICHE: i messaggi chat NON creano documenti in /notifications
// ✅ NUOVO: notifica ai membri del gruppo quando viene pubblicato un evento

import { getDoc, doc } from 'firebase/firestore';
import { db } from './config';
import { sendPushNotification } from './notificationService';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';

const NOTIFICATIONS_COLLECTION = 'notifications';

export type NotificationType =
  | 'connection_request'
  | 'connection_accepted'
  | 'group_invitation'
  | 'outing_invitation'
  | 'match_found'
  | 'badge_earned'
  | 'mission_completed'
  | 'new_message'
  | 'message_request'
  | 'chat_request_accepted'
  | 'event_published'    // ← NUOVO
  | 'itinerary_created'; // ← NUOVO

interface NotifPayload {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  fromUserId?: string;
  fromUserName?: string;
  fromUserAvatar?: string;
  chatId?: string;
  groupId?: string;
  eventId?: string;
  actionData?: any;
}

const createGeneralNotification = async (payload: NotifPayload): Promise<void> => {
  try {
    await addDoc(collection(db, NOTIFICATIONS_COLLECTION), {
      ...payload,
      isRead: false,
      createdAt: serverTimestamp(),
    });
    const userSnap = await getDoc(doc(db, 'users', payload.userId));
    const userData = userSnap.data();
    if (userData?.pushToken) {
      await sendPushNotification(userData.pushToken, payload.title, payload.body, payload.actionData);
    }
  } catch (e) {
    console.error('[notificationExtensions] createGeneralNotification:', e);
  }
};

const sendChatPushOnly = async (userId: string, title: string, body: string, data: any): Promise<void> => {
  try {
    const userSnap = await getDoc(doc(db, 'users', userId));
    const userData = userSnap.data();
    if (userData?.pushToken) {
      await sendPushNotification(userData.pushToken, title, body, data);
    }
  } catch (e) {
    console.error('[notificationExtensions] sendChatPushOnly:', e);
  }
};

export const NotificationFactoryExtended = {

  connectionRequest: (toId: string, fromId: string, fromName: string, fromAvatar?: string) =>
    createGeneralNotification({
      userId: toId, type: 'connection_request',
      title: 'Nuova richiesta di amicizia',
      body: `${fromName} vuole diventare tuo amico`,
      fromUserId: fromId, fromUserName: fromName, fromUserAvatar: fromAvatar,
      actionData: { screen: 'UserProfile', params: { userId: fromId } },
    }),

  connectionAccepted: (toId: string, fromId: string, fromName: string, fromAvatar?: string) =>
    createGeneralNotification({
      userId: toId, type: 'connection_accepted',
      title: 'Richiesta accettata!',
      body: `${fromName} ha accettato la tua richiesta di amicizia 🎉`,
      fromUserId: fromId, fromUserName: fromName, fromUserAvatar: fromAvatar,
      actionData: { screen: 'UserProfile', params: { userId: fromId } },
    }),

  newMessage: (toId: string, fromId: string, fromName: string, messageType: string, messagePreview: string, chatId: string, fromAvatar?: string) => {
    const body = messageType === 'text' ? messagePreview
      : messageType === 'image'    ? '📷 Ti ha inviato una foto'
      : messageType === 'video'    ? '📹 Ti ha inviato un video'
      : messageType === 'audio'    ? '🎤 Ti ha inviato un vocale'
      : messageType === 'file'     ? '📎 Ti ha inviato un file'
      : messageType === 'location' ? '📍 Ha condiviso la posizione'
      : '💬 Nuovo messaggio';
    return sendChatPushOnly(toId, fromName, body, { type: 'new_message', chatId, fromId, screen: 'ChatDetail' });
  },

  messageRequest: (toId: string, fromId: string, fromName: string, messagePreview: string, chatId: string, fromAvatar?: string) => {
    const preview = messagePreview.length > 60 ? messagePreview.substring(0, 60) + '…' : messagePreview;
    return sendChatPushOnly(toId, `${fromName} ti vuole scrivere`, preview, { type: 'message_request', chatId, fromId, screen: 'ChatDetail' });
  },

  chatRequestAccepted: (toId: string, fromId: string, fromName: string, chatId: string, fromAvatar?: string) =>
    createGeneralNotification({
      userId: toId, type: 'chat_request_accepted',
      title: 'Richiesta accettata',
      body: `${fromName} ha accettato la tua richiesta di messaggi`,
      fromUserId: fromId, fromUserName: fromName, fromUserAvatar: fromAvatar,
      chatId, actionData: { screen: 'ChatDetail', chatId },
    }),

  groupInvitation: (toId: string, fromId: string, fromName: string, groupId: string, groupName: string, fromAvatar?: string) =>
    createGeneralNotification({
      userId: toId, type: 'group_invitation',
      title: 'Invito al gruppo',
      body: `${fromName} ti ha invitato in "${groupName}"`,
      fromUserId: fromId, fromUserName: fromName, fromUserAvatar: fromAvatar,
      groupId, actionData: { screen: 'GroupDetail', groupId },
    }),

  // ── NUOVO: notifica ai membri del gruppo quando viene pubblicato un evento ──
  // Chiama questo per ogni membro (escluso il publisher) dopo publishGroupEvent()
  groupEventPublished: (
    toId: string,
    fromId: string,
    fromName: string,
    groupId: string,
    groupName: string,
    eventId: string,
    eventTitle: string,
    place: string,
    fromAvatar?: string,
  ) =>
    createGeneralNotification({
      userId: toId,
      type: 'event_published',
      title: `${groupName} è uscito stasera 📍`,
      body: `${fromName} ha pubblicato "${eventTitle}" — ${place}`,
      fromUserId: fromId,
      fromUserName: fromName,
      fromUserAvatar: fromAvatar,
      groupId,
      eventId,
      actionData: { screen: 'EventDetail', params: { eventId } },
    }),

  groupItineraryCreated: (
    toId: string,
    fromId: string,
    fromName: string,
    groupId: string,
    groupName: string,
    itineraryTitle: string,
    fromAvatar?: string,
  ) =>
    createGeneralNotification({
      userId: toId,
      type: 'itinerary_created',
      title: `🗺️ Nuovo itinerario in ${groupName}`,
      body: `${fromName} ha creato "${itineraryTitle}" — aprilo nel gruppo!`,
      fromUserId: fromId,
      fromUserName: fromName,
      fromUserAvatar: fromAvatar,
      groupId,
      actionData: { screen: 'GroupDetail', params: { groupId } },
    }),
};
