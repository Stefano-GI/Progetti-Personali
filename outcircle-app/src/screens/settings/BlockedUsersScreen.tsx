// BlockedUsersScreen.tsx — Gestione utenti bloccati

import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Image, ActivityIndicator, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuthStore } from '@store';
import { getBlockedUsers, unblockUser } from '@services/firebase/friendshipExtensions';
import { AuthService } from '@services/firebase';

const C = {
  bg:     '#080812',
  card:   '#0F0F1E',
  border: 'rgba(255,255,255,0.07)',
  purple: '#A78BFA',
  red:    '#F87171',
  text:   '#F0EEFF',
  muted:  '#8A849E',
};

interface BlockedUser {
  id: string;
  displayName: string;
  username: string;
  avatarUrl?: string;
}

interface Props { navigation: any }

export default function BlockedUsersScreen({ navigation }: Props) {
  const { user } = useAuthStore();
  const [blocked, setBlocked]       = useState<BlockedUser[]>([]);
  const [loading, setLoading]       = useState(true);
  const [unblocking, setUnblocking] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const ids = await getBlockedUsers(user.id);
      const profiles = await Promise.all(
        ids.map(id => AuthService.getUserProfile(id).catch(() => null))
      );
      setBlocked(
        profiles
          .filter(Boolean)
          .map(p => ({
            id: p!.id,
            displayName: p!.displayName || 'Utente',
            username: (p as any).username || '',
            avatarUrl: (p as any).avatarUrl,
          }))
      );
    } catch {
      Alert.alert('Errore', 'Impossibile caricare la lista degli utenti bloccati.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load]);

  const handleUnblock = (item: BlockedUser) => {
    Alert.alert(
      'Sblocca utente',
      `Vuoi sbloccare ${item.displayName}? Potrà di nuovo vedere il tuo profilo e contattarti.`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Sblocca',
          style: 'destructive',
          onPress: async () => {
            if (!user) return;
            setUnblocking(item.id);
            try {
              await unblockUser(user.id, item.id);
              setBlocked(prev => prev.filter(b => b.id !== item.id));
            } catch {
              Alert.alert('Errore', 'Impossibile sbloccare l\'utente. Riprova.');
            } finally {
              setUnblocking(null);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }: { item: BlockedUser }) => (
    <View style={s.item}>
      <View style={s.avatarWrap}>
        {item.avatarUrl
          ? <Image source={{ uri: item.avatarUrl }} style={s.avatar} />
          : <LinearGradient colors={['#2D1B69', '#1E1B4B']} style={s.avatar}>
              <Text style={s.avatarInitial}>{item.displayName.charAt(0).toUpperCase()}</Text>
            </LinearGradient>
        }
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.name}>{item.displayName}</Text>
        {item.username ? <Text style={s.username}>@{item.username}</Text> : null}
      </View>
      <TouchableOpacity
        style={[s.unblockBtn, unblocking === item.id && { opacity: 0.5 }]}
        onPress={() => handleUnblock(item)}
        disabled={unblocking === item.id}
        activeOpacity={0.8}
      >
        {unblocking === item.id
          ? <ActivityIndicator size="small" color={C.red} />
          : <Text style={s.unblockTxt}>Sblocca</Text>
        }
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={s.container} edges={['top']}>
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#fff" />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Account Bloccati</Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={s.center}>
          <ActivityIndicator size="large" color={C.purple} />
        </View>
      ) : (
        <FlatList
          data={blocked}
          keyExtractor={item => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 40 }}
          ItemSeparatorComponent={() => (
            <View style={{ height: 1, backgroundColor: '#111', marginLeft: 72 }} />
          )}
          ListEmptyComponent={() => (
            <View style={s.center}>
              <Text style={{ fontSize: 48, marginBottom: 16 }}>🔓</Text>
              <Text style={s.emptyTitle}>Nessun utente bloccato</Text>
              <Text style={s.emptySub}>Gli utenti che blocchi appariranno qui.</Text>
            </View>
          )}
        />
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
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#FFF' },

  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, marginTop: 60 },

  item: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: 12, paddingHorizontal: 4,
  },
  avatarWrap: { marginRight: 14 },
  avatar:     { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 20, fontWeight: '700', color: C.purple },

  name:     { fontSize: 15, fontWeight: '700', color: C.text },
  username: { fontSize: 13, color: C.muted, marginTop: 2 },

  unblockBtn: {
    paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: 12, borderWidth: 1,
    borderColor: C.red + '60',
    backgroundColor: 'rgba(248,113,113,0.08)',
    minWidth: 72, alignItems: 'center',
  },
  unblockTxt: { fontSize: 13, fontWeight: '700', color: C.red },

  emptyTitle: { fontSize: 17, fontWeight: '700', color: C.muted, textAlign: 'center', marginBottom: 8 },
  emptySub:   { fontSize: 14, color: '#333', textAlign: 'center' },
});
