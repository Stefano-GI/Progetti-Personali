// NotificationsScreen.tsx — v3
// ✅ Integrato con notificationExtensions v3 (WhatsApp-style)
// ✅ Popup toast SOLO per notifiche generali (no messaggi chat)
// ✅ Popup in foreground per eventi social (amicizia, gruppi, ecc.)
// ✅ Status persistente su Firestore (accepted/rejected sopravvive al reload)
// ✅ Filtri: Tutte / Messaggi / Sociale
// ✅ Swipe/long-press per eliminare
// ✅ Segna tutte lette + elimina tutto
// ✅ chatId passato correttamente a NotifCard per message_request

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Animated, Image, RefreshControl, Alert, Pressable,
  PanResponder, Dimensions, AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore, useNotificationStore, useFriendsStore } from '@store';
import {
  loadNotifications, subscribeToNotifications,
  markNotificationRead, markNotificationActioned,
  markAllNotificationsRead, deleteNotification, deleteAllNotifications,
} from '@services/firebase/notificationService';
import { acceptFriendRequest, rejectFriendRequest } from '@services/firebase/profileService';
import { acceptChatRequest, rejectChatRequest } from '@services/firebase/chatService';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';
import type { Notification } from '@types';

const { width: SCREEN_W } = Dimensions.get('window');

// ── Palette ────────────────────────────────────────────────────────────────────
const C = {
  bg: '#080810', surface: '#0D0D18', card: '#111120',
  border: '#14142A', borderUnread: '#1E1040',
  purple: '#7C3AED', purpleHi: '#A78BFA', purpleD: 'rgba(124,58,237,0.15)',
  gold: '#FBBF24', green: '#4ADE80', red: '#F87171',
  text: '#E8E8F8', sub: '#38385A',
};

// ── Config per tipo ────────────────────────────────────────────────────────────
const NOTIF_CONFIG: Record<string, {
  icon: string; color: string; bg: string; label: string;
}> = {
  connection_request:    { icon: 'person-add',           color: '#A78BFA', bg: '#16102E', label: 'Amicizia'   },
  connection_accepted:   { icon: 'people',               color: '#4ADE80', bg: '#0A1E14', label: 'Amicizia'   },
  group_invitation:      { icon: 'people-circle',        color: '#34D399', bg: '#0A1E14', label: 'Gruppo'     },
  outing_invitation:     { icon: 'calendar',             color: '#FBBF24', bg: '#1A1500', label: 'Uscita'     },
  match_found:           { icon: 'heart',                color: '#F472B6', bg: '#1A0A14', label: 'Match'      },
  badge_earned:          { icon: 'trophy',               color: '#FB923C', bg: '#1A0D00', label: 'Badge'      },
  mission_completed:     { icon: 'checkmark-circle',     color: '#4ADE80', bg: '#0A1E0A', label: 'Missione'   },
  new_message:           { icon: 'chatbubble',           color: '#818CF8', bg: '#0F1030', label: 'Messaggio'  },
  message_request:       { icon: 'chatbubble-ellipses',  color: '#F59E0B', bg: '#1A1200', label: 'Richiesta'  },
  chat_request_accepted: { icon: 'checkmark-done',       color: '#4ADE80', bg: '#0A1E14', label: 'Chat'       },
};

// ── Helpers ────────────────────────────────────────────────────────────────────
const timeAgo = (date: Date) => {
  const diff = Date.now() - new Date(date).getTime();
  const m = Math.floor(diff / 60000);
  const h = Math.floor(diff / 3600000);
  const d = Math.floor(diff / 86400000);
  if (m < 1)   return 'Adesso';
  if (m < 60)  return `${m}m fa`;
  if (h < 24)  return `${h}h fa`;
  if (d === 1) return 'Ieri';
  return `${d}gg fa`;
};

// Tipi che NON devono mai mostrare popup (gestiti dal tab Chat)
const CHAT_NOTIF_TYPES = new Set(['new_message', 'message_request']);

// ── Popup Toast ────────────────────────────────────────────────────────────────
interface RichNotification extends Notification {
  fromUserId?: string;
  fromUserName?: string;
  fromUserAvatar?: string;
  chatId?: string;
  groupId?: string;
  status?: 'accepted' | 'rejected' | null;
}

const PopupToast: React.FC<{
  notif: RichNotification;
  onPress: () => void;
  onDismiss: () => void;
}> = ({ notif, onPress, onDismiss }) => {
  const translateY = useRef(new Animated.Value(-120)).current;
  const opacity    = useRef(new Animated.Value(0)).current;
  const cfg = NOTIF_CONFIG[notif.type] ?? NOTIF_CONFIG.new_message;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(translateY, { toValue: 0, tension: 80, friction: 10, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }),
    ]).start();
    const t = setTimeout(dismiss, 4500);
    return () => clearTimeout(t);
  }, []);

  const dismiss = () => {
    Animated.parallel([
      Animated.timing(translateY, { toValue: -120, duration: 280, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 280, useNativeDriver: true }),
    ]).start(onDismiss);
  };

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 5,
    onPanResponderMove: (_, g) => { if (g.dy < 0) translateY.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if (g.dy < -30) dismiss();
      else Animated.spring(translateY, { toValue: 0, tension: 80, friction: 10, useNativeDriver: true }).start();
    },
  })).current;

  return (
    <Animated.View
      style={[pt.wrap, { transform: [{ translateY }], opacity }]}
      {...panResponder.panHandlers}
    >
      <TouchableOpacity style={pt.inner} onPress={() => { dismiss(); onPress(); }} activeOpacity={0.92}>
        <LinearGradient colors={[cfg.bg, '#0D0D1C']} style={pt.iconBox}>
          {notif.fromUserAvatar ? (
            <Image source={{ uri: notif.fromUserAvatar }} style={pt.avatar} />
          ) : (
            <Ionicons name={cfg.icon as any} size={20} color={cfg.color} />
          )}
        </LinearGradient>
        <View style={pt.content}>
          <Text style={pt.title} numberOfLines={1}>{notif.title}</Text>
          <Text style={pt.body} numberOfLines={2}>{notif.body}</Text>
        </View>
        <TouchableOpacity style={pt.close} onPress={dismiss} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="close" size={15} color="#444" />
        </TouchableOpacity>
      </TouchableOpacity>
      {/* Barra progress auto-dismiss */}
      <View style={pt.progressTrack}>
        <Animated.View style={[pt.progressFill, { backgroundColor: cfg.color }]} />
      </View>
    </Animated.View>
  );
};

const pt = StyleSheet.create({
  wrap:          { position: 'absolute', top: 10, left: 14, right: 14, zIndex: 999 },
  inner:         { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#12121F', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#1E1E38', shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 6 } },
  iconBox:       { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatar:        { width: 44, height: 44, borderRadius: 22 },
  content:       { flex: 1 },
  title:         { fontSize: 14, fontWeight: '700', color: '#F0F0F8' },
  body:          { fontSize: 12, color: '#555568', marginTop: 2, lineHeight: 16 },
  close:         { padding: 4 },
  progressTrack: { height: 2, backgroundColor: '#1A1A30', borderRadius: 1, marginTop: 2, marginHorizontal: 14 },
  progressFill:  { height: '100%', width: '100%', borderRadius: 1, opacity: 0.5 },
});

// ── NotifCard ──────────────────────────────────────────────────────────────────
const NotifCard: React.FC<{
  notif: RichNotification;
  onPress: () => void;
  onAccept?: () => void;
  onReject?: () => void;
  onDelete: () => void;
  accepting?: boolean;
}> = ({ notif, onPress, onAccept, onReject, onDelete, accepting }) => {
  const cfg = NOTIF_CONFIG[notif.type] ?? NOTIF_CONFIG.new_message;
  const slideX  = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(1)).current;
  const scale   = useRef(new Animated.Value(1)).current;

  const isActioned = notif.status === 'accepted' || notif.status === 'rejected';
  const isAccepted = notif.status === 'accepted';
  const isRejected = notif.status === 'rejected';

  const swipeDelete = () => {
    Animated.parallel([
      Animated.timing(slideX,  { toValue: -SCREEN_W, duration: 260, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0, duration: 260, useNativeDriver: true }),
      Animated.timing(scale,   { toValue: 0.95, duration: 260, useNativeDriver: true }),
    ]).start(onDelete);
  };

  const showActions = !isActioned && (
    notif.type === 'connection_request' || notif.type === 'message_request'
  );

  // Testo di stato per quando la notifica è già stata gestita
  const actionedLabel = isAccepted
    ? (notif.type === 'connection_request' ? '✅ Richiesta accettata' : '✅ Chat accettata')
    : isRejected
    ? (notif.type === 'connection_request' ? 'Richiesta rifiutata' : 'Richiesta ignorata')
    : null;

  return (
    <Animated.View style={{ transform: [{ translateX: slideX }, { scale }], opacity }}>
      <TouchableOpacity
        style={[nc.wrap, !notif.isRead && !isActioned && nc.unread, isActioned && nc.actioned]}
        onPress={onPress}
        onLongPress={swipeDelete}
        activeOpacity={0.75}
        delayLongPress={500}
      >
        {!notif.isRead && !isActioned && <View style={nc.dot} />}

        {/* Icona / Avatar */}
        <View style={[nc.iconBox, { backgroundColor: isAccepted ? '#0A1E14' : cfg.bg }]}>
          {notif.fromUserAvatar ? (
            <Image source={{ uri: notif.fromUserAvatar }} style={nc.avatar} />
          ) : (
            <Ionicons
              name={(isAccepted ? 'people' : cfg.icon) as any}
              size={22}
              color={isAccepted ? '#4ADE80' : cfg.color}
            />
          )}
        </View>

        {/* Contenuto */}
        <View style={nc.content}>
          <View style={nc.titleRow}>
            <Text style={[nc.title, isActioned && nc.titleActioned]} numberOfLines={1}>
              {notif.title}
            </Text>
            <Text style={nc.time}>{timeAgo(notif.createdAt)}</Text>
          </View>

          {actionedLabel ? (
            <Text style={[nc.body, isAccepted ? nc.bodyAccepted : nc.bodyRejected]}>
              {actionedLabel}
            </Text>
          ) : (
            <Text style={nc.body} numberOfLines={notif.type === 'message_request' ? 2 : 1}>
              {notif.body}
            </Text>
          )}

          {/* Bottoni azione */}
          {showActions && onAccept && onReject && (
            <View style={nc.actions}>
              {accepting ? (
                <Text style={nc.processing}>Elaborazione…</Text>
              ) : (
                <>
                  <TouchableOpacity style={nc.rejectBtn} onPress={onReject}>
                    <Text style={nc.rejectTxt}>
                      {notif.type === 'message_request' ? 'Ignora' : 'Rifiuta'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={nc.acceptBtn} onPress={onAccept}>
                    <LinearGradient colors={['#7C3AED', '#5B21B6']} style={nc.acceptGrad}>
                      <Text style={nc.acceptTxt}>
                        {notif.type === 'message_request' ? 'Accetta e Rispondi' : 'Accetta'}
                      </Text>
                    </LinearGradient>
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const nc = StyleSheet.create({
  wrap:         { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingHorizontal: 20, paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: C.border, position: 'relative' },
  unread:       { backgroundColor: '#0B0922' },
  actioned:     { opacity: 0.6 },
  dot:          { position: 'absolute', left: 7, top: 22, width: 7, height: 7, borderRadius: 3.5, backgroundColor: C.purpleHi },
  iconBox:      { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', marginTop: 2, flexShrink: 0 },
  avatar:       { width: 46, height: 46, borderRadius: 23 },
  content:      { flex: 1 },
  titleRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 },
  title:        { fontSize: 14.5, fontWeight: '700', color: C.text, flex: 1, marginRight: 8 },
  titleActioned:{ color: '#3A3A5A' },
  time:         { fontSize: 11, color: C.sub, flexShrink: 0 },
  body:         { fontSize: 13, color: '#484868', lineHeight: 18 },
  bodyAccepted: { color: '#4ADE80', fontWeight: '600' },
  bodyRejected: { color: '#383850', fontStyle: 'italic' },
  actions:      { flexDirection: 'row', gap: 10, marginTop: 12 },
  processing:   { fontSize: 12, color: '#444', fontStyle: 'italic' },
  rejectBtn:    { flex: 1, paddingVertical: 9, borderRadius: 12, borderWidth: 1, borderColor: '#20203A', alignItems: 'center' },
  rejectTxt:    { fontSize: 13, fontWeight: '700', color: '#444' },
  acceptBtn:    { flex: 1.5, borderRadius: 12, overflow: 'hidden' },
  acceptGrad:   { paddingVertical: 9, alignItems: 'center' },
  acceptTxt:    { fontSize: 13, fontWeight: '700', color: '#fff' },
});

// ── Section Header ─────────────────────────────────────────────────────────────
const SectionHeader: React.FC<{ label: string; count: number }> = ({ label, count }) => (
  <View style={sh.wrap}>
    <View style={sh.line} />
    <Text style={sh.label}>{label}</Text>
    {count > 0 && <View style={sh.badge}><Text style={sh.badgeTxt}>{count}</Text></View>}
    <View style={sh.line} />
  </View>
);
const sh = StyleSheet.create({
  wrap:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  line:     { flex: 1, height: 1, backgroundColor: '#12122A' },
  label:    { fontSize: 10.5, fontWeight: '800', color: '#30305A', letterSpacing: 1.2 },
  badge:    { backgroundColor: '#1A1040', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2 },
  badgeTxt: { fontSize: 10, fontWeight: '800', color: '#7C3AED' },
});

// ── Main ───────────────────────────────────────────────────────────────────────
export const NotificationsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user } = useAuthStore();
  const { setNotifications, notifications, unreadCount } = useNotificationStore();
  const { removePendingReceived } = useFriendsStore();

  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [accepting, setAccepting]   = useState<string | null>(null);
  const [error, setError]           = useState<string | null>(null);
  const [popupNotif, setPopupNotif] = useState<RichNotification | null>(null);
  const [filter, setFilter]         = useState<'all' | 'messages' | 'social'>('all');

  const prevNotifsRef = useRef<RichNotification[]>([]);
  const appStateRef   = useRef(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', s => { appStateRef.current = s; });
    return () => sub.remove();
  }, []);

  // ── Carica + subscribe ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    setLoading(true);
    loadNotifications(user.id)
      .then(n => { setNotifications(n as any); setLoading(false); })
      .catch(() => { setError('Impossibile caricare le notifiche.'); setLoading(false); });

    const unsub = subscribeToNotifications(user.id, (notifs: any[]) => {
      const prev = prevNotifsRef.current;
      const newest = notifs[0] as RichNotification | undefined;

      // Mostra popup in-app SOLO per notifiche generali (non messaggi)
      // e solo se è effettivamente nuova
      if (
        newest &&
        prev.length > 0 &&
        !prev.find(n => n.id === newest.id) &&
        !CHAT_NOTIF_TYPES.has(newest.type)
      ) {
        setPopupNotif(newest);
      }

      prevNotifsRef.current = notifs as RichNotification[];
      setNotifications(notifs as any);
      setRefreshing(false);
    });
    return unsub;
  }, [user?.id]);

  const onRefresh = useCallback(() => setRefreshing(true), []);

  // ── Accetta amicizia ──────────────────────────────────────────────────────────
  const handleAcceptFriend = async (notif: RichNotification) => {
    if (!user?.id || !notif.fromUserId) return;
    setAccepting(notif.id);
    setError(null);
    try {
      await acceptFriendRequest(notif.fromUserId, user.id);
      await NotificationFactoryExtended.connectionAccepted(
        notif.fromUserId, user.id, user.displayName ?? 'Utente', user.avatarUrl,
      );
      removePendingReceived(notif.fromUserId);
      await markNotificationActioned(notif.id, 'accepted');
    } catch (e: any) {
      setError(e.message ?? 'Errore nell\'accettare la richiesta');
    } finally {
      setAccepting(null);
    }
  };

  const handleRejectFriend = async (notif: RichNotification) => {
    if (!user?.id || !notif.fromUserId) return;
    Alert.alert('Rifiuta richiesta', `Rifiutare la richiesta di ${notif.fromUserName ?? 'questo utente'}?`, [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Rifiuta', style: 'destructive',
        onPress: async () => {
          setAccepting(notif.id);
          try {
            await rejectFriendRequest(notif.fromUserId!, user.id);
            removePendingReceived(notif.fromUserId!);
            await markNotificationActioned(notif.id, 'rejected');
          } catch (e: any) {
            setError(e.message ?? 'Errore');
          } finally {
            setAccepting(null);
          }
        },
      },
    ]);
  };

  // ── Accetta richiesta messaggio ────────────────────────────────────────────────
  const handleAcceptMessage = async (notif: RichNotification) => {
    if (!user?.id || !notif.chatId) return;
    setAccepting(notif.id);
    setError(null);
    try {
      await acceptChatRequest(notif.chatId, user.id);
      if (notif.fromUserId) {
        await NotificationFactoryExtended.chatRequestAccepted(
          notif.fromUserId, user.id, user.displayName ?? 'Utente', notif.chatId, user.avatarUrl,
        );
      }
      await markNotificationActioned(notif.id, 'accepted');
      navigation.navigate('ChatDetail', {
        chatId: notif.chatId,
        chatName: notif.fromUserName ?? 'Chat',
        otherUserId: notif.fromUserId,
        isFriend: false,
      });
    } catch (e: any) {
      setError(e.message ?? 'Errore');
    } finally {
      setAccepting(null);
    }
  };

  const handleIgnoreMessage = async (notif: RichNotification) => {
    if (!user?.id || !notif.chatId) return;
    Alert.alert('Ignora richiesta', 'Ignorare il messaggio di questa persona?', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Ignora', style: 'destructive',
        onPress: async () => {
          setAccepting(notif.id);
          try {
            await rejectChatRequest(notif.chatId!, user.id);
            await markNotificationActioned(notif.id, 'rejected');
          } catch (e: any) {
            setError(e.message ?? 'Errore');
          } finally {
            setAccepting(null);
          }
        },
      },
    ]);
  };

  // ── Tap su notifica ────────────────────────────────────────────────────────────
  const handlePress = useCallback(async (notif: RichNotification) => {
    if (!notif.isRead) markNotificationRead(notif.id).catch(() => {});
    const data = (notif as any).actionData;
    if (!data) return;
    if (data.screen === 'ChatDetail' && data.chatId) {
      navigation.navigate('ChatDetail', {
        chatId: data.chatId,
        chatName: notif.fromUserName ?? 'Chat',
        otherUserId: notif.fromUserId,
      });
    } else if (data.screen === 'UserProfile' && data.params?.userId) {
      navigation.navigate('UserProfile', { userId: data.params.userId });
    } else if (data.screen === 'GroupDetail' && (data.groupId || data.params?.groupId)) {
      navigation.navigate('GroupDetail', { groupId: data.groupId ?? data.params?.groupId });
    }
  }, [navigation]);

  // ── Elimina ────────────────────────────────────────────────────────────────────
  const handleDelete = useCallback(async (id: string) => {
    try { await deleteNotification(id); }
    catch (e: any) { setError(e.message ?? 'Errore'); }
  }, []);

  const handleClearAll = () => {
    if (!user?.id || notifications.length === 0) return;
    Alert.alert('Elimina tutte', 'Eliminare tutte le notifiche?', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Elimina', style: 'destructive',
        onPress: async () => {
          try { await deleteAllNotifications(user.id); }
          catch (e: any) { setError(e.message ?? 'Errore'); }
        },
      },
    ]);
  };

  const handleMarkAllRead = async () => {
    if (!user?.id) return;
    try { await markAllNotificationsRead(user.id); }
    catch (e: any) { setError(e.message ?? 'Errore'); }
  };

  // ── Filtraggio + sezioni ───────────────────────────────────────────────────────
  const allNotifs = notifications as RichNotification[];

  const filtered = allNotifs.filter(n => {
    if (filter === 'messages') return n.type === 'new_message' || n.type === 'message_request' || n.type === 'chat_request_accepted';
    if (filter === 'social')   return n.type === 'connection_request' || n.type === 'connection_accepted' || n.type === 'match_found' || n.type === 'group_invitation';
    return true;
  });

  const unread  = filtered.filter(n => !n.isRead);
  const read    = filtered.filter(n => n.isRead);

  // ── Render ────────────────────────────────────────────────────────────────────
  const renderCard = (notif: RichNotification) => (
    <NotifCard
      key={notif.id}
      notif={notif}
      accepting={accepting === notif.id}
      onPress={() => handlePress(notif)}
      onAccept={
        notif.type === 'connection_request' ? () => handleAcceptFriend(notif)
        : notif.type === 'message_request'  ? () => handleAcceptMessage(notif)
        : undefined
      }
      onReject={
        notif.type === 'connection_request' ? () => handleRejectFriend(notif)
        : notif.type === 'message_request'  ? () => handleIgnoreMessage(notif)
        : undefined
      }
      onDelete={() => handleDelete(notif.id)}
    />
  );

  return (
    <SafeAreaView style={s.safe} edges={['top']}>

      {/* Popup toast in-app */}
      {popupNotif && (
        <PopupToast
          notif={popupNotif}
          onPress={() => handlePress(popupNotif)}
          onDismiss={() => setPopupNotif(null)}
        />
      )}

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={22} color={C.purpleHi} />
        </TouchableOpacity>
        <View style={s.headerCenter}>
          <Text style={s.title}>Notifiche</Text>
          {unreadCount > 0 && (
            <View style={s.unreadBadge}>
              <Text style={s.unreadBadgeTxt}>{unreadCount}</Text>
            </View>
          )}
        </View>
        <View style={s.headerActions}>
          {unreadCount > 0 && (
            <TouchableOpacity style={s.actionBtn} onPress={handleMarkAllRead}>
              <Ionicons name="checkmark-done" size={18} color={C.purpleHi} />
            </TouchableOpacity>
          )}
          {notifications.length > 0 && (
            <TouchableOpacity style={[s.actionBtn, s.actionBtnRed]} onPress={handleClearAll}>
              <Ionicons name="trash-outline" size={17} color={C.red} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Errore */}
      {error && (
        <View style={s.errorBar}>
          <Ionicons name="warning-outline" size={13} color={C.red} />
          <Text style={s.errorText} numberOfLines={2}>{error}</Text>
          <TouchableOpacity onPress={() => setError(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={13} color={C.red} />
          </TouchableOpacity>
        </View>
      )}

      {/* Filtri */}
      <View style={s.filters}>
        {([
          { key: 'all',      label: 'Tutte'      },
          { key: 'social',   label: '👥 Sociale'  },
          { key: 'messages', label: '💬 Messaggi' },
        ] as { key: typeof filter; label: string }[]).map(({ key, label }) => (
          <TouchableOpacity
            key={key}
            style={[s.pill, filter === key && s.pillOn]}
            onPress={() => setFilter(key)}
            activeOpacity={0.75}
          >
            <Text style={[s.pillTxt, filter === key && s.pillTxtOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 110, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={C.purple} />}
      >
        {loading ? (
          <View style={s.center}>
            <Ionicons name="notifications-outline" size={36} color="#1E1E38" />
            <Text style={s.loaderTxt}>Caricamento…</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={s.empty}>
            <LinearGradient colors={['#120E24', '#0A0818']} style={s.emptyIcon}>
              <Ionicons name="notifications-off-outline" size={40} color="#2A2A48" />
            </LinearGradient>
            <Text style={s.emptyTitle}>Nessuna notifica</Text>
            <Text style={s.emptySub}>
              {filter !== 'all'
                ? 'Nessuna notifica in questa categoria'
                : 'Sei in pari con tutto 👍'}
            </Text>
          </View>
        ) : (
          <>
            {unread.length > 0 && (
              <>
                <SectionHeader label="NON LETTE" count={unread.length} />
                {unread.map(renderCard)}
              </>
            )}
            {read.length > 0 && (
              <>
                <SectionHeader label="LETTE" count={0} />
                {read.map(renderCard)}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:            { flex: 1, backgroundColor: C.bg },

  header:          { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 6, paddingBottom: 12, gap: 10 },
  backBtn:         { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  headerCenter:    { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  title:           { fontSize: 24, fontWeight: '900', color: C.text, letterSpacing: -0.5 },
  unreadBadge:     { backgroundColor: C.purple, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  unreadBadgeTxt:  { fontSize: 11, fontWeight: '800', color: '#fff' },
  headerActions:   { flexDirection: 'row', gap: 7 },
  actionBtn:       { width: 36, height: 36, borderRadius: 18, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  actionBtnRed:    { backgroundColor: '#120606', borderColor: '#2A1010' },

  errorBar:        { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#140606', borderWidth: 1, borderColor: '#281010', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 14, marginBottom: 8 },
  errorText:       { flex: 1, fontSize: 12, color: C.red },

  filters:         { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 6 },
  pill:            { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  pillOn:          { backgroundColor: C.purpleD, borderColor: C.purple + '60' },
  pillTxt:         { fontSize: 13, fontWeight: '600', color: C.sub },
  pillTxtOn:       { color: C.purpleHi },

  center:          { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 80, gap: 12 },
  loaderTxt:       { fontSize: 13, color: '#252540', fontWeight: '600' },

  empty:           { alignItems: 'center', paddingTop: 80, paddingHorizontal: 40, gap: 14 },
  emptyIcon:       { width: 90, height: 90, borderRadius: 45, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  emptyTitle:      { fontSize: 18, fontWeight: '800', color: '#2A2A4A', letterSpacing: -0.3 },
  emptySub:        { fontSize: 13, color: '#1A1A30', textAlign: 'center', lineHeight: 20 },
});

export default NotificationsScreen;