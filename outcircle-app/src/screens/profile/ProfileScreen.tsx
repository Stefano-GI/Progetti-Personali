// ProfileScreen.tsx — v2 Premium Redesign
// Design: dark premium con hero avatar grande, sezioni card compatte,
// XP bar animata, layout pulito stile Telegram/Instagram dark

import React, { useEffect, useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Image, Alert, ActivityIndicator, RefreshControl,
  StatusBar, Modal, TouchableWithoutFeedback, Animated,
  Dimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '@theme';
import { useAuthStore, useFriendsStore } from '@store';
import { useProfile } from '@hooks';
import { AuthService, ProfileService } from '@services/firebase';
import { NotificationFactory } from '@services/firebase/notificationService';
import { fetchUserXPAndLevel, subscribeToUserXP } from '@services/firebase/missionService';
import type { UserStatus, PersonalityType } from '@types';

const { width: SCREEN_W } = Dimensions.get('window');

const C = {
  bg:         '#080812',
  surface:    '#0F0F1E',
  card:       '#13132A',
  cardBorder: 'rgba(255,255,255,0.07)',
  purple:     '#A78BFA',
  purpleDeep: '#6D28D9',
  purpleDim:  'rgba(167,139,250,0.12)',
  gold:       '#FCD34D',
  goldDim:    'rgba(252,211,77,0.12)',
  green:      '#34D399',
  greenDim:   'rgba(52,211,153,0.12)',
  blue:       '#60A5FA',
  text:       '#F0EEFF',
  textSec:    '#8A849E',
  textDim:    '#3A364A',
  red:        '#F87171',
};

const INTERESTS_MAP: Record<string, { name: string; emoji: string }> = {
  food: { name: 'Food & Drink', emoji: '🍕' },
  cinema: { name: 'Cinema', emoji: '🎬' },
  arte: { name: 'Arte', emoji: '🎨' },
  sport: { name: 'Sport', emoji: '🏃' },
  gaming: { name: 'Gaming', emoji: '🎮' },
  lettura: { name: 'Lettura', emoji: '📚' },
  musica: { name: 'Musica', emoji: '🎵' },
  viaggi: { name: 'Viaggi', emoji: '✈️' },
  natura: { name: 'Natura', emoji: '🌿' },
  teatro: { name: 'Teatro', emoji: '🎭' },
  fotografia: { name: 'Fotografia', emoji: '📸' },
  cucina: { name: 'Cucina', emoji: '👨‍🍳' },
  tech: { name: 'Tech', emoji: '💻' },
  fitness: { name: 'Fitness', emoji: '💪' },
  yoga: { name: 'Yoga', emoji: '🧘' },
  dancing: { name: 'Ballo', emoji: '💃' },
};

const XP_PER_LEVEL = 500;
const xpProgress = (xp: number, level: number) => {
  const base = (level - 1) * XP_PER_LEVEL;
  const next = level * XP_PER_LEVEL;
  return Math.min(1, Math.max(0, (xp - base) / (next - base)));
};

interface ProfileScreenProps {
  navigation: any;
  route?: { params?: { userId?: string } };
}

const XPBar: React.FC<{ xp: number; level: number; color: string }> = ({ xp, level, color }) => {
  const progress = xpProgress(xp, level);
  const animW = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(animW, { toValue: progress, duration: 900, useNativeDriver: false, delay: 300 }).start();
  }, [progress]);
  const next = level * XP_PER_LEVEL;
  return (
    <View style={xpb.wrap}>
      <View style={xpb.row}>
        <Text style={xpb.label}>XP {xp.toLocaleString()}</Text>
        <Text style={xpb.next}>LV {level + 1} → {next.toLocaleString()} XP</Text>
      </View>
      <View style={xpb.track}>
        <Animated.View style={[xpb.fill, { width: animW.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }), backgroundColor: color }]} />
      </View>
    </View>
  );
};
const xpb = StyleSheet.create({
  wrap:  { marginTop: 10, paddingHorizontal: 20, width: '100%' },
  row:   { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: 11, fontWeight: '700', color: 'rgba(255,255,255,0.5)' },
  next:  { fontSize: 11, color: 'rgba(255,255,255,0.3)' },
  track: { height: 3, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 2, overflow: 'hidden' },
  fill:  { height: '100%', borderRadius: 2 },
});

const SectionCard: React.FC<{ title?: string; icon?: string; iconColor?: string; children: React.ReactNode; style?: any }> = ({ title, icon, iconColor = C.purple, children, style }) => (
  <View style={[sc.card, style]}>
    {title && (
      <View style={sc.header}>
        {icon && <Ionicons name={icon as any} size={12} color={iconColor} />}
        <Text style={[sc.title, { color: iconColor }]}>{title}</Text>
      </View>
    )}
    {children}
  </View>
);
const sc = StyleSheet.create({
  card:   { backgroundColor: C.card, borderRadius: 20, padding: 16, marginBottom: 10, borderWidth: 1, borderColor: C.cardBorder },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 14 },
  title:  { fontSize: 10, fontWeight: '800', letterSpacing: 1.4 },
});

const Chip: React.FC<{ label: string; emoji?: string; color?: string; bg?: string }> = ({ label, emoji, color = C.textSec, bg = 'rgba(255,255,255,0.06)' }) => (
  <View style={[ch.wrap, { backgroundColor: bg, borderColor: color + '35' }]}>
    {emoji && <Text style={{ fontSize: 12 }}>{emoji}</Text>}
    <Text style={[ch.txt, { color }]}>{label}</Text>
  </View>
);
const ch = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  txt:  { fontSize: 12, fontWeight: '600' },
});

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ navigation, route }) => {
  const { user: currentUser, logout: logoutStore, setUser } = useAuthStore();
  const { friends } = useFriendsStore();
  const { loadProfile } = useProfile();
  const insets = useSafeAreaInsets();

  const [profileUser, setProfileUser] = useState(currentUser);
  const [refreshing, setRefreshing]   = useState(false);
  const [showStatusModal, setShowStatusModal] = useState(false);
  const [userXP, setUserXP]       = useState<number>(0);
  const [userLevel, setUserLevel] = useState<number>(currentUser?.level ?? 1);
  const [friendStatus, setFriendStatus] = useState<'none' | 'sent' | 'received' | 'friends'>('none');
  const [friendLoading, setFriendLoading] = useState(false);

  const isOwnProfile = !route?.params?.userId || route.params.userId === currentUser?.id;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  useEffect(() => { fetchProfile(); }, [route?.params?.userId]);

  useEffect(() => {
    if (!isOwnProfile && currentUser?.id && route?.params?.userId) {
      ProfileService.getFriendRequestStatus(currentUser.id, route.params.userId).then(s => setFriendStatus(s));
    }
  }, [route?.params?.userId, isOwnProfile]);

  useEffect(() => {
    const uid = route?.params?.userId ?? currentUser?.id;
    if (!uid) return;
    fetchUserXPAndLevel(uid).then(({ xp, level }) => { setUserXP(xp); setUserLevel(level); });
    const unsub = subscribeToUserXP(uid, (xp, lvl) => { setUserXP(xp); setUserLevel(lvl); });
    return () => unsub();
  }, [route?.params?.userId, currentUser?.id]);

  useEffect(() => { if (isOwnProfile && currentUser) setProfileUser(currentUser); }, [currentUser]);

  const fetchProfile = async () => {
    if (route?.params?.userId && route.params.userId !== currentUser?.id) {
      const p = await loadProfile(route.params.userId);
      setProfileUser(p);
    } else {
      setProfileUser(currentUser);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    if (currentUser?.id) {
      const fresh = await ProfileService.getUserProfile(currentUser.id);
      if (fresh) { setProfileUser(fresh); if (isOwnProfile) setUser(fresh); }
    }
    setRefreshing(false);
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Sei sicuro di voler uscire?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Esci', style: 'destructive', onPress: async () => {
        try { await AuthService.logout(); logoutStore(); }
        catch { Alert.alert('Errore', 'Impossibile effettuare il logout'); }
      }},
    ]);
  };

  const handleStatusChange = async (newStatus: UserStatus) => {
    if (!isOwnProfile || !currentUser?.id) return;
    try {
      await ProfileService.updateUserStatus(currentUser.id, newStatus);
      const updated = await ProfileService.getUserProfile(currentUser.id);
      if (updated) { setProfileUser(updated); setUser(updated); }
    } catch { Alert.alert('Errore', 'Impossibile aggiornare lo stato'); }
  };

  const handleFriendAction = async () => {
    if (!currentUser?.id || !profileUser?.id) return;
    setFriendLoading(true);
    try {
      if (friendStatus === 'none') {
        await ProfileService.sendFriendRequest(currentUser.id, profileUser.id);
        await NotificationFactory.connectionRequest(profileUser.id, currentUser.id, currentUser.displayName ?? 'Utente', currentUser.avatarUrl);
        setFriendStatus('sent');
      } else if (friendStatus === 'received') {
        await ProfileService.acceptFriendRequest(profileUser.id, currentUser.id);
        setFriendStatus('friends');
      } else if (friendStatus === 'sent') {
        await ProfileService.cancelFriendRequest(currentUser.id, profileUser.id);
        setFriendStatus('none');
      }
    } catch { Alert.alert('Errore', 'Impossibile aggiornare la richiesta'); }
    finally { setFriendLoading(false); }
  };

  if (!profileUser) {
    return <View style={s.centered}><ActivityIndicator size="large" color={C.purple} /></View>;
  }

  const user = profileUser;

  const STATUS_CFG = {
    solo:                { emoji: '👤', label: 'Solo',        color: C.purple, bg: C.purpleDim },
    has_group:           { emoji: '👥', label: 'In gruppo',   color: C.green,  bg: C.greenDim  },
    looking_for_friends: { emoji: '✨', label: 'Cerco amici', color: C.gold,   bg: C.goldDim   },
  };
  const PERSONALITY_CFG: Record<string, { icon: string; label: string; color: string }> = {
    adventurer: { icon: 'rocket-outline',  label: 'Avventuriero',  color: C.red    },
    socializer: { icon: 'people-outline',  label: 'Socializzatore', color: C.purple },
    explorer:   { icon: 'compass-outline', label: 'Esploratore',   color: C.blue   },
    chill:      { icon: 'leaf-outline',    label: 'Rilassato',     color: C.green  },
    organizer:  { icon: 'grid-outline',    label: 'Organizzatore', color: C.gold   },
  };
  const ENERGY_CFG: Record<string, { icon: string; label: string; color: string }> = {
    low:    { icon: 'moon-outline',         label: 'Introverso', color: C.blue   },
    medium: { icon: 'partly-sunny-outline', label: 'Ambiverso',  color: C.purple },
    high:   { icon: 'sunny-outline',        label: 'Estroverso', color: C.gold   },
  };

  const personalityKey = Array.isArray(user.personality) ? user.personality[0] : user.personality;
  const statusCfg      = STATUS_CFG[user.status as keyof typeof STATUS_CFG] ?? STATUS_CFG.solo;
  const personalityCfg = PERSONALITY_CFG[personalityKey] ?? PERSONALITY_CFG.explorer;
  const energyCfg      = ENERGY_CFG[user.socialEnergy] ?? ENERGY_CFG.medium;
  const levelColor     = userLevel >= 10 ? C.gold : userLevel >= 5 ? C.purple : C.blue;

  const validInterests = Array.isArray(user.interests)
    ? (user.interests as any[]).map(i => {
        const id = typeof i === 'string' ? i : i?.id ?? '';
        return INTERESTS_MAP[id] ? { id, ...INTERESTS_MAP[id] } : null;
      }).filter(Boolean) as { id: string; name: string; emoji: string }[]
    : [];

  const friendsCount = isOwnProfile ? friends.length : (Array.isArray(user.connections) ? user.connections.length : 0);

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={C.purple} />}
      >
        <Animated.View style={{ opacity: fadeAnim }}>

          {/* ─── HERO ────────────────────────────────────────────────────────── */}
          <View style={s.hero}>
            <LinearGradient colors={['#1A0E3A', '#0D0820', C.bg]} style={StyleSheet.absoluteFill} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} />
            <View style={[s.heroOrb, { backgroundColor: levelColor + '18' }]} />

            {/* Azioni header */}
            <View style={s.heroActions}>
              {!isOwnProfile
                ? <TouchableOpacity style={s.heroBtn} onPress={() => navigation.goBack()}><Ionicons name="chevron-back" size={22} color="#fff" /></TouchableOpacity>
                : <View style={{ width: 38 }} />
              }
              {isOwnProfile && (
                <TouchableOpacity style={s.heroBtn} onPress={() => navigation.navigate('Settings')}>
                  <Ionicons name="settings-outline" size={20} color="rgba(255,255,255,0.7)" />
                </TouchableOpacity>
              )}
            </View>

            {/* Avatar */}
            <View style={s.avatarWrap}>
              <LinearGradient colors={[levelColor + '70', levelColor + '20']} style={s.avatarRing}>
                {user.avatarUrl
                  ? <Image source={{ uri: user.avatarUrl }} style={s.avatar} />
                  : <LinearGradient colors={['#5B21B6', '#2D1260']} style={s.avatar}>
                      <Text style={s.avatarInitial}>{user.displayName?.charAt(0)?.toUpperCase()}</Text>
                    </LinearGradient>
                }
              </LinearGradient>
              <View style={[s.levelBadge, { backgroundColor: levelColor }]}>
                <Text style={s.levelBadgeTxt}>LV {userLevel}</Text>
              </View>
            </View>

            <Text style={s.displayName}>{user.displayName}</Text>
            <Text style={s.username}>@{user.username}</Text>

            {/* Status chip */}
            <TouchableOpacity
              style={[s.statusChip, { backgroundColor: statusCfg.bg, borderColor: statusCfg.color + '50' }]}
              onPress={() => isOwnProfile && setShowStatusModal(true)}
              activeOpacity={isOwnProfile ? 0.7 : 1}
            >
              <Text style={{ fontSize: 13 }}>{statusCfg.emoji}</Text>
              <Text style={[s.statusChipTxt, { color: statusCfg.color }]}>{statusCfg.label}</Text>
              {isOwnProfile && <Ionicons name="chevron-down" size={11} color={statusCfg.color} />}
            </TouchableOpacity>

            {/* Stats */}
            <View style={s.statsRow}>
              <View style={s.statItem}>
                <Text style={s.statVal}>{userLevel}</Text>
                <Text style={s.statLbl}>Livello</Text>
              </View>
              <View style={s.statDiv} />
              <TouchableOpacity
                style={s.statItem}
                onPress={() => navigation.navigate('FriendsList', { userId: isOwnProfile ? currentUser?.id : user.id, displayName: user.displayName })}
                activeOpacity={0.7}
              >
                <Text style={s.statVal}>{friendsCount}</Text>
                <Text style={s.statLbl}>Amici</Text>
              </TouchableOpacity>
              <View style={s.statDiv} />
              <View style={s.statItem}>
                <Text style={s.statVal}>{userXP >= 1000 ? `${(userXP / 1000).toFixed(1)}k` : userXP}</Text>
                <Text style={s.statLbl}>Punti XP</Text>
              </View>
            </View>

            {/* XP bar */}
            <XPBar xp={userXP} level={userLevel} color={levelColor} />

            {/* CTA */}
            <View style={s.heroCTA}>
              {isOwnProfile ? (
                <TouchableOpacity style={[s.ctaPrimary, { flex: 1 }]} onPress={() => navigation.navigate('EditProfile')} activeOpacity={0.85}>
                  <LinearGradient colors={['#7C3AED', '#5B21B6']} style={s.ctaGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                    <Ionicons name="create-outline" size={16} color="#fff" />
                    <Text style={s.ctaTxt}>Modifica profilo</Text>
                  </LinearGradient>
                </TouchableOpacity>
              ) : (
                <>
                  <TouchableOpacity
                    style={[s.ctaPrimary, { flex: 1 }]}
                    onPress={handleFriendAction}
                    disabled={friendLoading || friendStatus === 'friends'}
                    activeOpacity={0.85}
                  >
                    <LinearGradient
                      colors={friendStatus === 'friends' ? ['#059669', '#047857'] : ['#7C3AED', '#5B21B6']}
                      style={s.ctaGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    >
                      {friendLoading ? <ActivityIndicator size="small" color="#fff" /> : (
                        <>
                          <Ionicons name={friendStatus === 'friends' ? 'checkmark-circle' : friendStatus === 'sent' ? 'time-outline' : 'person-add-outline'} size={16} color="#fff" />
                          <Text style={s.ctaTxt}>
                            {friendStatus === 'friends' ? 'Siete amici' : friendStatus === 'sent' ? 'Richiesta inviata' : friendStatus === 'received' ? 'Accetta' : 'Aggiungi'}
                          </Text>
                        </>
                      )}
                    </LinearGradient>
                  </TouchableOpacity>
                  <TouchableOpacity style={s.ctaSecondary} onPress={() => navigation.navigate('ChatList')} activeOpacity={0.8}>
                    <Ionicons name="chatbubble-outline" size={18} color={C.purple} />
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          {/* ─── CONTENT ─────────────────────────────────────────────────────── */}
          <View style={s.content}>

            {/* Bio */}
            {user.bio ? (
              <SectionCard title="BIO" icon="person-outline">
                <Text style={s.bioTxt}>{user.bio}</Text>
              </SectionCard>
            ) : null}

            {/* Personalità + Energia */}
            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 10 }}>
              <View style={[s.traitCard, { borderColor: personalityCfg.color + '30' }]}>
                <View style={[s.traitIconWrap, { backgroundColor: personalityCfg.color + '18' }]}>
                  <Ionicons name={personalityCfg.icon as any} size={20} color={personalityCfg.color} />
                </View>
                <Text style={s.traitLbl}>PERSONALITÀ</Text>
                <Text style={[s.traitVal, { color: personalityCfg.color }]}>{personalityCfg.label}</Text>
              </View>
              <View style={[s.traitCard, { borderColor: energyCfg.color + '30' }]}>
                <View style={[s.traitIconWrap, { backgroundColor: energyCfg.color + '18' }]}>
                  <Ionicons name={energyCfg.icon as any} size={20} color={energyCfg.color} />
                </View>
                <Text style={s.traitLbl}>ENERGIA</Text>
                <Text style={[s.traitVal, { color: energyCfg.color }]}>{energyCfg.label}</Text>
              </View>
            </View>

            {/* Interessi */}
            {validInterests.length > 0 && (
              <SectionCard title="INTERESSI" icon="heart-outline" iconColor={C.red}>
                <View style={s.chipWrap}>
                  {validInterests.map(item => (
                    <Chip key={item.id} label={item.name} emoji={item.emoji} color={C.purple} bg={C.purpleDim} />
                  ))}
                </View>
              </SectionCard>
            )}

            {/* Stile di vita */}
            {((Array.isArray(user.lifestyle) && user.lifestyle.length > 0) ||
              (Array.isArray(user.outingTypes) && user.outingTypes.length > 0) ||
              (Array.isArray(user.lookingFor) && user.lookingFor.length > 0)) && (
              <SectionCard title="STILE DI VITA" icon="flame-outline" iconColor={C.gold}>
                {Array.isArray(user.lifestyle) && user.lifestyle.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={s.subLabel}>Lifestyle</Text>
                    <View style={s.chipWrap}>
                      {(user.lifestyle as string[]).map((item, i) => <Chip key={i} label={item} color={C.gold} bg={C.goldDim} />)}
                    </View>
                  </View>
                )}
                {Array.isArray(user.outingTypes) && user.outingTypes.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={s.subLabel}>Tipo uscite</Text>
                    <View style={s.chipWrap}>
                      {(user.outingTypes as string[]).map((item, i) => <Chip key={i} label={item} color={C.blue} bg="rgba(96,165,250,0.10)" />)}
                    </View>
                  </View>
                )}
                {Array.isArray(user.lookingFor) && user.lookingFor.length > 0 && (
                  <View>
                    <Text style={s.subLabel}>Cerco</Text>
                    <View style={s.chipWrap}>
                      {(user.lookingFor as string[]).map((item, i) => <Chip key={i} label={item} color={C.green} bg={C.greenDim} />)}
                    </View>
                  </View>
                )}
              </SectionCard>
            )}

            {/* Preferenze */}
            {(user.weekendVibe || user.budget || user.groupPreference || user.meetingFrequency || (Array.isArray(user.availability) && user.availability.length > 0)) && (
              <SectionCard title="PREFERENZE" icon="options-outline" iconColor={C.blue}>
                <View style={s.prefsGrid}>
                  {user.weekendVibe && <View style={s.prefItem}><Text style={s.prefLbl}>Weekend</Text><Text style={s.prefVal}>{{ relaxed: 'Relax 🛋️', adventurous: 'Avventura 🧗', spontaneous: 'Spontaneo ⚡', planner: 'Pianificato 📋' }[user.weekendVibe as string] ?? user.weekendVibe}</Text></View>}
                  {user.budget && <View style={s.prefItem}><Text style={s.prefLbl}>Budget</Text><Text style={s.prefVal}>{{ low: '€ Economico', medium: '€€ Moderato', high: '€€€ Premium', flexible: 'Flessibile' }[user.budget as string] ?? user.budget}</Text></View>}
                  {user.groupPreference && <View style={s.prefItem}><Text style={s.prefLbl}>Gruppo</Text><Text style={s.prefVal}>{{ small: '2–5 pers.', medium: '6–10 pers.', large: '10+ pers.', any: 'Qualsiasi' }[user.groupPreference as string] ?? user.groupPreference}</Text></View>}
                  {user.meetingFrequency && <View style={s.prefItem}><Text style={s.prefLbl}>Frequenza</Text><Text style={s.prefVal}>{{ rare: 'Raramente', sometimes: 'A volte', often: 'Spesso', always: 'Sempre' }[user.meetingFrequency as string] ?? user.meetingFrequency}</Text></View>}
                </View>
                {Array.isArray(user.availability) && user.availability.length > 0 && (
                  <View style={[s.chipWrap, { marginTop: 12 }]}>
                    {(user.availability as string[]).map((item, i) => (
                      <Chip key={i} color={C.purple} bg={C.purpleDim} label={{ 'weekday-morning': 'Lun-Ven Mattina', 'weekday-evening': 'Lun-Ven Sera', 'weekend-day': 'Weekend Giorno', 'weekend-night': 'Weekend Notte' }[item] ?? item} />
                    ))}
                  </View>
                )}
              </SectionCard>
            )}


            {/* Menu azioni — solo profilo proprio */}
            {isOwnProfile && (
              <SectionCard title="MENU" icon="apps-outline">
                {[
                  { label: 'Itinerari Salvati', icon: 'bookmark',  color: C.purple,  bg: C.purpleDim,                  screen: 'SavedItineraries' },
                  { label: 'Connessioni',       icon: 'people',    color: C.blue,    bg: 'rgba(96,165,250,0.10)',       screen: 'Connections'      },
                  { label: 'Impostazioni',      icon: 'settings',  color: C.textSec, bg: 'rgba(255,255,255,0.06)',     screen: 'Settings'         },
                ].map((item, idx, arr) => (
                  <TouchableOpacity
                    key={item.screen}
                    style={[s.menuRow, idx < arr.length - 1 && s.menuRowBorder]}
                    onPress={() => navigation.navigate(item.screen)}
                    activeOpacity={0.7}
                  >
                    <View style={[s.menuIconWrap, { backgroundColor: item.bg }]}>
                      <Ionicons name={item.icon as any} size={18} color={item.color} />
                    </View>
                    <Text style={s.menuLabel}>{item.label}</Text>
                    <Ionicons name="chevron-forward" size={14} color={C.textDim} />
                  </TouchableOpacity>
                ))}
              </SectionCard>
            )}

            {/* Info per profili altrui */}
            {!isOwnProfile && (
              <SectionCard title="INFO" icon="information-circle-outline">
                <View style={s.infoGrid}>
                  <View style={s.infoItem}><Ionicons name="calendar-outline" size={16} color={C.purple} /><View><Text style={s.infoLbl}>Membro dal</Text><Text style={s.infoVal}>{user.createdAt ? new Date(user.createdAt).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' }) : '—'}</Text></View></View>
                  <View style={s.infoItem}><Ionicons name="people-outline" size={16} color={C.purple} /><View><Text style={s.infoLbl}>Connessioni</Text><Text style={s.infoVal}>{Array.isArray(user.connections) ? user.connections.length : 0}</Text></View></View>
                  {user.location?.city && <View style={s.infoItem}><Ionicons name="location-outline" size={16} color={C.purple} /><View><Text style={s.infoLbl}>Città</Text><Text style={s.infoVal}>{user.location.city}</Text></View></View>}
                  <View style={s.infoItem}><Ionicons name="star-outline" size={16} color={C.gold} /><View><Text style={s.infoLbl}>Trust Score</Text><Text style={[s.infoVal, { color: C.gold }]}>{user.trustScore ?? 0}</Text></View></View>
                </View>
              </SectionCard>
            )}

            {/* Logout */}
            {isOwnProfile && (
              <TouchableOpacity style={s.logoutBtn} onPress={handleLogout} activeOpacity={0.8}>
                <Ionicons name="log-out-outline" size={18} color={C.red} />
                <Text style={s.logoutTxt}>Esci dall'account</Text>
              </TouchableOpacity>
            )}

            <Text style={s.footer}>
              Membro dal {user.createdAt ? new Date(user.createdAt).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : '—'}
            </Text>
          </View>
        </Animated.View>
      </ScrollView>

      {/* Status Modal */}
      {isOwnProfile && (
        <Modal visible={showStatusModal} transparent animationType="fade" onRequestClose={() => setShowStatusModal(false)}>
          <TouchableWithoutFeedback onPress={() => setShowStatusModal(false)}>
            <View style={mo.overlay}>
              <TouchableWithoutFeedback>
                <View style={mo.sheet}>
                  <View style={mo.handle} />
                  <Text style={mo.title}>Cambia stato</Text>
                  <Text style={mo.sub}>Come ti senti stasera?</Text>
                  {(Object.entries(STATUS_CFG) as [string, any][]).map(([key, cfg]) => (
                    <TouchableOpacity
                      key={key}
                      style={[mo.option, { backgroundColor: cfg.bg, borderColor: user.status === key ? cfg.color : 'transparent' }]}
                      onPress={() => { handleStatusChange(key as UserStatus); setShowStatusModal(false); }}
                      activeOpacity={0.8}
                    >
                      <Text style={{ fontSize: 26 }}>{cfg.emoji}</Text>
                      <Text style={[mo.optionTxt, { color: cfg.color }]}>{cfg.label}</Text>
                      {user.status === key && <Ionicons name="checkmark-circle" size={20} color={cfg.color} />}
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity style={mo.cancel} onPress={() => setShowStatusModal(false)}>
                    <Text style={mo.cancelTxt}>Annulla</Text>
                  </TouchableOpacity>
                </View>
              </TouchableWithoutFeedback>
            </View>
          </TouchableWithoutFeedback>
        </Modal>
      )}
    </SafeAreaView>
  );
};

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: C.bg },
  centered:{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },

  // Hero
  hero:        { alignItems: 'center', paddingBottom: 24, overflow: 'hidden' },
  heroOrb:     { position: 'absolute', width: 280, height: 280, borderRadius: 140, top: -100, opacity: 0.5 },
  heroActions: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  heroBtn:     { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },

  avatarWrap:     { position: 'relative', marginTop: 12, marginBottom: 14 },
  avatarRing:     { width: 118, height: 118, borderRadius: 59, padding: 3, alignItems: 'center', justifyContent: 'center' },
  avatar:         { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center' },
  avatarInitial:  { fontSize: 44, fontWeight: '700', color: '#fff' },
  levelBadge:     { position: 'absolute', bottom: -2, right: -2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 2.5, borderColor: C.bg },
  levelBadgeTxt:  { fontSize: 10, fontWeight: '900', color: '#000' },

  displayName: { fontSize: 26, fontWeight: '800', color: C.text, letterSpacing: -0.5, marginBottom: 3 },
  username:    { fontSize: 14, color: C.textSec, fontWeight: '500', marginBottom: 14 },

  statusChip:    { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, borderWidth: 1, marginBottom: 20 },
  statusChipTxt: { fontSize: 13, fontWeight: '700' },

  statsRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 30 },
  statItem: { flex: 1, alignItems: 'center' },
  statVal:  { fontSize: 22, fontWeight: '800', color: C.text },
  statLbl:  { fontSize: 11, color: C.textSec, marginTop: 2, fontWeight: '500' },
  statDiv:  { width: 1, height: 30, backgroundColor: 'rgba(255,255,255,0.1)' },

  heroCTA:     { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 20, width: '100%' },
  ctaPrimary:  { borderRadius: 14, overflow: 'hidden' },
  ctaGrad:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  ctaTxt:      { fontSize: 15, fontWeight: '700', color: '#fff' },
  ctaSecondary:{ width: 48, height: 48, borderRadius: 14, borderWidth: 1.5, borderColor: C.purple + '60', backgroundColor: C.purpleDim, alignItems: 'center', justifyContent: 'center' },

  content:  { paddingHorizontal: 16, paddingTop: 12 },
  bioTxt:   { fontSize: 15, color: C.textSec, lineHeight: 24 },
  subLabel: { fontSize: 9, fontWeight: '800', color: C.textDim, letterSpacing: 1.2, marginBottom: 9, textTransform: 'uppercase' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },

  traitCard:     { flex: 1, backgroundColor: C.card, borderRadius: 18, padding: 14, alignItems: 'center', borderWidth: 1 },
  traitIconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  traitLbl:      { fontSize: 9, fontWeight: '800', color: C.textDim, letterSpacing: 1.2, marginBottom: 5 },
  traitVal:      { fontSize: 12, fontWeight: '700', textAlign: 'center' },

  prefsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  prefItem:  { flex: 1, minWidth: '44%', backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  prefLbl:   { fontSize: 9, fontWeight: '700', color: C.textDim, letterSpacing: 0.8, textTransform: 'uppercase', marginBottom: 4 },
  prefVal:   { fontSize: 13, fontWeight: '600', color: C.text },

  badgeItem: { alignItems: 'center', width: 68 },
  badgeIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  badgeTxt:  { fontSize: 10, fontWeight: '600', color: C.textSec, textAlign: 'center' },

  menuRow:       { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  menuRowBorder: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.05)' },
  menuIconWrap:  { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  menuLabel:     { flex: 1, fontSize: 15, fontWeight: '600', color: C.text },

  infoGrid: { gap: 14 },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoLbl:  { fontSize: 10, fontWeight: '600', color: C.textDim, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  infoVal:  { fontSize: 14, fontWeight: '700', color: C.text },

  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14, marginTop: 4, marginBottom: 12, backgroundColor: 'rgba(248,113,113,0.08)', borderWidth: 1, borderColor: 'rgba(248,113,113,0.2)' },
  logoutTxt: { fontSize: 15, fontWeight: '600', color: C.red },

  footer: { textAlign: 'center', fontSize: 11, color: C.textDim, paddingBottom: 8 },
});

const mo = StyleSheet.create({
  overlay:   { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  sheet:     { backgroundColor: '#12112A', borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.07)' },
  handle:    { width: 36, height: 4, backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 2, alignSelf: 'center', marginBottom: 20 },
  title:     { fontSize: 20, fontWeight: '800', color: C.text, marginBottom: 4 },
  sub:       { fontSize: 13, color: C.textSec, marginBottom: 20 },
  option:    { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 16, padding: 16, marginBottom: 8, borderWidth: 1.5 },
  optionTxt: { flex: 1, fontSize: 16, fontWeight: '700' },
  cancel:    { marginTop: 6, paddingVertical: 14, alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14 },
  cancelTxt: { fontSize: 15, fontWeight: '600', color: C.textSec },
});

export default ProfileScreen;