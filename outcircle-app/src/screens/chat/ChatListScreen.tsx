// ChatListScreen.tsx — v8 Premium
// ✅ Chat row più leggibili con testo preview visibile
// ✅ Header riprogettato con counter messaggi non letti
// ✅ Avatar con ring colorato per utenti online
// ✅ Timestamp con chip per messaggi recenti
// ✅ Sezione richieste con design distinto
// ✅ Empty state premium con gradiente
// ✅ Swipe actions più moderne
// ✅ Pill filtri aggiornate

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList, Modal,
  Image, TextInput, RefreshControl, Alert,
  StatusBar, Animated, PanResponder, Vibration,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuthStore, useChatUnreadStore } from '@store';
import {
  subscribeToChats, markChatAsRead,
  updateChatParticipantInfo,
  deleteChatForMe, setChatArchived,
} from '@services/firebase/chatService';
import { getCachedArchivedRooms, getCachedRooms, getDeletedRoomIds, getDeletedRoomsMap } from '@services/chat/chatCacheService';
import { subscribeToPresence } from '@services/chat/presenceService';
import { ProfileService } from '@services/firebase';
import type { ChatRoom } from '@services/firebase/chatService';
import type { User } from '@types';
import { pal } from '@utils/avatarColors';

interface Props { navigation: any }

// ─── Design Tokens ────────────────────────────────────────────────────────────
const C = {
  bg:          '#06060D',
  surface:     '#0C0C18',
  card:        '#0F0F1C',
  cardUnread:  '#10101F',
  border:      'rgba(255,255,255,0.05)',
  borderSub:   'rgba(255,255,255,0.03)',
  purple:      '#7C3AED',
  purpleHi:    '#9D5FF5',
  purpleGlow:  'rgba(124,58,237,0.18)',
  purpleEdge:  'rgba(124,58,237,0.35)',
  purpleSoft:  'rgba(157,95,245,0.12)',
  green:       '#22D97A',
  greenGlow:   'rgba(34,217,122,0.25)',
  text:        '#EEEEFF',
  textSub:     '#888',
  textDim:     '#3A3A5C',
  red:         '#F87171',
  amber:       '#FBBF24',
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
const timeAgo = (d?: Date): string => {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  const m  = Math.floor(diff / 60000);
  const h  = Math.floor(diff / 3600000);
  const dd = Math.floor(diff / 86400000);
  if (m < 1)    return 'ora';
  if (m < 60)   return `${m}m`;
  if (h < 24)   return `${h}h`;
  if (dd === 1) return 'Ieri';
  return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
};

const isRecent = (d?: Date): boolean => {
  if (!d) return false;
  return Date.now() - new Date(d).getTime() < 3600000; // < 1h
};

const msgPreview = (type?: string, text?: string): string => {
  if (type === 'image')    return '📷 Foto';
  if (type === 'video')    return '📹 Video';
  if (type === 'audio')    return '🎤 Vocale';
  if (type === 'file')     return '📎 File';
  if (type === 'location') return '📍 Posizione';
  return text ?? '';
};

// ─── Avatar ──────────────────────────────────────────────────────────────────
const Avatar: React.FC<{
  name: string; photo?: string | null; size?: number;
  isGroup?: boolean; uid?: string; emoji?: string;
  isOnline?: boolean; onPress?: () => void;
}> = ({ name, photo, size = 52, isGroup, uid, emoji, isOnline, onPress }) => {
  const [imgErr, setImgErr] = useState(false);
  const colors = pal(uid ?? name);
  const initials = (name || '?')
    .split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

  const inner = photo && !imgErr ? (
    <Image
      source={{ uri: photo }}
      style={{ width: size, height: size, borderRadius: size / 2 }}
      onError={() => setImgErr(true)}
    />
  ) : (
    <LinearGradient
      colors={isGroup ? ['#1E3A5F', '#1D4ED8'] : colors}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}
    >
      {isGroup && emoji
        ? <Text style={{ fontSize: size * 0.42 }}>{emoji}</Text>
        : isGroup
          ? <Ionicons name="people" size={size * 0.44} color="#93C5FD" />
          : <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.38 }}>{initials}</Text>
      }
    </LinearGradient>
  );

  const wrapper = (
    <View style={{ position: 'relative' }}>
      {/* Ring online */}
      {isOnline && (
        <View style={{
          position: 'absolute', inset: -2,
          width: size + 4, height: size + 4,
          borderRadius: (size + 4) / 2,
          borderWidth: 2, borderColor: C.green,
          zIndex: 1,
        }} />
      )}
      {inner}
    </View>
  );

  if (!onPress) return wrapper;
  return <TouchableOpacity onPress={onPress} activeOpacity={0.75}>{wrapper}</TouchableOpacity>;
};

// ─── UnreadBadge ─────────────────────────────────────────────────────────────
const UnreadBadge: React.FC<{ count: number }> = ({ count }) => {
  const scale = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(scale, { toValue: 1, friction: 5, tension: 200, useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View style={[ub.badge, { transform: [{ scale }] }]}>
      <Text style={ub.txt}>{count > 99 ? '99+' : count}</Text>
    </Animated.View>
  );
};
const ub = StyleSheet.create({
  badge: { minWidth: 22, height: 22, borderRadius: 11, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  txt:   { fontSize: 11, fontWeight: '800', color: '#fff' },
});

// ─── ChatRow ─────────────────────────────────────────────────────────────────
const ChatRow: React.FC<{
  room: ChatRoom; myId: string; otherUser?: User | null;
  onPress: () => void; onAvatarPress: () => void; index: number;
  onLongPress?: () => void;
}> = ({ room, myId, otherUser, onPress, onAvatarPress, index, onLongPress }) => {
  const isGroup   = room.type === 'group';
  const isEventChat = room.id.startsWith('event_');
  const isRequest = room.requestStatus?.[myId] === 'pending';
  const otherId   = isGroup ? undefined : room.participants.find(p => p !== myId);
  const [isOnline, setIsOnline] = useState(false);
  const rowAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(rowAnim, {
      toValue: 1, duration: 260, delay: Math.min(index * 30, 300), useNativeDriver: true,
    }).start();
  }, []);

  useEffect(() => {
    if (isGroup || !otherId) return;
    const unsub = subscribeToPresence(otherId, p => setIsOnline(p.online));
    return unsub;
  }, [otherId, isGroup]);

  const name  = isGroup
    ? (isEventChat ? `🎉 ${room.groupName ?? 'Chat evento'}` : (room.groupName ?? 'Gruppo'))
    : (otherUser?.displayName ?? room.participantNames?.[otherId ?? ''] ?? 'Utente');
  const photo = isGroup
    ? room.groupAvatar
    : (otherUser?.avatarUrl ?? room.participantPhotos?.[otherId ?? '']);

  const unread     = room.unreadCount?.[myId] ?? 0;
  const hasUnread  = unread > 0;
  const isMine     = room.lastSenderId === myId;
  const rawPreview = msgPreview(room.lastMessageType, room.lastMessage);
  const preview    = rawPreview || (isGroup ? '' : 'Nuova conversazione');
  const senderPrefix = isGroup && rawPreview && room.lastSenderId
    ? (room.lastSenderId === myId ? 'Tu: ' : `${room.participantNames?.[room.lastSenderId]?.split(' ')[0] ?? ''}: `)
    : '';

  return (
    <Animated.View style={{
      opacity: rowAnim,
      transform: [{ translateY: rowAnim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
    }}>
      <TouchableOpacity
        style={[
          cr.row,
          hasUnread && cr.rowUnread,
          isRequest && cr.rowRequest,
        ]}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={350}
        activeOpacity={0.72}
      >
        {/* Accent bar richieste */}
        {isRequest && <View style={cr.requestBar} />}

        {/* Avatar */}
        <View style={cr.avatarWrap}>
          <Avatar
            name={name} photo={photo} size={52}
            isGroup={isGroup} uid={otherId ?? room.id}
            isOnline={!isGroup && isOnline}
            onPress={onAvatarPress}
          />
          {isRequest && (
            <View style={cr.badgeDot}>
              <Ionicons name="lock-closed" size={7} color="#fff" />
            </View>
          )}
          {isGroup && !isRequest && (
            <View style={[cr.badgeDot, { backgroundColor: isEventChat ? '#A78BFA' : '#1D4ED8' }]}>
              <Ionicons name={isEventChat ? 'megaphone' : 'people'} size={7} color="#fff" />
            </View>
          )}
        </View>

        {/* Corpo */}
        <View style={cr.body}>
          {/* Riga 1: nome + timestamp */}
          <View style={cr.row1}>
            <Text style={[cr.name, hasUnread && cr.nameUnread]} numberOfLines={1}>
              {name}
            </Text>
            <View style={[cr.timePill, hasUnread && cr.timePillUnread]}>
              <Text style={[cr.time, hasUnread && cr.timeUnread]}>
                {timeAgo(room.lastMessageAt)}
              </Text>
            </View>
          </View>

          {/* Riga 2: preview + badge */}
          <View style={cr.row2}>
            <View style={cr.previewRow}>
              {isMine && !isRequest && (
                <Ionicons
                  name="checkmark-done"
                  size={14}
                  color={hasUnread ? C.purpleHi : C.textDim}
                  style={{ marginRight: 3, flexShrink: 0 }}
                />
              )}
              <Text
                style={[cr.preview, hasUnread && cr.previewUnread]}
                numberOfLines={1}
              >
                {isRequest ? '🔒 Richiesta messaggio' : (senderPrefix + preview)}
              </Text>
            </View>
            {hasUnread && <UnreadBadge count={unread} />}
          </View>
        </View>
      </TouchableOpacity>
    </Animated.View>
  );
};

const cr = StyleSheet.create({
  row:          { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 13, marginHorizontal: 10, borderRadius: 20, marginVertical: 2 },
  rowUnread:    { backgroundColor: 'rgba(124,58,237,0.07)', borderWidth: 1, borderColor: 'rgba(124,58,237,0.12)' },
  rowRequest:   { backgroundColor: 'rgba(124,58,237,0.06)', borderWidth: 1, borderColor: 'rgba(124,58,237,0.25)' },
  requestBar:   { position: 'absolute', left: 7, top: 12, bottom: 12, width: 3, borderRadius: 2, backgroundColor: C.purple },
  avatarWrap:   { flexShrink: 0 },
  badgeDot:     { position: 'absolute', bottom: -2, right: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: C.bg },
  body:         { flex: 1, minWidth: 0 },

  row1:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 },
  name:         { fontSize: 15, fontWeight: '500', color: '#5A5A80', flex: 1, marginRight: 8 },
  nameUnread:   { color: '#F0EEFF', fontWeight: '700' },

  timePill:     { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8, backgroundColor: 'transparent' },
  timePillUnread:{ backgroundColor: C.purpleSoft },
  time:         { fontSize: 11, fontWeight: '600', color: '#2E2E4A' },
  timeUnread:   { color: C.purpleHi },

  row2:         { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewRow:   { flex: 1, flexDirection: 'row', alignItems: 'center', marginRight: 8, minWidth: 0 },
  preview:      { fontSize: 13, color: '#252540', flex: 1 },
  previewUnread:{ color: '#7070A8', fontWeight: '500' },
});

// ─── Divider sottile ─────────────────────────────────────────────────────────
const Sep = () => (
  <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.025)', marginLeft: 94, marginRight: 24 }} />
);

// ─── SwipeableChatRow ─────────────────────────────────────────────────────────
const SWIPE_THRESHOLD = 80;
const ACTION_WIDTH    = 72;

const SwipeableChatRow: React.FC<{
  room: ChatRoom; myId: string; otherUser?: User | null;
  onPress: () => void; onAvatarPress: () => void; index: number;
  onDelete: () => void; onArchive: () => void; onLongPress?: () => void;
  archiveLabel?: string;
}> = ({ room, myId, otherUser, onPress, onAvatarPress, index, onDelete, onArchive, onLongPress, archiveLabel = 'Archivia' }) => {
  const translateX = React.useRef(new Animated.Value(0)).current;
  const rowHeight  = React.useRef(new Animated.Value(1)).current;

  const close = () => Animated.spring(translateX, { toValue: 0, useNativeDriver: true, tension: 80 }).start();

  const panResponder = React.useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => {
      if (g.dx < 0) translateX.setValue(Math.max(g.dx, -ACTION_WIDTH * 2 - 20));
    },
    onPanResponderRelease: (_, g) => {
      if (g.dx < -SWIPE_THRESHOLD) {
        Animated.spring(translateX, { toValue: -ACTION_WIDTH * 2, useNativeDriver: true, tension: 80 }).start();
        Vibration.vibrate(10);
      } else {
        close();
      }
    },
  })).current;

  const handleDelete = () => {
    Alert.alert(
      'Elimina chat',
      'Eliminare la conversazione? I messaggi verranno rimossi anche dalla cache locale.',
      [
        { text: 'Annulla', style: 'cancel', onPress: close },
        { text: 'Elimina', style: 'destructive', onPress: () => {
          Animated.parallel([
            Animated.timing(translateX, { toValue: -500, duration: 200, useNativeDriver: true }),
            Animated.timing(rowHeight,  { toValue: 0,    duration: 220, useNativeDriver: false }),
          ]).start(() => onDelete());
        }},
      ],
    );
  };

  const handleArchive = () => {
    Animated.parallel([
      Animated.timing(translateX, { toValue: -500, duration: 200, useNativeDriver: true }),
      Animated.timing(rowHeight,  { toValue: 0,    duration: 220, useNativeDriver: false }),
    ]).start(() => { onArchive(); close(); });
  };

  return (
    <Animated.View style={{
      maxHeight: rowHeight.interpolate({ inputRange: [0, 1], outputRange: [0, 100] }),
      overflow: 'hidden',
    }}>
      <View style={{ overflow: 'hidden' }}>
        {/* Pulsanti swipe */}
        <View style={sw.actionsContainer}>
          <TouchableOpacity style={[sw.actionBtn, sw.archiveBtn]} onPress={handleArchive}>
            <View style={sw.actionIconWrap}>
              <Ionicons name={archiveLabel === 'Disarchivia' ? 'arrow-up-circle-outline' : 'archive-outline'} size={20} color="#fff" />
            </View>
            <Text style={sw.actionTxt}>{archiveLabel}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[sw.actionBtn, sw.deleteBtn]} onPress={handleDelete}>
            <View style={sw.actionIconWrap}>
              <Ionicons name="trash-outline" size={20} color="#fff" />
            </View>
            <Text style={sw.actionTxt}>Elimina</Text>
          </TouchableOpacity>
        </View>

        {/* Riga chat */}
        <Animated.View
          style={{ backgroundColor: C.bg, transform: [{ translateX }] }}
          {...panResponder.panHandlers}
        >
          <ChatRow
            room={room} myId={myId} index={index}
            otherUser={otherUser}
            onPress={() => { close(); onPress(); }}
            onAvatarPress={() => { close(); onAvatarPress(); }}
            onLongPress={onLongPress}
          />
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const sw = StyleSheet.create({
  actionsContainer: { position: 'absolute', right: 0, top: 0, bottom: 0, width: ACTION_WIDTH * 2, flexDirection: 'row' },
  actionBtn:        { width: ACTION_WIDTH, alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionIconWrap:   { width: 36, height: 36, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.15)', alignItems: 'center', justifyContent: 'center' },
  archiveBtn:       { backgroundColor: '#1D4ED8' },
  deleteBtn:        { backgroundColor: '#B91C1C', borderTopRightRadius: 18, borderBottomRightRadius: 18 },
  actionTxt:        { fontSize: 10.5, color: 'rgba(255,255,255,0.85)', fontWeight: '700' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────
export const ChatListScreen: React.FC<Props> = ({ navigation }) => {
  const { user } = useAuthStore();
  const myId = user?.id ?? '';
  const { setChatUnreadCount } = useChatUnreadStore();

  const [rooms, setRooms]               = useState<ChatRoom[]>([]);
  const [profiles, setProfiles]         = useState<Map<string, User>>(new Map());
  const [filter, setFilter]             = useState<'all' | 'groups' | 'direct'>('all');
  const [search, setSearch]             = useState('');
  const [searchActive, setSearchActive] = useState(false);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState<string | null>(null);
  const [refreshing, setRefreshing]     = useState(false);
  const [archivedRooms, setArchivedRooms] = useState<ChatRoom[]>([]);
  const [showArchived, setShowArchived]   = useState(false);
  const [selectedIds, setSelectedIds]     = useState<Set<string>>(new Set());
  const [selectionContext, setSelectionContext] = useState<'normal' | 'archived'>('normal');
  const isSelecting = selectedIds.size > 0;

  const fetchedIds       = useRef<Set<string>>(new Set());
  const lastOpenedChatId = useRef<string | null>(null);
  const headerAnim       = useRef(new Animated.Value(0)).current;
  const deletedAtRef     = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    Animated.timing(headerAnim, { toValue: 1, duration: 380, useNativeDriver: true }).start();
  }, []);

  useFocusEffect(useCallback(() => {
    if (lastOpenedChatId.current && myId) {
      markChatAsRead(lastOpenedChatId.current, myId).catch(() => {});
      lastOpenedChatId.current = null;
    }
  }, [myId]));

  const loadArchived = useCallback(async () => {
    if (!myId) return;
    const archived = await getCachedArchivedRooms(myId);
    setArchivedRooms(archived);
  }, [myId]);

  useEffect(() => { loadArchived(); }, [loadArchived]);

  useEffect(() => {
    getDeletedRoomsMap().then(map => {
      map.forEach((ts, id) => deletedAtRef.current.set(id, ts));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!myId) return;
    getCachedRooms(myId).then(cached => {
      if (cached.length > 0) {
        setRooms(cached.filter(room => !deletedAtRef.current.has(room.id)));
        setLoading(false);
      }
    }).catch(() => {});

    const unsub = subscribeToChats(
      myId,
      r => {
        const filtered = r.filter(room => {
          const deletedAt = deletedAtRef.current.get(room.id);
          if (!deletedAt) return true;
          const lastMsgTs = room.lastMessageAt?.getTime() ?? 0;
          if (lastMsgTs > deletedAt) { deletedAtRef.current.delete(room.id); return true; }
          return false;
        });
        setRooms(filtered);
        setLoading(false);
        setError(null);
        setRefreshing(false);
      },
      e => { setError(e.message); setLoading(false); setRefreshing(false); },
    );
    const silentTimer = setTimeout(() => setLoading(false), 300);
    return () => { unsub(); clearTimeout(silentTimer); };
  }, [myId]);

  useEffect(() => {
    if (!refreshing) return;
    const t = setTimeout(() => setRefreshing(false), 2000);
    return () => clearTimeout(t);
  }, [refreshing]);

  const [showNewModal, setShowNewModal] = useState(false);

  useEffect(() => {
    const toFetch = rooms
      .filter(r => r.type === '1-1')
      .map(r => r.participants.find(p => p !== myId))
      .filter((id): id is string => !!id && !fetchedIds.current.has(id));
    if (!toFetch.length) return;
    toFetch.forEach(id => fetchedIds.current.add(id));
    ProfileService.getUserProfiles(toFetch).then(list => {
      setProfiles(prev => {
        const next = new Map(prev);
        list.forEach(p => next.set(p.id, p));
        return next;
      });
      list.forEach(p => {
        rooms
          .filter(r => r.type === '1-1' && r.participants.includes(p.id) && !r.participantNames?.[p.id])
          .forEach(r => {
            updateChatParticipantInfo(r.id, p.id, p.displayName ?? '', p.avatarUrl).catch(() => {});
            if (user?.id && !r.participantNames?.[user.id]) {
              updateChatParticipantInfo(r.id, user.id, user.displayName ?? '', user.avatarUrl).catch(() => {});
            }
          });
      });
    }).catch(() => {});
  }, [rooms, myId]);

  const handleDeleteChat = async (room: ChatRoom) => {
    if (!myId) return;
    const now = Date.now();
    deletedAtRef.current.set(room.id, now);
    setRooms(prev => prev.filter(r => r.id !== room.id));
    setArchivedRooms(prev => prev.filter(r => r.id !== room.id));
    try { await deleteChatForMe(room.id, myId); }
    catch (e: any) { deletedAtRef.current.delete(room.id); setError(e.message ?? 'Impossibile eliminare.'); }
  };

  const handleArchiveChat = async (room: ChatRoom) => {
    try {
      await setChatArchived(room.id, true);
      setRooms(prev => prev.filter(r => r.id !== room.id));
      setArchivedRooms(prev => [room, ...prev]);
    } catch {}
  };

  const handleUnarchiveChat = async (room: ChatRoom) => {
    try {
      await setChatArchived(room.id, false);
      setArchivedRooms(prev => prev.filter(r => r.id !== room.id));
      setRooms(prev => [room, ...prev].sort((a, b) =>
        (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0)
      ));
    } catch {}
  };

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const deleteSelected = () => {
    if (!myId || selectedIds.size === 0) return;
    Alert.alert(
      `Elimina ${selectedIds.size} chat`,
      'Le conversazioni verranno eliminate solo per te.',
      [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Elimina', style: 'destructive', onPress: async () => {
          const ids = Array.from(selectedIds);
          const now = Date.now();
          setSelectedIds(new Set());
          ids.forEach(id => deletedAtRef.current.set(id, now));
          setRooms(prev => prev.filter(r => !ids.includes(r.id)));
          setArchivedRooms(prev => prev.filter(r => !ids.includes(r.id)));
          for (const id of ids) await deleteChatForMe(id, myId).catch(() => deletedAtRef.current.delete(id));
        }},
      ],
    );
  };

  const openChat = (room: ChatRoom) => {
    const isGroup   = room.type === 'group';
    const otherId   = isGroup ? undefined : room.participants.find(p => p !== myId);
    const otherUser = otherId ? profiles.get(otherId) : undefined;
    const chatName  = isGroup
      ? (room.groupName ?? 'Gruppo')
      : (otherUser?.displayName ?? room.participantNames?.[otherId ?? ''] ?? 'Chat');
    const avatar = otherUser?.avatarUrl ?? room.participantPhotos?.[otherId ?? ''];
    const myReq  = room.requestStatus?.[myId];
    const their  = otherId ? room.requestStatus?.[otherId] : undefined;
    lastOpenedChatId.current = room.id;
    navigation.navigate('ChatDetail', {
      chatId: room.id, chatName, isGroup, otherUserId: otherId,
      otherUserAvatar: avatar, isFriend: myReq === 'accepted' && their === 'accepted',
    });
    markChatAsRead(room.id, myId).catch(() => {});
  };

  const openProfile = (room: ChatRoom) => {
    if (room.type === 'group') { if (room.groupId) navigation.navigate('GroupDetail', { groupId: room.groupId }); return; }
    const otherId = room.participants.find(p => p !== myId);
    if (otherId) navigation.navigate('UserProfile', { userId: otherId });
  };

  const filtered = rooms.filter(r => {
    if (filter === 'groups' && r.type !== 'group') return false;
    if (filter === 'direct' && r.type !== '1-1') return false;
    if (search.trim()) {
      const q   = search.toLowerCase();
      const uid = r.type === '1-1' ? r.participants.find(p => p !== myId) : undefined;
      const up  = uid ? profiles.get(uid) : undefined;
      const n   = (r.type === 'group'
        ? (r.groupName ?? '')
        : (up?.displayName ?? r.participantNames?.[uid ?? ''] ?? '')
      ).toLowerCase();
      return n.includes(q) || (r.lastMessage ?? '').toLowerCase().includes(q);
    }
    return true;
  });

  const requests = filtered.filter(r => r.requestStatus?.[myId] === 'pending');
  const normal   = filtered.filter(r => r.requestStatus?.[myId] !== 'pending');
  const allItems = [...requests, ...normal];
  const totalUnread = rooms.reduce((acc, r) => acc + (r.unreadCount?.[myId] ?? 0), 0);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* ── Header ── */}
      <Animated.View style={[s.header, {
        opacity: headerAnim,
        transform: [{ translateY: headerAnim.interpolate({ inputRange: [0, 1], outputRange: [-10, 0] }) }],
      }]}>
        {isSelecting ? (
          <>
            <TouchableOpacity style={s.hBtn} onPress={() => setSelectedIds(new Set())}>
              <Ionicons name="close" size={20} color={C.text} />
            </TouchableOpacity>
            <Text style={s.selTitle}>{selectedIds.size} selezionat{selectedIds.size === 1 ? 'a' : 'e'}</Text>
            <View style={s.headerActions}>
              <TouchableOpacity style={s.hBtn} onPress={() => {
                const ids = Array.from(selectedIds);
                setSelectedIds(new Set());
                if (selectionContext === 'archived') {
                  ids.forEach(id => { const r = archivedRooms.find(x => x.id === id); if (r) handleUnarchiveChat(r); });
                } else {
                  ids.forEach(id => { const r = rooms.find(x => x.id === id); if (r) handleArchiveChat(r); });
                }
              }}>
                <Ionicons name={selectionContext === 'archived' ? 'arrow-up-circle-outline' : 'archive-outline'} size={20} color="#60A5FA" />
              </TouchableOpacity>
              <TouchableOpacity style={s.hBtn} onPress={deleteSelected}>
                <Ionicons name="trash-outline" size={20} color={C.red} />
              </TouchableOpacity>
            </View>
          </>
        ) : searchActive ? (
          <View style={s.searchBox}>
            <Ionicons name="search" size={16} color={C.purpleHi} />
            <TextInput
              style={s.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Cerca chat o persone…"
              placeholderTextColor="#3A3A5C"
              autoFocus
              selectionColor={C.purple}
            />
            <TouchableOpacity onPress={() => { setSearchActive(false); setSearch(''); }}>
              <Ionicons name="close-circle" size={18} color="#3A3A5C" />
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={s.headerLeft}>
              <Text style={s.title}>Messaggi</Text>
              {totalUnread > 0 ? (
                <View style={s.unreadPill}>
                  <View style={s.unreadDot} />
                  <Text style={s.unreadTxt}>{totalUnread} non {totalUnread === 1 ? 'letto' : 'letti'}</Text>
                </View>
              ) : (
                <Text style={s.subtitle}>Le tue conversazioni</Text>
              )}
            </View>
            <View style={s.headerActions}>
              <TouchableOpacity style={s.hBtn} onPress={() => setSearchActive(true)}>
                <Ionicons name="search-outline" size={18} color={C.textSub} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.hBtn, filter === 'groups' && s.hBtnActive]}
                onPress={() => setFilter(f => f === 'groups' ? 'all' : 'groups')}
              >
                <Ionicons name="people-outline" size={18} color={filter === 'groups' ? C.purpleHi : C.textSub} />
              </TouchableOpacity>
              <TouchableOpacity style={[s.hBtn, s.hBtnCompose]} onPress={() => setShowNewModal(true)}>
                <Ionicons name="create-outline" size={19} color="#fff" />
              </TouchableOpacity>
            </View>
          </>
        )}
      </Animated.View>

      {/* Errore */}
      {error && (
        <View style={s.errBar}>
          <Ionicons name="warning-outline" size={13} color={C.red} />
          <Text style={s.errTxt}>{error}</Text>
          <TouchableOpacity onPress={() => setError(null)}>
            <Ionicons name="close" size={13} color={C.red} />
          </TouchableOpacity>
        </View>
      )}

      {/* ── Filtri pill ── */}
      <View style={s.pills}>
        {([
          { key: 'all',    label: 'Tutti',   icon: 'chatbubbles-outline' },
          { key: 'groups', label: 'Gruppi',  icon: 'people-outline'      },
          { key: 'direct', label: 'Diretti', icon: 'chatbubble-outline'  },
        ] as { key: 'all' | 'groups' | 'direct'; label: string; icon: string }[]).map(({ key, label, icon }) => {
          const active = filter === key;
          return (
            <TouchableOpacity key={key} style={[s.pill, active && s.pillOn]} onPress={() => setFilter(key)} activeOpacity={0.75}>
              <Ionicons name={icon as any} size={13} color={active ? '#fff' : C.textSub} />
              <Text style={[s.pillTxt, active && s.pillTxtOn]}>{label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* ── Lista ── */}
      {!loading && (
        <FlatList
          data={allItems}
          keyExtractor={r => r.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 110, flexGrow: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadArchived(); }} tintColor={C.purple} />}
          ItemSeparatorComponent={Sep}
          ListHeaderComponent={
            requests.length > 0 ? (
              <View style={s.sectionHdr}>
                <View style={s.sectionDot} />
                <Text style={s.sectionTxt}>RICHIESTE MESSAGGIO</Text>
                <View style={s.sectionBadge}>
                  <Text style={s.sectionBadgeTxt}>{requests.length}</Text>
                </View>
              </View>
            ) : null
          }
          renderItem={({ item, index }) => {
            const otherId    = item.type === '1-1' ? item.participants.find(p => p !== myId) : undefined;
            const isSelected = selectedIds.has(item.id);
            const handleLongPress = () => { Vibration.vibrate(30); setSelectionContext('normal'); toggleSelect(item.id); };
            return (
              <View style={isSelected ? s.rowSelected : undefined}>
                {isSelected && (
                  <View style={s.checkWrap}>
                    <View style={s.checkCircle}>
                      <Ionicons name="checkmark" size={13} color="#fff" />
                    </View>
                  </View>
                )}
                {!isSelecting ? (
                  <SwipeableChatRow
                    room={item} myId={myId} index={index}
                    otherUser={otherId ? (profiles.get(otherId) ?? null) : null}
                    onPress={() => openChat(item)}
                    onAvatarPress={search.trim() ? () => openChat(item) : () => openProfile(item)}
                    onDelete={() => handleDeleteChat(item)}
                    onArchive={() => handleArchiveChat(item)}
                    onLongPress={handleLongPress}
                  />
                ) : (
                  <View style={{ paddingLeft: 36 }}>
                    <ChatRow
                      room={item} myId={myId} index={index}
                      otherUser={otherId ? (profiles.get(otherId) ?? null) : null}
                      onPress={() => toggleSelect(item.id)}
                      onAvatarPress={() => toggleSelect(item.id)}
                      onLongPress={handleLongPress}
                    />
                  </View>
                )}
              </View>
            );
          }}
          ListFooterComponent={
            archivedRooms.length > 0 ? (
              <View>
                <TouchableOpacity style={s.archiveToggle} onPress={() => setShowArchived(v => !v)}>
                  <View style={s.archiveToggleLeft}>
                    <View style={s.archiveIconBox}>
                      <Ionicons name="archive-outline" size={15} color={C.textSub} />
                    </View>
                    <Text style={s.archiveToggleTxt}>Archiviate</Text>
                    <View style={s.archiveCount}>
                      <Text style={s.archiveCountTxt}>{archivedRooms.length}</Text>
                    </View>
                  </View>
                  <Ionicons name={showArchived ? 'chevron-up' : 'chevron-down'} size={14} color={C.textSub} />
                </TouchableOpacity>
                {showArchived && archivedRooms.map((item, index) => {
                  const otherId = item.type === '1-1' ? item.participants.find(p => p !== myId) : undefined;
                  return (
                    <SwipeableChatRow
                      key={item.id}
                      room={item} myId={myId} index={index}
                      otherUser={otherId ? (profiles.get(otherId) ?? null) : null}
                      onPress={() => openChat(item)}
                      onAvatarPress={() => openProfile(item)}
                      onDelete={() => handleDeleteChat(item)}
                      onArchive={() => handleUnarchiveChat(item)}
                      archiveLabel="Disarchivia"
                      onLongPress={() => { Vibration.vibrate(30); setSelectionContext('archived'); toggleSelect(item.id); }}
                    />
                  );
                })}
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={s.empty}>
              <LinearGradient colors={['#1C1030', '#0E0920']} style={s.emptyIconWrap}>
                <Ionicons name="chatbubbles-outline" size={36} color={C.purple} />
              </LinearGradient>
              <Text style={s.emptyTitle}>
                {search ? 'Nessun risultato' : 'Nessuna conversazione'}
              </Text>
              <Text style={s.emptySub}>
                {search
                  ? `Nessuna chat per "${search}"`
                  : 'Trova nuove persone nella sezione\nScopri o scrivi a un contatto'}
              </Text>
              {!search && (
                <View style={s.emptyActions}>
                  <TouchableOpacity style={s.emptyBtnPrimary} onPress={() => navigation.navigate('Connections')}>
                    <LinearGradient colors={['#6D28D9', '#4C1D95']} style={s.emptyBtnGrad}>
                      <Ionicons name="people-outline" size={14} color="#fff" />
                      <Text style={s.emptyBtnTxt}>Connessioni</Text>
                    </LinearGradient>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.emptyBtnSecondary} onPress={() => navigation.navigate('Match')}>
                    <Ionicons name="compass-outline" size={14} color={C.purpleHi} />
                    <Text style={[s.emptyBtnTxt, { color: C.purpleHi }]}>Scopri</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          }
        />
      )}

      {/* ── Modal Nuova Chat ── */}
      <Modal visible={showNewModal} transparent animationType="slide" onRequestClose={() => setShowNewModal(false)}>
        <TouchableOpacity style={nm.backdrop} activeOpacity={1} onPress={() => setShowNewModal(false)} />
        <View style={nm.sheet}>
          <View style={nm.handle} />
          <Text style={nm.title}>Nuova conversazione</Text>
          <TouchableOpacity style={nm.row} onPress={() => { setShowNewModal(false); navigation.navigate('Connections'); }}>
            <View style={[nm.iconBox, { backgroundColor: '#2A1060' }]}>
              <Ionicons name="person-outline" size={20} color="#A78BFA" />
            </View>
            <View style={nm.rowText}>
              <Text style={nm.rowLabel}>Chat diretta</Text>
              <Text style={nm.rowSub}>Scegli un contatto</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#2A2A44" />
          </TouchableOpacity>
          <TouchableOpacity style={nm.row} onPress={() => { setShowNewModal(false); navigation.navigate('GroupSearch'); }}>
            <View style={[nm.iconBox, { backgroundColor: '#0E2A5F' }]}>
              <Ionicons name="people-outline" size={20} color="#60A5FA" />
            </View>
            <View style={nm.rowText}>
              <Text style={nm.rowLabel}>Gruppi</Text>
              <Text style={nm.rowSub}>Scopri e unisciti ai gruppi</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#2A2A44" />
          </TouchableOpacity>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

// ─── Stili ────────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: C.bg },

  // Header
  header:       { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, gap: 10 },
  headerLeft:   { flex: 1 },
  selTitle:     { flex: 1, fontSize: 18, fontWeight: '700', color: C.text, marginLeft: 4 },
  title:        { fontSize: 32, fontWeight: '900', color: C.text, letterSpacing: -1.2 },
  subtitle:     { fontSize: 12, color: C.textDim, marginTop: 2, fontWeight: '500' },
  unreadPill:   { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  unreadDot:    { width: 6, height: 6, borderRadius: 3, backgroundColor: C.purple },
  unreadTxt:    { fontSize: 12, color: C.purpleHi, fontWeight: '700' },
  headerActions:{ flexDirection: 'row', gap: 7 },
  hBtn:         { width: 38, height: 38, borderRadius: 13, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  hBtnCompose:  { backgroundColor: C.purple, borderColor: 'transparent' },
  hBtnActive:   { backgroundColor: C.purpleGlow, borderColor: C.purpleEdge },

  searchBox:    { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.surface, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderColor: C.purpleEdge },
  searchInput:  { flex: 1, fontSize: 15, color: C.text },

  errBar:       { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#120606', borderWidth: 1, borderColor: '#220A0A', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8, marginHorizontal: 14, marginBottom: 6 },
  errTxt:       { flex: 1, fontSize: 12, color: C.red },

  // Filtri
  pills:        { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 10 },
  pill:         { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20, backgroundColor: C.surface, borderWidth: 1, borderColor: C.border },
  pillOn:       { backgroundColor: C.purple, borderColor: 'transparent' },
  pillTxt:      { fontSize: 13, fontWeight: '600', color: C.textSub },
  pillTxtOn:    { color: '#fff', fontWeight: '700' },

  // Sezione header
  sectionHdr:      { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 8 },
  sectionDot:      { width: 5, height: 5, borderRadius: 2.5, backgroundColor: C.purple },
  sectionTxt:      { fontSize: 10, fontWeight: '800', color: C.textDim, letterSpacing: 1.8, flex: 1 },
  sectionBadge:    { backgroundColor: C.purpleGlow, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, borderWidth: 1, borderColor: C.purpleEdge },
  sectionBadgeTxt: { fontSize: 11, fontWeight: '700', color: C.purpleHi },

  // Archiviati
  archiveToggle:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14, marginTop: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.04)' },
  archiveToggleLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  archiveIconBox:    { width: 32, height: 32, borderRadius: 10, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  archiveToggleTxt:  { fontSize: 13, fontWeight: '700', color: '#3A3A5C' },
  archiveCount:      { backgroundColor: C.surface, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: C.border },
  archiveCountTxt:   { fontSize: 11, fontWeight: '700', color: '#3A3A5C' },

  // Empty
  empty:          { alignItems: 'center', paddingTop: 80, paddingHorizontal: 40, gap: 14 },
  emptyIconWrap:  { width: 86, height: 86, borderRadius: 43, alignItems: 'center', justifyContent: 'center', marginBottom: 4, borderWidth: 1, borderColor: C.purpleEdge },
  emptyTitle:     { fontSize: 18, fontWeight: '800', color: '#252548', letterSpacing: -0.3 },
  emptySub:       { fontSize: 13, color: '#1A1830', textAlign: 'center', lineHeight: 20 },
  emptyActions:   { flexDirection: 'row', gap: 10, marginTop: 6 },
  emptyBtnPrimary:{ borderRadius: 14, overflow: 'hidden' },
  emptyBtnGrad:   { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 20, paddingVertical: 12, justifyContent: 'center' },
  emptyBtnSecondary:{ flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 20, paddingVertical: 11, justifyContent: 'center', borderWidth: 1, borderColor: C.purpleEdge, borderRadius: 14 },
  emptyBtnTxt:    { fontSize: 13.5, fontWeight: '700', color: '#fff' },

  // Selezione
  rowSelected:  { backgroundColor: C.purpleGlow },
  checkWrap:    { position: 'absolute', left: 12, top: 0, bottom: 0, zIndex: 10, alignItems: 'center', justifyContent: 'center' },
  checkCircle:  { width: 24, height: 24, borderRadius: 12, backgroundColor: C.purple, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.purpleHi },
});

const nm = StyleSheet.create({
  backdrop:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet:     { backgroundColor: '#0D0D1F', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingBottom: 46, paddingTop: 12, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  handle:    { width: 40, height: 4, borderRadius: 2, backgroundColor: '#1E1E38', alignSelf: 'center', marginBottom: 20 },
  title:     { fontSize: 18, fontWeight: '800', color: '#D4C8FF', marginBottom: 18 },
  row:       { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.04)' },
  iconBox:   { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  rowText:   { flex: 1 },
  rowLabel:  { fontSize: 15, fontWeight: '700', color: '#C0B4F0' },
  rowSub:    { fontSize: 12, color: '#3A3A5C', marginTop: 2 },
});

export default ChatListScreen;