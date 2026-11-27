// CreateGroupScreen.tsx — v2
// ✅ Nuova cromatura card modalità (arancio/blu/verde, dark premium)
// ✅ Foto gruppo da galleria — niente più emoji picker
// ✅ Bottone Avanti con colore accent della modalità

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity,
  ScrollView, Alert, KeyboardAvoidingView, Platform,
  ActivityIndicator, Image, Animated,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Location from "expo-location";
import * as ImagePicker from "expo-image-picker";
import Slider from "@react-native-community/slider";
import { useAuthStore, useGroupStore, useNotificationStore } from "@store";
import { createGroup } from "@services/group/groupService";
import { ProfileService } from "@services/firebase";
import type { User } from "@types";
import { MissionTracker } from "@services/missionTracker";

interface Props { navigation: any }

type GroupMode = "locale" | "solo" | "online";

// ─── Palette globale ──────────────────────────────────────────────────────────
const BG      = "#080810";
const SURFACE = "#0E0E1A";
const BORDER  = "rgba(255,255,255,0.07)";
const TEXT    = "#F0EEF8";
const MUTED   = "#3A3A5C";

// ─── Configurazione modalità — nuova cromatura ────────────────────────────────
const MODE_CONFIG: Record<GroupMode, {
  icon: string; label: string; desc: string; tag: string;
  bg: string; border: string; accent: string; glow: string;
}> = {
  locale: {
    icon: "🏙️", label: "Gruppo Locale",
    desc: "I tuoi amici fisici, anche senza l'app. Tu gestisci tutto.",
    tag: "AMICI IRL",
    bg:     "#0D0A00",
    border: "rgba(251,146,60,0.35)",
    accent: "#FB923C",
    glow:   "rgba(251,146,60,0.10)",
  },
  solo: {
    icon: "🌍", label: "Aperto a tutti",
    desc: "Crei il gruppo e aspetti che altri si uniscano liberamente.",
    tag: "ENTRA CHI VUOLE",
    bg:     "#06080F",
    border: "rgba(96,165,250,0.35)",
    accent: "#60A5FA",
    glow:   "rgba(96,165,250,0.09)",
  },
  online: {
    icon: "👥", label: "Gruppo Online",
    desc: "Invita utenti dell'app. Gli interessi vengono dai vostri profili.",
    tag: "UTENTI APP",
    bg:     "#040D08",
    border: "rgba(52,211,153,0.35)",
    accent: "#34D399",
    glow:   "rgba(52,211,153,0.09)",
  },
};

// ─── MemberRow ────────────────────────────────────────────────────────────────
const MemberRow: React.FC<{
  user: User; added: boolean; accent: string; onToggle: () => void;
}> = ({ user, added, accent, onToggle }) => (
  <TouchableOpacity
    style={[mr.row, added && { backgroundColor: accent + "11", borderColor: accent + "44" }]}
    onPress={onToggle} activeOpacity={0.8}
  >
    <View style={mr.avatar}>
      {user.avatarUrl
        ? <Image source={{ uri: user.avatarUrl }} style={mr.img} />
        : <LinearGradient colors={["#2D1B69","#1E1B4B"]} style={mr.img}>
            <Text style={{ color: "#A78BFA", fontWeight: "800", fontSize: 16 }}>
              {user.displayName?.[0] ?? "?"}
            </Text>
          </LinearGradient>
      }
      {added && (
        <View style={[mr.badge, { backgroundColor: accent }]}>
          <Ionicons name="checkmark" size={8} color="#000" />
        </View>
      )}
    </View>
    <View style={{ flex: 1 }}>
      <Text style={[mr.name, added && { color: accent }]}>{user.displayName}</Text>
      <Text style={mr.username}>@{user.username} · {user.location?.city ?? "N/D"}</Text>
    </View>
    <TouchableOpacity style={[mr.btn, { borderColor: added ? accent : MUTED }]} onPress={onToggle}>
      <Ionicons name={added ? "remove" : "add"} size={16} color={added ? accent : MUTED} />
    </TouchableOpacity>
  </TouchableOpacity>
);
const mr = StyleSheet.create({
  row:      { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 14, marginBottom: 6, borderWidth: 1, borderColor: BORDER, backgroundColor: SURFACE },
  avatar:   { width: 44, height: 44, borderRadius: 22 },
  img:      { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  badge:    { position: "absolute", bottom: -2, right: -2, width: 16, height: 16, borderRadius: 8, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: BG },
  name:     { fontSize: 15, fontWeight: "700", color: TEXT, marginBottom: 1 },
  username: { fontSize: 12, color: MUTED },
  btn:      { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});

// ─── FeaturePill ──────────────────────────────────────────────────────────────
const FeaturePill: React.FC<{ icon: string; label: string; accent: string }> = ({ icon, label, accent }) => (
  <View style={[fp.pill, { borderColor: accent + "30", backgroundColor: accent + "0D" }]}>
    <Ionicons name={icon as any} size={11} color={accent} />
    <Text style={[fp.text, { color: accent + "CC" }]}>{label}</Text>
  </View>
);
const fp = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  text: { fontSize: 10.5, fontWeight: "700", letterSpacing: 0.2 },
});

// ─── Interessi locali ─────────────────────────────────────────────────────────
const LOCALE_INTERESTS = [
  { id: "food",     emoji: "🍕", name: "Food" },
  { id: "sport",    emoji: "⚽", name: "Sport" },
  { id: "music",    emoji: "🎵", name: "Musica" },
  { id: "art",      emoji: "🎨", name: "Arte" },
  { id: "travel",   emoji: "✈️", name: "Viaggi" },
  { id: "gaming",   emoji: "🎮", name: "Gaming" },
  { id: "nature",   emoji: "🌿", name: "Natura" },
  { id: "cinema",   emoji: "🎬", name: "Cinema" },
  { id: "cocktail", emoji: "🍹", name: "Aperitivo" },
  { id: "culture",  emoji: "🏛️", name: "Cultura" },
  { id: "wellness", emoji: "🧘", name: "Wellness" },
  { id: "foto",     emoji: "📸", name: "Fotografia" },
  { id: "coffee",   emoji: "☕", name: "Caffè" },
  { id: "dance",    emoji: "💃", name: "Ballo" },
];

// ─── Main ─────────────────────────────────────────────────────────────────────
export const CreateGroupScreen: React.FC<Props> = ({ navigation }) => {
  const { user }     = useAuthStore();
  const { addGroup } = useGroupStore();

  const [friends, setFriends]               = useState<User[]>([]);
  const [loadingFriends, setLoadingFriends] = useState(false);
  const [mode, setMode]                     = useState<GroupMode | null>(null);
  const [step, setStep]                     = useState<1 | 2 | 3>(1);
  const [loading, setLoading]               = useState(false);
  const [locLoading, setLocLoading]         = useState(false);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  // Step 1
  const [name, setName]                   = useState("");
  const [description, setDescription]     = useState("");
  const [groupImageUri, setGroupImageUri] = useState<string | null>(null);
  const [privacy, setPrivacy]             = useState<"public" | "private">("public");
  const [reqApproval, setReqApproval]     = useState(false);
  const [maxMembers, setMaxMembers]       = useState(10);

  // Step 2 online
  const [memberQuery, setMemberQuery]     = useState("");
  const [searchRes, setSearchRes]         = useState<User[]>([]);
  const [addedMembers, setAddedMembers]   = useState<User[]>([]);
  const [sendInvites, setSendInvites]     = useState(true);

  // Step 2 locale
  const [localPeople, setLocalPeople]         = useState<string[]>(["", ""]);
  const [localInterests, setLocalInterests]   = useState<string[]>([]);

  // Posizione
  const [location, setLocation] = useState<{ latitude: number; longitude: number; city: string } | null>(null);
  const [radiusKm, setRadiusKm] = useState(20);

  const { addNotification } = useNotificationStore();
  const cfg        = mode ? MODE_CONFIG[mode] : null;
  const totalSteps = mode === "solo" ? 2 : 3;

  useEffect(() => {
    if (mode) detectLocation();
    if (mode === "online" && user?.id) {
      setLoadingFriends(true);
      ProfileService.getFriends(user.id)
        .then(f => setFriends(f))
        .catch(e => console.error("Errore amici:", e))
        .finally(() => setLoadingFriends(false));
    }
  }, [mode]);

  useEffect(() => {
    if (mode !== "online" || memberQuery.trim().length < 2) { setSearchRes([]); return; }
    const q = memberQuery.toLowerCase();
    setSearchRes(
      friends
        .filter(u => u.displayName?.toLowerCase().includes(q) || u.username?.toLowerCase().includes(q))
        .slice(0, 10)
    );
  }, [memberQuery, mode, friends]);

  const detectLocation = async () => {
    setLocLoading(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== "granted") { setLocation({ latitude: 41.9028, longitude: 12.4964, city: "Roma" }); return; }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const [geo] = await Location.reverseGeocodeAsync({ latitude: loc.coords.latitude, longitude: loc.coords.longitude });
      setLocation({ latitude: loc.coords.latitude, longitude: loc.coords.longitude, city: geo?.city || geo?.region || "La tua città" });
    } catch { setLocation({ latitude: 41.9028, longitude: 12.4964, city: "Roma" }); }
    finally { setLocLoading(false); }
  };

  const pickGroupImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permesso richiesto", "Consenti l'accesso alla galleria per scegliere una foto.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'] as ImagePicker.MediaType[],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!result.canceled && result.assets?.[0]?.uri) {
      setGroupImageUri(result.assets[0].uri);
    }
  };

  const animFade = (cb: () => void) => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      cb();
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    });
  };

  const selectMode  = (m: GroupMode) => animFade(() => { setMode(m); setStep(1); });
  const getStep     = () => {
    if (mode === "solo" && step === 2) return "location";
    if (step === 1) return "name";
    if (step === 2) return mode === "online" ? "members" : "local_people";
    return "location";
  };
  const canContinue = () => {
    const s = getStep();
    if (s === "name") return name.trim().length >= 2;
    if (s === "members" || s === "local_people") return true;
    return !!location;
  };
  const goNext  = () => { if (step < totalSteps) animFade(() => setStep(s => (s + 1) as any)); else handleCreate(); };
  const goBack  = () => { if (step === 1) animFade(() => setMode(null)); else animFade(() => setStep(s => (s - 1) as any)); };
  const toggleMember = useCallback((u: User) => {
    setAddedMembers(p => p.some(m => m.id === u.id) ? p.filter(m => m.id !== u.id) : [...p, u]);
  }, []);
  const toggleInterest = (id: string) => setLocalInterests(p => p.includes(id) ? p.filter(i => i !== id) : [...p, id]);

  const handleCreate = async () => {
    if (!user || !location) { Alert.alert("Posizione richiesta"); return; }
    setLoading(true);
    try {
      const interestsPayload = mode === "locale"
        ? localInterests.map(id => { const it = LOCALE_INTERESTS.find(i => i.id === id); return it ? it.emoji + " " + it.name : id; })
        : [];

      const groupId = await createGroup(user, {
        name, description, emoji: "👥",
        imageUri: groupImageUri ?? undefined,
        interests: interestsPayload,
        maxMembers,
        isPrivate: mode === "locale" ? true : privacy === "private",
        requiresApproval: reqApproval,
        radiusKm, location,
        groupMode: mode,
        initialMemberIds: mode === "online" ? addedMembers.map(m => m.id) : [],
        localPeople: mode === "locale" ? localPeople.filter(p => p.trim()) : [],
      } as any);

      addGroup({
        id: groupId, name, emoji: "👥",
        memberIds: [user.id, ...addedMembers.map(m => m.id)],
        members: [
          { userId: user.id, displayName: user.displayName, avatarUrl: user.avatarUrl || "", role: "admin", joinedAt: new Date() },
          ...addedMembers.map(m => ({ userId: m.id, displayName: m.displayName, avatarUrl: m.avatarUrl || "", role: "member", joinedAt: new Date() })),
        ],
        collectiveInterests: [], isActive: true,
      } as any);

      MissionTracker.groupCreated(user.id);

      if (mode === "online" && sendInvites && addedMembers.length > 0) {
        addedMembers.forEach(member => {
          addNotification({
            id: "inv_" + Date.now() + "_" + member.id,
            userId: member.id, type: "group_invitation",
            title: "Sei stato invitato!",
            message: user.displayName + " ti ha invitato nel gruppo \"" + name + "\"",
            isRead: false, createdAt: new Date(),
            data: { groupId, groupName: name, invitedBy: user.id },
          } as any);
        });
      }

      Alert.alert("🎉 Gruppo Creato!", `"${name}" è online nel raggio di ${radiusKm}km`, [
        { text: "Vai al gruppo", onPress: () => { navigation.goBack(); navigation.navigate("GroupDetail", { groupId }); } },
        { text: "OK", onPress: () => navigation.goBack() },
      ]);
    } catch (e: any) {
      Alert.alert("Errore", e.message || "Impossibile creare il gruppo");
    } finally { setLoading(false); }
  };

  // ─── Step 0 — Scelta modalità ─────────────────────────────────────────────
  if (!mode) return (
    <SafeAreaView style={s.safe}>
      <View style={s.topBar}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={s.closeBtn}>
          <Ionicons name="close" size={20} color={TEXT} />
        </TouchableOpacity>
        <Text style={s.topTitle}>Nuovo Gruppo</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <View style={{ paddingTop: 28, paddingBottom: 24 }}>
          <Text style={s.modeHeadline}>Come vuoi{"\n"}creare il gruppo?</Text>
          <Text style={s.modeHeadSub}>Scegli il tipo — definisce chi può entrare</Text>
        </View>

        {(Object.entries(MODE_CONFIG) as [GroupMode, typeof MODE_CONFIG[GroupMode]][]).map(([key, c], idx) => (
          <TouchableOpacity
            key={key}
            onPress={() => selectMode(key)}
            activeOpacity={0.88}
            style={[s.modeCard, { borderColor: c.border, backgroundColor: c.bg, marginBottom: idx < 2 ? 14 : 0 }]}
          >
            {/* Glow ambientale */}
            <View style={[s.modeGlow, { backgroundColor: c.glow }]} pointerEvents="none" />

            <View style={s.modeTop}>
              <View style={[s.modeIconWrap, { borderColor: c.accent + "35", backgroundColor: c.accent + "12" }]}>
                <Text style={{ fontSize: 26 }}>{c.icon}</Text>
              </View>
              <View style={{ flex: 1, marginLeft: 14 }}>
                <View style={[s.modeTag, { borderColor: c.accent + "50", backgroundColor: c.accent + "10" }]}>
                  <Text style={[s.modeTagTxt, { color: c.accent }]}>{c.tag}</Text>
                </View>
                <Text style={s.modeLabel}>{c.label}</Text>
              </View>
              <View style={[s.modeArrow, { borderColor: c.accent + "40" }]}>
                <Ionicons name="chevron-forward" size={16} color={c.accent} />
              </View>
            </View>

            <Text style={s.modeDesc}>{c.desc}</Text>

            <View style={s.modeFeats}>
              {key === "locale" && (<><FeaturePill icon="people-outline" label="Amici senza app" accent={c.accent} /><FeaturePill icon="heart-outline" label="Interessi manuali" accent={c.accent} /></>)}
              {key === "solo"   && (<><FeaturePill icon="globe-outline" label="Visibile a tutti" accent={c.accent} /><FeaturePill icon="add-circle-outline" label="Accesso libero" accent={c.accent} /></>)}
              {key === "online" && (<><FeaturePill icon="sparkles-outline" label="Interessi dai profili" accent={c.accent} /><FeaturePill icon="notifications-outline" label="Itinerario automatico" accent={c.accent} /></>)}
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </SafeAreaView>
  );

  const accent = cfg!.accent;

  // ─── Header step ─────────────────────────────────────────────────────────
  const renderHeader = () => (
    <View style={[s.stepHeader, { borderBottomColor: cfg!.border }]}>
      <TouchableOpacity onPress={goBack} style={s.closeBtn}>
        <Ionicons name={step === 1 ? "close" : "arrow-back"} size={20} color={TEXT} />
      </TouchableOpacity>
      <View style={{ flex: 1, alignItems: "center" }}>
        <View style={s.dotsRow}>
          {Array.from({ length: totalSteps }).map((_, i) => (
            <View
              key={i}
              style={[
                s.dot,
                { backgroundColor: i < step ? accent : MUTED },
                i + 1 === step && { width: 22 },
              ]}
            />
          ))}
        </View>
        <Text style={[s.stepHeaderSub, { color: accent }]}>
          {cfg!.icon} {cfg!.label} · {step}/{totalSteps}
        </Text>
      </View>
      <View style={{ width: 40 }} />
    </View>
  );

  // ─── Step 1 — Nome + Foto ─────────────────────────────────────────────────
  const renderStep1 = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>Informazioni</Text>
      <Text style={s.stepSub}>Dai un nome e una foto al gruppo</Text>

      {mode !== "locale" && (
        <View style={[s.infoBox, { borderColor: accent + "30" }]}>
          <Ionicons name="sparkles-outline" size={15} color={accent} />
          <Text style={[s.infoText, { color: accent + "BB" }]}>
            {mode === "online"
              ? "Gli interessi vengono calcolati automaticamente dai profili di tutti i membri."
              : "Gli interessi vengono presi dal tuo profilo. Chi si unisce arricchirà il mix collettivo."}
          </Text>
        </View>
      )}

      {/* ── Foto gruppo ── */}
      <Text style={s.label}>Foto gruppo</Text>
      <TouchableOpacity onPress={pickGroupImage} activeOpacity={0.85} style={s.photoPicker}>
        {groupImageUri ? (
          <>
            <Image source={{ uri: groupImageUri }} style={s.photoPreview} />
            <View style={[s.photoEditBadge, { backgroundColor: accent }]}>
              <Ionicons name="camera" size={14} color="#000" />
            </View>
          </>
        ) : (
          <View style={[s.photoEmpty, { borderColor: accent + "45" }]}>
            <View style={[s.photoCamCircle, { backgroundColor: accent + "18" }]}>
              <Ionicons name="camera-outline" size={30} color={accent} />
            </View>
            <Text style={[s.photoEmptyTitle, { color: accent }]}>Aggiungi foto</Text>
            <Text style={s.photoEmptySub}>Scegli dalla galleria</Text>
          </View>
        )}
      </TouchableOpacity>
      {groupImageUri && (
        <TouchableOpacity onPress={() => setGroupImageUri(null)} style={s.photoRemoveBtn}>
          <Ionicons name="trash-outline" size={13} color="#F87171" />
          <Text style={s.photoRemoveTxt}>Rimuovi</Text>
        </TouchableOpacity>
      )}

      {/* ── Nome ── */}
      <Text style={s.label}>Nome *</Text>
      <TextInput
        style={[s.input, { borderColor: name.length > 0 ? accent + "66" : BORDER }]}
        value={name} onChangeText={setName}
        placeholder="Es: Aperitivi del Venerdì" placeholderTextColor={MUTED} maxLength={30}
      />
      <Text style={s.helper}>{name.length}/30</Text>

      {/* ── Descrizione ── */}
      <Text style={s.label}>Descrizione</Text>
      <TextInput
        style={[s.input, s.textarea]}
        value={description} onChangeText={setDescription}
        placeholder="Di cosa si occupa il gruppo?" placeholderTextColor={MUTED}
        multiline numberOfLines={3} maxLength={200}
      />

      {/* ── Privacy (solo online) ── */}
      {mode === "online" && (
        <>
          <Text style={s.label}>Privacy</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(["public", "private"] as const).map(p => (
              <TouchableOpacity key={p}
                style={[s.privacyOpt, privacy === p && { borderColor: accent, backgroundColor: accent + "12" }]}
                onPress={() => setPrivacy(p)}
              >
                <Text style={{ fontSize: 24 }}>{p === "public" ? "🌍" : "🔒"}</Text>
                <Text style={[s.privacyLabel, privacy === p && { color: accent }]}>{p === "public" ? "Pubblico" : "Privato"}</Text>
                <Text style={s.privacyDesc}>{p === "public" ? "Visibile a tutti" : "Solo su invito"}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {privacy === "public" && (
            <TouchableOpacity style={s.toggleRow} onPress={() => setReqApproval(v => !v)}>
              <View style={[s.toggle, reqApproval && { backgroundColor: accent }]}>
                <View style={[s.thumb, reqApproval && { alignSelf: "flex-end", backgroundColor: "#000" }]} />
              </View>
              <Text style={s.toggleLabel}>Richiedi approvazione</Text>
            </TouchableOpacity>
          )}
        </>
      )}

      {mode === "solo" && (
        <View style={[s.infoBox, { borderColor: accent + "30", marginTop: 14 }]}>
          <Text style={{ fontSize: 18 }}>🌍</Text>
          <Text style={[s.infoText, { color: accent + "BB" }]}>
            Il gruppo "Aperto a tutti" è sempre pubblico: chiunque può vederlo e unirsi.
          </Text>
        </View>
      )}

      {/* ── Max membri ── */}
      <Text style={s.label}>Membri massimi</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {[5, 10, 15, 20, 30].map(n => (
          <TouchableOpacity key={n}
            style={[s.numOpt, maxMembers === n && { borderColor: accent, backgroundColor: accent + "18" }]}
            onPress={() => setMaxMembers(n)}
          >
            <Text style={[{ fontSize: 14, fontWeight: "700", color: MUTED }, maxMembers === n && { color: accent }]}>{n}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  // ─── Step 2 online — Membri ───────────────────────────────────────────────
  const renderMembersStep = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>Aggiungi Membri</Text>
      <Text style={s.stepSub}>Puoi aggiungere solo utenti con cui sei amico</Text>

      <View style={[s.infoBox, { borderColor: accent + "30", marginBottom: 16 }]}>
        <Ionicons name="sparkles-outline" size={15} color={accent} />
        <Text style={[s.infoText, { color: accent + "BB" }]}>
          Gli interessi vengono calcolati dalla fusione dei profili di tutti i membri — ogni uscita sarà perfetta per tutti.
        </Text>
      </View>

      <View style={[s.searchBar, { borderColor: memberQuery.length > 1 ? accent + "66" : BORDER }]}>
        <Ionicons name="search" size={17} color={MUTED} />
        <TextInput style={s.searchInput} value={memberQuery} onChangeText={setMemberQuery}
          placeholder="Cerca tra i tuoi amici..." placeholderTextColor={MUTED} autoCorrect={false} autoCapitalize="none" />
        {memberQuery.length > 0 && <TouchableOpacity onPress={() => setMemberQuery("")}><Ionicons name="close-circle" size={17} color={MUTED} /></TouchableOpacity>}
      </View>

      {searchRes.length > 0 && <View style={{ marginTop: 8 }}>{searchRes.map(u => <MemberRow key={u.id} user={u} added={addedMembers.some(m => m.id === u.id)} accent={accent} onToggle={() => toggleMember(u)} />)}</View>}
      {memberQuery.length >= 2 && searchRes.length === 0 && <View style={s.emptySearch}><Text style={{ fontSize: 28 }}>🔍</Text><Text style={s.emptySearchText}>Nessun amico trovato</Text></View>}

      {memberQuery.length < 2 && (
        <View>
          <Text style={[s.label, { marginTop: 4 }]}>I tuoi amici</Text>
          {loadingFriends
            ? <ActivityIndicator color={accent} style={{ paddingVertical: 20 }} />
            : friends.length > 0
              ? friends.map(u => <MemberRow key={u.id} user={u} added={addedMembers.some(m => m.id === u.id)} accent={accent} onToggle={() => toggleMember(u)} />)
              : <View style={s.emptySearch}><Text style={{ fontSize: 32 }}>👤</Text><Text style={s.emptySearchText}>Nessun amico ancora</Text><Text style={s.emptySearchSub}>Aggiungi amici dalla ricerca globale</Text></View>
          }
        </View>
      )}

      <View style={[s.inviteToggle, { borderColor: accent + "22" }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.inviteToggleTitle}>🔔 Invia invito con notifica</Text>
          <Text style={s.inviteToggleSub}>I tuoi amici riceveranno una notifica con l'invito</Text>
        </View>
        <TouchableOpacity onPress={() => setSendInvites(v => !v)} style={[s.toggleSwitch, sendInvites && { backgroundColor: accent }]}>
          <View style={[s.toggleThumb, sendInvites && { alignSelf: "flex-end" }]} />
        </TouchableOpacity>
      </View>

      {addedMembers.length > 0 && (
        <View style={[s.addedBox, { borderColor: accent + "33" }]}>
          <Text style={[s.addedTitle, { color: accent }]}>👥 {addedMembers.length} aggiunto/i{sendInvites ? " · notifica attiva 🔔" : ""}</Text>
          <View style={s.addedAvatars}>
            {addedMembers.map(m => (
              <TouchableOpacity key={m.id} style={s.addedAvatarWrap} onPress={() => toggleMember(m)}>
                {m.avatarUrl
                  ? <Image source={{ uri: m.avatarUrl }} style={s.addedAvatarImg} />
                  : <LinearGradient colors={["#2D1B69","#1E1B4B"]} style={s.addedAvatarImg}><Text style={{ color: "#A78BFA", fontWeight: "800" }}>{m.displayName?.[0]}</Text></LinearGradient>
                }
                <View style={s.removeOverlay}><Ionicons name="close" size={10} color="#fff" /></View>
                <Text style={s.addedAvatarName} numberOfLines={1}>{m.displayName.split(" ")[0]}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={s.addedNote}>Tocca per rimuovere</Text>
        </View>
      )}
    </View>
  );

  // ─── Step 2 locale — Persone + Interessi ─────────────────────────────────
  const renderLocalPeopleStep = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>Persone e Interessi</Text>
      <Text style={s.stepSub}>Aggiungi i nomi e gli interessi del gruppo locale</Text>
      <Text style={s.label}>Persone nel gruppo</Text>
      {localPeople.map((pName, i) => (
        <View key={i} style={s.localRow}>
          <View style={[s.localAvatar, { backgroundColor: accent + "18" }]}>
            <Text style={{ fontSize: 16 }}>{["👤","😊","🙂","😄","😎","🤩","👻","🎭"][i % 8]}</Text>
          </View>
          <TextInput
            style={[s.localInput, { borderColor: pName.trim() ? accent + "55" : BORDER }]}
            value={pName}
            onChangeText={v => setLocalPeople(p => p.map((x, j) => j === i ? v : x))}
            placeholder={"Persona " + (i + 1) + "..."} placeholderTextColor={MUTED} maxLength={30}
          />
          {localPeople.length > 1 && (
            <TouchableOpacity onPress={() => setLocalPeople(p => p.filter((_, j) => j !== i))}>
              <Ionicons name="close-circle-outline" size={22} color={MUTED} />
            </TouchableOpacity>
          )}
        </View>
      ))}
      {localPeople.length < 20 && (
        <TouchableOpacity style={[s.addPersonBtn, { borderColor: accent + "55" }]} onPress={() => setLocalPeople(p => [...p, ""])}>
          <Ionicons name="add-circle-outline" size={20} color={accent} />
          <Text style={[s.addPersonText, { color: accent }]}>Aggiungi persona</Text>
        </TouchableOpacity>
      )}
      <Text style={[s.label, { marginTop: 24 }]}>Interessi del gruppo</Text>
      <View style={s.interestGrid}>
        {LOCALE_INTERESTS.map(it => (
          <TouchableOpacity key={it.id}
            style={[s.interestChip, localInterests.includes(it.id) && { backgroundColor: accent + "18", borderColor: accent }]}
            onPress={() => toggleInterest(it.id)}
          >
            <Text style={{ fontSize: 15 }}>{it.emoji}</Text>
            <Text style={[s.interestChipText, localInterests.includes(it.id) && { color: accent }]}>{it.name}</Text>
            {localInterests.includes(it.id) && <Ionicons name="checkmark-circle" size={13} color={accent} />}
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  // ─── Posizione ─────────────────────────────────────────────────────────────
  const renderLocationStep = () => (
    <View style={s.stepWrap}>
      <Text style={s.stepTitle}>Dove siete?</Text>
      <Text style={s.stepSub}>La posizione mostra il gruppo a utenti vicini</Text>
      {locLoading
        ? <View style={s.locBox}><ActivityIndicator color={accent} size="small" /><Text style={{ color: MUTED, marginLeft: 12 }}>Rilevamento...</Text></View>
        : location
          ? <View style={[s.locBox, { borderColor: accent + "30" }]}>
              <Ionicons name="location" size={24} color={accent} />
              <View style={{ flex: 1 }}>
                <Text style={s.locCity}>{location.city}</Text>
                <Text style={s.locCoords}>{location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}</Text>
              </View>
              <TouchableOpacity onPress={detectLocation}><Ionicons name="refresh-circle" size={26} color={accent} /></TouchableOpacity>
            </View>
          : <TouchableOpacity style={[s.locBtn, { borderColor: accent + "50" }]} onPress={detectLocation}>
              <Ionicons name="locate-outline" size={22} color={accent} />
              <View style={{ flex: 1 }}>
                <Text style={[s.locBtnTitle, { color: accent }]}>Rileva posizione</Text>
                <Text style={s.locBtnSub}>Necessaria per creare il gruppo</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={MUTED} />
            </TouchableOpacity>
      }
      <Text style={s.label}>Raggio visibilità</Text>
      <Slider
        style={{ width: "100%", height: 40 }}
        minimumValue={5} maximumValue={100} step={5} value={radiusKm}
        onValueChange={v => setRadiusKm(Math.round(v))}
        minimumTrackTintColor={accent} maximumTrackTintColor={BORDER} thumbTintColor={accent}
      />
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 24 }}>
        <Text style={s.sliderEdge}>5 km</Text>
        <Text style={[s.sliderVal, { color: accent }]}>{radiusKm} km</Text>
        <Text style={s.sliderEdge}>100 km</Text>
      </View>
      <View style={[s.summaryBox, { borderColor: accent + "28" }]}>
        <Text style={[s.summaryTitle, { color: accent + "88" }]}>RIEPILOGO</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 }}>
          {groupImageUri
            ? <Image source={{ uri: groupImageUri }} style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: accent + "50" }} />
            : <View style={[s.summaryPhotoEmpty, { borderColor: accent + "30" }]}>
                <Ionicons name="people-outline" size={20} color={MUTED} />
              </View>
          }
          <Text style={s.summaryName}>{name || "—"}</Text>
        </View>
        <Text style={s.summaryDetail}>Max {maxMembers} membri · {radiusKm} km</Text>
        {location && <Text style={s.summaryDetail}>📍 {location.city}</Text>}
        {mode === "online" && addedMembers.length > 0 && <Text style={s.summaryDetail}>👥 {addedMembers.length} membro/i invitati</Text>}
        {mode === "locale" && localPeople.filter(p => p.trim()).length > 0 && <Text style={s.summaryDetail}>🤝 {localPeople.filter(p => p.trim()).length} persona/e locali</Text>}
        {mode !== "locale" && (
          <View style={[s.infoBox, { borderColor: accent + "22", marginTop: 10 }]}>
            <Ionicons name="sparkles-outline" size={13} color={accent} />
            <Text style={[s.infoText, { color: accent + "88", fontSize: 12 }]}>
              Interessi calcolati dai profili dei membri al momento dell'itinerario
            </Text>
          </View>
        )}
      </View>
    </View>
  );

  const renderCurrentStep = () => {
    if (step === 1) return renderStep1();
    if (mode === "solo") return renderLocationStep();
    if (step === 2 && mode === "online") return renderMembersStep();
    if (step === 2 && mode === "locale") return renderLocalPeopleStep();
    return renderLocationStep();
  };

  return (
    <SafeAreaView style={s.safe} edges={["top","bottom"]}>
      {renderHeader()}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <Animated.ScrollView
          style={{ opacity: fadeAnim, flex: 1 }}
          contentContainerStyle={{ paddingBottom: 24 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {renderCurrentStep()}
        </Animated.ScrollView>
        <View style={s.footer}>
          <TouchableOpacity
            style={[s.nextBtn, !canContinue() && { opacity: 0.38 }]}
            onPress={goNext} disabled={!canContinue() || loading}
          >
            <View style={[s.nextInner, { backgroundColor: canContinue() ? accent : MUTED }]}>
              {loading ? <ActivityIndicator color="#000" /> : (
                <>
                  <Text style={[s.nextText, { color: "#000" }]}>
                    {step < totalSteps ? "Avanti" : "🎉 Crea Gruppo"}
                  </Text>
                  <Ionicons name={step < totalSteps ? "arrow-forward" : "checkmark"} size={20} color="#000" />
                </>
              )}
            </View>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default CreateGroupScreen;

const s = StyleSheet.create({
  safe:    { flex: 1, backgroundColor: BG },

  topBar:  { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: BORDER },
  topTitle:{ flex: 1, fontSize: 17, fontWeight: "800", color: TEXT, textAlign: "center" },
  closeBtn:{ width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: BORDER },

  modeHeadline: { fontSize: 30, fontWeight: "900", color: TEXT, letterSpacing: -0.8, lineHeight: 36, marginBottom: 8 },
  modeHeadSub:  { fontSize: 14, color: MUTED, lineHeight: 20 },
  modeCard:     { borderWidth: 1.5, borderRadius: 22, padding: 20, overflow: "hidden", position: "relative" },
  modeGlow:     { position: "absolute", top: -40, right: -40, width: 160, height: 160, borderRadius: 80 },
  modeTop:      { flexDirection: "row", alignItems: "center", marginBottom: 10 },
  modeIconWrap: { width: 52, height: 52, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  modeTag:      { alignSelf: "flex-start", borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, marginBottom: 5 },
  modeTagTxt:   { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.8 },
  modeLabel:    { fontSize: 17, fontWeight: "800", color: TEXT },
  modeArrow:    { width: 32, height: 32, borderRadius: 16, borderWidth: 1, alignItems: "center", justifyContent: "center", marginLeft: 10 },
  modeDesc:     { fontSize: 13, color: "#5A5A7A", lineHeight: 19, marginBottom: 14 },
  modeFeats:    { flexDirection: "row", flexWrap: "wrap", gap: 7 },

  stepHeader:    { flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1, gap: 12 },
  stepHeaderSub: { fontSize: 11.5, fontWeight: "700", letterSpacing: 0.2, marginTop: 4 },
  dotsRow:       { flexDirection: "row", gap: 6, alignItems: "center" },
  dot:           { width: 8, height: 8, borderRadius: 4 },

  stepWrap:  { paddingHorizontal: 22, paddingTop: 26 },
  stepTitle: { fontSize: 26, fontWeight: "900", color: TEXT, marginBottom: 5, letterSpacing: -0.6 },
  stepSub:   { fontSize: 14, color: MUTED, lineHeight: 20, marginBottom: 18 },
  label:     { fontSize: 10.5, fontWeight: "800", color: MUTED, letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 10, marginTop: 22 },
  helper:    { fontSize: 11, color: MUTED, textAlign: "right", marginTop: 5 },
  input:     { backgroundColor: SURFACE, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, fontSize: 16, color: TEXT, borderWidth: 1.5 },
  textarea:  { height: 90, textAlignVertical: "top", paddingTop: 14 },

  // Photo
  photoPicker:    { alignSelf: "center", position: "relative", marginBottom: 10 },
  photoPreview:   { width: 120, height: 120, borderRadius: 28, borderWidth: 2, borderColor: BORDER },
  photoEmpty:     { width: 120, height: 120, borderRadius: 28, borderWidth: 2, borderStyle: "dashed", backgroundColor: SURFACE, alignItems: "center", justifyContent: "center", gap: 8 },
  photoCamCircle: { width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center" },
  photoEmptyTitle:{ fontSize: 12, fontWeight: "800", letterSpacing: 0.3 },
  photoEmptySub:  { fontSize: 10, color: MUTED, textAlign: "center" },
  photoEditBadge: { position: "absolute", bottom: -6, right: -6, width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", borderWidth: 2.5, borderColor: BG },
  photoRemoveBtn: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "center", marginBottom: 4 },
  photoRemoveTxt: { fontSize: 12, color: "#F87171", fontWeight: "600" },

  privacyOpt:   { flex: 1, backgroundColor: SURFACE, borderRadius: 16, padding: 16, alignItems: "center", borderWidth: 1.5, borderColor: BORDER },
  privacyLabel: { fontSize: 13, fontWeight: "700", color: MUTED, marginTop: 6, marginBottom: 2 },
  privacyDesc:  { fontSize: 10.5, color: MUTED, textAlign: "center" },

  toggleRow:   { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 16 },
  toggle:      { width: 46, height: 26, borderRadius: 13, backgroundColor: SURFACE, justifyContent: "center", padding: 2, borderWidth: 1, borderColor: BORDER },
  thumb:       { width: 22, height: 22, borderRadius: 11, backgroundColor: MUTED, alignSelf: "flex-start" },
  toggleLabel: { fontSize: 14, color: "#AAA" },

  numOpt: { flex: 1, paddingVertical: 12, backgroundColor: SURFACE, borderRadius: 12, alignItems: "center", borderWidth: 1.5, borderColor: BORDER },

  infoBox:  { flexDirection: "row", gap: 10, alignItems: "flex-start", backgroundColor: SURFACE, borderWidth: 1, borderRadius: 14, padding: 14 },
  infoText: { flex: 1, fontSize: 13, lineHeight: 19 },

  searchBar:       { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: SURFACE, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, borderWidth: 1.5, marginBottom: 12 },
  searchInput:     { flex: 1, fontSize: 15, color: TEXT },
  emptySearch:     { alignItems: "center", paddingVertical: 28, gap: 8 },
  emptySearchText: { fontSize: 15, fontWeight: "700", color: MUTED },
  emptySearchSub:  { fontSize: 13, color: MUTED },

  inviteToggle:      { marginTop: 16, flexDirection: "row", alignItems: "center", gap: 14, borderWidth: 1, borderRadius: 16, padding: 14, borderColor: BORDER },
  inviteToggleTitle: { fontSize: 14, fontWeight: "700", color: "#DDD", marginBottom: 3 },
  inviteToggleSub:   { fontSize: 12, color: MUTED },
  toggleSwitch:      { width: 46, height: 26, borderRadius: 13, backgroundColor: SURFACE, justifyContent: "center", padding: 2 },
  toggleThumb:       { width: 22, height: 22, borderRadius: 11, backgroundColor: MUTED, alignSelf: "flex-start" },

  addedBox:        { marginTop: 16, borderWidth: 1, borderRadius: 18, padding: 14, backgroundColor: SURFACE },
  addedTitle:      { fontSize: 14, fontWeight: "700", marginBottom: 12 },
  addedAvatars:    { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  addedAvatarWrap: { alignItems: "center", width: 58 },
  addedAvatarImg:  { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  removeOverlay:   { position: "absolute", top: 0, right: 0, width: 17, height: 17, borderRadius: 9, backgroundColor: "#E53E3E", alignItems: "center", justifyContent: "center" },
  addedAvatarName: { fontSize: 11, color: MUTED, marginTop: 4, textAlign: "center" },
  addedNote:       { fontSize: 11, color: MUTED, marginTop: 10 },

  localRow:      { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  localAvatar:   { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  localInput:    { flex: 1, backgroundColor: SURFACE, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: TEXT, borderWidth: 1.5 },
  addPersonBtn:  { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1.5, borderRadius: 14, borderStyle: "dashed", padding: 14, justifyContent: "center", marginTop: 8 },
  addPersonText: { fontSize: 15, fontWeight: "700" },
  interestGrid:  { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 8 },
  interestChip:  { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 24, backgroundColor: SURFACE, borderWidth: 1.5, borderColor: BORDER },
  interestChipText: { fontSize: 13, color: MUTED, fontWeight: "600" },

  locBox:     { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: SURFACE, borderRadius: 16, padding: 18, borderWidth: 1, marginBottom: 8 },
  locCity:    { fontSize: 17, fontWeight: "700", color: TEXT },
  locCoords:  { fontSize: 11, color: MUTED, marginTop: 2 },
  locBtn:     { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: SURFACE, borderRadius: 16, padding: 18, borderWidth: 1.5, marginBottom: 8 },
  locBtnTitle:{ fontSize: 15, fontWeight: "700" },
  locBtnSub:  { fontSize: 12, color: MUTED, marginTop: 2 },
  sliderEdge: { fontSize: 12, color: MUTED },
  sliderVal:  { fontSize: 20, fontWeight: "800" },

  summaryBox:       { borderWidth: 1, borderRadius: 18, padding: 18, marginTop: 8, backgroundColor: SURFACE },
  summaryTitle:     { fontSize: 10, fontWeight: "800", letterSpacing: 1.2, textTransform: "uppercase", marginBottom: 12 },
  summaryName:      { fontSize: 19, fontWeight: "800", color: TEXT, flex: 1 },
  summaryDetail:    { fontSize: 13, color: MUTED, marginTop: 5 },
  summaryPhotoEmpty:{ width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center", backgroundColor: BG },

  footer:    { paddingHorizontal: 22, paddingVertical: 16, borderTopWidth: 1, borderTopColor: BORDER },
  nextBtn:   { borderRadius: 16, overflow: "hidden" },
  nextInner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingVertical: 17, borderRadius: 16 },
  nextText:  { fontSize: 16, fontWeight: "900", letterSpacing: 0.2 },
});
