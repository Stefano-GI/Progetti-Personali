// ConnectionsScreen.tsx — v2
// Amici · Ricevute · Inviate + Rimuovi / Blocca / Segnala + Ricerca avanzata

import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Image, TextInput, ActivityIndicator, RefreshControl, Alert,
  Modal, Pressable, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { subscribeToPresence } from '@services/chat/presenceService';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useAuthStore, useFriendsStore } from '@store';
import { ProfileService } from '@services/firebase';
import {
  rejectFriendRequest, acceptFriendRequest,
  subscribeToFriends, subscribeToPendingRequests,
  cancelFriendRequest, sendFriendRequest,
} from '@services/firebase/profileService';
import {
  removeFriend, blockUser, unblockUser, isBlocked, reportUser,
  searchUsersFiltered,
} from '@services/firebase/friendshipExtensions';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';
import { getOrCreateChat } from '@services/firebase/chatService';
import type { User } from '@types';
import { MissionTracker } from '@services/missionTracker';

const C = {
  bg: '#080808', surface: '#0F0F0F', card: '#111',
  border: '#1C1C1C', purple: '#6C5CE7', purpleD: 'rgba(108,92,231,0.15)',
  gold: '#FBBF24', green: '#4ADE80', red: '#F87171',
  text: '#F0F0F0', sub: '#5A5A5A',
};

// ── Avatar ─────────────────────────────────────────────────────────────────────
const Avatar: React.FC<{ uri?: string; name: string; size?: number }> = ({ uri, name, size = 50 }) => {
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#16103A', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: size * 0.38, color: '#A78BFA', fontWeight: '800' }}>
        {(name ?? '?').charAt(0).toUpperCase()}
      </Text>
    </View>
  );
};

// ── FriendCard ─────────────────────────────────────────────────────────────────
const FriendCard: React.FC<{
  user: User;
  onPress: () => void;
  onMessage: () => void;
  onOptions: () => void;
}> = ({ user, onPress, onMessage, onOptions }) => {
  const [isOnline, setIsOnline] = useState(false);
  useEffect(() => {
    const unsub = subscribeToPresence(user.id, p => setIsOnline(p.online));
    return unsub;
  }, [user.id]);

  return (
  <View style={fc.wrap}>
    <TouchableOpacity style={fc.left} onPress={onPress} activeOpacity={0.8}>
      <View style={fc.avatarWrap}>
        <Avatar uri={user.avatarUrl} name={user.displayName} size={50} />
        {isOnline && <View style={fc.onlineDot} />}
      </View>
      <View style={fc.info}>
        <Text style={fc.name} numberOfLines={1}>{user.displayName}</Text>
        <Text style={fc.sub}>{isOnline ? '🟢 online' : `@${user.username ?? '—'}`}</Text>
        {user.bio ? <Text style={fc.bio} numberOfLines={1}>{user.bio}</Text> : null}
      </View>
    </TouchableOpacity>
    <View style={fc.actions}>
      <TouchableOpacity style={fc.msgBtn} onPress={onMessage}>
        <Ionicons name="chatbubble-outline" size={18} color="#A78BFA" />
      </TouchableOpacity>
      <TouchableOpacity style={fc.optBtn} onPress={onOptions}>
        <Ionicons name="ellipsis-vertical" size={18} color={C.sub} />
      </TouchableOpacity>
    </View>
  </View>
  );
};
const fc = StyleSheet.create({
  wrap:       { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  left:       { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: { position: 'relative' },
  onlineDot:  { position: 'absolute', bottom: 1, right: 1, width: 13, height: 13, borderRadius: 7, backgroundColor: '#22D97A', borderWidth: 2.5, borderColor: C.card },
  info:    { flex: 1 },
  name:    { fontSize: 14, fontWeight: '800', color: C.text },
  sub:     { fontSize: 11, color: C.sub, marginTop: 1 },
  bio:     { fontSize: 12, color: '#444', marginTop: 3 },
  actions: { flexDirection: 'row', gap: 6 },
  msgBtn:  { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A1030', alignItems: 'center', justifyContent: 'center' },
  optBtn:  { width: 36, height: 36, borderRadius: 18, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' },
});

// ── PendingCard (ricevuta) ─────────────────────────────────────────────────────
const PendingCard: React.FC<{
  user: User; onAccept: () => void; onReject: () => void;
  onPress: () => void; loading: boolean;
}> = ({ user, onAccept, onReject, onPress, loading }) => (
  <View style={pc.wrap}>
    <TouchableOpacity style={pc.left} onPress={onPress} activeOpacity={0.8}>
      <Avatar uri={user.avatarUrl} name={user.displayName} size={48} />
      <View style={pc.info}>
        <Text style={pc.name} numberOfLines={1}>{user.displayName}</Text>
        <Text style={pc.sub}>@{user.username ?? '—'}</Text>
        {user.bio ? <Text style={pc.bio} numberOfLines={1}>{user.bio}</Text> : null}
      </View>
    </TouchableOpacity>
    {loading
      ? <ActivityIndicator color={C.purple} size="small" />
      : (
        <View style={pc.btns}>
          <TouchableOpacity style={pc.acceptBtn} onPress={onAccept}>
            <Ionicons name="checkmark" size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity style={pc.rejectBtn} onPress={onReject}>
            <Ionicons name="close" size={18} color={C.red} />
          </TouchableOpacity>
        </View>
      )
    }
  </View>
);
const pc = StyleSheet.create({
  wrap:      { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1.5, borderColor: '#A78BFA30' },
  left:      { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  info:      { flex: 1 },
  name:      { fontSize: 14, fontWeight: '800', color: C.text },
  sub:       { fontSize: 11, color: C.sub, marginTop: 1 },
  bio:       { fontSize: 12, color: '#444', marginTop: 2 },
  btns:      { flexDirection: 'row', gap: 8 },
  acceptBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#6C5CE7', alignItems: 'center', justifyContent: 'center' },
  rejectBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#1A0A0A', borderWidth: 1, borderColor: '#3A1010', alignItems: 'center', justifyContent: 'center' },
});

// ── SentCard ───────────────────────────────────────────────────────────────────
const SentCard: React.FC<{
  user: User; onCancel: () => void; onPress: () => void; loading: boolean;
}> = ({ user, onCancel, onPress, loading }) => (
  <View style={sc.wrap}>
    <TouchableOpacity style={sc.left} onPress={onPress} activeOpacity={0.8}>
      <Avatar uri={user.avatarUrl} name={user.displayName} size={48} />
      <View style={sc.info}>
        <Text style={sc.name} numberOfLines={1}>{user.displayName}</Text>
        <Text style={sc.sub}>@{user.username ?? '—'} · In attesa</Text>
      </View>
    </TouchableOpacity>
    {loading
      ? <ActivityIndicator color={C.sub} size="small" />
      : (
        <TouchableOpacity style={sc.cancelBtn} onPress={onCancel}>
          <Text style={sc.cancelTxt}>Annulla</Text>
        </TouchableOpacity>
      )
    }
  </View>
);
const sc = StyleSheet.create({
  wrap:      { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 16, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  left:      { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  info:      { flex: 1 },
  name:      { fontSize: 14, fontWeight: '800', color: C.text },
  sub:       { fontSize: 11, color: C.sub, marginTop: 1 },
  cancelBtn: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: C.border },
  cancelTxt: { fontSize: 13, fontWeight: '600', color: C.sub },
});

// ── SearchRow ─────────────────────────────────────────────────────────────────
const SearchRow: React.FC<{
  user: any; onAdd: () => void; onMessage: () => void;
  loading: boolean; onPress: () => void; isFriend: boolean;
}> = ({ user, onAdd, onMessage, loading, onPress, isFriend }) => (
  <View style={sr.wrap}>
    <TouchableOpacity style={sr.left} onPress={isFriend ? onMessage : onPress} activeOpacity={0.8}>
      <Avatar uri={user.avatarUrl} name={user.displayName} size={46} />
      <View style={sr.info}>
        <Text style={sr.name} numberOfLines={1}>{user.displayName}</Text>
        <Text style={sr.sub}>@{user.username ?? '—'}</Text>
        {user.bio ? <Text style={sr.bio} numberOfLines={1}>{user.bio}</Text> : null}
      </View>
    </TouchableOpacity>
    {loading
      ? <ActivityIndicator color={C.purple} size="small" />
      : isFriend
        ? (
          <TouchableOpacity style={sr.msgBtn} onPress={onMessage}>
            <Ionicons name="chatbubble-outline" size={18} color="#A78BFA" />
          </TouchableOpacity>
        )
        : (
          <TouchableOpacity style={sr.addBtn} onPress={onAdd}>
            <Ionicons name="person-add-outline" size={18} color="#A78BFA" />
          </TouchableOpacity>
        )
    }
  </View>
);
const sr = StyleSheet.create({
  wrap:   { flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: C.border },
  left:   { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  info:   { flex: 1 },
  name:   { fontSize: 14, fontWeight: '700', color: C.text },
  sub:    { fontSize: 11, color: C.sub, marginTop: 1 },
  bio:    { fontSize: 12, color: '#444', marginTop: 2 },
  addBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1A1030', alignItems: 'center', justifyContent: 'center' },
  msgBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#1A1030', alignItems: 'center', justifyContent: 'center' },
});

// ── Options Modal ──────────────────────────────────────────────────────────────
const OptionsModal: React.FC<{
  visible: boolean;
  user?: User;
  onClose: () => void;
  onRemove: () => void;
  onBlock: () => void;
  onReport: () => void;
  onMessage: () => void;
}> = ({ visible, user, onClose, onRemove, onBlock, onReport, onMessage }) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
    <Pressable style={om.backdrop} onPress={onClose}>
      <View style={om.panel}>
        {user && (
          <View style={om.header}>
            <Avatar uri={user.avatarUrl} name={user.displayName} size={40} />
            <View>
              <Text style={om.name}>{user.displayName}</Text>
              <Text style={om.sub}>@{user.username}</Text>
            </View>
          </View>
        )}
        <View style={om.divider} />
        <TouchableOpacity style={om.row} onPress={() => { onClose(); onMessage(); }}>
          <Ionicons name="chatbubble-outline" size={20} color="#A78BFA" />
          <Text style={om.rowText}>Invia un messaggio</Text>
        </TouchableOpacity>
        <TouchableOpacity style={om.row} onPress={() => { onClose(); onRemove(); }}>
          <Ionicons name="person-remove-outline" size={20} color={C.red} />
          <Text style={[om.rowText, { color: C.red }]}>Rimuovi amico</Text>
        </TouchableOpacity>
        <TouchableOpacity style={om.row} onPress={() => { onClose(); onBlock(); }}>
          <Ionicons name="ban-outline" size={20} color={C.red} />
          <Text style={[om.rowText, { color: C.red }]}>Blocca utente</Text>
        </TouchableOpacity>
        <TouchableOpacity style={om.row} onPress={() => { onClose(); onReport(); }}>
          <Ionicons name="flag-outline" size={20} color={C.gold} />
          <Text style={[om.rowText, { color: C.gold }]}>Segnala</Text>
        </TouchableOpacity>
      </View>
    </Pressable>
  </Modal>
);
const om = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  panel:    { backgroundColor: '#111', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, borderWidth: 1, borderColor: '#222' },
  header:   { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  name:     { fontSize: 16, fontWeight: '700', color: C.text },
  sub:      { fontSize: 12, color: C.sub },
  divider:  { height: 1, backgroundColor: '#1E1E2E', marginBottom: 12 },
  row:      { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: '#151515' },
  rowText:  { fontSize: 16, fontWeight: '500', color: C.text },
});

// ── Main ───────────────────────────────────────────────────────────────────────
export const ConnectionsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user } = useAuthStore();
  const { friends, pendingReceived, pendingSent, setFriends, setPendingReceived, removePendingReceived, addFriend, removeFriend: removeFriendStore } = useFriendsStore();

  const [tab, setTab]               = useState<'friends' | 'received' | 'sent' | 'search'>('friends');
  const [searchQ, setSearchQ]       = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [pendingUsers, setPendingUsers]   = useState<User[]>([]);
  const [sentUsers, setSentUsers]         = useState<User[]>([]);
  const [loading, setLoading]       = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [error, setError]           = useState<string | null>(null);
  const [optionsUser, setOptionsUser]     = useState<User | null>(null);
  const [searching, setSearching]   = useState(false);
  const searchTimeout = useRef<any>(null);

  // ── Subscriptions ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!user?.id) return;
    const u1 = subscribeToFriends(user.id, setFriends);
    const u2 = subscribeToPendingRequests(user.id, reqs => {
      setPendingReceived(reqs);
      // Carica profili
      if (reqs.length > 0) {
        Promise.all(reqs.map(r => ProfileService.getUserProfile(r.fromUserId)))
          .then(profiles => setPendingUsers(profiles.filter(Boolean) as User[]))
          .catch(e => setError('Errore caricamento richieste.'));
      } else {
        setPendingUsers([]);
      }
    });
    return () => { u1(); u2(); };
  }, [user?.id]);

  // ── Ricerca ────────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (tab !== 'search') return;
    if (!searchQ.trim()) { setSearchResults([]); return; }
    clearTimeout(searchTimeout.current);
    searchTimeout.current = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const results = await searchUsersFiltered(user?.id ?? '', searchQ);
        setSearchResults(results);
      } catch (e: any) {
        setError(e.message);
      } finally {
        setSearching(false);
      }
    }, 400);
  }, [searchQ, tab]);

  // ── Accetta richiesta ──────────────────────────────────────────────────────────
  const handleAccept = async (fromUserId: string) => {
    if (!user?.id) return;
    setActionLoading(fromUserId);
    setError(null);
    try {
      await acceptFriendRequest(fromUserId, user.id);
      await NotificationFactoryExtended.connectionAccepted(
        fromUserId, user.id, user.displayName, user.avatarUrl,
      );
      removePendingReceived(fromUserId);

      // Entrambi i lati guadagnano +1 amico
      MissionTracker.friendAdded(user.id);
      MissionTracker.friendAdded(fromUserId);
    } catch (e: any) {
      setError(e.message ?? 'Errore nell\'accettare la richiesta.');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Rifiuta richiesta ──────────────────────────────────────────────────────────
  const handleReject = async (fromUserId: string) => {
    if (!user?.id) return;
    Alert.alert('Rifiuta', 'Rifiutare questa richiesta?', [
      { text: 'Annulla', style: 'cancel' },
      {
        text: 'Rifiuta', style: 'destructive',
        onPress: async () => {
          setActionLoading(fromUserId);
          try {
            await rejectFriendRequest(fromUserId, user.id);
            removePendingReceived(fromUserId);
          } catch (e: any) {
            setError(e.message);
          } finally {
            setActionLoading(null);
          }
        },
      },
    ]);
  };

  // ── Invia richiesta da ricerca ─────────────────────────────────────────────────
  const handleSendRequest = async (targetId: string) => {
    if (!user?.id) return;
    setActionLoading(targetId);
    setError(null);
    try {
      await sendFriendRequest(user.id, targetId);
      await NotificationFactoryExtended.connectionRequest(
        targetId, user.id, user.displayName, user.avatarUrl,
      );
      setSearchResults(prev => prev.filter(u => u.id !== targetId));
      Alert.alert('✅', 'Richiesta inviata!');
    } catch (e: any) {
      setError(e.message ?? 'Errore nell\'inviare la richiesta.');
    } finally {
      setActionLoading(null);
    }
  };

  // ── Rimuovi amico ──────────────────────────────────────────────────────────────
  const handleRemoveFriend = (friend: User) => {
    if (!user?.id) return;
    Alert.alert(
      'Rimuovi amico',
      `Vuoi rimuovere ${friend.displayName} dai tuoi amici?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Rimuovi', style: 'destructive',
          onPress: async () => {
            try {
              await removeFriend(user.id, friend.id);
              removeFriendStore(friend.id);

              // Decrementa il contatore amici
              MissionTracker.friendRemoved(user.id);
            } catch (e: any) {
              setError(e.message);
            }
          },
        },
      ]
    );
  };

  // ── Blocca utente ──────────────────────────────────────────────────────────────
  const handleBlockUser = (friend: User) => {
    if (!user?.id) return;
    Alert.alert(
      'Blocca utente',
      `Bloccare ${friend.displayName}? Non potrà più inviarti messaggi o richieste.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Blocca', style: 'destructive',
          onPress: async () => {
            try {
              await blockUser(user.id, friend.id);
              removeFriendStore(friend.id);
              Alert.alert('✅', `${friend.displayName} bloccato.`);
            } catch (e: any) {
              setError(e.message);
            }
          },
        },
      ]
    );
  };

  // ── Segnala ────────────────────────────────────────────────────────────────────
  const handleReport = (friend: User) => {
    if (!user?.id) return;
    Alert.alert(
      'Segnala utente',
      'Seleziona il motivo della segnalazione:',
      [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Spam', onPress: () => reportUser(user.id, friend.id, 'spam').then(() => Alert.alert('✅', 'Segnalazione inviata.')).catch(e => setError(e.message)) },
        { text: 'Comportamento inappropriato', onPress: () => reportUser(user.id, friend.id, 'inappropriate').then(() => Alert.alert('✅', 'Segnalazione inviata.')).catch(e => setError(e.message)) },
        { text: 'Altro', onPress: () => reportUser(user.id, friend.id, 'other').then(() => Alert.alert('✅', 'Segnalazione inviata.')).catch(e => setError(e.message)) },
      ]
    );
  };

  // ── Invia messaggio ad amico ───────────────────────────────────────────────────
  const handleMessage = async (friend: User) => {
    if (!user?.id) return;
    try {
      const chat = await getOrCreateChat(
        user.id, friend.id, true,
        user.displayName, user.avatarUrl,
        friend.displayName, friend.avatarUrl,
      );
      navigation.navigate('ChatDetail', {
        chatId: chat.id,
        chatName: friend.displayName ?? 'Chat',
        otherUserId: friend.id,
        otherUserAvatar: friend.avatarUrl,
        isFriend: true,
      });
    } catch {
      Alert.alert('Errore', 'Impossibile aprire la chat. Riprova.');
    }
  };

  // ── UI ─────────────────────────────────────────────────────────────────────────
  const TABS = [
    { key: 'friends',  label: `Amici (${friends.length})` },
    { key: 'received', label: `Ricevute ${pendingReceived.length > 0 ? `(${pendingReceived.length})` : ''}` },
    { key: 'sent',     label: 'Inviate' },
    { key: 'search',   label: '🔍 Cerca' },
  ];

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="chevron-back" size={24} color="#A78BFA" />
        </TouchableOpacity>
        <Text style={s.title}>Connessioni</Text>
      </View>

      {error && (
        <View style={s.errorBar}>
          <Ionicons name="warning-outline" size={14} color="#F87171" />
          <Text style={s.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => setError(null)}>
            <Ionicons name="close" size={14} color="#F87171" />
          </TouchableOpacity>
        </View>
      )}

      {/* Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={s.tabs}>
        {TABS.map(t => (
          <TouchableOpacity key={t.key} style={[s.tab, tab === t.key && s.tabActive]}
            onPress={() => setTab(t.key as any)}>
            <Text style={[s.tabText, tab === t.key && s.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Ricerca input */}
      {tab === 'search' && (
        <View style={s.searchRow}>
          <Ionicons name="search" size={16} color="#555" />
          <TextInput
            style={s.searchInput}
            value={searchQ}
            onChangeText={setSearchQ}
            placeholder="Cerca per nome, username, bio…"
            placeholderTextColor="#444"
            autoFocus
          />
          {searching && <ActivityIndicator size="small" color={C.purple} />}
          {searchQ.length > 0 && !searching && (
            <TouchableOpacity onPress={() => setSearchQ('')}>
              <Ionicons name="close-circle" size={16} color="#555" />
            </TouchableOpacity>
          )}
        </View>
      )}

      <ScrollView contentContainerStyle={s.list} showsVerticalScrollIndicator={false}>
        {/* AMICI */}
        {tab === 'friends' && (
          friends.length === 0
            ? <View style={s.empty}><Text style={{ fontSize: 44 }}>👥</Text><Text style={s.emptyTitle}>Nessun amico ancora</Text><Text style={s.emptySub}>Cerca nuove persone con la ricerca</Text></View>
            : friends.map(f => (
                <FriendCard key={f.id} user={f}
                  onPress={() => handleMessage(f)}
                  onMessage={() => handleMessage(f)}
                  onOptions={() => setOptionsUser(f)}
                />
              ))
        )}

        {/* RICEVUTE */}
        {tab === 'received' && (
          pendingUsers.length === 0
            ? <View style={s.empty}><Text style={{ fontSize: 44 }}>📬</Text><Text style={s.emptyTitle}>Nessuna richiesta</Text></View>
            : pendingUsers.map(u => (
                <PendingCard key={u.id} user={u}
                  loading={actionLoading === u.id}
                  onPress={() => navigation.navigate('UserProfile', { userId: u.id })}
                  onAccept={() => handleAccept(u.id)}
                  onReject={() => handleReject(u.id)}
                />
              ))
        )}

        {/* INVIATE */}
        {tab === 'sent' && (
          sentUsers.length === 0
            ? <View style={s.empty}><Text style={{ fontSize: 44 }}>📤</Text><Text style={s.emptyTitle}>Nessuna inviata</Text></View>
            : sentUsers.map(u => (
                <SentCard key={u.id} user={u}
                  loading={actionLoading === u.id}
                  onPress={() => navigation.navigate('UserProfile', { userId: u.id })}
                  onCancel={async () => {
                    if (!user?.id) return;
                    setActionLoading(u.id);
                    try { await cancelFriendRequest(user.id, u.id); setSentUsers(prev => prev.filter(x => x.id !== u.id)); }
                    catch (e: any) { setError(e.message); }
                    finally { setActionLoading(null); }
                  }}
                />
              ))
        )}

        {/* RICERCA */}
        {tab === 'search' && (
          searchQ.trim() === ''
            ? <View style={s.empty}><Text style={{ fontSize: 44 }}>🔍</Text><Text style={s.emptyTitle}>Cerca persone</Text><Text style={s.emptySub}>Inserisci nome, username o bio</Text></View>
            : searchResults.length === 0 && !searching
              ? <View style={s.empty}><Text style={{ fontSize: 44 }}>😕</Text><Text style={s.emptyTitle}>Nessun risultato</Text></View>
              : searchResults.map(u => {
                  const alreadyFriend = friends.some(f => f.id === u.id);
                  return (
                    <SearchRow key={u.id} user={u}
                      loading={actionLoading === u.id}
                      isFriend={alreadyFriend}
                      onPress={() => navigation.navigate('UserProfile', { userId: u.id })}
                      onAdd={() => handleSendRequest(u.id)}
                      onMessage={() => handleMessage(u)}
                    />
                  );
                })
        )}
      </ScrollView>

      {/* Options modal */}
      <OptionsModal
        visible={!!optionsUser}
        user={optionsUser ?? undefined}
        onClose={() => setOptionsUser(null)}
        onMessage={() => optionsUser && handleMessage(optionsUser)}
        onRemove={() => optionsUser && handleRemoveFriend(optionsUser)}
        onBlock={() => optionsUser && handleBlockUser(optionsUser)}
        onReport={() => optionsUser && handleReport(optionsUser)}
      />
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:      { flex: 1, backgroundColor: C.bg },
  header:    { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  backBtn:   { padding: 4 },
  title:     { flex: 1, fontSize: 22, fontWeight: '800', color: C.text },
  errorBar:  { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1A0A0A', paddingHorizontal: 16, paddingVertical: 8, marginHorizontal: 12, borderRadius: 10, marginBottom: 8, borderWidth: 1, borderColor: '#3A1010' },
  errorText: { flex: 1, fontSize: 12, color: '#F87171' },
  tabsScroll:{ flexGrow: 0 },
  tabs:      { flexDirection: 'row', paddingHorizontal: 16, gap: 8, paddingBottom: 12 },
  tab:       { paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20, backgroundColor: '#111', borderWidth: 1, borderColor: C.border },
  tabActive: { backgroundColor: '#2D1B69', borderColor: C.purple },
  tabText:   { fontSize: 13, fontWeight: '700', color: C.sub },
  tabTextActive: { color: '#A78BFA' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginBottom: 12, backgroundColor: '#111', borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1, borderColor: C.border },
  searchInput:{ flex: 1, fontSize: 15, color: C.text },
  list:      { paddingHorizontal: 16, paddingBottom: 100 },
  empty:     { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyTitle:{ fontSize: 18, fontWeight: '700', color: '#444' },
  emptySub:  { fontSize: 14, color: '#333', textAlign: 'center' },
});

export default ConnectionsScreen;