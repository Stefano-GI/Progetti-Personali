// GroupSearchScreen.tsx
// Scopri gruppi: tutti i gruppi non-locale visibili,
// ricerca live, click → apre la chat del gruppo (o GroupDetail se non membro)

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
import { searchGroups } from '@services/group/groupService';
import { getOrCreateGroupChat } from '@services/firebase/chatService';
import type { FirebaseGroup } from '@services/group/groupService';

interface Props { navigation: any }

// ─── Palette ──────────────────────────────────────────────────────────────────
const C = {
  bg:        '#0C0C0C',
  surface:   '#161616',
  border:    '#222',
  purple:    '#7C3AED',
  purpleHi:  '#9D5FF5',
  purpleDim: 'rgba(124,58,237,0.15)',
  text:      '#F0F0F0',
  sub:       '#555',
  green:     '#4ADE80',
};

// ─── Avatar gruppo ────────────────────────────────────────────────────────────
const GroupAvatar: React.FC<{ group: FirebaseGroup; size?: number }> = ({ group, size = 52 }) => {
  const [err, setErr] = useState(false);
  if (group.avatarUrl && !err) {
    return (
      <Image
        source={{ uri: group.avatarUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        onError={() => setErr(true)}
      />
    );
  }
  return (
    <LinearGradient
      colors={['#1E3A5F', '#1D4ED8']}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontSize: size * 0.42 }}>{group.emoji ?? '👥'}</Text>
    </LinearGradient>
  );
};

// ─── GroupRow ─────────────────────────────────────────────────────────────────
const GroupRow: React.FC<{
  group: FirebaseGroup;
  onPress: () => void;
}> = ({ group, onPress }) => (
  <TouchableOpacity style={gr.row} onPress={onPress} activeOpacity={0.75}>
    <GroupAvatar group={group} size={54} />
    <View style={gr.info}>
      <View style={gr.row1}>
        <Text style={gr.name} numberOfLines={1}>{group.name}</Text>
        {group.isPrivate && (
          <View style={gr.privatePill}>
            <Ionicons name="lock-closed" size={10} color="#A78BFA" />
            <Text style={gr.privateTxt}>Privato</Text>
          </View>
        )}
      </View>
      {group.description ? (
        <Text style={gr.desc} numberOfLines={1}>{group.description}</Text>
      ) : null}
      <Text style={gr.sub}>
        {group.memberIds?.length ?? 0} membri
        {group.location?.city ? `  ·  📍 ${group.location.city}` : ''}
      </Text>
    </View>
    <View style={gr.btn}>
      <Ionicons name="chatbubble-outline" size={13} color={C.green} />
      <Text style={gr.btnTxt}>Chat</Text>
    </View>
  </TouchableOpacity>
);

const gr = StyleSheet.create({
  row:        { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 13 },
  info:       { flex: 1, minWidth: 0 },
  row1:       { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 3 },
  name:       { fontSize: 15, fontWeight: '700', color: C.text, flexShrink: 1 },
  desc:       { fontSize: 12.5, color: '#3A3A5A', marginBottom: 3 },
  sub:        { fontSize: 12, color: C.sub },
  privatePill:{ flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(124,58,237,0.12)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: 'rgba(124,58,237,0.25)', flexShrink: 0 },
  privateTxt: { fontSize: 10, fontWeight: '700', color: '#A78BFA' },
  btn:        { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 20, borderWidth: 1.5, borderColor: '#4ADE8044', backgroundColor: '#0A2010', minWidth: 80, justifyContent: 'center' },
  btnTxt:     { fontSize: 12, fontWeight: '700', color: C.green },
});

const Sep = () => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: '#1A1A1A', marginLeft: 83 }} />;

// ─── Main ─────────────────────────────────────────────────────────────────────
export const GroupSearchScreen: React.FC<Props> = ({ navigation }) => {
  const { user: me } = useAuthStore();

  const [query, setQuery]         = useState('');
  const [groups, setGroups]       = useState<FirebaseGroup[]>([]);
  const [loading, setLoading]     = useState(true);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening]     = useState<string | null>(null);

  const inputRef    = useRef<TextInput>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout>>();
  const fadeAnim    = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    setTimeout(() => inputRef.current?.focus(), 150);
    Animated.timing(fadeAnim, { toValue: 1, duration: 280, useNativeDriver: true }).start();
    if (me?.id) loadAll();
  }, []);

  const loadAll = async () => {
    setLoading(true);
    try {
      const all = await searchGroups(me!.id, '', 200);
      // Mostra solo i gruppi di cui sei già membro
      setGroups(all.filter(g => (g.memberIds ?? []).includes(me!.id)));
    } catch {}
    finally { setLoading(false); }
  };

  // Ricerca con debounce
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim()) {
      if (me?.id) loadAll();
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const results = await searchGroups(me?.id ?? '', query.trim(), 100);
        // Solo gruppi di cui sei membro
        setGroups(results.filter(g => (g.memberIds ?? []).includes(me?.id ?? '')));
      } catch {}
      finally { setSearching(false); }
    }, 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [query]);

  const handlePress = useCallback(async (group: FirebaseGroup) => {
    if (!me?.id) return;
    const isMember = (group.memberIds ?? []).includes(me.id);

    if (isMember) {
      setOpening(group.id);
      try {
        const chatRoom = await getOrCreateGroupChat(
          group.id,
          group.name,
          group.memberIds ?? [],
          group.avatarUrl,
          me.id,
        );
        // Usa chatRoom.id (stringa) — mai l'oggetto intero come chatId
        navigation.navigate('ChatDetail', {
          chatId: chatRoom.id,
          chatName: group.name,
          isGroup: true,
          groupId: group.id,
        });
      } catch {
        navigation.navigate('GroupDetail', { groupId: group.id });
      } finally {
        setOpening(null);
      }
    } else {
      navigation.navigate('GroupDetail', { groupId: group.id });
    }
  }, [me, navigation]);

  const renderItem = useCallback(({ item }: { item: FirebaseGroup }) => (
    <View>
      {opening === item.id
        ? <View style={s.openingRow}><ActivityIndicator color={C.purple} size="small" /></View>
        : <GroupRow group={item} onPress={() => handlePress(item)} />
      }
    </View>
  ), [opening, handlePress]);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />

      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={22} color="#C4B5FD" />
        </TouchableOpacity>
        <View style={s.searchBox}>
          {searching
            ? <ActivityIndicator size="small" color={C.purple} style={{ marginRight: 8 }} />
            : <Ionicons name="search-outline" size={17} color={C.sub} style={{ marginRight: 8 }} />
          }
          <TextInput
            ref={inputRef}
            style={s.searchInput}
            placeholder="Cerca gruppi per nome o città…"
            placeholderTextColor="#3A3A3A"
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            onSubmitEditing={Keyboard.dismiss}
            selectionColor={C.purple}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {query.length > 0 && (
            <TouchableOpacity onPress={() => setQuery('')} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <Ionicons name="close-circle" size={17} color={C.sub} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <Animated.View style={{ flex: 1, opacity: fadeAnim }}>
        {loading ? (
          <View style={s.loader}>
            <ActivityIndicator color={C.purple} size="large" />
            <Text style={s.loaderTxt}>Caricamento gruppi…</Text>
          </View>
        ) : (
          <FlatList
            data={groups}
            keyExtractor={g => g.id}
            renderItem={renderItem}
            ItemSeparatorComponent={Sep}
            keyboardDismissMode="on-drag"
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100, flexGrow: 1 }}
            ListHeaderComponent={
              !loading && !searching ? (
                <View style={s.statsRow}>
                  <Text style={s.statsTxt}>
                    {query.trim()
                      ? `${groups.length} gruppi per "${query}"`
                      : `${groups.length} tuoi gruppi`}
                  </Text>
                </View>
              ) : null
            }
            ListEmptyComponent={
              <View style={s.empty}>
                <Text style={{ fontSize: 44 }}>👥</Text>
                <Text style={s.emptyTitle}>
                  {query.trim() ? `Nessun gruppo per "${query}"` : 'Non sei ancora in nessun gruppo'}
                </Text>
                <Text style={s.emptySub}>
                  {query.trim()
                    ? 'Prova con un nome diverso'
                    : 'Unisciti a un gruppo dalla sezione Gruppi!'}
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
  safe:       { flex: 1, backgroundColor: C.bg },
  header:     { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1A1A1A' },
  backBtn:    { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19 },
  searchBox:  { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: C.surface, borderRadius: 14, paddingHorizontal: 13, paddingVertical: 10, borderWidth: 1, borderColor: C.border },
  searchInput:{ flex: 1, fontSize: 15, color: C.text },
  statsRow:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  statsTxt:   { fontSize: 12.5, color: '#505050' },
  loader:     { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loaderTxt:  { fontSize: 14, color: C.sub },
  openingRow: { height: 80, alignItems: 'center', justifyContent: 'center' },
  empty:      { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 80, paddingHorizontal: 40, gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: '#444', textAlign: 'center' },
  emptySub:   { fontSize: 13, color: '#2E2E2E', textAlign: 'center', lineHeight: 19 },
});

export default GroupSearchScreen;