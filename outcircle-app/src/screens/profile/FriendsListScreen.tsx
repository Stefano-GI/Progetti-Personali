// FriendsListScreen.tsx — Lista amici di un profilo

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Image, ActivityIndicator, TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '@store';
import { AuthService } from '@services/firebase';
import { loadSettings } from '@services/settings/settingsService';
import type { User } from '@types';

const C = {
  bg:     '#080812',
  card:   '#0F0F1E',
  border: 'rgba(255,255,255,0.07)',
  purple: '#A78BFA',
  text:   '#F0EEFF',
  muted:  '#8A849E',
  input:  '#13132A',
};

interface Props {
  navigation: any;
  route: { params: { userId: string; displayName?: string } };
}

export default function FriendsListScreen({ navigation, route }: Props) {
  const { userId, displayName } = route.params;
  const { user: me } = useAuthStore();

  const [friends, setFriends]   = useState<User[]>([]);
  const [filtered, setFiltered] = useState<User[]>([]);
  const [loading, setLoading]   = useState(true);
  const [locked, setLocked]     = useState(false);
  const [search, setSearch]     = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Se non è il mio profilo, controlla se ha la lista amici privata
      if (userId !== me?.id) {
        const settings = await loadSettings(userId).catch(() => null);
        if (settings?.privateFriends) {
          setLocked(true);
          setLoading(false);
          return;
        }
      }

      const profile = await AuthService.getUserProfile(userId);
      if (!profile) { setLoading(false); return; }

      const connectionIds: string[] = Array.isArray(profile.connections) ? profile.connections : [];
      if (connectionIds.length === 0) { setFriends([]); setFiltered([]); setLoading(false); return; }

      const profiles = await Promise.all(
        connectionIds.map(id => AuthService.getUserProfile(id).catch(() => null))
      );
      const valid = profiles.filter(Boolean) as User[];
      setFriends(valid);
      setFiltered(valid);
    } catch {
      setFriends([]);
      setFiltered([]);
    } finally {
      setLoading(false);
    }
  }, [userId, me?.id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!search.trim()) { setFiltered(friends); return; }
    const q = search.toLowerCase();
    setFiltered(friends.filter(f =>
      f.displayName?.toLowerCase().includes(q) ||
      (f as any).username?.toLowerCase().includes(q)
    ));
  }, [search, friends]);

  const isOwn = userId === me?.id;
  const title = isOwn ? 'I miei amici' : `Amici di ${displayName || 'Utente'}`;

  const renderItem = ({ item }: { item: User }) => (
    <TouchableOpacity
      style={s.item}
      activeOpacity={0.8}
      onPress={() => {
        if (item.id === me?.id) {
          navigation.navigate('Profile');
        } else {
          navigation.navigate('UserProfile', { userId: item.id });
        }
      }}
    >
      <View style={s.avatar}>
        {item.avatarUrl
          ? <Image source={{ uri: item.avatarUrl }} style={s.avatarImg} />
          : <View style={[s.avatarImg, s.avatarFallback]}>
              <Text style={s.avatarInitial}>{item.displayName?.charAt(0)?.toUpperCase()}</Text>
            </View>
        }
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.name}>{item.displayName}</Text>
        <Text style={s.username}>@{(item as any).username || ''}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color="#333" />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>{title}</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={C.purple} />
        </View>
      ) : locked ? (
        <View style={s.center}>
          <Text style={{ fontSize: 48, marginBottom: 16 }}>🔒</Text>
          <Text style={s.lockedTitle}>Lista privata</Text>
          <Text style={s.lockedSub}>Questo utente ha scelto di{'\n'}non mostrare i suoi amici.</Text>
        </View>
      ) : (
        <>
          {/* Search */}
          {friends.length > 5 && (
            <View style={s.searchWrap}>
              <Ionicons name="search-outline" size={16} color={C.muted} style={{ marginRight: 8 }} />
              <TextInput
                style={s.searchInput}
                value={search}
                onChangeText={setSearch}
                placeholder="Cerca..."
                placeholderTextColor="#333"
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => setSearch('')}>
                  <Ionicons name="close-circle" size={16} color={C.muted} />
                </TouchableOpacity>
              )}
            </View>
          )}

          <FlatList
            data={filtered}
            keyExtractor={item => item.id}
            renderItem={renderItem}
            contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 }}
            ListEmptyComponent={() => (
              <View style={s.center}>
                <Text style={{ fontSize: 44, marginBottom: 14 }}>👥</Text>
                <Text style={s.emptyTitle}>
                  {search ? 'Nessun risultato' : isOwn ? 'Nessun amico ancora' : 'Nessun amico'}
                </Text>
                {!search && isOwn && (
                  <Text style={s.emptySub}>Esplora e aggiungi persone!</Text>
                )}
              </View>
            )}
            ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: '#111', marginLeft: 72 }} />}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16,
    borderBottomWidth: 1, borderBottomColor: '#111',
  },
  backBtn:     { width: 36, height: 36, borderRadius: 12, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#1C1C1C' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFF', flex: 1, textAlign: 'center' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },

  searchWrap: {
    flexDirection: 'row', alignItems: 'center',
    marginHorizontal: 16, marginVertical: 10,
    backgroundColor: C.input, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 10,
    borderWidth: 1, borderColor: C.border,
  },
  searchInput: { flex: 1, fontSize: 15, color: C.text },

  item: {
    flexDirection: 'row', alignItems: 'center', paddingVertical: 12,
    paddingHorizontal: 4,
  },
  avatar:       { marginRight: 14 },
  avatarImg:    { width: 50, height: 50, borderRadius: 16 },
  avatarFallback: { backgroundColor: '#2D1B69', alignItems: 'center', justifyContent: 'center' },
  avatarInitial:{ fontSize: 20, fontWeight: '700', color: C.purple },
  name:         { fontSize: 15, fontWeight: '700', color: C.text },
  username:     { fontSize: 13, color: C.muted, marginTop: 2 },

  lockedTitle: { fontSize: 18, fontWeight: '700', color: C.text, textAlign: 'center', marginBottom: 8 },
  lockedSub:   { fontSize: 14, color: C.muted, textAlign: 'center', lineHeight: 21 },

  emptyTitle: { fontSize: 16, fontWeight: '700', color: C.muted, textAlign: 'center', marginBottom: 6 },
  emptySub:   { fontSize: 13, color: '#333', textAlign: 'center' },
});
