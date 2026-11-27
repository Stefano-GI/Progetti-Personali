// GlobalSearchScreen.tsx — v2
// Scopri: tutti gli utenti visibili subito (stile Instagram),
// ricerca live, stato amicizia reale da Firebase

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, Image, ActivityIndicator, StatusBar,
  Keyboard, Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@store';
import { ProfileService } from '@services/firebase';
import { NotificationFactory } from '@services/firebase/notificationService';
import { searchGroups } from '@services/group/groupService';
import type { FirebaseGroup } from '@services/group/groupService';
import type { User } from '@types';

interface Props { navigation: any; route?: any }

type Tab = 'persone' | 'gruppi';
type FriendStatus = 'none' | 'sent' | 'friends' | 'received' | 'loading';

// ─── Palette avatar deterministici ───────────────────────────────────────────
const PAL: [string, string][] = [
  ['#4C1D95','#7C3AED'],['#1E3A8A','#3B82F6'],
  ['#065F46','#10B981'],['#7F1D1D','#EF4444'],
  ['#78350F','#F59E0B'],['#1E3A5F','#60A5FA'],
  ['#581C87','#9333EA'],['#134E4A','#14B8A6'],
];
const pal = (id: string): [string, string] => {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = id.charCodeAt(i) + ((h << 5) - h);
  return PAL[Math.abs(h) % PAL.length];
};

// ─── Avatar ───────────────────────────────────────────────────────────────────
const Avatar: React.FC<{ user: User; size: number }> = ({ user, size }) => {
  const [err, setErr] = useState(false);
  const colors = pal(user.id);
  const initials = (user.displayName || '?').split(' ').map(w => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

  if (user.avatarUrl && !err) {
    return (
      <Image
        source={{ uri: user.avatarUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        onError={() => setErr(true)}
      />
    );
  }
  return (
    <LinearGradient colors={colors} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{initials}</Text>
    </LinearGradient>
  );
};

// ─── Bottone amicizia ─────────────────────────────────────────────────────────
const FriendBtn: React.FC<{
  status: FriendStatus;
  onPress: () => void;
}> = ({ status, onPress }) => {
  if (status === 'loading') {
    return (
      <View style={fb.wrap}>
        <ActivityIndicator size="small" color="#7C3AED" />
      </View>
    );
  }
  if (status === 'friends') {
    return (
      <View style={[fb.wrap, fb.done]}>
        <Ionicons name="checkmark" size={14} color="#4ADE80" />
        <Text style={[fb.txt, { color: '#4ADE80' }]}>Amici</Text>
      </View>
    );
  }
  if (status === 'sent') {
    return (
      <TouchableOpacity style={[fb.wrap, fb.pending]} onPress={onPress} activeOpacity={0.7}>
        <Ionicons name="time-outline" size={14} color="#F59E0B" />
        <Text style={[fb.txt, { color: '#F59E0B' }]}>Inviata</Text>
      </TouchableOpacity>
    );
  }
  if (status === 'received') {
    return (
      <TouchableOpacity style={[fb.wrap, fb.received]} onPress={onPress} activeOpacity={0.7}>
        <Ionicons name="person-add" size={14} color="#fff" />
        <Text style={[fb.txt, { color: '#fff' }]}>Accetta</Text>
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity style={fb.wrap} onPress={onPress} activeOpacity={0.7}>
      <Ionicons name="person-add-outline" size={14} color="#7C3AED" />
      <Text style={[fb.txt, { color: '#7C3AED' }]}>Aggiungi</Text>
    </TouchableOpacity>
  );
};
const fb = StyleSheet.create({
  wrap:     { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, borderColor: '#7C3AED', backgroundColor: '#1A1030', minWidth: 100, justifyContent: 'center' },
  done:     { borderColor: '#4ADE8044', backgroundColor: '#0A2010' },
  pending:  { borderColor: '#F59E0B44', backgroundColor: '#1C1200' },
  received: { borderColor: '#7C3AED', backgroundColor: '#7C3AED' },
  txt:      { fontSize: 12.5, fontWeight: '700' },
});

// ─── UserRow ──────────────────────────────────────────────────────────────────
const UserRow: React.FC<{
  user: User;
  friendStatus: FriendStatus;
  onPress: () => void;
  onFriendAction: () => void;
}> = ({ user, friendStatus, onPress, onFriendAction }) => (
  <TouchableOpacity style={ur.row} onPress={onPress} activeOpacity={0.75}>
    <View style={ur.avatarWrap}>
      <Avatar user={user} size={52} />
      {user.isAvailableTonight && <View style={ur.onlineDot} />}
    </View>

    <View style={ur.info}>
      <Text style={ur.name} numberOfLines={1}>{user.displayName}</Text>
      <Text style={ur.username} numberOfLines={1}>
        @{user.username}
        {user.age ? ` · ${user.age} anni` : ''}
      </Text>
      {user.interests && user.interests.length > 0 && (
        <View style={ur.chips}>
          {user.interests.slice(0, 3).map(i => (
            <View key={i.id} style={ur.chip}>
              <Text style={ur.chipTxt}>{i.icon} {i.name}</Text>
            </View>
          ))}
        </View>
      )}
    </View>

    <FriendBtn status={friendStatus} onPress={onFriendAction} />
  </TouchableOpacity>
);

const ur = StyleSheet.create({
  row:        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  avatarWrap: { position: 'relative', flexShrink: 0 },
  onlineDot:  { position: 'absolute', bottom: 1, right: 1, width: 12, height: 12, borderRadius: 6, backgroundColor: '#22C55E', borderWidth: 2, borderColor: '#0C0C0C' },
  info:       { flex: 1, minWidth: 0 },
  name:       { fontSize: 15, fontWeight: '700', color: '#F0F0F0', marginBottom: 2 },
  username:   { fontSize: 12.5, color: '#555', marginBottom: 5 },
  chips:      { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  chip:       { backgroundColor: '#1A1030', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 2, borderWidth: 1, borderColor: '#2D1B69' },
  chipTxt:    { fontSize: 10.5, color: '#9D71F7', fontWeight: '600' },
});

const Sep = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: '#1A1A1A', marginLeft: 80 }} />;

// ─── GroupRow ─────────────────────────────────────────────────────────────────
const GroupRow: React.FC<{
  group: FirebaseGroup & { groupMode?: string };
  isMember: boolean;
  onPress: () => void;
  onJoin: () => void;
}> = ({ group, isMember, onPress, onJoin }) => (
  <TouchableOpacity style={gr.row} onPress={onPress} activeOpacity={0.75}>
    <View style={gr.avatarWrap}>
      {group.avatarUrl ? (
        <Image source={{ uri: group.avatarUrl }} style={gr.avatarImg} />
      ) : (
        <LinearGradient colors={['#1E3A5F','#1D4ED8']} style={gr.avatarGrad}>
          <Text style={{ fontSize: 24 }}>{group.emoji ?? '👥'}</Text>
        </LinearGradient>
      )}
    </View>
    <View style={gr.info}>
      <Text style={gr.name} numberOfLines={1}>{group.name}</Text>
      <Text style={gr.sub} numberOfLines={1}>
        {group.location?.city ? `📍 ${group.location.city}` : ''}
        {group.location?.city && group.memberIds?.length ? '  ·  ' : ''}
        {group.memberIds?.length ? `${group.memberIds.length} membri` : ''}
      </Text>
      {group.description ? (
        <Text style={gr.desc} numberOfLines={1}>{group.description}</Text>
      ) : null}
    </View>
    {isMember ? (
      <View style={[gr.btn, gr.btnMember]}>
        <Ionicons name="checkmark" size={13} color="#4ADE80" />
        <Text style={[gr.btnTxt, { color: '#4ADE80' }]}>Membro</Text>
      </View>
    ) : (
      <TouchableOpacity style={gr.btn} onPress={onJoin} activeOpacity={0.7}>
        <Ionicons name="people-outline" size={13} color="#7C3AED" />
        <Text style={gr.btnTxt}>Unisciti</Text>
      </TouchableOpacity>
    )}
  </TouchableOpacity>
);
const gr = StyleSheet.create({
  row:       { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  avatarWrap:{ flexShrink: 0 },
  avatarImg: { width: 52, height: 52, borderRadius: 26 },
  avatarGrad:{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  info:      { flex: 1, minWidth: 0 },
  name:      { fontSize: 15, fontWeight: '700', color: '#F0F0F0', marginBottom: 2 },
  sub:       { fontSize: 12, color: '#555', marginBottom: 3 },
  desc:      { fontSize: 12, color: '#3A3A5A' },
  btn:       { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, borderColor: '#7C3AED', backgroundColor: '#1A1030', minWidth: 90, justifyContent: 'center' },
  btnMember: { borderColor: '#4ADE8044', backgroundColor: '#0A2010' },
  btnTxt:    { fontSize: 12, fontWeight: '700', color: '#7C3AED' },
});

// ─── Main ─────────────────────────────────────────────────────────────────────
export const GlobalSearchScreen: React.FC<Props> = ({ navigation }) => {
  const { user: me } = useAuthStore();

  const [query, setQuery]             = useState('');
  const [tab, setTab]                 = useState<Tab>('persone');
  const [users, setUsers]             = useState<User[]>([]);
  const [groups, setGroups]           = useState<(FirebaseGroup & { groupMode?: string })[]>([]);
  const [loading, setLoading]         = useState(true);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [searching, setSearching]     = useState(false);
  const [friendStatuses, setFriendStatuses] = useState<Map<string, FriendStatus>>(new Map());

  const inputRef    = useRef<TextInput>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const fadeAnim    = useRef(new Animated.Value(0)).current;

  // ── Carica tutti gli utenti all'avvio ────────────────────────────────────
  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 150);
    Animated.timing(fadeAnim, { toValue: 1, duration: 280, useNativeDriver: true }).start();
    if (me?.id) { loadAll(); loadAllGroups(); }
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const all = await ProfileService.getDiscoverUsers(me!.id, 100);
      setUsers(all);
      loadFriendStatuses(all);
    } catch { /* silenzioso */ }
    finally { setLoading(false); }
  };

  const loadAllGroups = async () => {
    if (!me?.id) return;
    setLoadingGroups(true);
    try {
      const all = await searchGroups(me.id, '', 100);
      setGroups(all);
    } catch { /* silenzioso */ }
    finally { setLoadingGroups(false); }
  };

  // ── Carica stati amicizia ────────────────────────────────────────────────
  // Legge connections dal profilo (per 'friends') +
  // friendRequests collection (per 'sent' / 'received').
  const loadFriendStatuses = async (userList: User[]) => {
    if (!me?.id || userList.length === 0) return;

    try {
      // 1) Leggi le connections del profilo corrente (lista amici)
      const myProfile = await ProfileService.getUserProfile(me.id);
      const myConnections: string[] = (myProfile as any)?.connections ?? [];

      // 2) Per ogni utente, controlla friendRequests in parallelo (max 10 alla volta)
      const BATCH = 10;
      const statusMap = new Map<string, FriendStatus>();

      for (let i = 0; i < userList.length; i += BATCH) {
        const batch = userList.slice(i, i + BATCH);
        await Promise.all(batch.map(async u => {
          if (myConnections.includes(u.id)) {
            statusMap.set(u.id, 'friends');
            return;
          }
          const status = await ProfileService.getFriendRequestStatus(me!.id, u.id);
          statusMap.set(u.id, status as FriendStatus);
        }));
      }

      setFriendStatuses(prev => {
        const next = new Map(prev);
        statusMap.forEach((v, k) => next.set(k, v));
        return next;
      });
    } catch {
      // Fallback silenzioso: tutti 'none'
      setFriendStatuses(prev => {
        const next = new Map(prev);
        userList.forEach(u => { if (!next.has(u.id) || next.get(u.id) === 'loading') next.set(u.id, 'none'); });
        return next;
      });
    }
  };

  // ── Ricerca con debounce ─────────────────────────────────────────────────
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      if (me?.id) { loadAll(); loadAllGroups(); }
      return;
    }
    setSearching(true);
    setLoadingGroups(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const [results, groupResults] = await Promise.all([
          ProfileService.searchAllUsers(query.trim(), me?.id ?? '', 50),
          searchGroups(me?.id ?? '', query.trim(), 50),
        ]);
        setUsers(results);
        setGroups(groupResults);
        loadFriendStatuses(results);
      } catch { /* silenzioso */ }
      finally { setSearching(false); setLoadingGroups(false); }
    }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  // ── Azione amicizia ──────────────────────────────────────────────────────
  const handleFriendAction = useCallback(async (userId: string) => {
    if (!me?.id) return;
    const current = friendStatuses.get(userId) ?? 'none';
    if (current === 'friends' || current === 'loading') return;

    // Ottimistic update
    setFriendStatuses(prev => {
      const next = new Map(prev);
      if (current === 'none') next.set(userId, 'sent');
      else if (current === 'sent') next.set(userId, 'none');
      else if (current === 'received') next.set(userId, 'friends');
      return next;
    });

    try {
      if (current === 'none') {
        await ProfileService.sendFriendRequest(me.id, userId);
        const targetUser = users.find(u => u.id === userId);
        await NotificationFactory.connectionRequest(userId, me.id, me.displayName ?? 'Utente', me.avatarUrl);
      } else if (current === 'received') {
        await ProfileService.acceptFriendRequest(me.id, userId);
      }
    } catch {
      // Rollback
      setFriendStatuses(prev => { const next = new Map(prev); next.set(userId, current); return next; });
    }
  }, [me, friendStatuses, users]);

  // ── Filtra lato client per query già caricata ────────────────────────────
  const displayed = query.trim()
    ? users  // già filtrati da searchAllUsers
    : users; // tutti

  const available = displayed.filter(u => u.isAvailableTonight);
  const others    = displayed.filter(u => !u.isAvailableTonight);
  const ordered   = [...available, ...others];

  // ── Render item ──────────────────────────────────────────────────────────
  const renderItem = useCallback(({ item }: { item: User }) => (
    <UserRow
      user={item}
      friendStatus={friendStatuses.get(item.id) ?? 'none'}
      onPress={() => navigation.navigate('UserProfile', { userId: item.id })}
      onFriendAction={() => handleFriendAction(item.id)}
    />
  ), [friendStatuses, handleFriendAction]);

  const ListHeader = () => (
    <View>
      {/* Tabs */}
      <View style={s.tabs}>
        {(['persone', 'gruppi'] as Tab[]).map(t => (
          <TouchableOpacity key={t} style={[s.tab, tab === t && s.tabOn]} onPress={() => setTab(t)}>
            <Text style={[s.tabTxt, tab === t && s.tabTxtOn]}>
              {t === 'persone' ? '👤 Persone' : '👥 Gruppi'}
            </Text>
            {tab === t && <View style={s.tabBar} />}
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'persone' && (
        <>
          {/* Counters */}
          {!loading && !searching && (
            <View style={s.statsRow}>
              <Text style={s.statsTxt}>
                {query.trim()
                  ? `${ordered.length} risultati per "${query}"`
                  : `${ordered.length} utenti · ${available.length} disponibili stasera`
                }
              </Text>
              {!query.trim() && available.length > 0 && (
                <View style={s.onlinePill}>
                  <View style={s.onlineDotSmall} />
                  <Text style={s.onlinePillTxt}>{available.length} online</Text>
                </View>
              )}
            </View>
          )}

          {/* Sezione "Disponibili stasera" (solo senza ricerca) */}
          {!query.trim() && available.length > 0 && (
            <View style={s.sectionLabel}>
              <View style={s.sectionDot} />
              <Text style={s.sectionTxt}>DISPONIBILI STASERA · {available.length}</Text>
            </View>
          )}
        </>
      )}
    </View>
  );

  // Separatore tra disponibili e non
  const renderSeparator = (index: number) => {
    if (query.trim()) return <Sep />;
    if (index === available.length - 1 && others.length > 0) {
      return (
        <View>
          <Sep />
          <View style={s.sectionLabel}>
            <View style={[s.sectionDot, { backgroundColor: '#333' }]} />
            <Text style={s.sectionTxt}>ALTRI UTENTI · {others.length}</Text>
          </View>
        </View>
      );
    }
    return <Sep />;
  };

  const GroupsContent = () => {
    if (loadingGroups) return (
      <View style={s.loader}>
        <ActivityIndicator color="#7C3AED" size="large" />
        <Text style={s.loaderTxt}>Caricamento gruppi…</Text>
      </View>
    );
    if (groups.length === 0) return (
      <View style={s.empty}>
        <Text style={{ fontSize: 44 }}>👥</Text>
        <Text style={s.emptyTitle}>
          {query.trim() ? `Nessun gruppo per "${query}"` : 'Nessun gruppo trovato'}
        </Text>
        <Text style={s.emptySub}>
          {query.trim()
            ? 'Prova con un nome diverso'
            : 'Crea il primo gruppo nella tua zona!'}
        </Text>
      </View>
    );
    return (
      <FlatList
        data={groups}
        keyExtractor={g => g.id}
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            isMember={(item.memberIds ?? []).includes(me?.id ?? '')}
            onPress={() => navigation.navigate('GroupDetail', { groupId: item.id })}
            onJoin={() => navigation.navigate('GroupDetail', { groupId: item.id })}
          />
        )}
        ItemSeparatorComponent={Sep}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100, flexGrow: 1 }}
        ListHeaderComponent={
          !loadingGroups && !searching ? (
            <View style={s.statsRow}>
              <Text style={s.statsTxt}>
                {query.trim()
                  ? `${groups.length} gruppi per "${query}"`
                  : `${groups.length} gruppi disponibili`}
              </Text>
            </View>
          ) : null
        }
      />
    );
  };

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor="#0C0C0C" />

      {/* ── HEADER ── */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color="#C4B5FD" />
        </TouchableOpacity>
        <View style={s.searchBox}>
          {searching
            ? <ActivityIndicator size="small" color="#7C3AED" style={{ marginRight: 8 }} />
            : <Ionicons name="search-outline" size={17} color="#555" style={{ marginRight: 8 }} />
          }
          <TextInput
            ref={inputRef}
            style={s.searchInput}
            placeholder="Cerca per nome o username…"
            placeholderTextColor="#3A3A3A"
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            onSubmitEditing={Keyboard.dismiss}
            selectionColor="#7C3AED"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close-circle" size={17} color="#555" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
        {tab === 'gruppi' ? (
          <>
            <ListHeader />
            <GroupsContent />
          </>
        ) : loading ? (
          <View style={s.loader}>
            <ActivityIndicator color="#7C3AED" size="large" />
            <Text style={s.loaderTxt}>Caricamento utenti…</Text>
          </View>
        ) : (
          <FlatList
            data={ordered}
            keyExtractor={u => u.id}
            renderItem={renderItem}
            ListHeaderComponent={<ListHeader />}
            ItemSeparatorComponent={({ leadingItem }) => {
              const idx = ordered.indexOf(leadingItem as User);
              return renderSeparator(idx);
            }}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100, flexGrow: 1 }}
            ListEmptyComponent={
              <View style={s.empty}>
                <Text style={{ fontSize: 44 }}>🔍</Text>
                <Text style={s.emptyTitle}>
                  {query.trim() ? `Nessun risultato per "${query}"` : 'Nessun utente trovato'}
                </Text>
                <Text style={s.emptySub}>
                  {query.trim()
                    ? 'Prova con un nome diverso o controlla l\'ortografia'
                    : 'Torna più tardi, nuovi utenti si stanno registrando!'
                  }
                </Text>
              </View>
            }
          />
        )}
      </Animated.View>
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:       { flex: 1, backgroundColor: '#0C0C0C' },

  // Header
  header:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1A1A1A' },
  backBtn:    { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  searchBox:  { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#161616', borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1, borderColor: '#222' },
  searchInput:{ flex: 1, fontSize: 15, color: '#F0F0F0' },

  // Tabs
  tabs:       { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1A1A1A' },
  tab:        { flex: 1, alignItems: 'center', paddingVertical: 14, position: 'relative' },
  tabOn:      {},
  tabTxt:     { fontSize: 14, fontWeight: '600', color: '#444' },
  tabTxtOn:   { color: '#E0D4FF' },
  tabBar:     { position: 'absolute', bottom: 0, left: '20%', right: '20%', height: 2, backgroundColor: '#7C3AED', borderRadius: 1 },

  // Stats
  statsRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  statsTxt:   { fontSize: 12.5, color: '#505050' },
  onlinePill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#0A2010', borderRadius: 10, paddingHorizontal: 9, paddingVertical: 4, borderWidth: 1, borderColor: '#14532D' },
  onlineDotSmall: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#22C55E' },
  onlinePillTxt: { fontSize: 11, fontWeight: '700', color: '#22C55E' },

  // Section label
  sectionLabel: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  sectionDot:   { width: 6, height: 6, borderRadius: 3, backgroundColor: '#22C55E' },
  sectionTxt:   { fontSize: 10.5, fontWeight: '800', color: '#444', letterSpacing: 1 },

  // Loading
  loader:     { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loaderTxt:  { fontSize: 14, color: '#444' },

  // Empty
  empty:      { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 40, gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#444', textAlign: 'center' },
  emptySub:   { fontSize: 13, color: '#2E2E2E', textAlign: 'center', lineHeight: 19 },

  // Groups placeholder styles removed (now using real group list)
});

export default GlobalSearchScreen;