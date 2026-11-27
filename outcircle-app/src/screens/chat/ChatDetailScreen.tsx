// ChatDetailScreen.tsx — v11
// ✅ Audio: migrato a expo-av (Audio.Recording + Audio.Sound) — funziona in Expo Go
// ✅ Video thumbnail: expo-video-thumbnails su iOS e Android
// ✅ Emoji: rn-emoji-keyboard cross-platform
// ✅ FIX #2 IMMAGINI/VIDEO: anteprima 16:9 senza sfondo blu/viola
//    → ImageBubble: larghezza full bubble, altezza 16:9 fissa, nessun padding colorato sotto
//    → VideoBubble: stesso layout 16:9, thumbnail pulita
//    → mediaBubble background rimosso → niente colore sotto foto/video
//    → ora + tick sovrapposti sull'immagine (overlay trasparente) non fuori
// ✅ FIX #3 EMOJI: bottone emoji apre tastiera emoji nativa iOS/Android
//    → su iOS: usa TextInput con keyboardType trick + focus su campo hidden
//    → bottone emoji ora triggera correttamente la tastiera emoji di sistema
// ✅ FIX #4 PERFORMANCE: chat istantanea all'avvio come WhatsApp
//    → FlatList con getItemLayout per evitare misurazioni layout costose
//    → initialScrollIndex calcolato direttamente senza requestAnimationFrame
//    → MessageSkeleton mostrato solo al primissimo carico (isFirstLoad)
//    → removeClippedSubviews ottimizzato, windowSize ridotto a 3
//    → maintainVisibleContentPosition per non saltare mentre arrivano messaggi
// ✅ expo-av RIMOSSO completamente → AudioBubble migrata a expo-audio (useAudioPlayer)
// ✅ ActionModal estratto fuori dal componente
// ✅ ReplyPreview usa Map O(1)

import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  TextInput, KeyboardAvoidingView, Platform, Image,
  Animated, Alert, Modal, Pressable, Vibration,
  ActivityIndicator, StatusBar, Keyboard, Dimensions,
  PanResponder, ScrollView, AppState, BackHandler,
} from 'react-native';
// Clipboard: fallback sicuro compatibile con Expo Go
const Clipboard: { setString: (s: string) => void } = (() => {
  try {
    return require('@react-native-clipboard/clipboard').default;
  } catch {
    try { return require('react-native').Clipboard; } catch { return { setString: () => {} }; }
  }
})();

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Audio, type AVPlaybackStatus } from 'expo-av';
import { VideoView, useVideoPlayer } from 'expo-video';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system';
import EmojiKeyboard, { type EmojiType } from 'rn-emoji-keyboard';
import { ref as storageRef, uploadBytes, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { storage } from '@services/firebase/config';
import { useAuthStore, useChatStore } from '@store';
import {
  subscribeToMessages, subscribeToChatRoom,
  sendMessage, deleteMessageForMe, deleteMessageForAll,
  toggleReaction, acceptChatRequest, rejectChatRequest,
  markChatAsRead, markMessagesDelivered,
  setTyping, subscribeToTyping,
} from '@services/firebase/chatService';
import { NotificationFactoryExtended } from '@services/firebase/notificationExtensions';
import { ProfileService } from '@services/firebase';
import { subscribeToPresence, formatLastSeen, PresenceData } from '@services/chat/presenceService';
import type { User } from '@types';
import type { ChatMessage, ChatRoom, TypingState } from '@services/firebase/chatService';
import { pal } from '@utils/avatarColors';
import { MissionTracker } from '@services/missionTracker';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

interface Props {
  navigation: any;
  route: {
    params: {
      chatId: string;
      chatName: string;
      isGroup?: boolean;
      otherUserId?: string;
      otherUserAvatar?: string;
      isFriend?: boolean;
    };
  };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (d: Date) =>
  new Date(d).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });

const fmtDate = (d: Date) => {
  const now = new Date();
  const date = new Date(d);
  if (date.toDateString() === now.toDateString()) return 'Oggi';
  const yesterday = new Date(now); yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ieri';
  return date.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
};

const showDateSep = (curr: ChatMessage, prev?: ChatMessage) => {
  if (!prev) return true;
  return new Date(curr.createdAt).toDateString() !== new Date(prev.createdAt).toDateString();
};

const fmtDuration = (secs: number) => {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
};

// ─── Tick ─────────────────────────────────────────────────────────────────────
const Tick: React.FC<{ status: string; readBy?: string[]; myId?: string }> = ({ status, readBy, myId }) => {
  const isRead = (readBy && readBy.some(id => id !== myId)) || status === 'read';
  if (isRead)                 return <Ionicons name="checkmark-done" size={13} color="#60A5FA" />;
  if (status === 'delivered') return <Ionicons name="checkmark-done" size={13} color="rgba(255,255,255,0.35)" />;
  if (status === 'sent')      return <Ionicons name="checkmark" size={13} color="rgba(255,255,255,0.35)" />;
  return <Ionicons name="time-outline" size={11} color="rgba(255,255,255,0.2)" />;
};

// ─── DateSeparator ────────────────────────────────────────────────────────────
const DateSep: React.FC<{ date: Date }> = ({ date }) => (
  <View style={ds.wrap}>
    <View style={ds.line} />
    <View style={ds.pill}><Text style={ds.txt}>{fmtDate(date)}</Text></View>
    <View style={ds.line} />
  </View>
);
const ds = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', marginVertical: 16, paddingHorizontal: 20 },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: '#1C1C2E' },
  pill: { backgroundColor: '#17172B', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 5, marginHorizontal: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: '#252540' },
  txt:  { fontSize: 11.5, fontWeight: '600', color: '#5A5A80', letterSpacing: 0.4 },
});

// ─── Media Viewer Fullscreen ───────────────────────────────────────────────────
const MediaViewer: React.FC<{
  visible: boolean;
  uri: string;
  type: 'image' | 'video';
  onClose: () => void;
}> = ({ visible, uri, type, onClose }) => {
  const translateY = useRef(new Animated.Value(0)).current;
  const opacity    = useRef(new Animated.Value(1)).current;
  const [showControls, setShowControls] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [positionSecs, setPositionSecs] = useState(0);
  const [durationSecs, setDurationSecs] = useState(0);
  const controlsTimer = useRef<ReturnType<typeof setTimeout>>();
  const progressBarRef = useRef<View>(null);
  const [barWidth, setBarWidth] = useState(1);

  const videoPlayer = useVideoPlayer(visible && type === 'video' ? { uri } : null, player => {
    player.play();
    setIsPlaying(true);
  });

  // Sync progress via polling (expo-video non ha onPlaybackStatusUpdate)
  useEffect(() => {
    if (!visible || type !== 'video' || !videoPlayer) return;
    const interval = setInterval(() => {
      setPositionSecs(videoPlayer.currentTime ?? 0);
      setDurationSecs(videoPlayer.duration ?? 0);
      setIsPlaying(videoPlayer.playing);
    }, 250);
    return () => clearInterval(interval);
  }, [visible, type, videoPlayer]);

  const progress = durationSecs > 0 ? positionSecs / durationSecs : 0;

  useEffect(() => {
    if (visible) {
      translateY.setValue(0);
      opacity.setValue(0);
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true }).start();
    } else {
      videoPlayer?.pause();
    }
  }, [visible]);

  const resetControlsTimer = useCallback(() => {
    if (controlsTimer.current) clearTimeout(controlsTimer.current);
    setShowControls(true);
    if (type === 'video') {
      controlsTimer.current = setTimeout(() => setShowControls(false), 3500);
    }
  }, [type]);

  useEffect(() => {
    if (visible && type === 'video') resetControlsTimer();
    return () => { if (controlsTimer.current) clearTimeout(controlsTimer.current); };
  }, [visible, resetControlsTimer]);

  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 10,
    onPanResponderMove: (_, g) => {
      if (g.dy > 0) {
        translateY.setValue(g.dy);
        opacity.setValue(1 - g.dy / 400);
      }
    },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 100) {
        Animated.parallel([
          Animated.timing(translateY, { toValue: SCREEN_H, duration: 200, useNativeDriver: true }),
          Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }),
        ]).start(onClose);
      } else {
        Animated.parallel([
          Animated.spring(translateY, { toValue: 0, useNativeDriver: true }),
          Animated.spring(opacity, { toValue: 1, useNativeDriver: true }),
        ]).start();
      }
    },
  })).current;

  const togglePlay = useCallback(() => {
    if (!videoPlayer) return;
    resetControlsTimer();
    if (videoPlayer.playing) {
      videoPlayer.pause();
      setIsPlaying(false);
    } else {
      videoPlayer.play();
      setIsPlaying(true);
    }
  }, [videoPlayer, resetControlsTimer]);

  // Scrubbing: tocco sulla progress bar
  const handleProgressPress = useCallback((e: any) => {
    if (!videoPlayer || durationSecs <= 0) return;
    const x = e.nativeEvent.locationX;
    const ratio = Math.max(0, Math.min(1, x / barWidth));
    videoPlayer.currentTime = ratio * durationSecs;
    setPositionSecs(ratio * durationSecs);
    resetControlsTimer();
  }, [videoPlayer, durationSecs, barWidth, resetControlsTimer]);

  if (!visible) return null;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[mv.backdrop, { opacity }]}>
        <Animated.View
          style={[mv.container, { transform: [{ translateY }] }]}
          {...panResponder.panHandlers}
        >
          {/* Pulsante chiudi */}
          <TouchableOpacity style={mv.closeBtn} onPress={onClose}>
            <Ionicons name="close" size={26} color="#fff" />
          </TouchableOpacity>

          {type === 'image' ? (
            <Pressable style={mv.mediaWrap} onPress={() => setShowControls(v => !v)}>
              <Image source={{ uri }} style={mv.fullImage} resizeMode="contain" />
            </Pressable>
          ) : (
            <Pressable style={mv.mediaWrap} onPress={() => { resetControlsTimer(); setShowControls(v => !v); }}>
              <VideoView
                player={videoPlayer!}
                style={mv.fullVideo}
                contentFit="contain"
                nativeControls={false}
              />

              {/* Overlay controlli video */}
              {showControls && (
                <View style={mv.videoControls}>
                  {/* Play/Pause centrale */}
                  <TouchableOpacity style={mv.playBtn} onPress={togglePlay}>
                    <Ionicons
                      name={isPlaying ? 'pause' : 'play'}
                      size={38}
                      color="#fff"
                      style={isPlaying ? undefined : { marginLeft: 5 }}
                    />
                  </TouchableOpacity>

                  {/* Progress bar con scrubbing */}
                  <View style={mv.progressWrap}>
                    <Text style={mv.timeText}>{fmtDuration(Math.floor(positionSecs))}</Text>
                    <TouchableOpacity
                      activeOpacity={1}
                      style={mv.progressTrackWrap}
                      onLayout={e => setBarWidth(e.nativeEvent.layout.width)}
                      onPress={handleProgressPress}
                    >
                      <View style={mv.progressTrack}>
                        <View style={[mv.progressFill, { width: `${progress * 100}%` as any }]} />
                        {/* Thumb indicator */}
                        <View style={[mv.progressThumb, { left: `${progress * 100}%` as any }]} />
                      </View>
                    </TouchableOpacity>
                    <Text style={mv.timeText}>{fmtDuration(Math.floor(durationSecs))}</Text>
                  </View>
                </View>
              )}

              {/* Icona play centrata quando in pausa e controlli nascosti */}
              {!showControls && !isPlaying && (
                <View style={mv.pausedPlay}>
                  <Ionicons name="play" size={48} color="rgba(255,255,255,0.8)" style={{ marginLeft: 6 }} />
                </View>
              )}
            </Pressable>
          )}

          <Text style={mv.hint}>↓ Scorri in basso per chiudere</Text>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
};
const mv = StyleSheet.create({
  backdrop:         { flex: 1, backgroundColor: 'rgba(0,0,0,0.97)', justifyContent: 'center' },
  container:        { flex: 1, justifyContent: 'center' },
  closeBtn:         { position: 'absolute', top: 52, right: 20, zIndex: 10, width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  mediaWrap:        { flex: 1, justifyContent: 'center', alignItems: 'center' },
  fullImage:        { width: SCREEN_W, height: SCREEN_H * 0.85 },
  fullVideo:        { width: SCREEN_W, height: SCREEN_H },
  videoControls:    { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.72)', paddingTop: 20, paddingBottom: 36, paddingHorizontal: 20, gap: 16, alignItems: 'center' },
  playBtn:          { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(124,58,237,0.85)', alignItems: 'center', justifyContent: 'center', shadowColor: '#7C3AED', shadowOpacity: 0.6, shadowRadius: 14 },
  progressWrap:     { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%' },
  progressTrackWrap:{ flex: 1, paddingVertical: 10 },
  progressTrack:    { height: 4, backgroundColor: 'rgba(255,255,255,0.2)', borderRadius: 2, overflow: 'visible' },
  progressFill:     { position: 'absolute', top: 0, left: 0, height: '100%', backgroundColor: '#7C3AED', borderRadius: 2 },
  progressThumb:    { position: 'absolute', top: -6, width: 16, height: 16, borderRadius: 8, backgroundColor: '#fff', marginLeft: -8, shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 4 },
  timeText:         { fontSize: 11, color: 'rgba(255,255,255,0.75)', fontWeight: '600', minWidth: 36, textAlign: 'center' },
  pausedPlay:       { position: 'absolute', top: '40%', left: '50%', marginLeft: -24, marginTop: -24 },
  hint:             { position: 'absolute', bottom: 10, left: 0, right: 0, textAlign: 'center', fontSize: 11, color: 'rgba(255,255,255,0.25)', fontWeight: '500' },
});

// ─── ImageBubble ──────────────────────────────────────────────────────────────
// Quadrato 1:1 come WhatsApp
const MEDIA_BUBBLE_SIZE = SCREEN_W * 0.68; // quadrato

const ImageBubble: React.FC<{ uri: string; isMine: boolean }> = ({ uri }) => {
  const [viewerOpen, setViewerOpen] = useState(false);
  const [loaded, setLoaded]         = useState(false);
  const [errored, setErrored]       = useState(false);

  return (
    <>
      <TouchableOpacity
        onPress={() => !errored && setViewerOpen(true)}
        activeOpacity={0.88}
        style={[ib.wrap, { width: MEDIA_BUBBLE_SIZE, height: MEDIA_BUBBLE_SIZE }]}
      >
        {errored ? (
          <View style={ib.errBox}>
            <Ionicons name="image-outline" size={28} color="#2A2A45" />
            <Text style={ib.errTxt}>Immagine non disponibile</Text>
          </View>
        ) : (
          <>
            <Image
              source={{ uri }}
              style={ib.img}
              resizeMode="cover"
              onLoad={() => setLoaded(true)}
              onError={() => setErrored(true)}
            />
            {!loaded && (
              <View style={ib.loadingOverlay}>
                <ActivityIndicator color="#7C3AED" />
              </View>
            )}
          </>
        )}
      </TouchableOpacity>
      {!errored && (
        <MediaViewer visible={viewerOpen} uri={uri} type="image" onClose={() => setViewerOpen(false)} />
      )}
    </>
  );
};
const ib = StyleSheet.create({
  wrap:           { borderRadius: 14, overflow: 'hidden', backgroundColor: '#0D0D20' },
  img:            { width: '100%', height: '100%' },
  errBox:         { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0D0D20' },
  errTxt:         { fontSize: 11, color: '#2A2A45', textAlign: 'center' },
});

// ─── VideoBubble ──────────────────────────────────────────────────────────────
// Quadrato 1:1 come WhatsApp
const VideoBubble: React.FC<{ uri: string; isMine: boolean }> = ({ uri, isMine }) => {
  const [viewerOpen, setViewerOpen]       = useState(false);
  const [thumbnail, setThumbnail]         = useState<string | null>(null);
  const [thumbLoading, setThumbLoading]   = useState(true);
  const [videoDuration, setVideoDuration] = useState<number | null>(null);

  // Thumbnail con expo-video-thumbnails — funziona su iOS e Android
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const VideoThumbnails = require('expo-video-thumbnails');
        const result = await VideoThumbnails.getThumbnailAsync(uri, { time: 500 });
        if (!cancelled) {
          setThumbnail(result.uri);
          // Leggi durata se disponibile
          if (result.duration && result.duration > 0) {
            setVideoDuration(Math.floor(result.duration / 1000));
          }
        }
      } catch {
        // Fallback silenzioso — mostra icona film
      } finally {
        if (!cancelled) setThumbLoading(false);
      }
    };
    load();
    return () => { cancelled = true; };
  }, [uri]);

  const MAX_W  = MEDIA_BUBBLE_SIZE;
  const thumbH = MEDIA_BUBBLE_SIZE;

  return (
    <>
      <TouchableOpacity
        onPress={() => setViewerOpen(true)}
        activeOpacity={0.85}
        style={[vb.wrap, { width: MAX_W, height: thumbH }]}
      >
        {/* Thumbnail — uguale su iOS e Android */}
        {thumbnail ? (
          <Image source={{ uri: thumbnail }} style={vb.thumb} resizeMode="cover" />
        ) : (
          <View style={vb.androidBg}>
            {thumbLoading
              ? <ActivityIndicator color="rgba(167,139,250,0.7)" size="small" />
              : <Ionicons name="film-outline" size={36} color="rgba(255,255,255,0.2)" />}
          </View>
        )}

        {/* Gradient overlay: top + bottom */}
        <LinearGradient
          colors={['rgba(0,0,0,0.18)', 'rgba(0,0,0,0.0)', 'rgba(0,0,0,0.0)', 'rgba(0,0,0,0.65)']}
          locations={[0, 0.25, 0.6, 1]}
          style={vb.grad}
        />

        {/* Play button centrato */}
        <View style={vb.playCircle}>
          <Ionicons name="play" size={28} color="#fff" style={{ marginLeft: 4 }} />
        </View>

        {/* Badge durata in ALTO A SINISTRA — non si sovrappone all'ora in basso a destra */}
        <View style={vb.durationBadge}>
          <Ionicons name="videocam" size={11} color="rgba(255,255,255,0.95)" />
          <Text style={vb.durationTxt}>
            {videoDuration != null ? fmtDuration(videoDuration) : 'VIDEO'}
          </Text>
        </View>
      </TouchableOpacity>
      <MediaViewer visible={viewerOpen} uri={uri} type="video" onClose={() => setViewerOpen(false)} />
    </>
  );
};
const vb = StyleSheet.create({
  wrap:          { borderRadius: 16, overflow: 'hidden', backgroundColor: '#080818' },
  thumb:         { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  androidBg:     { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#0D0D22', alignItems: 'center', justifyContent: 'center' },
  grad:          { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  playCircle:    { position: 'absolute', top: '50%', left: '50%',
                   marginTop: -32, marginLeft: -32,
                   width: 64, height: 64, borderRadius: 32,
                   backgroundColor: 'rgba(0,0,0,0.55)',
                   alignItems: 'center', justifyContent: 'center',
                   borderWidth: 2.5, borderColor: 'rgba(255,255,255,0.5)',
                   shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 12 },
  durationBadge: { position: 'absolute', top: 10, left: 10,
                   flexDirection: 'row', alignItems: 'center', gap: 5,
                   backgroundColor: 'rgba(0,0,0,0.62)', borderRadius: 8,
                   paddingHorizontal: 8, paddingVertical: 4 },
  durationTxt:   { fontSize: 11, color: '#fff', fontWeight: '700', letterSpacing: 0.3 },
});


// ─── AudioBubble — expo-av ────────────────────────────────────────────────────
const SPEEDS = [1, 1.5, 2] as const;
type Speed = typeof SPEEDS[number];

const AudioBubble: React.FC<{ uri: string; duration: number; isMine: boolean }> = ({ uri, duration, isMine }) => {
  const [playing, setPlaying]     = useState(false);
  const [position, setPosition]   = useState(0);
  const [elapsed, setElapsed]     = useState(0);
  const [speed, setSpeed]         = useState<Speed>(1);
  const [waveWidth, setWaveWidth] = useState(0);
  const speedRef                  = useRef<Speed>(1);
  const soundRef                  = useRef<Audio.Sound | null>(null);
  const mountedRef                = useRef(true);

  const bars = useMemo(() => Array.from({ length: 50 }, () => 0.2 + Math.random() * 0.8), [uri]);

  // Imposta modalità audio all'avvio
  useEffect(() => {
    Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      allowsRecordingIOS: false,
      staysActiveInBackground: false,
    }).catch(() => {});
    return () => {
      mountedRef.current = false;
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  const loadSound = useCallback(async () => {
    if (soundRef.current) return soundRef.current;
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: false, rate: speedRef.current, progressUpdateIntervalMillis: 100 },
      (status: AVPlaybackStatus) => {
        if (!mountedRef.current || !status.isLoaded) return;
        const dur = (status.durationMillis ?? 0) / 1000;
        const pos = status.positionMillis / 1000;
        setElapsed(Math.floor(pos));
        setPosition(dur > 0 ? pos / dur : 0);
        if (status.didJustFinish) {
          setPlaying(false);
          setPosition(0);
          setElapsed(0);
        }
      }
    );
    soundRef.current = sound;
    return sound;
  }, [uri]);

  const toggle = useCallback(async () => {
    try {
      const sound = await loadSound();
      const status = await sound.getStatusAsync() as any;
      if (status.isPlaying) {
        await sound.pauseAsync();
        setPlaying(false);
      } else {
        // Riparti dall'inizio se finito
        if (status.didJustFinish || status.positionMillis >= (status.durationMillis ?? 0) - 400) {
          await sound.setPositionAsync(0);
        }
        await sound.setRateAsync(speedRef.current, true);
        await sound.playAsync();
        setPlaying(true);
      }
    } catch (e: any) {
      Alert.alert('Errore audio', e?.message ?? "Impossibile riprodurre l'audio");
      setPlaying(false);
    }
  }, [loadSound]);

  const cycleSpeed = useCallback(async () => {
    const next = SPEEDS[(SPEEDS.indexOf(speedRef.current) + 1) % SPEEDS.length];
    speedRef.current = next;
    setSpeed(next);
    try { await soundRef.current?.setRateAsync(next, true); } catch {}
  }, []);

  const handleWavePress = useCallback(async (e: any) => {
    if (waveWidth <= 0) return;
    const ratio = Math.max(0, Math.min(1, e.nativeEvent.locationX / waveWidth));
    try {
      const sound = await loadSound();
      const status = await sound.getStatusAsync() as any;
      const dur = status.durationMillis ?? 0;
      if (!dur) return;
      await sound.setPositionAsync(ratio * dur);
      setPosition(ratio);
      setElapsed(Math.floor(ratio * dur / 1000));
    } catch {}
  }, [waveWidth, loadSound]);

  const numBars    = waveWidth > 0 ? Math.min(Math.floor(waveWidth / 5), 50) : 30;
  const filledBars = Math.round(position * numBars);
  const speedLabel = speed === 1 ? '1×' : speed === 1.5 ? '1.5×' : '2×';
  const thumbLeft  = waveWidth > 0 ? Math.max(0, Math.min(waveWidth - 12, position * waveWidth - 6)) : 0;

  const colorFilled   = isMine ? 'rgba(255,255,255,0.92)' : '#A78BFA';
  const colorUnfilled = isMine ? 'rgba(255,255,255,0.20)' : '#2E2E58';
  const colorTime     = isMine ? 'rgba(220,200,255,0.55)' : '#5E5E90';
  const colorSpeed    = isMine ? 'rgba(220,200,255,0.9)'  : '#9D71F7';

  return (
    <View style={au.container}>
      <View style={au.topRow}>
        <TouchableOpacity onPress={toggle} activeOpacity={0.75} style={[au.btn, isMine ? au.btnMine : au.btnOther]}>
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#fff" style={playing ? undefined : { marginLeft: 3 }} />
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={1}
          style={au.waveTouch}
          onLayout={e => setWaveWidth(e.nativeEvent.layout.width)}
          onPress={handleWavePress}
        >
          <View style={au.waveInner}>
            {bars.slice(0, numBars).map((h, i) => (
              <View key={i} style={[au.bar, { height: Math.max(4, h * 26) }, { backgroundColor: i < filledBars ? colorFilled : colorUnfilled }]} />
            ))}
          </View>
          {waveWidth > 0 && <View pointerEvents="none" style={[au.thumb, { left: thumbLeft }]} />}
        </TouchableOpacity>
      </View>
      <View style={au.bottomRow}>
        <TouchableOpacity
          onPress={cycleSpeed}
          activeOpacity={0.65}
          style={[au.speedPill, isMine ? au.speedPillMine : au.speedPillOther, speed !== 1 && au.speedPillActive]}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Text style={[au.speedTxt, { color: colorSpeed }]}>{speedLabel}</Text>
        </TouchableOpacity>
        <Text style={[au.dur, { color: colorTime }]}>{fmtDuration(playing ? elapsed : duration)}</Text>
      </View>
    </View>
  );
};

const au = StyleSheet.create({
  container:      { paddingTop: 6, paddingBottom: 4, minWidth: 180 },
  topRow:         { flexDirection: 'row', alignItems: 'center', gap: 10 },
  btn:            { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  btnMine:        { backgroundColor: 'rgba(255,255,255,0.20)' },
  btnOther:       { backgroundColor: '#5B3FA0' },
  waveTouch:      { flex: 1, height: 36, justifyContent: 'center', overflow: 'hidden' },
  waveInner:      { flexDirection: 'row', alignItems: 'center', gap: 2, height: 36, overflow: 'hidden' },
  bar:            { width: 3, borderRadius: 1.5 },
  thumb:          { position: 'absolute', top: 12, width: 12, height: 12, borderRadius: 6, backgroundColor: '#fff', elevation: 3, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 2 },
  bottomRow:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5, paddingLeft: 54 },
  speedPill:      { paddingHorizontal: 7, paddingVertical: 3, borderRadius: 7, borderWidth: 1 },
  speedPillMine:  { backgroundColor: 'rgba(255,255,255,0.10)', borderColor: 'rgba(255,255,255,0.25)' },
  speedPillOther: { backgroundColor: 'rgba(124,58,237,0.10)', borderColor: 'rgba(124,58,237,0.30)' },
  speedPillActive:{ borderColor: '#A78BFA', backgroundColor: 'rgba(124,58,237,0.25)' },
  speedTxt:       { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  dur:            { fontSize: 11.5, fontWeight: '600' },
});

// ─── ReplyPreview ─────────────────────────────────────────────────────────────
// Riceve la mappa O(1) invece di fare .find() sull'array
const ReplyPreview: React.FC<{
  msgId: string;
  msgMap: Map<string, ChatMessage>;
  myId: string;
  isMine?: boolean;
  onClear?: () => void;
}> = ({ msgId, msgMap, myId, isMine, onClear }) => {
  const msg = msgMap.get(msgId);
  if (!msg) return null;
  const preview = msg.type === 'text' ? msg.content
    : msg.type === 'image' ? '📷 Foto' : msg.type === 'audio' ? '🎤 Vocale' : '📹 Video';
  return (
    <View style={[rp.wrap, isMine ? rp.wrapMine : rp.wrapOther]}>
      <View style={[rp.bar, isMine ? rp.barMine : rp.barOther]} />
      <View style={{ flex: 1 }}>
        <Text style={[rp.sender, isMine && rp.senderMine]}>
          {msg.senderId === myId ? 'Tu' : msg.senderName ?? 'Utente'}
        </Text>
        <Text style={[rp.text, isMine && rp.textMine]} numberOfLines={1}>{preview}</Text>
      </View>
      {onClear && (
        <TouchableOpacity onPress={onClear} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="close" size={15} color="#444" />
        </TouchableOpacity>
      )}
    </View>
  );
};
const rp = StyleSheet.create({
  wrap:       { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 5 },
  wrapMine:   { backgroundColor: 'rgba(255,255,255,0.05)' },
  wrapOther:  { backgroundColor: 'rgba(255,255,255,0.03)' },
  bar:        { width: 3, borderRadius: 2, alignSelf: 'stretch' },
  barMine:    { backgroundColor: 'rgba(220,200,255,0.45)' },
  barOther:   { backgroundColor: '#7C3AED' },
  sender:     { fontSize: 11.5, fontWeight: '700', color: '#9D71F7', marginBottom: 2 },
  senderMine: { color: 'rgba(220,200,255,0.6)' },
  text:       { fontSize: 12.5, color: '#404068' },
  textMine:   { color: 'rgba(220,200,255,0.4)' },
});

// ─── RequestBanner ────────────────────────────────────────────────────────────
const RequestBanner: React.FC<{
  chatName: string; onAccept: () => void; onReject: () => void; loading: boolean;
}> = ({ chatName, onAccept, onReject, loading }) => (
  <View style={rb.outer}>
    <View style={rb.card}>
      <LinearGradient colors={['#4C1D95','#7C3AED']} style={rb.iconGrad}>
        <Ionicons name="person-add" size={22} color="#fff" />
      </LinearGradient>
      <Text style={rb.title}>{chatName}</Text>
      <Text style={rb.sub}>vuole inviarti un messaggio</Text>
      <Text style={rb.hint}>Non siete amici. Accetta o ignora.</Text>
      {loading ? <ActivityIndicator color="#7C3AED" style={{ marginTop: 14 }} /> : (
        <View style={rb.btns}>
          <TouchableOpacity style={rb.ignore} onPress={onReject}>
            <Text style={rb.ignoreTxt}>Ignora</Text>
          </TouchableOpacity>
          <TouchableOpacity style={rb.accept} onPress={onAccept}>
            <LinearGradient colors={['#7C3AED','#5B21B6']} style={rb.acceptGrad}>
              <Text style={rb.acceptTxt}>Accetta</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      )}
    </View>
  </View>
);
const rb = StyleSheet.create({
  outer:     { paddingHorizontal: 20, paddingVertical: 16 },
  card:      { backgroundColor: '#0C0C1A', borderRadius: 20, padding: 24, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#1A1A35' },
  iconGrad:  { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  title:     { fontSize: 17, fontWeight: '800', color: '#EBEBF0' },
  sub:       { fontSize: 13, color: '#555' },
  hint:      { fontSize: 12, color: '#333', textAlign: 'center', lineHeight: 17, marginTop: 4 },
  btns:      { flexDirection: 'row', gap: 10, marginTop: 14, width: '100%' },
  ignore:    { flex: 1, paddingVertical: 13, borderRadius: 13, alignItems: 'center', backgroundColor: '#141424', borderWidth: 1, borderColor: '#222240' },
  ignoreTxt: { fontSize: 14, fontWeight: '700', color: '#444' },
  accept:    { flex: 1, borderRadius: 13, overflow: 'hidden' },
  acceptGrad:{ paddingVertical: 13, alignItems: 'center' },
  acceptTxt: { fontSize: 14, fontWeight: '700', color: '#fff' },
});

// ─── BubbleAvatar ─────────────────────────────────────────────────────────────
const BubbleAvatar: React.FC<{ name: string; senderId: string }> = ({ name, senderId }) => (
  <LinearGradient colors={pal(senderId)} style={ba.wrap}>
    <Text style={ba.txt}>{(name || '?')[0].toUpperCase()}</Text>
  </LinearGradient>
);
const ba = StyleSheet.create({
  wrap: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  txt:  { fontSize: 10, fontWeight: '800', color: '#fff' },
});

// ─── SwipeableRow ─────────────────────────────────────────────────────────────
const SwipeableRow: React.FC<{ children: React.ReactNode; onSwipe: () => void }> = ({ children, onSwipe }) => {
  const translateX = useRef(new Animated.Value(0)).current;
  const swiped     = useRef(false);

  const panResponder = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dy) < 20,
    onPanResponderMove: (_, g) => {
      if (g.dx < 0) {
        translateX.setValue(Math.max(g.dx, -70));
        if (g.dx < -45 && !swiped.current) {
          swiped.current = true;
          Vibration.vibrate(14);
        }
      }
    },
    onPanResponderRelease: () => {
      if (swiped.current) {
        swiped.current = false;
        onSwipe();
      }
      Animated.spring(translateX, { toValue: 0, friction: 8, tension: 200, useNativeDriver: true }).start();
    },
  })).current;

  return (
    <View style={{ position: 'relative' }}>
      <View style={sr.replyHint}>
        <Ionicons name="return-down-back" size={18} color="rgba(167,139,250,0.7)" />
      </View>
      <Animated.View style={{ transform: [{ translateX }] }} {...panResponder.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
};
const sr = StyleSheet.create({
  replyHint: { position: 'absolute', right: 8, top: '50%', marginTop: -12, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(124,58,237,0.12)', alignItems: 'center', justifyContent: 'center' },
});

// ─── TypingIndicator ──────────────────────────────────────────────────────────
const TypingIndicator: React.FC<{ users: TypingState[]; isGroup: boolean }> = ({ users, isGroup }) => {
  const dots = [useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current, useRef(new Animated.Value(0)).current];
  useEffect(() => {
    const anims = dots.map((d, i) =>
      Animated.loop(Animated.sequence([
        Animated.delay(i * 150),
        Animated.timing(d, { toValue: 1, duration: 300, useNativeDriver: true }),
        Animated.timing(d, { toValue: 0, duration: 300, useNativeDriver: true }),
        Animated.delay(600),
      ]))
    );
    Animated.parallel(anims).start();
    return () => anims.forEach(a => a.stop());
  }, []);
  const label = isGroup && users.length > 0
    ? (users.length === 1 ? `${users[0].userName} sta scrivendo…` : `${users.length} stanno scrivendo…`)
    : 'sta scrivendo…';
  return (
    <View style={ti.wrap}>
      {dots.map((d, i) => (
        <Animated.View key={i} style={[ti.dot, {
          transform: [{ translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
          opacity: d.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
        }]} />
      ))}
      <Text style={ti.label}>{label}</Text>
    </View>
  );
};
const ti = StyleSheet.create({
  wrap:  { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#13131F', borderRadius: 18, borderTopLeftRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: '#1E1E38', alignSelf: 'flex-start', marginLeft: 16, marginBottom: 6 },
  dot:   { width: 6, height: 6, borderRadius: 3, backgroundColor: '#5E5E8A' },
  label: { fontSize: 12, color: '#5E5E8A', marginLeft: 2 },
});

// ─── ActionModal — estratto fuori dal componente principale ───────────────────
// FIX: era definito DENTRO ChatDetailScreen → si ricreava ad ogni render causando
// re-mount del Modal e perdita di stato
const ActionModal: React.FC<{
  selectedMsg: string | null;
  msgMap: Map<string, ChatMessage>;
  myId: string;
  chatId: string;
  onClose: () => void;
  onReply: (id: string) => void;
}> = ({ selectedMsg, msgMap, myId, chatId, onClose, onReply }) => {
  if (!selectedMsg) return null;
  const msg = msgMap.get(selectedMsg);
  if (!msg) return null;
  const isMine = msg.senderId === myId;
  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={act.backdrop} onPress={onClose}>
        <Pressable style={act.panel} onPress={e => e.stopPropagation()}>
          <View style={act.handle} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={act.emojiRow}>
            {['❤️','😂','😮','😢','🙏','👍','🔥','💯','😍','🎉','👏','😭','🤣','😱','🥰','✅','💪','🫂'].map(e => (
              <TouchableOpacity key={e} style={act.emojiBtn}
                onPress={() => { toggleReaction(chatId, selectedMsg, myId, e).catch(() => {}); onClose(); }}>
                <Text style={{ fontSize: 26 }}>{e}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          <View style={act.divider} />
          {[
            { icon: 'return-down-back-outline', label: 'Rispondi', color: '#A78BFA', action: () => { onReply(selectedMsg); onClose(); } },
            msg.type === 'text' ? { icon: 'copy-outline', label: 'Copia', color: '#A78BFA', action: () => {
              Clipboard.setString(msg.content);
              onClose();
            }} : null,
            { icon: 'trash-outline', label: 'Elimina per me', color: '#F87171', action: async () => { onClose(); await deleteMessageForMe(chatId, selectedMsg, myId).catch(e => Alert.alert('Errore', e.message)); } },
            isMine ? { icon: 'trash', label: 'Elimina per tutti', color: '#F87171', action: async () => { onClose(); await deleteMessageForAll(chatId, msg.id, myId, msg.createdAt).catch(e => Alert.alert('Non puoi', e.message)); } } : null,
          ].filter(Boolean).map((item: any, i) => (
            <TouchableOpacity key={i} style={act.row} onPress={item.action}>
              <View style={[act.rowIcon, { backgroundColor: item.color + '14' }]}>
                <Ionicons name={item.icon} size={18} color={item.color} />
              </View>
              <Text style={[act.rowTxt, { color: item.color === '#F87171' ? '#F87171' : '#CCC' }]}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

// ─── MessageSkeleton — mostrato mentre i messaggi si caricano ─────────────────
const MessageSkeleton: React.FC = () => {
  const anim = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 0.4, duration: 700, useNativeDriver: true }),
      ])
    ).start();
    return () => anim.stopAnimation();
  }, []);

  const rows = [
    { mine: false, w: '55%' }, { mine: true,  w: '45%' },
    { mine: false, w: '70%' }, { mine: false, w: '40%' },
    { mine: true,  w: '60%' }, { mine: false, w: '50%' },
    { mine: true,  w: '35%' }, { mine: true,  w: '65%' },
  ];
  return (
    <View style={sk.wrap}>
      {rows.map((r, i) => (
        <Animated.View
          key={i}
          style={[
            sk.bubble,
            r.mine ? sk.bubbleR : sk.bubbleL,
            { width: r.w as any, opacity: anim },
            i % 3 === 0 && { height: 48 },
          ]}
        />
      ))}
    </View>
  );
};
const sk = StyleSheet.create({
  wrap:    { flex: 1, paddingHorizontal: 14, paddingTop: 20, gap: 10 },
  bubble:  { height: 38, borderRadius: 18 },
  bubbleL: { backgroundColor: '#17172A', alignSelf: 'flex-start' },
  bubbleR: { backgroundColor: '#2D1260', alignSelf: 'flex-end' },
});
// Risolve content:// → file:// su Android (copyAsync in cache, poi fetch normale)
const resolveUri = async (uri: string, ext: string): Promise<string> => {
  if (Platform.OS !== 'android') return uri;
  if (uri.startsWith('file://')) return uri;
  const dest = FileSystem.cacheDirectory + `upload_${Date.now()}.${ext}`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return dest;
};

const uploadMedia = async (
  uri: string,
  chatId: string,
  type: 'image' | 'video',
  onProgress?: (pct: number) => void,
): Promise<string> => {
  const ext  = type === 'image' ? 'jpg' : 'mp4';
  const mime = type === 'image' ? 'image/jpeg' : 'video/mp4';
  const sRef = storageRef(storage, `chats/${chatId}/${Date.now()}.${ext}`);
  const resolvedUri = await resolveUri(uri, ext);
  const blob = await fetch(resolvedUri).then(r => r.blob());
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(sRef, blob, { contentType: mime });
    task.on('state_changed',
      snap => { if (onProgress && snap.totalBytes > 0) onProgress(Math.round(snap.bytesTransferred / snap.totalBytes * 100)); },
      err => reject(err),
      async () => resolve(await getDownloadURL(task.snapshot.ref)),
    );
  });
};

// ─── Main ─────────────────────────────────────────────────────────────────────
export const ChatDetailScreen: React.FC<Props> = ({ navigation, route }) => {
  const { chatId, chatName, isGroup = false, otherUserId, otherUserAvatar, isFriend = true } = route.params;
  const { user } = useAuthStore();
  const { setActiveChat } = useChatStore();
  const myId   = user?.id ?? 'me';
  const insets = useSafeAreaInsets();

  // Safe goBack — evita crash se lo stack è vuoto (es. deep link diretto)
  const safeGoBack = useCallback(() => {
    // Pulisce typing prima di uscire
    setTyping(chatId, myId, user?.displayName ?? 'Utente', false).catch(() => {});
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('ChatList');
    }
  }, [navigation, chatId, myId, user]);

  // BackHandler Android — previene crash sul tasto hardware back
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      safeGoBack();
      return true; // Intercetta l'evento
    });
    return () => sub.remove();
  }, [safeGoBack]);

  // Audio recording
  const [messages, setMessages]             = useState<ChatMessage[]>([]);
  const [isFirstLoad, setIsFirstLoad]       = useState(true);
  const [room, setRoom]                     = useState<ChatRoom | null>(null);
  const [inputText, setInputText]           = useState('');
  const [replyingTo, setReplyingTo]         = useState<string | null>(null);
  const [selectedMsg, setSelectedMsg]       = useState<string | null>(null);
  const [showAttach, setShowAttach]         = useState(false);
  const [showQuickEmoji, setShowQuickEmoji] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [sending, setSending]               = useState(false);
  const [uploading, setUploading]           = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string>('');
  const [uploadPct, setUploadPct]           = useState(0);
  const [loadingReq, setLoadingReq]         = useState(false);
  const [error, setError]                   = useState<string | null>(null);
  const [otherUser, setOtherUser]           = useState<User | null>(null);
  const [imgErr, setImgErr]                 = useState(false);
  const [presence, setPresence]             = useState<PresenceData>({ online: false, lastSeen: null });
  const [typingUsers, setTypingUsers]       = useState<TypingState[]>([]);
  const [searchActive, setSearchActive]     = useState(false);
  const [searchQuery, setSearchQuery]       = useState('');
  const [searchResults, setSearchResults]   = useState<string[]>([]);
  const [searchIndex, setSearchIndex]       = useState(0);

  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const appStateRef      = useRef(AppState.currentState);
  const lastMsgIdRef     = useRef<string | null>(null);

  useEffect(() => {
    setActiveChat({ id: chatId } as any);
    return () => {
      setActiveChat(null);
      // Cleanup typing quando il componente si smonta
      setTyping(chatId, myId, user?.displayName ?? 'Utente', false).catch(() => {});
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [chatId]);

  // Audio recording
  const [recording, setRecording]   = useState(false);
  const [recDuration, setRecDuration] = useState(0);
  const recordingRef  = useRef<Audio.Recording | null>(null);
  const recTimerRef   = useRef<ReturnType<typeof setInterval> | null>(null);
  const recAnim       = useRef(new Animated.Value(1)).current;

  const listRef    = useRef<FlatList>(null);
  const inputRef   = useRef<TextInput>(null);
  const attachAnim = useRef(new Animated.Value(0)).current;

  const messagesRef = useRef<ChatMessage[]>([]);
  useEffect(() => { messagesRef.current = messages; }, [messages]);

  // ── Lookup map O(1) per ReplyPreview ──────────────────────────────────────
  const msgMap = useMemo(() => {
    const m = new Map<string, ChatMessage>();
    messages.forEach(msg => m.set(msg.id, msg));
    return m;
  }, [messages]);

  const myStatus    = room?.requestStatus?.[myId];
  const needsAccept = myStatus === 'pending';
  const theirStatus = otherUserId ? room?.requestStatus?.[otherUserId] : undefined;
  const waitingThem = !isGroup && theirStatus === 'pending';
  // Fallback al param isFriend quando room non è ancora caricata (evita race condition notifiche)
  const isFriendLive = isGroup || (myStatus === 'accepted' && theirStatus === 'accepted') || (room == null && isFriend);
  const displayName  = !isGroup && otherUser?.displayName ? otherUser.displayName : chatName;
  const displayPhoto = !isGroup && (otherUser?.avatarUrl || otherUserAvatar) && !imgErr
    ? (otherUser?.avatarUrl ?? otherUserAvatar) : null;

  const markReadDebounceRef = useRef<ReturnType<typeof setTimeout>>();
  const markReadDebounced = useCallback(() => {
    if (markReadDebounceRef.current) clearTimeout(markReadDebounceRef.current);
    markReadDebounceRef.current = setTimeout(() => {
      markChatAsRead(chatId, myId).catch(() => {});
    }, 300);
  }, [chatId, myId]);

  useEffect(() => {
    const handleRemoved = (msg: string) => {
      Alert.alert(
        isGroup ? 'Gruppo eliminato' : 'Chat non disponibile',
        msg,
        [{ text: 'OK', onPress: () => {
          if (navigation.canGoBack()) navigation.goBack();
          else navigation.navigate('ChatList');
        }}],
      );
    };

    const u1 = subscribeToChatRoom(
      chatId,
      r => {
        setRoom(r);
        // Rimozione dal gruppo: l'utente non è più nei participants
        if (isGroup && myId && r.participants && !r.participants.includes(myId)) {
          u1();
          handleRemoved('Sei stato rimosso da questo gruppo.');
        }
      },
      e => {
        if (e.message === 'CHAT_DELETED') handleRemoved(isGroup ? 'Questo gruppo è stato eliminato.' : 'Questa chat non è più disponibile.');
        else setError(e.message);
      },
      () => handleRemoved(isGroup ? 'Questo gruppo è stato eliminato.' : 'Questa chat non è più disponibile.'),
    );
    const u2 = subscribeToMessages(chatId, myId, m => {
      setMessages(m);
      setIsFirstLoad(false);
    }, e => { setError(e.message); setIsFirstLoad(false); });
    markReadDebounced();
    return () => { u1(); u2(); if (markReadDebounceRef.current) clearTimeout(markReadDebounceRef.current); };
  }, [chatId, myId, isGroup]);

  useEffect(() => {
    if (isGroup || !otherUserId) return;
    const unsub = subscribeToPresence(otherUserId, setPresence);
    markMessagesDelivered(chatId, myId).catch(() => {});
    return unsub;
  }, [otherUserId, isGroup, chatId, myId]);

  useEffect(() => {
    const unsub = subscribeToTyping(chatId, myId, setTypingUsers);
    return unsub;
  }, [chatId, myId]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      if (appStateRef.current !== 'active' && nextState === 'active') {
        markReadDebounced();
      }
      appStateRef.current = nextState;
    });
    return () => sub.remove();
  }, [markReadDebounced]);

  useEffect(() => {
    if (!otherUserId) return;
    ProfileService.getUserProfile(otherUserId).then(p => { if (p) setOtherUser(p); }).catch(() => {});
  }, [otherUserId]);

  useEffect(() => {
    Animated.timing(attachAnim, { toValue: showAttach ? 1 : 0, duration: 180, useNativeDriver: false }).start();
  }, [showAttach]);

  useEffect(() => {
    if (recording) {
      Animated.loop(Animated.sequence([
        Animated.timing(recAnim, { toValue: 1.2, duration: 500, useNativeDriver: true }),
        Animated.timing(recAnim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])).start();
    } else {
      recAnim.stopAnimation();
      recAnim.setValue(1);
    }
  }, [recording]);

  // FIX #4: scroll solo quando arriva un NUOVO messaggio (ID diverso dall'ultimo)
  // Usa scrollToEnd diretto — con getItemLayout è istantaneo
  const isNearBottomRef = useRef(true);

  useEffect(() => {
    if (messages.length === 0) return;
    const lastId = messages[messages.length - 1].id;
    if (lastId !== lastMsgIdRef.current) {
      lastMsgIdRef.current = lastId;
      if (isNearBottomRef.current) {
        // Con getItemLayout non serve requestAnimationFrame — layout già noto
        listRef.current?.scrollToEnd({ animated: !!lastMsgIdRef.current });
      }
    }
  }, [messages]);

  // ── Typing con debounce — evita flood Firebase ─────────────────────────────
  const sendTyping = useCallback((isTyping: boolean) => {
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (isTyping) {
      // Invia subito "sta scrivendo" ma poi smette automaticamente dopo 5s
      setTyping(chatId, myId, user?.displayName ?? 'Utente', true).catch(() => {});
      typingTimeoutRef.current = setTimeout(() => {
        setTyping(chatId, myId, user?.displayName ?? 'Utente', false).catch(() => {});
      }, 5000);
    } else {
      setTyping(chatId, myId, user?.displayName ?? 'Utente', false).catch(() => {});
    }
  }, [chatId, myId, user]);

  // ── Audio recording — expo-av ──────────────────────────────────────────────
  const startRecording = async () => {
    try {
      // Step 1: richiedi permesso
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        Alert.alert(
          'Microfono non autorizzato',
          'Per inviare messaggi vocali devi autorizzare il microfono.',
          [
            { text: 'Annulla', style: 'cancel' },
            { text: 'Apri Impostazioni', onPress: () => {
              const { Linking } = require('react-native');
              Platform.OS === 'ios' ? Linking.openURL('app-settings:') : Linking.openSettings();
            }},
          ]
        );
        return;
      }

      // Step 2: configura sessione audio
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });

      // Step 3: crea e avvia la registrazione
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setRecording(true);
      setRecDuration(0);
      recTimerRef.current = setInterval(() => setRecDuration(d => d + 1), 1000);
      Vibration.vibrate(25);
    } catch (e: any) {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => {});
      const msg = e?.message ?? '';
      Alert.alert('Errore microfono',
        msg.includes('interrupted') || msg.includes('session')
          ? 'La sessione audio è stata interrotta. Riprova.'
          : msg.includes('permission') || msg.includes('denied')
          ? 'Permesso microfono negato. Abilitalo nelle Impostazioni.'
          : 'Impossibile avviare la registrazione.'
      );
    }
  };

  const stopRecording = async () => {
    clearInterval(recTimerRef.current!);
    const dur = recDuration;
    try {
      const rec = recordingRef.current;
      if (!rec) return;
      await rec.stopAndUnloadAsync();
      const uri = rec.getURI();
      recordingRef.current = null;
      setRecording(false);
      setRecDuration(0);

      // Ripristina sessione playback
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => {});

      if (!uri || dur < 1) return;
      setUploading(true);
      setUploadProgress('Caricamento audio…');
      try {
        const blob = await (await fetch(uri)).blob();
        const sRef = storageRef(storage, `chats/${chatId}/audio_${Date.now()}.m4a`);
        await uploadBytes(sRef, blob, { contentType: 'audio/mp4' });
        const url = await getDownloadURL(sRef);
        await sendMessage(chatId, myId, user?.displayName ?? 'Utente', 'audio', url, { duration: dur });
        if (myId) {
          MissionTracker.voiceMessageSent(myId).catch(() => {});
          MissionTracker.messageSent(myId).catch(() => {});
          if (isGroup) MissionTracker.groupMessageSent(myId).catch(() => {});
        }
        if (!isGroup && otherUserId) {
          NotificationFactoryExtended.newMessage(otherUserId, myId, user?.displayName ?? 'Utente', 'audio', '🎤 Vocale', chatId, user?.avatarUrl).catch(() => {});
        }
      } finally { setUploading(false); setUploadProgress(''); }
    } catch { setError('Errore durante la registrazione.'); setRecording(false); }
  };

  const cancelRecording = async () => {
    clearInterval(recTimerRef.current!);
    try {
      await recordingRef.current?.stopAndUnloadAsync();
    } catch {}
    recordingRef.current = null;
    setRecording(false);
    setRecDuration(0);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => {});
  };

  // ── Media picker ──────────────────────────────────────────────────────────
  const pickFromLibrary = async (mediaType: 'Images' | 'Videos' | 'All') => {
    setShowAttach(false);
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Galleria', "Autorizza l'accesso alla galleria nelle impostazioni del dispositivo.");
        return;
      }
      const types: ImagePicker.MediaType[] =
        mediaType === 'Images' ? ['images'] :
        mediaType === 'Videos' ? ['videos'] : ['images', 'videos'];
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: types,
        allowsEditing: false,
        allowsMultipleSelection: false,
        quality: 0.85,
        videoMaxDuration: 120,
        videoQuality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;
      await uploadAndSend(result.assets[0]);
    } catch (e: any) { setError(e.message ?? 'Errore galleria.'); }
  };

  const takePhotoWithCamera = async () => {
    setShowAttach(false);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Fotocamera', "Autorizza l'accesso alla fotocamera."); return; }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 0.85,
        videoMaxDuration: 120,
        videoQuality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;
      await uploadAndSend(result.assets[0]);
    } catch (e: any) { setError(e.message ?? 'Errore fotocamera.'); }
  };

  const recordVideoWithCamera = async () => {
    setShowAttach(false);
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Fotocamera', "Autorizza l'accesso alla fotocamera."); return; }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['videos'],
        allowsEditing: false,
        videoMaxDuration: 120,
        videoQuality: 1,
      });
      if (result.canceled || !result.assets?.[0]) return;
      await uploadAndSend(result.assets[0]);
    } catch (e: any) { setError(e.message ?? 'Errore registrazione video.'); }
  };

  const uploadAndSend = async (asset: ImagePicker.ImagePickerAsset) => {
    const isVideo = asset.type === 'video';
    setUploading(true);
    setUploadProgress(isVideo ? 'Caricamento video…' : 'Caricamento foto…');

    // ── Messaggio ottimistico ──────────────────────────────────────────────────
    // Mostra subito la foto/video dall'URI locale PRIMA che l'upload finisca.
    // Questo previene anche il bug di decifratura: il messaggio locale usa l'URL
    // in chiaro, quindi non passa mai per decryptMessage e non viene corrotto.
    const optimisticId = 'optimistic_' + Date.now();
    const optimisticMsg: import('@services/firebase/chatService').ChatMessage = {
      id: optimisticId,
      chatId,
      senderId: myId,
      senderName: user?.displayName ?? 'Utente',
      type: isVideo ? 'video' : 'image',
      content: asset.uri,           // URI locale — visibile subito
      status: 'sending' as any,
      readBy: [myId],
      deliveredTo: [myId],
      reactions: {},
      deletedFor: [],
      deletedForAll: false,
      createdAt: new Date(),
    };
    setMessages(prev => [...prev, optimisticMsg]);

    try {
      const url = await uploadMedia(
        asset.uri, chatId, isVideo ? 'video' : 'image',
        pct => { setUploadPct(pct); setUploadProgress(isVideo ? `Video ${pct}%` : `Foto ${pct}%`); },
      );
      // Rimuovi il messaggio ottimistico — Firebase subscription aggiungerà quello reale
      setMessages(prev => prev.filter(m => m.id !== optimisticId));
      await sendMessage(chatId, myId, user?.displayName ?? 'Utente', isVideo ? 'video' : 'image', url);
      // Missioni: media inviato
      if (myId) {
        if (isVideo) MissionTracker.videoSent(myId).catch(() => {});
        else         MissionTracker.photoSent(myId).catch(() => {});
        MissionTracker.messageSent(myId).catch(() => {});
        if (isGroup) MissionTracker.groupMessageSent(myId).catch(() => {});
      }
      if (!isGroup && otherUserId) {
        NotificationFactoryExtended.newMessage(
          otherUserId, myId, user?.displayName ?? 'Utente',
          isVideo ? 'video' : 'image',
          isVideo ? '📹 Video' : '📷 Foto',
          chatId, user?.avatarUrl
        ).catch(() => {});
      }
    } catch (e: any) {
      setMessages(prev => prev.filter(m => m.id !== optimisticId));
      setError(e.message ?? 'Errore upload.');
    }
    finally { setUploading(false); setUploadProgress(''); setUploadPct(0); }
  };

  // ── Send text ──────────────────────────────────────────────────────────────
  const handleSend = useCallback(async () => {
    const text = inputText.trim();
    if (!text || sending) return;
    setSending(true);
    setInputText('');
    const reply = replyingTo;
    setReplyingTo(null);
    sendTyping(false); // FIX: usa sendTyping invece di chiamata diretta
    try {
      await sendMessage(chatId, myId, user?.displayName ?? 'Utente', 'text', text, { replyToId: reply ?? undefined });

      // Traccia il messaggio inviato
      if (myId) {
        MissionTracker.messageSent(myId).catch(() => {});
        if (isGroup) MissionTracker.groupMessageSent(myId).catch(() => {});
      }

      if (!isGroup && otherUserId) {
        const fn = isFriendLive ? NotificationFactoryExtended.newMessage : NotificationFactoryExtended.messageRequest;
        fn(otherUserId, myId, user?.displayName ?? 'Utente', 'text', text.substring(0, 80), chatId, user?.avatarUrl).catch(() => {});
      }
    } catch (e: any) { setError(e.message ?? 'Errore invio'); setInputText(text); }
    finally { setSending(false); }
  }, [inputText, sending, replyingTo, chatId, myId, user, isGroup, otherUserId, isFriendLive, sendTyping]);

  // ── Ricerca messaggi ──────────────────────────────────────────────────────
  const scrollToSearchResult = useCallback((msgId: string) => {
    const idx = messages.findIndex(m => m.id === msgId);
    if (idx < 0 || idx >= messages.length) return;
    setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
      } catch (_) {}
    }, 50);
  }, [messages]);

  const handleSearch = useCallback((q: string) => {
    setSearchQuery(q);
    if (!q.trim()) { setSearchResults([]); setSearchIndex(0); return; }
    const lower = q.toLowerCase();
    const found = messages
      .filter(m => !m.deletedForAll && m.type === 'text' && m.content.toLowerCase().includes(lower))
      .map(m => m.id);
    setSearchResults(found);
    setSearchIndex(0);
    if (found.length > 0) scrollToSearchResult(found[0]);
  }, [messages, scrollToSearchResult]);

  const navigateSearch = useCallback((dir: 1 | -1) => {
    if (searchResults.length === 0) return;
    const nextIdx = (searchIndex + dir + searchResults.length) % searchResults.length;
    setSearchIndex(nextIdx);
    scrollToSearchResult(searchResults[nextIdx]);
  }, [searchIndex, searchResults, scrollToSearchResult]);

  // ── Accept/Reject ──────────────────────────────────────────────────────────
  const handleAccept = async () => {
    setLoadingReq(true);
    try {
      await acceptChatRequest(chatId, myId);
      if (otherUserId) await NotificationFactoryExtended.chatRequestAccepted(otherUserId, myId, user?.displayName ?? 'Utente', chatId, user?.avatarUrl);
    } catch (e: any) { setError(e.message); }
    finally { setLoadingReq(false); }
  };

  const handleReject = () => Alert.alert('Ignora', 'Ignorare questa richiesta?', [
    { text: 'Annulla', style: 'cancel' },
    { text: 'Ignora', style: 'destructive', onPress: async () => {
      setLoadingReq(true);
      try { await rejectChatRequest(chatId, myId); safeGoBack(); }
      catch (e: any) { setError(e.message); setLoadingReq(false); }
    }},
  ]);

  // ── Render bubble ──────────────────────────────────────────────────────────
  // FIX: aggiunto searchActive/searchQuery/searchResults/searchIndex alle dipendenze
  const renderItem = useCallback(({ item: msg, index }: { item: ChatMessage; index: number }) => {
    const msgs  = messagesRef.current;
    const isMine  = msg.senderId === myId;
    const prev    = msgs[index - 1];
    const next    = msgs[index + 1];
    const sep     = showDateSep(msg, prev);
    const isLast  = !next || next.senderId !== msg.senderId;
    const isFirst = !prev || prev.senderId !== msg.senderId;
    const isMedia = msg.type === 'image' || msg.type === 'video';

    if (msg.deletedForAll || msg.deletedFor?.includes(myId)) {
      return (
        <View>
          {sep && <DateSep date={msg.createdAt} />}
          <View style={[bub.row, isMine ? bub.rowR : bub.rowL]}>
            <View style={bub.deleted}>
              <Ionicons name="ban-outline" size={11} color="#2A2A40" />
              <Text style={bub.deletedTxt}>{msg.deletedForAll ? 'Messaggio eliminato' : 'Eliminato per te'}</Text>
            </View>
          </View>
        </View>
      );
    }

    if (msg.type === 'system') {
      return (
        <View>
          {sep && <DateSep date={msg.createdAt} />}
          <View style={bub.sysWrap}><Text style={bub.sysTxt}>{msg.content}</Text></View>
        </View>
      );
    }

    const br = 20;
    const tl = isMine ? br : (isFirst ? br : 5);
    const tr = isMine ? (isFirst ? br : 5) : br;
    const bl = isMine ? br : (isLast ? br : 5);
    const brt = isMine ? (isLast ? br : 5) : br;

    return (
      <SwipeableRow onSwipe={() => setReplyingTo(msg.id)}>
        <Pressable
          onLongPress={() => { Vibration.vibrate(18); setSelectedMsg(msg.id); }}
          onPress={() => selectedMsg && setSelectedMsg(null)}
        >
          {sep && <DateSep date={msg.createdAt} />}
          <View style={[bub.row, isMine ? bub.rowR : bub.rowL, selectedMsg === msg.id && bub.rowSel, isFirst && !sep && { marginTop: 10 }]}>
            {!isMine && isGroup && (isLast ? <BubbleAvatar name={msg.senderName ?? '?'} senderId={msg.senderId} /> : <View style={{ width: 26 }} />)}

            <View style={{ maxWidth: '92%' }}>
              {!isMine && isGroup && isFirst && (
                <Text style={[bub.senderName, { color: pal(msg.senderId)[1] }]}>{msg.senderName ?? 'Utente'}</Text>
              )}
              {msg.replyToId && (
                <ReplyPreview msgId={msg.replyToId} msgMap={msgMap} myId={myId} isMine={isMine} />
              )}

              {isMedia ? (
                // FIX #2: nessuno sfondo colorato fuori dall'immagine
                // ora+tick sovrapposti sull'immagine, non sotto
                <View style={[
                  bub.mediaBubble,
                  { borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomLeftRadius: bl, borderBottomRightRadius: brt },
                ]}>
                  {msg.type === 'image' && <ImageBubble uri={msg.content} isMine={isMine} />}
                  {msg.type === 'video' && <VideoBubble uri={msg.content} isMine={isMine} />}
                  {/* ora+tick in overlay sull'immagine, sfondo scuro semi-trasparente */}
                  <View style={bub.mediaTimeOverlay}>
                    <Text style={bub.mediaTimeOverlayTxt}>{fmt(msg.createdAt)}</Text>
                    {isMine && <Tick status={msg.status} readBy={msg.readBy} myId={myId} />}
                  </View>
                </View>
              ) : msg.type === 'audio' ? (
                // ── Bolla audio dedicata: niente paddingHorizontal, niente footer duplicato ──
                <View style={[
                  bub.audioBubble,
                  isMine ? bub.bubbleMine : bub.bubbleOther,
                  { borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomLeftRadius: bl, borderBottomRightRadius: brt },
                ]}>
                  <AudioBubble uri={msg.content} duration={msg.duration ?? 5} isMine={isMine} />
                  {/* Footer solo con ora e tick — la speed+durata è già dentro AudioBubble */}
                  <View style={[bub.audioFooter, isMine ? bub.audioFooterR : bub.audioFooterL]}>
                    <Text style={[bub.time, isMine && bub.timeMine]}>{fmt(msg.createdAt)}</Text>
                    {isMine && <Tick status={msg.status} readBy={msg.readBy} myId={myId} />}
                  </View>
                </View>
              ) : (
                <View style={[
                  bub.bubble,
                  isMine ? bub.bubbleMine : bub.bubbleOther,
                  { borderTopLeftRadius: tl, borderTopRightRadius: tr, borderBottomLeftRadius: bl, borderBottomRightRadius: brt },
                ]}>
                  {msg.type === 'text' && (() => {
                    const isHighlighted = searchActive && searchQuery &&
                      msg.content.toLowerCase().includes(searchQuery.toLowerCase()) &&
                      searchResults.includes(msg.id);
                    const isCurrentResult = searchResults[searchIndex] === msg.id;
                    if (!isHighlighted) {
                      return <Text style={[bub.text, isMine && bub.textMine]}>{msg.content}</Text>;
                    }
                    const lower = msg.content.toLowerCase();
                    const qi = lower.indexOf(searchQuery.toLowerCase());
                    const before = msg.content.slice(0, qi);
                    const match  = msg.content.slice(qi, qi + searchQuery.length);
                    const after  = msg.content.slice(qi + searchQuery.length);
                    return (
                      <Text style={[bub.text, isMine && bub.textMine]}>
                        {before}
                        <Text style={[bub.searchHL, isCurrentResult && bub.searchHLCurrent]}>{match}</Text>
                        {after}
                      </Text>
                    );
                  })()}
                  {msg.type === 'location' && (
                    <View style={bub.locRow}>
                      <View style={bub.locIcon}><Ionicons name="location" size={16} color="#fff" /></View>
                      <Text style={[bub.locTxt, isMine && bub.locTxtMine]}>Posizione condivisa</Text>
                    </View>
                  )}
                  <View style={[bub.footer, !isMine && bub.footerL]}>
                    <Text style={[bub.time, isMine && bub.timeMine]}>{fmt(msg.createdAt)}</Text>
                    {isMine && <Tick status={msg.status} readBy={msg.readBy} myId={myId} />}
                  </View>
                </View>
              )}

              {msg.reactions && Object.keys(msg.reactions).length > 0 && (
                <View style={[bub.reactions, isMine && bub.reactionsR]}>
                  {Object.entries(msg.reactions).map(([emoji, users]) => (
                    <TouchableOpacity key={emoji} style={bub.reactPill}
                      onPress={() => toggleReaction(chatId, msg.id, myId, emoji).catch(() => {})}>
                      <Text style={{ fontSize: 13 }}>{emoji}</Text>
                      {(users as string[]).length > 1 && <Text style={bub.reactCount}>{(users as string[]).length}</Text>}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          </View>
        </Pressable>
      </SwipeableRow>
    );
  }, [myId, selectedMsg, chatId, msgMap, searchActive, searchQuery, searchResults, searchIndex]);

  // ── Attach panel ───────────────────────────────────────────────────────────
  const ATTACH = useMemo(() => [
    { icon: 'image-outline',    color: '#A78BFA', bg: '#1E1040', label: 'Foto',       action: () => pickFromLibrary('Images') },
    { icon: 'videocam-outline', color: '#60A5FA', bg: '#0E2040', label: 'Video',      action: () => pickFromLibrary('Videos') },
    { icon: 'camera-outline',   color: '#34D399', bg: '#06301E', label: 'Fotocamera', action: takePhotoWithCamera },
    { icon: 'film-outline',     color: '#F97316', bg: '#2C1000', label: 'Registra',   action: recordVideoWithCamera },
  ], []);

  const attachH = attachAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 96] });

  return (
    <View style={[s.safe, { paddingTop: insets.top }]}>
      <StatusBar barStyle="light-content" backgroundColor="#070710" />

      {/* HEADER */}
      <View style={s.header}>
        <TouchableOpacity style={s.backBtn} onPress={() => safeGoBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="chevron-back" size={24} color="#A78BFA" />
        </TouchableOpacity>

        <TouchableOpacity
          style={s.headerCenter}
          activeOpacity={0.75}
          onPress={() => !isGroup && otherUserId && navigation.navigate('UserProfile', { userId: otherUserId })}
        >
          <View style={s.avatarWrap}>
            {displayPhoto
              ? <Image source={{ uri: displayPhoto }} style={s.avatarImg} onError={() => setImgErr(true)} />
              : <LinearGradient colors={isGroup ? ['#1A3A6B','#2563EB'] : pal(otherUserId ?? chatName)} style={s.avatarGrad}>
                  {isGroup
                    ? <Ionicons name="people" size={16} color="rgba(255,255,255,0.9)" />
                    : <Text style={s.avatarInitial}>{displayName[0]?.toUpperCase()}</Text>}
                </LinearGradient>
            }
            {!isGroup && presence.online && <View style={s.onlineDot} />}
          </View>
          <View style={s.headerInfo}>
            <Text style={s.headerName} numberOfLines={1}>{displayName}</Text>
            <Text style={[s.headerSub, presence.online && !isGroup && s.subOnline, typingUsers.length > 0 && !isGroup && s.subTyping]} numberOfLines={1}>
              {isGroup
                ? `${room?.participants?.length ?? 0} partecipanti`
                : typingUsers.length > 0
                  ? 'sta scrivendo…'
                  : presence.online
                    ? 'online'
                    : presence.lastSeen
                      ? formatLastSeen(presence.lastSeen)
                      : 'offline'}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={s.headerRight}>
          <TouchableOpacity
            style={[s.hBtn, searchActive && s.hBtnActive]}
            onPress={() => { setSearchActive(v => !v); if (searchActive) { setSearchQuery(''); setSearchResults([]); } }}
          >
            <Ionicons name={searchActive ? 'close' : 'search-outline'} size={19} color={searchActive ? '#F87171' : '#8878C0'} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Search bar */}
      {searchActive && (
        <View style={s.searchBar}>
          <Ionicons name="search" size={14} color="#7C3AED" />
          <TextInput
            style={s.searchInput}
            value={searchQuery}
            onChangeText={handleSearch}
            placeholder="Cerca nei messaggi…"
            placeholderTextColor="#252540"
            autoFocus
            returnKeyType="search"
          />
          {searchResults.length > 0 && (
            <>
              <Text style={s.searchCount}>{searchIndex + 1}/{searchResults.length}</Text>
              <TouchableOpacity onPress={() => navigateSearch(-1)} style={s.searchNav}>
                <Ionicons name="chevron-up" size={16} color="#A78BFA" />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => navigateSearch(1)} style={s.searchNav}>
                <Ionicons name="chevron-down" size={16} color="#A78BFA" />
              </TouchableOpacity>
            </>
          )}
          {searchQuery.length > 0 && searchResults.length === 0 && (
            <Text style={s.searchCount}>0 risultati</Text>
          )}
        </View>
      )}

      {/* Error / Upload bars */}
      {error && (
        <View style={s.errBar}>
          <Ionicons name="warning-outline" size={13} color="#F87171" />
          <Text style={s.errTxt}>{error}</Text>
          <TouchableOpacity onPress={() => setError(null)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close" size={13} color="#F87171" />
          </TouchableOpacity>
        </View>
      )}
      {uploading && (
        <View style={s.uploadBar}>
          <View style={s.uploadBarRow}>
            <ActivityIndicator size="small" color="#9D71F7" />
            <Text style={s.uploadTxt}>{uploadProgress || 'Caricamento…'}</Text>
            {uploadPct > 0 && <Text style={s.uploadPct}>{uploadPct}%</Text>}
          </View>
          {uploadPct > 0 && (
            <View style={s.uploadTrack}>
              <View style={[s.uploadFill, { width: `${uploadPct}%` as any }]} />
            </View>
          )}
        </View>
      )}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        {isFirstLoad && messages.length === 0 ? (
          <View style={{ flex: 1, backgroundColor: '#07070F' }}>
            <MessageSkeleton />
          </View>
        ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={m => m.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 16, backgroundColor: '#07070F' }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          removeClippedSubviews={Platform.OS === 'android'}
          maxToRenderPerBatch={10}
          updateCellsBatchingPeriod={30}
          windowSize={3}
          initialNumToRender={20}
          initialScrollIndex={messages.length > 20 ? messages.length - 1 : undefined}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 100 }}
          // FIX #4: getItemLayout evita misurazioni costose → scroll istantaneo all'apertura
          getItemLayout={(_data, index) => ({
            length: 72,       // altezza media stimata di una bolla
            offset: 72 * index,
            index,
          })}
          onScroll={({ nativeEvent }) => {
            const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
            const distanceFromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
            isNearBottomRef.current = distanceFromBottom < 120;
          }}
          scrollEventThrottle={100}
          onScrollToIndexFailed={info => {
            // Fallback immediato senza delay se getItemLayout ha fallito
            requestAnimationFrame(() => {
              try {
                if (info.index >= messages.length - 1) {
                  listRef.current?.scrollToEnd({ animated: false });
                } else {
                  listRef.current?.scrollToIndex({ index: info.index, animated: false });
                }
              } catch {}
            });
          }}
          ListHeaderComponent={needsAccept
            ? <RequestBanner chatName={displayName} onAccept={handleAccept} onReject={handleReject} loading={loadingReq} />
            : null}
          ListFooterComponent={
            typingUsers.length > 0 ? (
              <TypingIndicator users={typingUsers} isGroup={isGroup} />
            ) : waitingThem ? (
              <View style={s.waitBanner}><Ionicons name="time-outline" size={12} color="#2A2A45" /><Text style={s.waitTxt}>In attesa che {displayName} accetti</Text></View>
            ) : null
          }
        />
        )}

        {!needsAccept && (
          <View style={[s.inputArea, { paddingBottom: Math.max(insets.bottom - 6, 4) }]}>
            {replyingTo && (
              <View style={s.replyBar}>
                <View style={s.replyAccent} />
                <View style={{ flex: 1 }}>
                  <ReplyPreview msgId={replyingTo} msgMap={msgMap} myId={myId} onClear={() => setReplyingTo(null)} />
                </View>
              </View>
            )}

            <Animated.View style={{ height: attachH, overflow: 'hidden' }}>
              <View style={s.attachGrid}>
                {ATTACH.map(item => (
                  <TouchableOpacity key={item.icon} style={s.attachItem} onPress={item.action}>
                    <View style={[s.attachIcon, { backgroundColor: item.bg }]}>
                      <Ionicons name={item.icon as any} size={20} color={item.color} />
                    </View>
                    <Text style={s.attachLabel}>{item.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </Animated.View>

            {recording ? (
              <View style={s.recBar}>
                <TouchableOpacity style={s.recCancel} onPress={cancelRecording}>
                  <Ionicons name="trash-outline" size={19} color="#F87171" />
                </TouchableOpacity>
                <View style={s.recCenter}>
                  <Animated.View style={[s.recDot, { transform: [{ scale: recAnim }] }]} />
                  <Text style={s.recTime}>{fmtDuration(recDuration)}</Text>
                  <Text style={s.recHint}>Tocca ✓ per inviare</Text>
                </View>
                <TouchableOpacity onPress={stopRecording}>
                  <LinearGradient colors={['#7C3AED','#5B21B6']} style={s.recSendGrad}>
                    <Ionicons name="send" size={16} color="#fff" style={{ marginLeft: 2 }} />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={s.inputRow}>
                <TouchableOpacity
                  style={[s.addBtn, showAttach && s.addBtnOpen]}
                  onPress={() => { setShowAttach(v => !v); setShowQuickEmoji(false); Keyboard.dismiss(); }}
                >
                  <Ionicons name={showAttach ? 'close' : 'add'} size={20} color={showAttach ? '#F87171' : '#9D71F7'} />
                </TouchableOpacity>

                <View style={s.inputBox}>
                  {/* FIX #3: TextInput con supporto emoji nativo */}
                  {/* Su iOS il globo nella tastiera cambia a emoji, su Android stessa cosa */}
                  {/* TextInput principale */}
                  <TextInput
                    ref={inputRef}
                    style={s.input}
                    value={inputText}
                    onChangeText={text => {
                      setInputText(text);
                      sendTyping(text.length > 0);
                    }}
                    placeholder={waitingThem ? 'In attesa…' : 'Scrivi un messaggio…'}
                    placeholderTextColor="#252540"
                    multiline
                    maxLength={4000}
                    editable={!waitingThem}
                    onFocus={() => {
                      setShowAttach(false);
                      setShowEmojiPicker(false);
                    }}
                    returnKeyType="default"
                    keyboardType="default"
                  />

                  {/* Bottone emoji */}
                  <TouchableOpacity
                    style={s.emojiBtn}
                    onPress={() => {
                      setShowAttach(false);
                      if (showEmojiPicker) {
                        setShowEmojiPicker(false);
                        inputRef.current?.focus();
                      } else {
                        Keyboard.dismiss();
                        setShowEmojiPicker(true);
                      }
                    }}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  >
                    <Ionicons
                      name={showEmojiPicker ? 'keypad-outline' : 'happy-outline'}
                      size={21}
                      color={showEmojiPicker ? '#A78BFA' : '#555575'}
                    />
                  </TouchableOpacity>
                </View>

                {inputText.trim() ? (
                  <TouchableOpacity style={s.sendBtnWrap} onPress={handleSend} disabled={sending}>
                    <LinearGradient colors={['#7C3AED','#5B21B6']} style={s.sendGrad}>
                      {sending ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="send" size={17} color="#fff" style={{ marginLeft: 2 }} />}
                    </LinearGradient>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={s.sendBtnWrap} onPress={startRecording} disabled={waitingThem}>
                    <View style={s.micWrap}>
                      <Ionicons name="mic" size={19} color="#8A6BAA" />
                    </View>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {/* rn-emoji-keyboard — tastiera emoji nativa con categorie, recenti, cerca */}
      <EmojiKeyboard
        onEmojiSelected={(emoji: EmojiType) => {
          setInputText(prev => prev + emoji.emoji);
          sendTyping(true);
        }}
        open={showEmojiPicker}
        onClose={() => {
          setShowEmojiPicker(false);
          inputRef.current?.focus();
        }}
        enableSearchBar
        enableRecentlyUsed
        theme={{
          backdrop: 'rgba(0,0,0,0.6)',
          knob: '#7C3AED',
          container: '#0E0E1C',
          header: '#1A1A2E',
          skinTonesContainer: '#1A1A2E',
          category: {
            icon: '#7C3AED',
            iconActive: '#fff',
            container: '#0E0E1C',
            containerActive: '#7C3AED',
          },
          search: {
            background: '#1A1A2E',
            placeholder: '#3A3A5C',
            text: '#E0E0F0',
          },
          emoji: { selected: '#7C3AED33' },
        }}
      />

      {/* FIX: ActionModal estratto fuori → non si ricrea ad ogni render */}
      <ActionModal
        selectedMsg={selectedMsg}
        msgMap={msgMap}
        myId={myId}
        chatId={chatId}
        onClose={() => setSelectedMsg(null)}
        onReply={setReplyingTo}
      />
    </View>
  );
};

// ─── Styles ───────────────────────────────────────────────────────────────────
const s = StyleSheet.create({
  // Layout
  safe:        { flex: 1, backgroundColor: '#07070F' },

  // Header
  header:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.06)', backgroundColor: '#09090F' },
  backBtn:     { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerCenter:{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 2 },
  avatarWrap:  { position: 'relative' },
  avatarImg:   { width: 40, height: 40, borderRadius: 20 },
  avatarGrad:  { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { fontSize: 15, fontWeight: '700', color: '#fff' },
  onlineDot:   { position: 'absolute', bottom: 1, right: 1, width: 11, height: 11, borderRadius: 5.5, backgroundColor: '#22D97A', borderWidth: 2, borderColor: '#09090F' },
  headerInfo:  { flex: 1 },
  headerName:  { fontSize: 16, fontWeight: '700', color: '#EDEDFF', letterSpacing: -0.3 },
  headerSub:   { fontSize: 11.5, color: '#888', marginTop: 1 },
  subOnline:   { color: '#22D97A' },
  subTyping:   { color: '#A78BFA' },
  headerRight: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  hBtn:        { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  hBtnActive:  { backgroundColor: 'rgba(248,113,113,0.1)', borderRadius: 18 },

  // Banners
  errBar:      { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#160606', paddingHorizontal: 14, paddingVertical: 8 },
  errTxt:      { flex: 1, fontSize: 12.5, color: '#F87171' },
  uploadBar:    { backgroundColor: '#0A0A18', paddingHorizontal: 14, paddingVertical: 8, gap: 4 },
  uploadBarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  uploadTxt:    { flex: 1, fontSize: 12.5, color: '#9D5FF5' },
  uploadPct:    { fontSize: 12, fontWeight: '700', color: '#A78BFA' },
  uploadTrack:  { height: 3, backgroundColor: '#1A1A30', borderRadius: 2, overflow: 'hidden' },
  uploadFill:   { height: 3, backgroundColor: '#7C3AED', borderRadius: 2 },
  waitBanner:  { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 14 },
  waitTxt:     { fontSize: 12, color: '#252545' },

  // Search bar
  searchBar:   { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#0A0A18', paddingHorizontal: 14, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.04)' },
  searchInput: { flex: 1, fontSize: 14.5, color: '#D0D0EE', paddingVertical: 0 },
  searchCount: { fontSize: 12, color: '#40406A', minWidth: 44, textAlign: 'right' },
  searchNav:   { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },

  // Input area
  inputArea:   { backgroundColor: '#09090F', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.06)', paddingTop: 6 },
  replyBar:    { flexDirection: 'row', alignItems: 'stretch', paddingHorizontal: 12, paddingBottom: 6 },
  replyAccent: { width: 3, borderRadius: 2, backgroundColor: '#7C3AED', marginRight: 10 },

  // Attach grid
  attachGrid:  { flexDirection: 'row', paddingHorizontal: 8, paddingTop: 10, paddingBottom: 8, justifyContent: 'space-between' },
  attachItem:  { alignItems: 'center', gap: 6, flex: 1 },
  attachIcon:  { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  attachLabel: { fontSize: 10, color: '#40406A', fontWeight: '600', textAlign: 'center' },

  // Emoji panel (legacy)
  emojiPanel:    { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.07)', backgroundColor: '#0C0C18' },
  emojiPanelGrid:{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 6, paddingVertical: 8 },
  emojiItem:     { width: (SCREEN_W - 12) / 10, height: 44, alignItems: 'center', justifyContent: 'center' },
  emojiBtnActive:{ },

  // Input row
  inputRow:    { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: 8, paddingVertical: 6, gap: 8 },
  addBtn:      { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: '#101020' },
  addBtnOpen:  { backgroundColor: '#180808' },
  inputBox:    { flex: 1, flexDirection: 'row', alignItems: 'flex-end', backgroundColor: '#101020', borderRadius: 24, paddingLeft: 16, paddingRight: 6, paddingVertical: 9, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.07)', minHeight: 44 },
  input:       { flex: 1, fontSize: 15.5, color: '#E8E8F8', maxHeight: 130, lineHeight: 22 },
  emojiBtn:    { paddingLeft: 6, paddingBottom: 2, alignItems: 'center', justifyContent: 'center' },
  sendBtnWrap: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sendGrad:    { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  micWrap:     { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101020', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.07)' },

  // Recording bar
  recBar:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 6, gap: 10 },
  recCancel:   { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: '#1A0606' },
  recCenter:   { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#101020', borderRadius: 24, paddingHorizontal: 16, paddingVertical: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.07)' },
  recDot:      { width: 8, height: 8, borderRadius: 4, backgroundColor: '#EF4444' },
  recTime:     { fontSize: 15, fontWeight: '700', color: '#EF4444', minWidth: 34 },
  recHint:     { fontSize: 12, color: '#252545', flex: 1 },
  recSendGrad: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});

const bub = StyleSheet.create({
  // ── Riga messaggio ─────────────────────────────────────────────────────────
  // marginVertical alto: respiro tra messaggi diversi (come WhatsApp)
  // Se stesso mittente consecutivo → gap ridotto (gestito da isFirst/isLast nel render)
  row:              { paddingHorizontal: 14, marginVertical: 3, flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  rowR:             { justifyContent: 'flex-end' },
  rowL:             { justifyContent: 'flex-start' },
  rowSel:           { backgroundColor: 'rgba(124,58,237,0.09)' },
  senderName:       { fontSize: 12, fontWeight: '700', marginBottom: 3, marginLeft: 4, letterSpacing: 0.1 },

  // ── Bolle testo — più aria dentro ─────────────────────────────────────────
  bubble:           { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, maxWidth: '92%', minWidth: 60 },
  bubbleMine:       { backgroundColor: '#2D1260' },
  bubbleOther:      { backgroundColor: '#17172A' },

  // Bolla audio dedicata — niente paddingHorizontal per non comprimere la wave
  audioBubble:      { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, maxWidth: '85%', minWidth: 220, overflow: 'hidden' },
  audioFooter:      { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  audioFooterR:     { justifyContent: 'flex-end' },
  audioFooterL:     { justifyContent: 'flex-start' },

  // ── Bolle media ────────────────────────────────────────────────────────────
  // FIX #2: nessuno sfondo colorato → overflow hidden sul wrap, bg rimosso
  mediaBubble:      { overflow: 'hidden', position: 'relative' },
  // Overlay ora+tick sovrapposto sull'immagine in basso a destra
  mediaTimeOverlay: { position: 'absolute', bottom: 8, right: 10, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.52)', borderRadius: 8, paddingHorizontal: 7, paddingVertical: 3 },
  mediaTimeOverlayTxt: { fontSize: 11, color: 'rgba(255,255,255,0.92)', fontWeight: '500' },

  // ── Testo ──────────────────────────────────────────────────────────────────
  text:             { fontSize: 16, color: '#C8C8E8', lineHeight: 23.5 },
  textMine:         { color: '#EAE0FF' },

  // ── Footer ora + tick ──────────────────────────────────────────────────────
  footer:           { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5, alignSelf: 'flex-end' },
  footerL:          { alignSelf: 'flex-start' },
  time:             { fontSize: 11, color: 'rgba(255,255,255,0.25)' },
  timeMine:         { color: 'rgba(220,190,255,0.4)' },

  // ── Location ───────────────────────────────────────────────────────────────
  locRow:           { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  locIcon:          { width: 34, height: 34, borderRadius: 17, backgroundColor: '#3A1580', alignItems: 'center', justifyContent: 'center' },
  locTxt:           { fontSize: 13.5, color: '#9D71F7', fontWeight: '600' },
  locTxtMine:       { color: '#D0BEFF' },

  // ── Reactions ──────────────────────────────────────────────────────────────
  reactions:        { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4, marginLeft: 2 },
  reactionsR:       { justifyContent: 'flex-end', marginLeft: 0, marginRight: 2 },
  reactPill:        { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#0C0C1C', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: 'rgba(124,58,237,0.2)' },
  reactCount:       { fontSize: 11, color: '#50508A', fontWeight: '700' },

  // ── Messaggi eliminati ─────────────────────────────────────────────────────
  deleted:          { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 9 },
  deletedTxt:       { fontSize: 13, color: '#2C2C50', fontStyle: 'italic' },

  // ── Sistema ────────────────────────────────────────────────────────────────
  sysWrap:          { alignItems: 'center', paddingHorizontal: 20, paddingVertical: 6 },
  sysTxt:           { fontSize: 11.5, color: '#2C2C50', fontStyle: 'italic' },

  // ── Search highlight ───────────────────────────────────────────────────────
  searchHL:         { backgroundColor: 'rgba(251,191,36,0.18)', color: '#FCD34D', borderRadius: 3 },
  searchHLCurrent:  { backgroundColor: 'rgba(251,191,36,0.4)', color: '#FBBF24' },
});

const act = StyleSheet.create({
  backdrop:  { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  panel:     { backgroundColor: '#13131F', borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingBottom: 32, borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#1E1E38' },
  handle:    { width: 38, height: 4, borderRadius: 2, backgroundColor: '#252540', alignSelf: 'center', marginTop: 12, marginBottom: 6 },
  emojiRow:  { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 18, paddingHorizontal: 8 },
  emojiBtn:  { padding: 6 },
  divider:   { height: StyleSheet.hairlineWidth, backgroundColor: '#1A1A2E', marginHorizontal: 0 },
  row:       { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 14 },
  rowIcon:   { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  rowTxt:    { fontSize: 15.5, fontWeight: '500' },
});