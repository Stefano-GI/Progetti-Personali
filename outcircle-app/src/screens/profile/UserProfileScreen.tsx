// UserProfileScreen.tsx — design 1:1 con ProfileScreen
// Stesso sistema di colori C.*, SectionCard, Chip, XPBar animata

import React, { useEffect, useState, useRef } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  Image, Alert, ActivityIndicator, StatusBar, Animated,
  Dimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { onSnapshot, doc } from 'firebase/firestore';
import { db } from '@services/firebase/config';
import { useAuthStore } from '@store';
import { ProfileService } from '@services/firebase';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';
import { removeFriend } from '@services/firebase/friendshipExtensions';
import { getOrCreateChat } from '@services/firebase/chatService';
import { subscribeToPresence } from '@services/chat/presenceService';
import { calcLevel } from '@services/firebase/missionService';
import type { User, PersonalityType } from '@types';

// ─── Colori identici a ProfileScreen ─────────────────────────────────────────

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
  food:       { name: 'Food & Drink', emoji: '🍕' },
  cinema:     { name: 'Cinema',       emoji: '🎬' },
  arte:       { name: 'Arte',         emoji: '🎨' },
  sport:      { name: 'Sport',        emoji: '🏃' },
  gaming:     { name: 'Gaming',       emoji: '🎮' },
  lettura:    { name: 'Lettura',      emoji: '📚' },
  musica:     { name: 'Musica',       emoji: '🎵' },
  viaggi:     { name: 'Viaggi',       emoji: '✈️' },
  natura:     { name: 'Natura',       emoji: '🌿' },
  teatro:     { name: 'Teatro',       emoji: '🎭' },
  fotografia: { name: 'Fotografia',   emoji: '📸' },
  cucina:     { name: 'Cucina',       emoji: '👨‍🍳' },
  tech:       { name: 'Tech',         emoji: '💻' },
  fitness:    { name: 'Fitness',      emoji: '💪' },
  yoga:       { name: 'Yoga',         emoji: '🧘' },
  dancing:    { name: 'Ballo',        emoji: '💃' },
};

const XP_PER_LEVEL = 500;
const xpProgress = (xp: number, level: number) => {
  const base = (level - 1) * XP_PER_LEVEL;
  const next = level * XP_PER_LEVEL;
  return Math.min(1, Math.max(0, (xp - base) / (next - base)));
};

// ─── Sotto-componenti identici a ProfileScreen ────────────────────────────────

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
        <Animated.View style={[xpb.fill, {
          width: animW.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
          backgroundColor: color,
        }]} />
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

const SectionCard: React.FC<{
  title?: string; icon?: string; iconColor?: string;
  children: React.ReactNode; style?: any;
}> = ({ title, icon, iconColor = C.purple, children, style }) => (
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

const Chip: React.FC<{ label: string; emoji?: string; color?: string; bg?: string }> = ({
  label, emoji, color = C.textSec, bg = 'rgba(255,255,255,0.06)',
}) => (
  <View style={[ch.wrap, { backgroundColor: bg, borderColor: color + '35' }]}>
    {emoji && <Text style={{ fontSize: 12 }}>{emoji}</Text>}
    <Text style={[ch.txt, { color }]}>{label}</Text>
  </View>
);
const ch = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 20, borderWidth: 1 },
  txt:  { fontSize: 12, fontWeight: '600' },
});

// ─── Tipi ─────────────────────────────────────────────────────────────────────

type FriendStatus = 'none' | 'sent' | 'received' | 'friends';

interface Props {
  navigation: any;
  route: { params: { userId: string } };
}

// ─── Componente principale ────────────────────────────────────────────────────

export const UserProfileScreen: React.FC<Props> = ({ navigation, route }) => {
  const { userId } = route.params;
  const { user: me } = useAuthStore();
  const insets = useSafeAreaInsets();

  const [targetUser, setTargetUser]       = useState<User | null>(null);
  const [userXP, setUserXP]               = useState(0);
  const [userLevel, setUserLevel]         = useState(1);
  const [loading, setLoading]             = useState(true);
  const [isOnline, setIsOnline]           = useState(false);
  const [friendStatus, setFriendStatus]   = useState<FriendStatus>('none');
  const [friendLoading, setFriendLoading] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, []);

  // ── Real-time listener ────────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    setLoading(true);
    const unsub = onSnapshot(doc(db, 'users', userId), snap => {
      if (!snap.exists()) { setTargetUser(null); setLoading(false); return; }
      const data = snap.data();
      const toDate = (v: any): Date => {
        if (!v) return new Date(0);
        if (v?.toDate) return v.toDate();
        return new Date(v);
      };
      setTargetUser({ ...data, id: snap.id, dateOfBirth: toDate(data.dateOfBirth), createdAt: toDate(data.createdAt), lastActive: toDate(data.lastActive) } as User);
      const xp    = data.xp    ?? 0;
      const level = data.level ?? (typeof calcLevel === 'function' ? calcLevel(xp) : 1);
      setUserXP(xp);
      setUserLevel(level);
      setLoading(false);
    }, () => setLoading(false));
    return () => unsub();
  }, [userId]);

  // ── Presenza ──────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!userId) return;
    return subscribeToPresence(userId, p => setIsOnline(p.online));
  }, [userId]);

  // ── Stato amicizia ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!me?.id || !userId) return;
    ProfileService.getFriendRequestStatus(me.id, userId).then(setFriendStatus).catch(() => {});
  }, [me?.id, userId]);

  // ── Azioni amicizia ───────────────────────────────────────────────────────
  const handleFriendAction = async () => {
    if (!me?.id || !targetUser?.id) return;
    if (friendStatus === 'friends') {
      Alert.alert(targetUser.displayName ?? 'Utente', 'Cosa vuoi fare?', [
        { text: 'Annulla', style: 'cancel' },
        { text: 'Rimuovi amico', style: 'destructive', onPress: async () => {
          setFriendLoading(true);
          try { await removeFriend(me.id, targetUser.id); setFriendStatus('none'); }
          catch { Alert.alert('Errore', 'Impossibile rimuovere l\'amico'); }
          finally { setFriendLoading(false); }
        }},
      ]);
      return;
    }
    setFriendLoading(true);
    try {
      if (friendStatus === 'none') {
        const cur = await ProfileService.getFriendRequestStatus(me.id, targetUser.id);
        if (cur !== 'none') { setFriendStatus(cur); return; }
        await ProfileService.sendFriendRequest(me.id, targetUser.id);
        await NotificationFactoryExtended.connectionRequest(targetUser.id, me.id, me.displayName ?? 'Utente', me.avatarUrl);
        setFriendStatus('sent');
      } else if (friendStatus === 'received') {
        await ProfileService.acceptFriendRequest(targetUser.id, me.id);
        await NotificationFactoryExtended.connectionAccepted(targetUser.id, me.id, me.displayName ?? 'Utente', me.avatarUrl);
        setFriendStatus('friends');
      } else if (friendStatus === 'sent') {
        await ProfileService.cancelFriendRequest(me.id, targetUser.id);
        setFriendStatus('none');
      }
    } catch { Alert.alert('Errore', 'Impossibile aggiornare la richiesta'); }
    finally { setFriendLoading(false); }
  };

  // ── Apri chat ─────────────────────────────────────────────────────────────
  const handleOpenChat = async () => {
    if (!me?.id || !targetUser?.id) return;
    try {
      const chat = await getOrCreateChat(me.id, targetUser.id, friendStatus === 'friends', me.displayName, me.avatarUrl, targetUser.displayName, targetUser.avatarUrl);
      navigation.navigate('ChatDetail', {
        chatId: chat.id, chatName: targetUser.displayName ?? 'Chat',
        otherUserId: targetUser.id, otherUserAvatar: targetUser.avatarUrl,
        isFriend: friendStatus === 'friends',
      });
    } catch { Alert.alert('Errore', 'Impossibile aprire la chat'); }
  };

  // ── Loading ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <View style={s.centered}>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <ActivityIndicator size="large" color={C.purple} />
      </View>
    );
  }

  if (!targetUser) {
    return (
      <View style={s.centered}>
        <StatusBar barStyle="light-content" backgroundColor={C.bg} />
        <Text style={{ fontSize: 52, marginBottom: 8 }}>😕</Text>
        <Text style={{ fontSize: 15, color: C.textSec, fontWeight: '500' }}>Profilo non trovato</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="chevron-back" size={16} color={C.purple} />
          <Text style={{ color: C.purple, fontWeight: '700', fontSize: 15 }}>Torna indietro</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── Config ────────────────────────────────────────────────────────────────
  const STATUS_CFG = {
    solo:                { emoji: '👤', label: 'Solo',        color: C.purple, bg: C.purpleDim },
    has_group:           { emoji: '👥', label: 'In gruppo',   color: C.green,  bg: C.greenDim  },
    looking_for_friends: { emoji: '✨', label: 'Cerco amici', color: C.gold,   bg: C.goldDim   },
    seeking_friends:     { emoji: '✨', label: 'Cerco amici', color: C.gold,   bg: C.goldDim   },
  };
  const PERSONALITY_CFG: Record<string, { icon: string; label: string; color: string }> = {
    adventurer: { icon: 'rocket-outline',  label: 'Avventuriero',   color: C.red    },
    socializer: { icon: 'people-outline',  label: 'Socializzatore', color: C.purple },
    explorer:   { icon: 'compass-outline', label: 'Esploratore',    color: C.blue   },
    chill:      { icon: 'leaf-outline',    label: 'Rilassato',      color: C.green  },
    organizer:  { icon: 'grid-outline',    label: 'Organizzatore',  color: C.gold   },
  };
  const ENERGY_CFG: Record<string, { icon: string; label: string; color: string }> = {
    low:    { icon: 'moon-outline',         label: 'Introverso', color: C.blue   },
    medium: { icon: 'partly-sunny-outline', label: 'Ambiverso',  color: C.purple },
    high:   { icon: 'sunny-outline',        label: 'Estroverso', color: C.gold   },
  };

  const personalityKey = Array.isArray(targetUser.personality) ? targetUser.personality[0] : targetUser.personality;
  const statusCfg      = STATUS_CFG[targetUser.status as keyof typeof STATUS_CFG] ?? STATUS_CFG.solo;
  const personalityCfg = PERSONALITY_CFG[personalityKey as string] ?? PERSONALITY_CFG.explorer;
  const energyCfg      = ENERGY_CFG[targetUser.socialEnergy as string] ?? ENERGY_CFG.medium;
  const levelColor     = userLevel >= 10 ? C.gold : userLevel >= 5 ? C.purple : C.blue;
  const friendsCount   = Array.isArray(targetUser.connections) ? targetUser.connections.length : 0;

  const validInterests = Array.isArray(targetUser.interests)
    ? (targetUser.interests as any[]).map(i => {
        const id = typeof i === 'string' ? i : i?.id ?? '';
        return INTERESTS_MAP[id] ? { id, ...INTERESTS_MAP[id] } : null;
      }).filter(Boolean) as { id: string; name: string; emoji: string }[]
    : [];

  // ── UI ────────────────────────────────────────────────────────────────────
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <StatusBar barStyle="light-content" backgroundColor={C.bg} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 80 }}
      >
        <Animated.View style={{ opacity: fadeAnim }}>

          {/* ─── HERO ──────────────────────────────────────────────────────── */}
          <View style={s.hero}>
            <LinearGradient
              colors={['#1A0E3A', '#0D0820', C.bg]}
              style={StyleSheet.absoluteFill}
              start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }}
            />
            <View style={[s.heroOrb, { backgroundColor: levelColor + '18' }]} />

            {/* Back */}
            <View style={s.heroActions}>
              <TouchableOpacity style={s.heroBtn} onPress={() => navigation.goBack()}>
                <Ionicons name="chevron-back" size={22} color="#fff" />
              </TouchableOpacity>
              <View style={{ width: 38 }} />
            </View>

            {/* Avatar */}
            <View style={s.avatarWrap}>
              <LinearGradient colors={[levelColor + '70', levelColor + '20']} style={s.avatarRing}>
                {targetUser.avatarUrl
                  ? <Image source={{ uri: targetUser.avatarUrl }} style={s.avatar} />
                  : <LinearGradient colors={['#5B21B6', '#2D1260']} style={s.avatar}>
                      <Text style={s.avatarInitial}>{targetUser.displayName?.charAt(0)?.toUpperCase()}</Text>
                    </LinearGradient>
                }
              </LinearGradient>
              {isOnline && <View style={s.onlineDot} />}
              <View style={[s.levelBadge, { backgroundColor: levelColor }]}>
                <Text style={s.levelBadgeTxt}>LV {userLevel}</Text>
              </View>
            </View>

            <Text style={s.displayName}>{targetUser.displayName}</Text>
            <Text style={s.username}>@{targetUser.username}</Text>

            {/* Status chip */}
            <View style={[s.statusChip, { backgroundColor: statusCfg.bg, borderColor: statusCfg.color + '50' }]}>
              <Text style={{ fontSize: 13 }}>{statusCfg.emoji}</Text>
              <Text style={[s.statusChipTxt, { color: statusCfg.color }]}>{statusCfg.label}</Text>
            </View>

            {/* Stats */}
            <View style={s.statsRow}>
              <View style={s.statItem}>
                <Text style={s.statVal}>{userLevel}</Text>
                <Text style={s.statLbl}>Livello</Text>
              </View>
              <View style={s.statDiv} />
              <TouchableOpacity
                style={s.statItem}
                onPress={() => navigation.navigate('FriendsList', { userId: targetUser.id, displayName: targetUser.displayName })}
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

            {/* CTA: amicizia + chat */}
            <View style={s.heroCTA}>
              <TouchableOpacity
                style={[s.ctaPrimary, { flex: 1 }]}
                onPress={handleFriendAction}
                disabled={friendLoading}
                activeOpacity={0.85}
              >
                <LinearGradient
                  colors={
                    friendStatus === 'friends'  ? ['#059669', '#047857'] :
                    friendStatus === 'received' ? ['#065F46', '#047857'] :
                    ['#7C3AED', '#5B21B6']
                  }
                  style={s.ctaGrad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                >
                  {friendLoading ? <ActivityIndicator size="small" color="#fff" /> : (
                    <>
                      <Ionicons
                        name={
                          friendStatus === 'friends'  ? 'checkmark-circle' :
                          friendStatus === 'sent'     ? 'time-outline' :
                          friendStatus === 'received' ? 'person-add' : 'person-add-outline'
                        }
                        size={16} color="#fff"
                      />
                      <Text style={s.ctaTxt}>
                        {friendStatus === 'friends'  ? 'Siete amici' :
                         friendStatus === 'sent'     ? 'Richiesta inviata' :
                         friendStatus === 'received' ? 'Accetta richiesta' : 'Aggiungi'}
                      </Text>
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
              <TouchableOpacity style={s.ctaSecondary} onPress={handleOpenChat} activeOpacity={0.8}>
                <Ionicons name="chatbubble-outline" size={18} color={C.purple} />
              </TouchableOpacity>
            </View>
          </View>

          {/* ─── CONTENT ───────────────────────────────────────────────────── */}
          <View style={s.content}>

            {/* Bio */}
            {targetUser.bio ? (
              <SectionCard title="BIO" icon="person-outline">
                <Text style={s.bioTxt}>{targetUser.bio}</Text>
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
            {((Array.isArray(targetUser.lifestyle) && targetUser.lifestyle.length > 0) ||
              (Array.isArray(targetUser.outingTypes) && targetUser.outingTypes.length > 0) ||
              (Array.isArray(targetUser.lookingFor) && targetUser.lookingFor.length > 0)) && (
              <SectionCard title="STILE DI VITA" icon="flame-outline" iconColor={C.gold}>
                {Array.isArray(targetUser.lifestyle) && targetUser.lifestyle.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={s.subLabel}>Lifestyle</Text>
                    <View style={s.chipWrap}>
                      {(targetUser.lifestyle as string[]).map((item, i) => <Chip key={i} label={item} color={C.gold} bg={C.goldDim} />)}
                    </View>
                  </View>
                )}
                {Array.isArray(targetUser.outingTypes) && targetUser.outingTypes.length > 0 && (
                  <View style={{ marginBottom: 12 }}>
                    <Text style={s.subLabel}>Tipo uscite</Text>
                    <View style={s.chipWrap}>
                      {(targetUser.outingTypes as string[]).map((item, i) => <Chip key={i} label={item} color={C.blue} bg="rgba(96,165,250,0.10)" />)}
                    </View>
                  </View>
                )}
                {Array.isArray(targetUser.lookingFor) && targetUser.lookingFor.length > 0 && (
                  <View>
                    <Text style={s.subLabel}>Cerco</Text>
                    <View style={s.chipWrap}>
                      {(targetUser.lookingFor as string[]).map((item, i) => <Chip key={i} label={item} color={C.green} bg={C.greenDim} />)}
                    </View>
                  </View>
                )}
              </SectionCard>
            )}

            {/* Preferenze */}
            {(targetUser.weekendVibe || targetUser.budget || targetUser.groupPreference ||
              targetUser.meetingFrequency || (Array.isArray(targetUser.availability) && targetUser.availability.length > 0)) && (
              <SectionCard title="PREFERENZE" icon="options-outline" iconColor={C.blue}>
                <View style={s.prefsGrid}>
                  {targetUser.weekendVibe && (
                    <View style={s.prefItem}>
                      <Text style={s.prefLbl}>Weekend</Text>
                      <Text style={s.prefVal}>{{ relaxed: 'Relax 🛋️', adventurous: 'Avventura 🧗', spontaneous: 'Spontaneo ⚡', planner: 'Pianificato 📋' }[targetUser.weekendVibe as string] ?? targetUser.weekendVibe}</Text>
                    </View>
                  )}
                  {targetUser.budget && (
                    <View style={s.prefItem}>
                      <Text style={s.prefLbl}>Budget</Text>
                      <Text style={s.prefVal}>{{ low: '€ Economico', medium: '€€ Moderato', high: '€€€ Premium', flexible: 'Flessibile' }[targetUser.budget as string] ?? targetUser.budget}</Text>
                    </View>
                  )}
                  {targetUser.groupPreference && (
                    <View style={s.prefItem}>
                      <Text style={s.prefLbl}>Gruppo</Text>
                      <Text style={s.prefVal}>{{ small: '2–5 pers.', medium: '6–10 pers.', large: '10+ pers.', any: 'Qualsiasi' }[targetUser.groupPreference as string] ?? targetUser.groupPreference}</Text>
                    </View>
                  )}
                  {targetUser.meetingFrequency && (
                    <View style={s.prefItem}>
                      <Text style={s.prefLbl}>Frequenza</Text>
                      <Text style={s.prefVal}>{{ rare: 'Raramente', sometimes: 'A volte', often: 'Spesso', always: 'Sempre' }[targetUser.meetingFrequency as string] ?? targetUser.meetingFrequency}</Text>
                    </View>
                  )}
                </View>
                {Array.isArray(targetUser.availability) && targetUser.availability.length > 0 && (
                  <View style={[s.chipWrap, { marginTop: 12 }]}>
                    {(targetUser.availability as string[]).map((item, i) => (
                      <Chip key={i} color={C.purple} bg={C.purpleDim}
                        label={{ 'weekday-morning': 'Lun-Ven Mattina', 'weekday-evening': 'Lun-Ven Sera', 'weekend-day': 'Weekend Giorno', 'weekend-night': 'Weekend Notte' }[item] ?? item}
                      />
                    ))}
                  </View>
                )}
              </SectionCard>
            )}

            {/* Info */}
            <SectionCard title="INFO" icon="information-circle-outline">
              <View style={s.infoGrid}>
                <View style={s.infoItem}>
                  <Ionicons name="calendar-outline" size={16} color={C.purple} />
                  <View>
                    <Text style={s.infoLbl}>Membro dal</Text>
                    <Text style={s.infoVal}>{targetUser.createdAt ? new Date(targetUser.createdAt).toLocaleDateString('it-IT', { month: 'short', year: 'numeric' }) : '—'}</Text>
                  </View>
                </View>
                <View style={s.infoItem}>
                  <Ionicons name="people-outline" size={16} color={C.purple} />
                  <View>
                    <Text style={s.infoLbl}>Connessioni</Text>
                    <Text style={s.infoVal}>{friendsCount}</Text>
                  </View>
                </View>
                {(targetUser as any).location?.city && (
                  <View style={s.infoItem}>
                    <Ionicons name="location-outline" size={16} color={C.purple} />
                    <View>
                      <Text style={s.infoLbl}>Città</Text>
                      <Text style={s.infoVal}>{(targetUser as any).location.city}</Text>
                    </View>
                  </View>
                )}
                <View style={s.infoItem}>
                  <Ionicons name="star-outline" size={16} color={C.gold} />
                  <View>
                    <Text style={s.infoLbl}>Trust Score</Text>
                    <Text style={[s.infoVal, { color: C.gold }]}>{targetUser.trustScore ?? 0}</Text>
                  </View>
                </View>
              </View>
            </SectionCard>

            <Text style={s.footer}>
              Membro dal {targetUser.createdAt ? new Date(targetUser.createdAt).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }) : '—'}
            </Text>
          </View>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
};

export default UserProfileScreen;

// ─── Styles — identici a ProfileScreen ───────────────────────────────────────

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: C.bg },
  centered:{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },

  hero:        { alignItems: 'center', paddingBottom: 24, overflow: 'hidden' },
  heroOrb:     { position: 'absolute', width: 280, height: 280, borderRadius: 140, top: -100, opacity: 0.5 },
  heroActions: { width: '100%', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
  heroBtn:     { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.35)', alignItems: 'center', justifyContent: 'center' },

  avatarWrap:    { position: 'relative', marginTop: 12, marginBottom: 14 },
  avatarRing:    { width: 118, height: 118, borderRadius: 59, padding: 3, alignItems: 'center', justifyContent: 'center' },
  avatar:        { width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 44, fontWeight: '700', color: '#fff' },
  onlineDot:     { position: 'absolute', bottom: 6, right: 6, width: 16, height: 16, borderRadius: 8, backgroundColor: '#22D97A', borderWidth: 2.5, borderColor: C.bg },
  levelBadge:    { position: 'absolute', bottom: -2, right: -2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 2.5, borderColor: C.bg },
  levelBadgeTxt: { fontSize: 10, fontWeight: '900', color: '#000' },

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

  infoGrid: { gap: 14 },
  infoItem: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  infoLbl:  { fontSize: 10, fontWeight: '600', color: C.textDim, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  infoVal:  { fontSize: 14, fontWeight: '700', color: C.text },

  footer: { textAlign: 'center', fontSize: 11, color: C.textDim, paddingBottom: 8, paddingTop: 4 },
});