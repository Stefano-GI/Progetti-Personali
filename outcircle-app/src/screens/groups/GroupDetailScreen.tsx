// GroupDetailScreen.tsx — v2
// ✅ Foto gruppo nell'hero (con fallback gradient)
// ✅ Badge "Locale" per gruppi locali
// ✅ Layout informazioni migliorato
// ✅ Design dark premium coerente con GroupsScreen

import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, StyleSheet, TouchableOpacity,
  Image, ActivityIndicator, Alert, Modal, FlatList,
  Animated, Dimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuthStore } from '@store';
import {
  loadGroup,
  joinGroup,
  leaveGroup,
  calculateGroupAffinity,
  kickMember,
  banMember,
  promoteMember,
  demoteMember,
  transferOwnership,
  deleteGroup,
} from '@services/group/groupService';
import type { FirebaseGroup, GroupInterest, GroupMember } from '@services/group/groupService';
import { getOrCreateGroupChat } from '@services/firebase/chatService';
import {
  subscribeGroupItineraries,
  markGroupItineraryCompleted,
  deleteGroupItinerary,
  type GroupItinerary,
} from '@services/firebase/savedItinerariesService';

const { width: SW } = Dimensions.get('window');
const HERO_H = 280;

type MemberAction = 'kick' | 'ban' | 'promote' | 'demote' | 'transfer';

// ─── Palette ──────────────────────────────────────────────────────────────────
const C = {
  bg:       '#07070F',
  surface:  '#0E0E1A',
  card:     '#111120',
  border:   'rgba(255,255,255,0.07)',
  purple:   '#7C3AED',
  purpleHi: '#A78BFA',
  orange:   '#FB923C',
  green:    '#34D399',
  yellow:   '#FBBF24',
  red:      '#F87171',
  blue:     '#60A5FA',
  text:     '#F0EEF8',
  sub:      '#3A3A5C',
  muted:    '#1E1E38',
};

// ─── Modal Gestione Membri ────────────────────────────────────────────────────
const MembersModal = ({
  visible, members, adminId, currentUserId, isAdmin, onClose, onAction,
}: {
  visible: boolean; members: GroupMember[]; adminId: string;
  currentUserId: string; isAdmin: boolean;
  onClose: () => void; onAction: (m: GroupMember, a: MemberAction) => void;
}) => {
  const [expanded, setExpanded] = useState<string | null>(null);
  useEffect(() => { if (!visible) setExpanded(null); }, [visible]);

  const roleLabel = (m: GroupMember) =>
    m.userId === adminId ? 'Proprietario' : m.role === 'moderator' ? 'Moderatore' : 'Membro';
  const roleColor = (m: GroupMember) =>
    m.userId === adminId ? C.yellow : m.role === 'moderator' ? C.green : C.sub;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={ms.container}>
        <View style={ms.handle} />
        <View style={ms.header}>
          <Text style={ms.title}>Membri ({members.length})</Text>
          <TouchableOpacity onPress={onClose} style={ms.closeBtn}>
            <Ionicons name="close" size={18} color={C.sub} />
          </TouchableOpacity>
        </View>
        <FlatList
          data={members}
          keyExtractor={m => m.userId}
          contentContainerStyle={{ paddingBottom: 60 }}
          renderItem={({ item: m }) => {
            const isMe        = m.userId === currentUserId;
            const isOwner     = m.userId === adminId;
            const isOpen      = expanded === m.userId;
            const showActions = isAdmin && !isMe && !isOwner;
            return (
              <View style={ms.block}>
                <TouchableOpacity
                  style={ms.row}
                  onPress={() => showActions && setExpanded(isOpen ? null : m.userId)}
                  activeOpacity={showActions ? 0.75 : 1}
                >
                  <View style={ms.avWrap}>
                    {m.avatarUrl
                      ? <Image source={{ uri: m.avatarUrl }} style={ms.av} />
                      : <View style={ms.avPh}><Text style={ms.avInit}>{m.displayName?.[0]?.toUpperCase() || '?'}</Text></View>
                    }
                    {isOwner && <View style={ms.crownBadge}><Text style={{ fontSize: 8 }}>👑</Text></View>}
                    {m.role === 'moderator' && !isOwner && (
                      <View style={[ms.crownBadge, { backgroundColor: '#064E3B', borderColor: C.green }]}>
                        <Ionicons name="shield-checkmark" size={7} color={C.green} />
                      </View>
                    )}
                  </View>
                  <View style={ms.info}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={ms.name} numberOfLines={1}>{m.displayName || 'Utente'}</Text>
                      {isMe && <View style={ms.youTag}><Text style={ms.youTxt}>Tu</Text></View>}
                    </View>
                    <View style={[ms.rolePill, { borderColor: roleColor(m) + '60' }]}>
                      <Text style={[ms.roleTxt, { color: roleColor(m) }]}>{roleLabel(m)}</Text>
                    </View>
                  </View>
                  {showActions && <Ionicons name={isOpen ? 'chevron-up' : 'chevron-down'} size={16} color={C.sub} />}
                </TouchableOpacity>
                {showActions && isOpen && (
                  <View style={ms.actions}>
                    {m.role !== 'moderator'
                      ? <TouchableOpacity style={[ms.chip, { borderColor: C.green + '55' }]} onPress={() => { setExpanded(null); onAction(m, 'promote'); }}>
                          <Ionicons name="shield-checkmark-outline" size={13} color={C.green} />
                          <Text style={[ms.chipTxt, { color: C.green }]}>Promuovi a Mod</Text>
                        </TouchableOpacity>
                      : <TouchableOpacity style={[ms.chip, { borderColor: C.yellow + '55' }]} onPress={() => { setExpanded(null); onAction(m, 'demote'); }}>
                          <Ionicons name="shield-outline" size={13} color={C.yellow} />
                          <Text style={[ms.chipTxt, { color: C.yellow }]}>Retrocedi</Text>
                        </TouchableOpacity>
                    }
                    <TouchableOpacity style={[ms.chip, { borderColor: C.purpleHi + '55' }]} onPress={() => { setExpanded(null); onAction(m, 'transfer'); }}>
                      <Text style={{ fontSize: 12 }}>👑</Text>
                      <Text style={[ms.chipTxt, { color: C.purpleHi }]}>Rendi proprietario</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[ms.chip, { borderColor: '#F97316' + '55' }]} onPress={() => { setExpanded(null); onAction(m, 'kick'); }}>
                      <Ionicons name="exit-outline" size={13} color="#F97316" />
                      <Text style={[ms.chipTxt, { color: '#F97316' }]}>Rimuovi</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[ms.chip, { borderColor: C.red + '55' }]} onPress={() => { setExpanded(null); onAction(m, 'ban'); }}>
                      <Ionicons name="ban-outline" size={13} color={C.red} />
                      <Text style={[ms.chipTxt, { color: C.red }]}>Espelli e Banna</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          }}
        />
      </View>
    </Modal>
  );
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function GroupDetailScreen({ route, navigation }: { route: any; navigation: any }) {
  const { user }    = useAuthStore();
  const insets      = useSafeAreaInsets();
  const { groupId } = route.params;
  const scrollY     = useRef(new Animated.Value(0)).current;

  const [group,            setGroup]            = useState<(FirebaseGroup & { groupMode?: string }) | null>(null);
  const [loading,          setLoading]          = useState(true);
  const [actionLoading,    setActionLoading]    = useState(false);
  const [affinity,         setAffinity]         = useState<{ score: number; breakdown: any } | null>(null);
  const [userLocation,     setUserLocation]     = useState<{ lat: number; lon: number } | null>(null);
  const [membersModal,     setMembersModal]     = useState(false);
  const [adminMenu,        setAdminMenu]        = useState(false);
  const [groupItineraries, setGroupItineraries] = useState<GroupItinerary[]>([]);
  const [completingId,     setCompletingId]     = useState<string | null>(null);
  const [imgErr,           setImgErr]           = useState(false);

  const isMember  = !!user && !!group && group.memberIds.includes(user.id);
  const isAdmin   = !!user && !!group && group.adminId === user.id;
  const isMod     = !!user && !!group && group.members?.some((m: GroupMember) => m.userId === user.id && m.role === 'moderator');
  const isFull    = !!group && group.memberIds.length >= group.maxMembers;
  const isLocale  = (group as any)?.groupMode === 'locale';

  // Sticky header
  const headerOp = scrollY.interpolate({ inputRange: [HERO_H - 80, HERO_H], outputRange: [0, 1], extrapolate: 'clamp' });
  const titleOp  = scrollY.interpolate({ inputRange: [HERO_H - 40, HERO_H + 10], outputRange: [0, 1], extrapolate: 'clamp' });
  const heroScale = scrollY.interpolate({ inputRange: [-100, 0], outputRange: [1.12, 1], extrapolate: 'clamp' });

  useEffect(() => { loadData(); initLocation(); }, [groupId]);
  useEffect(() => {
    if (!groupId) return;
    const unsub = subscribeGroupItineraries(groupId, setGroupItineraries);
    return () => unsub();
  }, [groupId]);
  useEffect(() => {
    if (group && user && userLocation) {
      setAffinity(calculateGroupAffinity(user as any, group, userLocation.lat, userLocation.lon));
    }
  }, [group, user, userLocation]);

  const initLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const last = await Location.getLastKnownPositionAsync({});
        if (last) { setUserLocation({ lat: last.coords.latitude, lon: last.coords.longitude }); return; }
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setUserLocation({ lat: loc.coords.latitude, lon: loc.coords.longitude });
      } else { setUserLocation({ lat: 41.9028, lon: 12.4964 }); }
    } catch { setUserLocation({ lat: 41.9028, lon: 12.4964 }); }
  };

  const loadData = async () => {
    setLoading(true);
    try { const data = await loadGroup(groupId); setGroup(data as any); }
    catch (e) { console.log('[GroupDetail]', e); }
    finally { setLoading(false); }
  };

  const handleJoin = async () => {
    if (!user || !group) return;
    if (isFull) { Alert.alert('Gruppo pieno', 'Numero massimo di membri raggiunto'); return; }
    setActionLoading(true);
    try {
      await joinGroup(user as any, group.id);
      await loadData();
      Alert.alert('Benvenuto! 🎉', `Sei entrato in "${group.name}"`);
    } catch (e: any) { Alert.alert('Errore', e.message || 'Impossibile unirsi'); }
    finally { setActionLoading(false); }
  };

  const handleLeave = () => {
    if (!user || !group) return;
    Alert.alert('Lascia il gruppo', `Lasciare "${group.name}"?`, [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Lascia', style: 'destructive', onPress: async () => {
        setActionLoading(true);
        try { await leaveGroup(user.id, group.id); navigation.goBack(); }
        catch (e: any) { Alert.alert('Errore', e.message); }
        finally { setActionLoading(false); }
      }},
    ]);
  };

  const handleDeleteGroup = () => {
    if (!group) return;
    Alert.alert('⚠️ Elimina gruppo', `Eliminare "${group.name}"? Azione irreversibile.`, [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Elimina', style: 'destructive', onPress: async () => {
        setActionLoading(true);
        try {
          await deleteGroup(group.id);
          Alert.alert('Eliminato', 'Il gruppo è stato eliminato.', [{ text: 'OK', onPress: () => navigation.goBack() }]);
        } catch (e: any) { Alert.alert('Errore', e.message); }
        finally { setActionLoading(false); }
      }},
    ]);
  };

  const openChat = async () => {
    if (!group) return;
    try {
      // Garantisce che l'utente corrente sia sempre in memberIds —
      // evita race condition dopo joinGroup dove loadGroup può restituire
      // dati vecchi (prima che memberIds venga aggiornato su Firestore).
      const chat = await getOrCreateGroupChat(group.id, group.name, group.memberIds ?? [], group.avatarUrl, user.id);
      navigation.navigate('ChatDetail', { chatId: chat.id, chatName: group.name, isGroup: true });
    } catch { Alert.alert('Errore', 'Impossibile aprire la chat'); }
  };

  const handleMemberAction = async (member: GroupMember, action: MemberAction) => {
    if (!group || !user) return;
    const name = member.displayName || 'questo utente';
    const run = async (fn: () => Promise<void>, msg?: string) => {
      try {
        setMembersModal(false); setActionLoading(true);
        await fn(); await loadData();
        if (msg) Alert.alert('✅ Fatto', msg);
        setMembersModal(true);
      } catch (e: any) { Alert.alert('Errore', e.message); setMembersModal(true); }
      finally { setActionLoading(false); }
    };
    const confirmRun = (title: string, msg: string, btnTxt: string, fn: () => Promise<void>, successMsg?: string, destructive = false) => {
      Alert.alert(title, msg, [
        { text: 'Annulla', style: 'cancel' },
        { text: btnTxt, style: destructive ? 'destructive' : 'default', onPress: () => run(fn, successMsg) },
      ]);
    };
    switch (action) {
      case 'promote': confirmRun('Promuovi a Moderatore', `Promuovere ${name}?`, 'Promuovi', () => promoteMember(group.id, member.userId), `${name} è ora Moderatore.`); break;
      case 'demote':  confirmRun('Retrocedi a Membro', `Rimuovere il ruolo a ${name}?`, 'Retrocedi', () => demoteMember(group.id, member.userId), `${name} è ora membro normale.`); break;
      case 'transfer': confirmRun('👑 Trasferisci proprietà', `Rendere ${name} il nuovo proprietario?`, 'Trasferisci', () => transferOwnership(group.id, user.id, member.userId), undefined, true); break;
      case 'kick': confirmRun('Rimuovi membro', `Rimuovere ${name}?`, 'Rimuovi', () => kickMember(group.id, member.userId), `${name} rimosso.`, true); break;
      case 'ban':  confirmRun('Espelli e Banna', `Espellere e bannare ${name}?`, 'Espelli', () => banMember(group.id, member.userId), `${name} bannato.`, true); break;
    }
  };

  // ── Loading / not found ───────────────────────────────────────────────────
  if (loading) return <View style={s.center}><ActivityIndicator size="large" color={C.purpleHi} /></View>;
  if (!group)  return (
    <View style={s.center}>
      <Text style={{ color: C.sub, fontSize: 16 }}>Gruppo non trovato</Text>
      <TouchableOpacity onPress={() => navigation.goBack()} style={{ marginTop: 20 }}>
        <Text style={{ color: C.purpleHi }}>Torna indietro</Text>
      </TouchableOpacity>
    </View>
  );

  const interests   = Array.isArray(group.collectiveInterests) ? group.collectiveInterests : [];
  const members     = Array.isArray(group.members) ? group.members : [];
  const memberCount = Array.isArray(group.memberIds) ? group.memberIds.length : members.length;
  const scoreColor  = affinity ? (affinity.score >= 70 ? C.green : affinity.score >= 40 ? C.yellow : C.red) : C.purpleHi;
  const groupImg    = group.avatarUrl;

  return (
    <View style={s.root}>

      {/* ── Sticky header ── */}
      <Animated.View style={[s.stickyHeader, { paddingTop: insets.top, opacity: headerOp }]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: C.bg }]} />
        <View style={s.stickyInner}>
          <TouchableOpacity style={s.stickyBtn} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={20} color={C.text} />
          </TouchableOpacity>
          <Animated.View style={[s.stickyCenter, { opacity: titleOp }]}>
            {groupImg && !imgErr
              ? <Image source={{ uri: groupImg }} style={s.stickyImg} onError={() => setImgErr(true)} />
              : <View style={[s.stickyImgPh, { backgroundColor: isLocale ? '#7C2D12' : '#2D1B69' }]}>
                  <Ionicons name="people" size={13} color={isLocale ? '#FED7AA' : C.purpleHi} />
                </View>
            }
            <Text style={s.stickyTitle} numberOfLines={1}>{group.name}</Text>
          </Animated.View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {isMember && (
              <TouchableOpacity style={s.stickyBtn} onPress={openChat}>
                <Ionicons name="chatbubble-outline" size={18} color={C.purpleHi} />
              </TouchableOpacity>
            )}
            {isAdmin && (
              <TouchableOpacity style={[s.stickyBtn, { borderColor: C.yellow + '55' }]} onPress={() => setAdminMenu(true)}>
                <Ionicons name="settings-outline" size={18} color={C.yellow} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Animated.View>

      {/* ── Scroll ── */}
      <Animated.ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 140 }}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        scrollEventThrottle={16}
      >

        {/* ════ HERO ════ */}
        <View style={s.heroContainer}>
          {/* Immagine / gradient */}
          <Animated.View style={[s.heroImgWrap, { transform: [{ scale: heroScale }] }]}>
            {groupImg && !imgErr ? (
              <Image
                source={{ uri: groupImg }}
                style={s.heroImg}
                onError={() => setImgErr(true)}
              />
            ) : (
              <LinearGradient
                colors={isLocale ? ['#9A3412','#7C2D12','#450A0A'] : ['#4C1D95','#2D1B69','#0A0518']}
                style={s.heroImg}
              >
                <Ionicons
                  name={isLocale ? 'people' : 'people-outline'}
                  size={72}
                  color={isLocale ? 'rgba(254,215,170,0.35)' : 'rgba(167,139,250,0.35)'}
                />
              </LinearGradient>
            )}
            {/* Overlay scuro in basso per leggibilità */}
            <LinearGradient
              colors={['transparent', 'rgba(7,7,15,0.7)', C.bg]}
              style={s.heroOverlay}
            />
          </Animated.View>

          {/* Top bar sopra l'hero */}
          <SafeAreaView style={s.heroTopBar} edges={['top']}>
            <View style={s.heroTopInner}>
              <TouchableOpacity style={s.heroBtn} onPress={() => navigation.goBack()}>
                <Ionicons name="arrow-back" size={20} color="#fff" />
              </TouchableOpacity>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                {isMember && (
                  <TouchableOpacity style={s.heroBtn} onPress={openChat}>
                    <Ionicons name="chatbubble-outline" size={18} color={C.purpleHi} />
                  </TouchableOpacity>
                )}
                {isAdmin && (
                  <TouchableOpacity style={[s.heroBtn, { borderColor: C.yellow + '55' }]} onPress={() => setAdminMenu(true)}>
                    <Ionicons name="settings-outline" size={18} color={C.yellow} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </SafeAreaView>

          {/* Testo sull'hero */}
          <View style={s.heroInfo}>
            {/* Badge tipo */}
            <View style={s.heroBadgesRow}>
              {isLocale && (
                <View style={s.localeBadge}>
                  <Ionicons name="location" size={10} color={C.orange} />
                  <Text style={s.localeBadgeTxt}>Locale</Text>
                </View>
              )}
              <View style={s.heroBadge}>
                <Ionicons name={group.isPrivate ? 'lock-closed' : 'globe-outline'} size={11} color={C.purpleHi} />
                <Text style={s.heroBadgeTxt}>{group.isPrivate ? 'Privato' : 'Pubblico'}</Text>
              </View>
              {isAdmin && (
                <View style={[s.heroBadge, { borderColor: C.yellow + '50', backgroundColor: C.yellow + '12' }]}>
                  <Text style={{ fontSize: 10 }}>👑</Text>
                  <Text style={[s.heroBadgeTxt, { color: C.yellow }]}>Proprietario</Text>
                </View>
              )}
              {!isAdmin && isMod && (
                <View style={[s.heroBadge, { borderColor: C.green + '50', backgroundColor: C.green + '12' }]}>
                  <Ionicons name="shield-checkmark-outline" size={11} color={C.green} />
                  <Text style={[s.heroBadgeTxt, { color: C.green }]}>Moderatore</Text>
                </View>
              )}
            </View>

            <Text style={s.heroTitle}>{group.name}</Text>

            {group.location?.city && (
              <View style={s.heroCity}>
                <Ionicons name="location" size={13} color={C.purpleHi} />
                <Text style={s.heroCityTxt}>{group.location.city}</Text>
                {group.radiusKm && <Text style={s.heroRadius}>· {group.radiusKm}km</Text>}
              </View>
            )}

            {/* Stats pill row */}
            <View style={s.heroPills}>
              <View style={s.heroPill}>
                <Ionicons name="people" size={12} color={C.purpleHi} />
                <Text style={s.heroPillTxt}>{memberCount}/{group.maxMembers}</Text>
              </View>
              {group.avgAge ? (
                <View style={s.heroPill}>
                  <Ionicons name="calendar-outline" size={12} color={C.purpleHi} />
                  <Text style={s.heroPillTxt}>~{group.avgAge} anni</Text>
                </View>
              ) : null}
              {(group.pastOutings || []).length > 0 && (
                <View style={s.heroPill}>
                  <Ionicons name="footsteps-outline" size={12} color={C.purpleHi} />
                  <Text style={s.heroPillTxt}>{(group.pastOutings || []).length} uscite</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {/* ════ BODY ════ */}
        <View style={s.body}>

          {/* Affinità — solo non-membri */}
          {!isMember && affinity && (
            <View style={s.affinityCard}>
              <View style={s.affinityTop}>
                <View>
                  <Text style={s.affinityTitle}>La tua affinità</Text>
                  <Text style={s.affinitySub}>con questo gruppo</Text>
                </View>
                <Text style={[s.affinityScore, { color: scoreColor }]}>{affinity.score}%</Text>
              </View>
              {[
                { label: 'Interessi', value: affinity.breakdown?.interests ?? 0, color: C.purpleHi },
                { label: 'Distanza',  value: affinity.breakdown?.distance  ?? 0, color: C.green },
                { label: 'Età',       value: affinity.breakdown?.age       ?? 0, color: C.yellow },
              ].map(r => (
                <View key={r.label} style={s.affinityRow}>
                  <Text style={s.affinityLabel}>{r.label}</Text>
                  <View style={s.affinityBar}>
                    <View style={[s.affinityFill, { width: `${r.value}%` as any, backgroundColor: r.color }]} />
                  </View>
                  <Text style={s.affinityVal}>{r.value}%</Text>
                </View>
              ))}
            </View>
          )}

          {/* Descrizione */}
          {!!group.description && (
            <View style={s.section}>
              <Text style={s.secTitle}>Sul gruppo</Text>
              <Text style={s.desc}>{group.description}</Text>
            </View>
          )}

          {/* Interessi collettivi */}
          <View style={s.section}>
            <Text style={s.secTitle}>Interessi collettivi</Text>
            <Text style={s.secSub}>
              {isLocale ? 'Interessi selezionati per il gruppo' : `Unione degli interessi di tutti i ${memberCount} membri`}
            </Text>
            {interests.length > 0 ? (
              <View style={s.chips}>
                {interests.map((i: GroupInterest) => (
                  <View key={i.id} style={s.chip}>
                    {i.emoji && <Text style={{ fontSize: 14 }}>{i.emoji}</Text>}
                    <Text style={s.chipTxt}>{i.name}</Text>
                    {(i.memberCount || 0) > 1 && (
                      <View style={s.chipBadge}><Text style={s.chipBadgeTxt}>{i.memberCount}</Text></View>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <Text style={s.emptyHint}>Nessun interesse definito</Text>
            )}
          </View>

          {/* Statistiche */}
          <View style={s.section}>
            <Text style={s.secTitle}>Info gruppo</Text>
            <View style={s.statsGrid}>
              {[
                { v: `${memberCount}/${group.maxMembers}`, l: 'Membri',    icon: 'people-outline' },
                { v: group.avgAge ? `~${group.avgAge}` : '–', l: 'Età media', icon: 'calendar-outline' },
                { v: (group.pastOutings || []).length, l: 'Uscite',    icon: 'footsteps-outline' },
                { v: `${group.radiusKm ?? '–'}km`,    l: 'Raggio',    icon: 'navigate-outline' },
              ].map(st => (
                <View key={st.l} style={s.statBox}>
                  <Ionicons name={st.icon as any} size={18} color={C.purpleHi} style={{ marginBottom: 6 }} />
                  <Text style={s.statVal}>{String(st.v)}</Text>
                  <Text style={s.statLbl}>{st.l}</Text>
                </View>
              ))}
            </View>
          </View>

          {/* Persone locali (solo gruppi locale) */}
          {isLocale && Array.isArray((group as any).localPeople) && (group as any).localPeople.filter((p: string) => p?.trim()).length > 0 && (
            <View style={s.section}>
              <Text style={s.secTitle}>Persone nel gruppo</Text>
              <View style={s.localPeople}>
                {(group as any).localPeople.filter((p: string) => p?.trim()).map((p: string, i: number) => (
                  <View key={i} style={s.localPersonChip}>
                    <Text style={{ fontSize: 14 }}>{['👤','😊','🙂','😄','😎','🤩'][i % 6]}</Text>
                    <Text style={s.localPersonTxt}>{p}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          {/* Membri */}
          {members.length > 0 && (
            <View style={s.section}>
              <View style={s.secRow}>
                <Text style={s.secTitle}>Membri ({memberCount})</Text>
                {isMember && (
                  <TouchableOpacity style={s.seeAll} onPress={() => setMembersModal(true)}>
                    <Text style={s.seeAllTxt}>{isAdmin ? 'Gestisci' : 'Vedi tutti'}</Text>
                    <Ionicons name="chevron-forward" size={13} color={C.purpleHi} />
                  </TouchableOpacity>
                )}
              </View>
              <View style={s.avatarsRow}>
                {members.slice(0, 10).map((m: GroupMember) => (
                  <View key={m.userId} style={s.avWrap}>
                    {m.avatarUrl
                      ? <Image source={{ uri: m.avatarUrl }} style={s.avImg} />
                      : <View style={s.avPh}><Text style={s.avInit}>{m.displayName?.[0]?.toUpperCase() || '?'}</Text></View>
                    }
                    {m.userId === group.adminId && (
                      <View style={s.avCrown}><Text style={{ fontSize: 7 }}>👑</Text></View>
                    )}
                    {m.role === 'moderator' && m.userId !== group.adminId && (
                      <View style={[s.avCrown, { backgroundColor: '#064E3B', borderColor: C.green }]}>
                        <Ionicons name="shield-checkmark" size={7} color={C.green} />
                      </View>
                    )}
                  </View>
                ))}
                {memberCount > 10 && (
                  <View style={s.avMore}><Text style={s.avMoreTxt}>+{memberCount - 10}</Text></View>
                )}
              </View>
            </View>
          )}

          {/* Itinerari */}
          {/* Sezione itinerari — visibile a tutti i membri */}
          {isMember && (
            <View style={s.section}>
              <View style={s.secRow}>
                <Text style={s.secTitle}>🗺️ Itinerari{groupItineraries.length > 0 ? ` (${groupItineraries.length})` : ''}</Text>
                {(isAdmin || isMod) && (
                  <TouchableOpacity style={s.seeAll} onPress={() => navigation.navigate('ItineraryGenerator', { mode: 'group_online', groupId })}>
                    <Ionicons name="add" size={13} color={C.purpleHi} />
                    <Text style={s.seeAllTxt}>Crea</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Empty state per i membri che non sono admin */}
              {groupItineraries.length === 0 && !isAdmin && !isMod && (
                <View style={s.itinEmpty}>
                  <Text style={s.itinEmptyTxt}>Nessun itinerario ancora.</Text>
                  <Text style={s.itinEmptySubtxt}>L'admin del gruppo può crearne uno.</Text>
                </View>
              )}

              {/* Empty state + CTA per admin/mod */}
              {groupItineraries.length === 0 && (isAdmin || isMod) && (
                <TouchableOpacity style={s.itinCtaBanner} onPress={() => navigation.navigate('ItineraryGenerator', { mode: 'group_online', groupId })} activeOpacity={0.85}>
                  <Ionicons name="map-outline" size={20} color={C.purpleHi} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.itinCtaTitle}>Genera itinerario per il gruppo</Text>
                    <Text style={s.itinCtaMeta}>Tutti i membri potranno vederlo qui</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={C.sub} />
                </TouchableOpacity>
              )}
              {groupItineraries.map(itin => (
                <TouchableOpacity
                  key={itin.id}
                  style={s.itinCard}
                  onPress={() => navigation.navigate('GroupItineraryDetail', {
                    itinerary: {
                      ...itin,
                      savedAt:     itin.savedAt instanceof Date     ? itin.savedAt.toISOString()     : itin.savedAt,
                      completedAt: itin.completedAt instanceof Date ? itin.completedAt.toISOString() : itin.completedAt,
                    },
                    groupName: group?.name ?? '',
                    groupId,
                    isAdmin,
                    isMod,
                  })}
                  activeOpacity={0.88}
                >
                  <View style={s.itinHead}>
                    <View style={s.itinIcon}><Text style={{ fontSize: 18 }}>🗺️</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.itinTitle} numberOfLines={1}>{itin.title}</Text>
                      <Text style={s.itinMeta}>Salvato da {itin.savedByName} · {itin.stops.length} tappe</Text>
                    </View>
                    {(isAdmin || isMod) && (
                      <TouchableOpacity style={s.itinDel} onPress={() => Alert.alert('Elimina', 'Rimuovere questo itinerario?', [
                        { text: 'Annulla', style: 'cancel' },
                        { text: 'Elimina', style: 'destructive', onPress: () => deleteGroupItinerary(groupId, itin.id) },
                      ])}>
                        <Ionicons name="trash-outline" size={14} color={C.sub} />
                      </TouchableOpacity>
                    )}
                  </View>
                  <View style={s.itinStops}>
                    {itin.stops.slice(0, 3).map((stop, idx) => (
                      <View key={stop.id} style={s.itinStopRow}>
                        <View style={s.itinDotCol}>
                          <View style={s.itinDot} />
                          {idx < Math.min(itin.stops.length, 3) - 1 && <View style={s.itinLine} />}
                        </View>
                        <Text style={s.itinStopName} numberOfLines={1}>{stop.name}</Text>
                        {stop.estimatedDuration ? <Text style={s.itinStopDur}>{stop.estimatedDuration}min</Text> : null}
                      </View>
                    ))}
                    {itin.stops.length > 3 && <Text style={s.itinMore}>+{itin.stops.length - 3} altre tappe</Text>}
                  </View>
                  {(isAdmin || isMod) && (
                    <TouchableOpacity style={s.itinComplete} disabled={completingId === itin.id} onPress={() => Alert.alert('✅ Completato?', 'Segnerà l\'itinerario come completato.', [
                      { text: 'Annulla', style: 'cancel' },
                      { text: 'Completato!', onPress: async () => {
                        setCompletingId(itin.id);
                        try { await markGroupItineraryCompleted(groupId, itin.id, user!.id); }
                        catch { Alert.alert('Errore', 'Riprova.'); }
                        finally { setCompletingId(null); }
                      }},
                    ])}>
                      {completingId === itin.id
                        ? <ActivityIndicator size="small" color={C.green} />
                        : <><Ionicons name="checkmark-circle-outline" size={15} color={C.green} /><Text style={s.itinCompleteTxt}>Segna come completato</Text></>
                      }
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* CTA itinerario — rimosso, ora è dentro la sezione sopra */}
          {false && (
            <View style={s.section}>
              <TouchableOpacity
                style={s.itinCta}
                onPress={() => navigation.navigate('ItineraryGenerator', { mode: 'group_online', groupId })}
                activeOpacity={0.85}
              >
                <LinearGradient colors={['#1E1B4B','#2D1F6E']} style={s.itinCtaInner} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}>
                  <Ionicons name="map-outline" size={18} color="#818CF8" />
                  <View style={{ flex: 1 }}>
                    <Text style={s.itinCtaTitle}>Genera itinerario per il gruppo</Text>
                    <Text style={s.itinCtaSub}>L'AI costruisce una serata sui vostri interessi</Text>
                  </View>
                  <Ionicons name="arrow-forward" size={16} color={C.purple} />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}

          {/* Elimina gruppo */}
          {isAdmin && (
            <View style={[s.section, { marginTop: 8 }]}>
              <TouchableOpacity style={s.deleteBtn} onPress={handleDeleteGroup} disabled={actionLoading}>
                {actionLoading
                  ? <ActivityIndicator color={C.red} size="small" />
                  : <><Ionicons name="trash-outline" size={16} color={C.red} /><Text style={s.deleteTxt}>Elimina gruppo</Text></>
                }
              </TouchableOpacity>
            </View>
          )}
        </View>
      </Animated.ScrollView>

      {/* ── Footer ── */}
      <View style={[s.footer, { paddingBottom: insets.bottom + 12 }]}>
        {isMember && (
          <TouchableOpacity style={s.chatBtn} onPress={openChat}>
            <Ionicons name="chatbubble-outline" size={22} color={C.purpleHi} />
          </TouchableOpacity>
        )}
        {isMember ? (
          isAdmin ? (
            <TouchableOpacity style={s.mainBtn} onPress={() => setMembersModal(true)} disabled={actionLoading}>
              <LinearGradient colors={['#78350F','#D97706','#FBBF24']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.mainBtnInner}>
                <Text style={{ fontSize: 16 }}>👑</Text>
                <Text style={[s.mainBtnTxt, { color: '#1A0A00' }]}>Gestisci membri</Text>
              </LinearGradient>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity style={s.leaveBtn} onPress={handleLeave} disabled={actionLoading}>
              {actionLoading ? <ActivityIndicator color={C.red} /> : <>
                <Ionicons name="exit-outline" size={20} color={C.red} />
                <Text style={s.leaveTxt}>Lascia il gruppo</Text>
              </>}
            </TouchableOpacity>
          )
        ) : (
          <TouchableOpacity style={[s.mainBtn, isFull && { opacity: 0.4 }]} onPress={handleJoin} disabled={actionLoading || isFull}>
            <LinearGradient colors={isFull ? ['#333','#444'] : [C.purple,'#9D5FF5']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.mainBtnInner}>
              {actionLoading ? <ActivityIndicator color="#fff" /> : <>
                <Ionicons name="add-circle-outline" size={22} color="#fff" />
                <Text style={s.mainBtnTxt}>{isFull ? 'Gruppo pieno' : 'Unisciti al gruppo'}</Text>
              </>}
            </LinearGradient>
          </TouchableOpacity>
        )}
      </View>

      {/* ── Modal membri ── */}
      <MembersModal visible={membersModal} members={members} adminId={group.adminId} currentUserId={user?.id ?? ''} isAdmin={isAdmin} onClose={() => setMembersModal(false)} onAction={handleMemberAction} />

      {/* ── Admin menu ── */}
      {adminMenu && (
        <Modal transparent animationType="fade" onRequestClose={() => setAdminMenu(false)}>
          <TouchableOpacity style={s.menuOverlay} activeOpacity={1} onPress={() => setAdminMenu(false)}>
            <View style={[s.adminMenu, { top: insets.top + 56, right: 16 }]}>
              <TouchableOpacity style={s.menuItem} onPress={() => { setAdminMenu(false); navigation.navigate('EditGroup', { groupId: group.id }); }}>
                <Ionicons name="create-outline" size={16} color={C.purpleHi} />
                <Text style={s.menuTxt}>Modifica gruppo</Text>
              </TouchableOpacity>
              <View style={s.menuDiv} />
              <TouchableOpacity style={s.menuItem} onPress={() => { setAdminMenu(false); setMembersModal(true); }}>
                <Ionicons name="people-outline" size={16} color={C.purpleHi} />
                <Text style={s.menuTxt}>Gestisci membri</Text>
              </TouchableOpacity>
              <View style={s.menuDiv} />
              <TouchableOpacity style={s.menuItem} onPress={() => { setAdminMenu(false); handleDeleteGroup(); }}>
                <Ionicons name="trash-outline" size={16} color={C.red} />
                <Text style={[s.menuTxt, { color: C.red }]}>Elimina gruppo</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </Modal>
      )}
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  root:   { flex: 1, backgroundColor: C.bg },
  center: { flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },

  // Sticky header
  stickyHeader:  { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 100 },
  stickyInner:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 10 },
  stickyBtn:     { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  stickyCenter:  { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  stickyImg:     { width: 26, height: 26, borderRadius: 8 },
  stickyImgPh:   { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  stickyTitle:   { fontSize: 15, fontWeight: '700', color: C.text, flex: 1 },

  // Hero
  heroContainer: { height: HERO_H, position: 'relative' },
  heroImgWrap:   { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  heroImg:       { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  heroOverlay:   { position: 'absolute', bottom: 0, left: 0, right: 0, height: HERO_H * 0.7 },
  heroTopBar:    { position: 'absolute', top: 0, left: 0, right: 0 },
  heroTopInner:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8 },
  heroBtn:       { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  heroInfo:      { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 20, paddingBottom: 22 },
  heroBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  heroBadge:     { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(124,58,237,0.25)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(167,139,250,0.35)' },
  heroBadgeTxt:  { fontSize: 11, color: C.purpleHi, fontWeight: '700' },
  localeBadge:   { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(251,146,60,0.22)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: 'rgba(251,146,60,0.45)' },
  localeBadgeTxt:{ fontSize: 11, color: C.orange, fontWeight: '700' },
  heroTitle:     { fontSize: 26, fontWeight: '900', color: '#fff', letterSpacing: -0.5, marginBottom: 8, textShadowColor: 'rgba(0,0,0,0.6)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 },
  heroCity:      { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 12 },
  heroCityTxt:   { fontSize: 13, color: C.purpleHi, fontWeight: '600' },
  heroRadius:    { fontSize: 13, color: C.sub },
  heroPills:     { flexDirection: 'row', gap: 8 },
  heroPill:      { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  heroPillTxt:   { fontSize: 11.5, color: 'rgba(255,255,255,0.7)', fontWeight: '600' },

  // Body
  body: { backgroundColor: C.bg },

  // Affinità
  affinityCard:  { marginHorizontal: 18, marginTop: 20, marginBottom: 4, backgroundColor: C.card, borderRadius: 20, padding: 18, borderWidth: 1, borderColor: C.border },
  affinityTop:   { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  affinityTitle: { fontSize: 15, fontWeight: '700', color: C.text },
  affinitySub:   { fontSize: 12, color: C.sub, marginTop: 2 },
  affinityScore: { fontSize: 40, fontWeight: '900', lineHeight: 44 },
  affinityRow:   { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  affinityLabel: { fontSize: 11.5, color: C.sub, width: 58 },
  affinityBar:   { flex: 1, height: 4, backgroundColor: C.muted, borderRadius: 2, overflow: 'hidden' },
  affinityFill:  { height: 4, borderRadius: 2 },
  affinityVal:   { fontSize: 11.5, color: C.sub, width: 32, textAlign: 'right' },

  // Sezioni
  section:  { paddingHorizontal: 18, marginBottom: 26, marginTop: 22 },
  secRow:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  secTitle: { fontSize: 18, fontWeight: '800', color: C.text, letterSpacing: -0.3 },
  secSub:   { fontSize: 12, color: C.sub, marginBottom: 12, marginTop: 2 },
  desc:     { fontSize: 15, color: '#6A6A8A', lineHeight: 23 },
  emptyHint:{ fontSize: 13, color: C.sub, fontStyle: 'italic' },
  seeAll:   { flexDirection: 'row', alignItems: 'center', gap: 3 },
  seeAllTxt:{ fontSize: 13, color: C.purpleHi, fontWeight: '600' },

  // Chips interessi
  chips:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  chip:        { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 24, borderWidth: 1, borderColor: C.border },
  chipTxt:     { fontSize: 12.5, color: C.purpleHi, fontWeight: '600' },
  chipBadge:   { backgroundColor: C.purple + '30', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  chipBadgeTxt:{ fontSize: 10, color: C.purpleHi, fontWeight: '800' },

  // Statistiche
  statsGrid: { flexDirection: 'row', gap: 10 },
  statBox:   { flex: 1, backgroundColor: C.card, borderRadius: 16, padding: 14, alignItems: 'center', borderWidth: 1, borderColor: C.border },
  statVal:   { fontSize: 18, fontWeight: '800', color: C.text, marginBottom: 3 },
  statLbl:   { fontSize: 9.5, color: C.sub, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, textAlign: 'center' },

  // Persone locali
  localPeople:     { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  localPersonChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.card, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: C.orange + '30' },
  localPersonTxt:  { fontSize: 13, color: '#FED7AA', fontWeight: '600' },

  // Avatars membri
  avatarsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  avWrap:     { position: 'relative' },
  avImg:      { width: 50, height: 50, borderRadius: 25, borderWidth: 2, borderColor: C.border },
  avPh:       { width: 50, height: 50, borderRadius: 25, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.border },
  avInit:     { fontSize: 18, fontWeight: '700', color: C.purpleHi },
  avCrown:    { position: 'absolute', bottom: 0, right: 0, width: 17, height: 17, borderRadius: 9, backgroundColor: '#1C1400', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.yellow },
  avMore:     { width: 50, height: 50, borderRadius: 25, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.purple + '50' },
  avMoreTxt:  { fontSize: 12, fontWeight: '800', color: C.purpleHi },

  // Itinerari
  itinEmpty:        { backgroundColor: C.muted, borderRadius: 14, padding: 16, alignItems: 'center', marginBottom: 10 },
  itinEmptyTxt:     { fontSize: 14, fontWeight: '600', color: C.sub, marginBottom: 4 },
  itinEmptySubtxt:  { fontSize: 12, color: C.sub },
  itinCtaBanner:    { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.muted, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: C.border, marginBottom: 4 },
  itinCtaTitle:     { fontSize: 14, fontWeight: '700', color: C.text, marginBottom: 2 },
  itinCtaMeta:      { fontSize: 12, color: C.sub },
  itinCard:        { backgroundColor: C.card, borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: C.border },
  itinHead:        { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  itinIcon:        { width: 40, height: 40, borderRadius: 12, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border, flexShrink: 0 },
  itinTitle:       { fontSize: 14, fontWeight: '800', color: C.text, marginBottom: 2 },
  itinMeta:        { fontSize: 11, color: C.sub },
  itinDel:         { width: 30, height: 30, borderRadius: 8, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  itinStops:       { marginBottom: 12 },
  itinStopRow:     { flexDirection: 'row', alignItems: 'center', minHeight: 30 },
  itinDotCol:      { width: 18, alignItems: 'center' },
  itinDot:         { width: 7, height: 7, borderRadius: 4, backgroundColor: C.purple, flexShrink: 0 },
  itinLine:        { flex: 1, width: 1, backgroundColor: C.border, marginVertical: 1 },
  itinStopName:    { flex: 1, fontSize: 12, fontWeight: '600', color: '#C0C0D8', paddingLeft: 6 },
  itinStopDur:     { fontSize: 11, color: C.sub, flexShrink: 0 },
  itinMore:        { fontSize: 11, color: C.sub, paddingLeft: 24, marginTop: 2 },
  itinComplete:    { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.border },
  itinCompleteTxt: { fontSize: 13, fontWeight: '700', color: C.green },
  itinCta:         { borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: C.purple + '30' },
  itinCtaInner:    { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  itinCtaTitle:    { fontSize: 13, fontWeight: '800', color: '#E0E0F8', marginBottom: 2 },
  itinCtaSub:      { fontSize: 11, color: '#6B6BAA' },

  // Elimina
  deleteBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14, borderRadius: 14, backgroundColor: C.red + '10', borderWidth: 1, borderColor: C.red + '30' },
  deleteTxt: { color: C.red, fontSize: 14, fontWeight: '600' },

  // Footer
  footer:       { position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', gap: 12, paddingHorizontal: 18, paddingTop: 14, backgroundColor: C.bg, borderTopWidth: 1, borderTopColor: C.border },
  chatBtn:      { width: 56, height: 56, borderRadius: 28, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.border },
  mainBtn:      { flex: 1, borderRadius: 20, overflow: 'hidden' },
  mainBtnInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 56 },
  mainBtnTxt:   { fontSize: 16, fontWeight: '700', color: '#fff' },
  leaveBtn:     { flex: 1, height: 56, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.red + '10', borderWidth: 1, borderColor: C.red + '35' },
  leaveTxt:     { color: C.red, fontSize: 15, fontWeight: '700' },

  // Admin menu
  menuOverlay: { flex: 1 },
  adminMenu:   { position: 'absolute', backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.border, overflow: 'hidden', minWidth: 210, shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.6, shadowRadius: 20, elevation: 20 },
  menuItem:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 15 },
  menuTxt:     { fontSize: 14, color: C.text, fontWeight: '600' },
  menuDiv:     { height: 1, backgroundColor: C.border },
});

// Modal membri styles
const ms = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  handle:    { width: 38, height: 4, backgroundColor: C.muted, borderRadius: 2, alignSelf: 'center', marginTop: 12, marginBottom: 4 },
  header:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: C.border },
  title:     { fontSize: 19, fontWeight: '800', color: C.text },
  closeBtn:  { width: 32, height: 32, borderRadius: 16, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center' },
  block:     { borderBottomWidth: 1, borderBottomColor: C.muted },
  row:       { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  avWrap:    { position: 'relative', marginRight: 14 },
  av:        { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: C.border },
  avPh:      { width: 48, height: 48, borderRadius: 24, backgroundColor: C.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.border },
  avInit:    { fontSize: 19, fontWeight: '700', color: C.purpleHi },
  crownBadge:{ position: 'absolute', bottom: 0, right: 0, width: 17, height: 17, borderRadius: 9, backgroundColor: '#1C1400', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: C.yellow },
  info:      { flex: 1 },
  name:      { fontSize: 15, fontWeight: '700', color: C.text, flex: 1 },
  youTag:    { backgroundColor: C.surface, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  youTxt:    { fontSize: 10, color: C.sub, fontWeight: '600' },
  rolePill:  { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  roleTxt:   { fontSize: 10.5, fontWeight: '700' },
  actions:   { paddingHorizontal: 20, paddingBottom: 14, paddingTop: 4, flexDirection: 'row', flexWrap: 'wrap', gap: 8, backgroundColor: '#050510' },
  chip:      { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, borderWidth: 1, backgroundColor: 'rgba(255,255,255,0.03)' },
  chipTxt:   { fontSize: 12.5, fontWeight: '600' },
});