// AppModal.tsx — Sistema di popup/toast tematizzato per OutCircle
// Sostituisce Alert.alert con modali dark premium coerenti con l'app.
//
// ESPORTAZIONI:
//   <AppModal />        — modale con titolo, messaggio, bottoni
//   <Toast />           — notifica in-app (top banner)
//   useAppModal()       — hook per aprire modal/toast da qualsiasi componente
//   AppModalProvider    — provider da mettere nella root
//
// USO RAPIDO:
//   const { alert, confirm, toast } = useAppModal();
//
//   alert('Errore', 'Qualcosa è andato storto.');
//   confirm('Elimina gruppo', 'Questa azione è irreversibile.', onConfirm);
//   toast('Operazione completata!', 'success');

import React, {
  useState, useRef, useEffect, useCallback,
  createContext, useContext, ReactNode,
} from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet,
  Animated, Dimensions, Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

const { width: SW } = Dimensions.get('window');

// ─── Palette (coerente con il resto dell'app) ─────────────────────────────────

const C = {
  bg:       '#07070F',
  surface:  '#0E0E1A',
  card:     '#111120',
  border:   'rgba(255,255,255,0.07)',
  purple:   '#7C3AED',
  purpleHi: '#A78BFA',
  purpleDim:'rgba(124,58,237,0.15)',
  red:      '#F87171',
  redDim:   'rgba(248,113,113,0.12)',
  redBorder:'rgba(248,113,113,0.25)',
  green:    '#34D399',
  greenDim: 'rgba(52,211,153,0.12)',
  greenBorder:'rgba(52,211,153,0.25)',
  yellow:   '#FBBF24',
  yellowDim:'rgba(251,191,36,0.12)',
  yellowBorder:'rgba(251,191,36,0.25)',
  blue:     '#60A5FA',
  blueDim:  'rgba(96,165,250,0.12)',
  blueBorder:'rgba(96,165,250,0.25)',
  text:     '#F0EEF8',
  sub:      '#6B6B8A',
  muted:    '#1E1E38',
};

// ─── Tipi ─────────────────────────────────────────────────────────────────────

export type ModalVariant = 'default' | 'danger' | 'success' | 'warning' | 'info';
export type ToastType    = 'success' | 'error' | 'warning' | 'info';

export interface ModalButton {
  label:    string;
  onPress?: () => void;
  variant?: 'primary' | 'danger' | 'ghost';
}

export interface ModalConfig {
  title:    string;
  message?: string;
  variant?: ModalVariant;
  icon?:    string;          // nome icona Ionicons (override auto)
  buttons?: ModalButton[];
}

export interface ToastConfig {
  message: string;
  type:    ToastType;
  duration?: number;         // ms, default 3000
}

// ─── Icone & colori per variante ──────────────────────────────────────────────

const VARIANT_CONFIG: Record<ModalVariant, { icon: string; color: string; bg: string; border: string }> = {
  default: { icon: 'information-circle', color: C.purpleHi, bg: C.purpleDim,    border: 'rgba(167,139,250,0.2)' },
  danger:  { icon: 'alert-circle',       color: C.red,      bg: C.redDim,       border: C.redBorder },
  success: { icon: 'checkmark-circle',   color: C.green,    bg: C.greenDim,     border: C.greenBorder },
  warning: { icon: 'warning',            color: C.yellow,   bg: C.yellowDim,    border: C.yellowBorder },
  info:    { icon: 'information-circle', color: C.blue,     bg: C.blueDim,      border: C.blueBorder },
};

const TOAST_CONFIG: Record<ToastType, { icon: string; color: string; bg: string; border: string }> = {
  success: { icon: 'checkmark-circle', color: C.green,    bg: 'rgba(52,211,153,0.1)',  border: C.greenBorder },
  error:   { icon: 'alert-circle',     color: C.red,      bg: 'rgba(248,113,113,0.1)', border: C.redBorder },
  warning: { icon: 'warning',          color: C.yellow,   bg: 'rgba(251,191,36,0.1)',  border: C.yellowBorder },
  info:    { icon: 'information-circle',color: C.purpleHi,bg: 'rgba(167,139,250,0.1)', border: 'rgba(167,139,250,0.25)' },
};

// ─── AppModal ─────────────────────────────────────────────────────────────────

interface AppModalProps {
  visible:  boolean;
  config:   ModalConfig;
  onClose:  () => void;
}

export const AppModal: React.FC<AppModalProps> = ({ visible, config, onClose }) => {
  const scaleAnim   = useRef(new Animated.Value(0.85)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  const variant = config.variant ?? 'default';
  const vc      = VARIANT_CONFIG[variant];
  const iconName = (config.icon ?? vc.icon) as any;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim,   { toValue: 1,    useNativeDriver: true, tension: 120, friction: 10 }),
        Animated.timing(opacityAnim, { toValue: 1, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(scaleAnim,   { toValue: 0.9,  duration: 150, useNativeDriver: true }),
        Animated.timing(opacityAnim, { toValue: 0, duration: 150, useNativeDriver: true }),
      ]).start();
    }
  }, [visible]);

  const defaultButtons: ModalButton[] = config.buttons ?? [{ label: 'OK', variant: 'primary' }];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      {/* Backdrop */}
      <Animated.View style={[ms.backdrop, { opacity: opacityAnim }]}>
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} activeOpacity={1} />
      </Animated.View>

      {/* Card */}
      <View style={ms.centeredView} pointerEvents="box-none">
        <Animated.View
          style={[
            ms.card,
            { transform: [{ scale: scaleAnim }], opacity: opacityAnim },
          ]}
        >
          {/* Sfondo decorativo gradient */}
          <LinearGradient
            colors={[vc.bg, 'transparent']}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 120, borderRadius: 28 }}
            pointerEvents="none"
          />
          {/* Icona */}
          <View style={[ms.iconWrap, { backgroundColor: vc.bg, borderColor: vc.border }]}>
            <Ionicons name={iconName} size={30} color={vc.color} />
          </View>

          {/* Testi */}
          <Text style={ms.title}>{config.title}</Text>
          {config.message ? (
            <Text style={ms.message}>{config.message}</Text>
          ) : null}

          {/* Divisore */}
          <View style={ms.divider} />

          {/* Bottoni */}
          <View style={[ms.btnRow, defaultButtons.length > 2 && ms.btnCol]}>
            {defaultButtons.map((btn, i) => (
              <ModalBtn
                key={i}
                btn={btn}
                variant={variant}
                vc={vc}
                onClose={onClose}
                isLast={i === defaultButtons.length - 1}
                stacked={defaultButtons.length > 2}
              />
            ))}
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
};

// ── Bottone interno ───────────────────────────────────────────────────────────

const ModalBtn = ({
  btn, variant, vc, onClose, isLast, stacked,
}: {
  btn: ModalButton; variant: ModalVariant; vc: typeof VARIANT_CONFIG['default'];
  onClose: () => void; isLast: boolean; stacked: boolean;
}) => {
  const handlePress = () => {
    onClose();
    btn.onPress?.();
  };

  const btnVariant = btn.variant ?? (isLast ? 'primary' : 'ghost');

  if (btnVariant === 'primary') {
    const gradColors: [string, string] =
      variant === 'danger'  ? ['#DC2626', '#F87171'] :
      variant === 'success' ? ['#059669', '#34D399'] :
      variant === 'warning' ? ['#D97706', '#FBBF24'] :
      variant === 'info'    ? ['#2563EB', '#60A5FA'] :
      ['#6D28D9', '#A78BFA'];

    return (
      <TouchableOpacity
        style={[ms.btn, stacked && ms.btnFullWidth]}
        onPress={handlePress}
        activeOpacity={0.85}
      >
        <LinearGradient
          colors={gradColors}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
          style={ms.btnGradient}
        >
          <Text style={ms.btnTextPrimary}>{btn.label}</Text>
        </LinearGradient>
      </TouchableOpacity>
    );
  }

  if (btnVariant === 'danger') {
    return (
      <TouchableOpacity
        style={[ms.btn, ms.btnDanger, stacked && ms.btnFullWidth]}
        onPress={handlePress}
        activeOpacity={0.85}
      >
        <Text style={ms.btnTextDanger}>{btn.label}</Text>
      </TouchableOpacity>
    );
  }

  // ghost
  return (
    <TouchableOpacity
      style={[ms.btn, ms.btnGhost, stacked && ms.btnFullWidth]}
      onPress={handlePress}
      activeOpacity={0.7}
    >
      <Text style={ms.btnTextGhost}>{btn.label}</Text>
    </TouchableOpacity>
  );
};

// ─── Toast ────────────────────────────────────────────────────────────────────

interface ToastProps {
  config:  ToastConfig | null;
  visible: boolean;
}

export const Toast: React.FC<ToastProps> = ({ config, visible }) => {
  const translateY = useRef(new Animated.Value(-80)).current;
  const opacity    = useRef(new Animated.Value(0)).current;
  const scale      = useRef(new Animated.Value(0.94)).current;

  useEffect(() => {
    if (visible && config) {
      Animated.parallel([
        Animated.spring(translateY, { toValue: 0, useNativeDriver: true, tension: 130, friction: 11 }),
        Animated.spring(scale,      { toValue: 1, useNativeDriver: true, tension: 130, friction: 11 }),
        Animated.timing(opacity,    { toValue: 1, duration: 160, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: -60, duration: 200, useNativeDriver: true }),
        Animated.timing(scale,      { toValue: 0.94, duration: 200, useNativeDriver: true }),
        Animated.timing(opacity,    { toValue: 0,   duration: 180, useNativeDriver: true }),
      ]).start();
    }
  }, [visible, config]);

  if (!config) return null;
  const tc = TOAST_CONFIG[config.type];

  return (
    <Animated.View
      style={[
        ts.container,
        { opacity, transform: [{ translateY }, { scale }] },
      ]}
      pointerEvents="none"
    >
      {/* Barra colorata sinistra */}
      <View style={[ts.colorBar, { backgroundColor: tc.color }]} />
      {/* Icona con cerchio colorato */}
      <View style={[ts.iconCircle, { backgroundColor: tc.color + '25' }]}>
        <Ionicons name={tc.icon as any} size={20} color={tc.color} />
      </View>
      <Text style={ts.text}>{config.message}</Text>
    </Animated.View>
  );
};

// ─── Context & Provider ───────────────────────────────────────────────────────

interface AppModalContextValue {
  /** Apre un modale generico */
  showModal: (config: ModalConfig) => void;
  /** Scorciatoia: alert con un solo bottone OK */
  alert: (title: string, message?: string, variant?: ModalVariant) => void;
  /** Scorciatoia: modale di conferma con Annulla / Conferma */
  confirm: (title: string, message: string, onConfirm: () => void, variant?: ModalVariant) => void;
  /** Mostra un toast in-app */
  toast: (message: string, type?: ToastType, duration?: number) => void;
}

const AppModalContext = createContext<AppModalContextValue | null>(null);

export const AppModalProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [modalVisible, setModalVisible] = useState(false);
  const [modalConfig,  setModalConfig]  = useState<ModalConfig>({ title: '' });
  const [toastVisible, setToastVisible] = useState(false);
  const [toastConfig,  setToastConfig]  = useState<ToastConfig | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showModal = useCallback((config: ModalConfig) => {
    setModalConfig(config);
    setModalVisible(true);
  }, []);

  const hideModal = useCallback(() => setModalVisible(false), []);

  const alert = useCallback((title: string, message?: string, variant: ModalVariant = 'default') => {
    showModal({
      title, message, variant,
      buttons: [{ label: 'OK', variant: 'primary' }],
    });
  }, [showModal]);

  const confirm = useCallback((
    title: string,
    message: string,
    onConfirm: () => void,
    variant: ModalVariant = 'default',
  ) => {
    showModal({
      title, message, variant,
      buttons: [
        { label: 'Annulla', variant: 'ghost' },
        { label: 'Conferma', variant: variant === 'danger' ? 'danger' : 'primary', onPress: onConfirm },
      ],
    });
  }, [showModal]);

  const toast = useCallback((message: string, type: ToastType = 'info', duration = 3000) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToastConfig({ message, type, duration });
    setToastVisible(true);
    toastTimer.current = setTimeout(() => setToastVisible(false), duration);
  }, []);

  return (
    <AppModalContext.Provider value={{ showModal, alert, confirm, toast }}>
      {children}
      <AppModal visible={modalVisible} config={modalConfig} onClose={hideModal} />
      <Toast visible={toastVisible} config={toastConfig} />
    </AppModalContext.Provider>
  );
};

// ─── Hook ─────────────────────────────────────────────────────────────────────

export const useAppModal = (): AppModalContextValue => {
  const ctx = useContext(AppModalContext);
  if (!ctx) throw new Error('useAppModal deve essere usato dentro <AppModalProvider>');
  return ctx;
};

// ─── Styles: Modal ────────────────────────────────────────────────────────────

const ms = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.75)',
  },
  centeredView: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  card: {
    width: '100%',
    backgroundColor: '#13132A',
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(124,58,237,0.20)',
    padding: 28,
    alignItems: 'center',
    gap: 12,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#6D28D9',
        shadowOffset: { width: 0, height: 24 },
        shadowOpacity: 0.45,
        shadowRadius: 48,
      },
      android: { elevation: 28 },
    }),
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    marginBottom: 4,
    marginTop: 8,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: '#F0EEFF',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  message: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.60)',
    textAlign: 'center',
    lineHeight: 22,
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: C.border,
    marginVertical: 4,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
  },
  btnCol: {
    flexDirection: 'column',
  },
  btn: {
    flex: 1,
    borderRadius: 14,
    overflow: 'hidden',
    minHeight: 48,
  },
  btnFullWidth: {
    flex: undefined,
    width: '100%',
  },
  btnGradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
  },
  btnDanger: {
    backgroundColor: C.redDim,
    borderWidth: 1,
    borderColor: C.redBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnGhost: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnTextPrimary: {
    fontSize: 15,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
  },
  btnTextDanger: {
    fontSize: 15,
    fontWeight: '700',
    color: C.red,
    textAlign: 'center',
    paddingVertical: 13,
  },
  btnTextGhost: {
    fontSize: 15,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.60)',
    textAlign: 'center',
    paddingVertical: 13,
  },
});

// ─── Styles: Toast ────────────────────────────────────────────────────────────

const ts = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 58 : 42,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderRadius: 18,
    // Sfondo completamente opaco — sempre leggibile su qualsiasi sfondo
    backgroundColor: '#1C1C32',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden',
    zIndex: 9999,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.55,
        shadowRadius: 20,
      },
      android: { elevation: 18 },
    }),
  },
  colorBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 18,
    marginVertical: 14,
  },
  text: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
    color: '#F0EEFF',
    paddingVertical: 14,
    paddingRight: 16,
  },
});