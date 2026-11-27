// OutCircle Design System - Premium Edition
// Palette unica e sofisticata ispirata a Northern Lights + Sunset

export const colors = {
  // Primary: Aurora Violet - Colore signature dell'app
  primary: {
    50: '#F5F3FF',
    100: '#EDE9FE', 
    200: '#DDD6FE',
    300: '#C4B5FD',
    400: '#A78BFA',
    500: '#8B5CF6', // Main brand color
    600: '#7C3AED',
    700: '#6D28D9',
    800: '#5B21B6',
    900: '#4C1D95',
  },
  
  // Secondary: Deep Ocean Blue - Complementare elegante
  secondary: {
    50: '#EFF6FF',
    100: '#DBEAFE',
    200: '#BFDBFE', 
    300: '#93C5FD',
    400: '#60A5FA',
    500: '#3B82F6',
    600: '#2563EB',
    700: '#1D4ED8',
    800: '#1E40AF',
    900: '#1E3A8A',
  },

  // Accent: Sunset Gold - Per highlights e CTA
  accent: {
    50: '#FFFBEB',
    100: '#FEF3C7',
    200: '#FDE68A',
    300: '#FCD34D',
    400: '#FBBF24',
    500: '#F59E0B',
    600: '#D97706',
    700: '#B45309',
    800: '#92400E',
    900: '#78350F',
  },

  // Success: Emerald - Fresh and positive
  success: {
    50: '#ECFDF5',
    100: '#D1FAE5',
    200: '#A7F3D0',
    300: '#6EE7B7',
    400: '#34D399',
    500: '#10B981',
    600: '#059669',
    700: '#047857',
    800: '#065F46',
    900: '#064E3B',
  },

  // Warning: Amber - Attention getter
  warning: {
    50: '#FFFBEB',
    100: '#FEF3C7',
    200: '#FDE68A',
    300: '#FCD34D',
    400: '#FBBF24',
    500: '#F59E0B',
    600: '#D97706',
    700: '#B45309',
    800: '#92400E',
    900: '#78350F',
  },

  // Error: Rose - Soft but clear
  error: {
    50: '#FFF1F2',
    100: '#FFE4E6',
    200: '#FECDD3',
    300: '#FDA4AF',
    400: '#FB7185',
    500: '#F43F5E',
    600: '#E11D48',
    700: '#BE123C',
    800: '#9F1239',
    900: '#881337',
  },

  // Info: Sky Blue - Calm and informative
  info: {
    50: '#F0F9FF',
    100: '#E0F2FE',
    200: '#BAE6FD',
    300: '#7DD3FC',
    400: '#38BDF8',
    500: '#0EA5E9',
    600: '#0284C7',
    700: '#0369A1',
    800: '#075985',
    900: '#0C4A6E',
  },

  // Neutral: Slate - Sophisticated grays
  neutral: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#475569',
    700: '#334155',
    800: '#1E293B',
    900: '#0F172A',
  },

  // Special: Rose Gold - Premium touch
  rose: {
    50: '#FFF1F2',
    100: '#FFE4E6',
    200: '#FECDD3',
    300: '#FDA4AF',
    400: '#FB7185',
    500: '#F43F5E',
    600: '#E11D48',
    700: '#BE123C',
    800: '#9F1239',
    900: '#881337',
  },

  // Special: Teal - Modern accent
  teal: {
    50: '#F0FDFA',
    100: '#CCFBF1',
    200: '#99F6E4',
    300: '#5EEAD4',
    400: '#2DD4BF',
    500: '#14B8A6',
    600: '#0D9488',
    700: '#0F766E',
    800: '#115E59',
    900: '#134E4A',
  },

  // Background colors - DARK MODE
  background: {
    primary: '#0F172A',      // Deep slate - Background principale
    secondary: '#1E293B',    // Lighter slate - Background secondario
    tertiary: '#334155',     // Card background
    dark: '#0F172A',         // Stesso del primary
  },

  // Surface colors - DARK MODE
  surface: {
    base: '#1E293B',         // Card base
    elevated: '#334155',     // Card sollevate
    overlay: 'rgba(0, 0, 0, 0.8)',
    glass: 'rgba(30, 41, 59, 0.7)',  // Glassmorphism scuro
  },

  // Text colors - DARK MODE
  text: {
    primary: '#F8FAFC',      // Quasi bianco
    secondary: '#CBD5E1',    // Grigio chiaro
    tertiary: '#94A3B8',     // Grigio medio
    disabled: '#64748B',     // Grigio scuro
    inverse: '#0F172A',      // Nero (per testo su background chiari)
    link: '#60A5FA',         // Blue chiaro
  },

  // Border colors - DARK MODE
  border: {
    light: '#334155',
    default: '#475569',
    medium: '#64748B',
    dark: '#94A3B8',
  },

  // Gradient presets
  gradients: {
    // Aurora Borealis inspired
    aurora: ['#8B5CF6', '#7C3AED', '#6D28D9'],
    
    // Sunset vibes
    sunset: ['#F59E0B', '#F97316', '#FB923C'],
    
    // Ocean depth
    ocean: ['#3B82F6', '#2563EB', '#1D4ED8'],
    
    // Forest fresh
    forest: ['#10B981', '#059669', '#047857'],
    
    // Royal purple
    royal: ['#A78BFA', '#8B5CF6', '#7C3AED'],
    
    // Rose gold
    roseGold: ['#FDA4AF', '#FB7185', '#F43F5E'],
    
    // Cyber teal
    cyber: ['#14B8A6', '#0D9488', '#0F766E'],
    
    // Fire
    fire: ['#FB923C', '#F97316', '#EA580C'],
    
    // Ice
    ice: ['#BAE6FD', '#7DD3FC', '#38BDF8'],
    
    // Night sky
    night: ['#1E293B', '#334155', '#475569'],
    
    // Premium mixed gradients
    premium: ['#8B5CF6', '#EC4899', '#F59E0B'],
    cosmic: ['#7C3AED', '#3B82F6', '#14B8A6'],
    dream: ['#C4B5FD', '#A78BFA', '#8B5CF6'],
    mystic: ['#6366F1', '#8B5CF6', '#D946EF'],
  },

  // Status colors (semantic)
  status: {
    online: '#10B981',
    offline: '#94A3B8',
    away: '#F59E0B',
    busy: '#F43F5E',
  },

  // Social colors
  social: {
    like: '#F43F5E',
    share: '#3B82F6',
    comment: '#8B5CF6',
    save: '#F59E0B',
  },
};

export const typography = {
  fonts: {
    display: 'System',      // iOS: SF Pro Display, Android: Roboto
    heading: 'System',      // Clean and modern
    body: 'System',         // Readable
    mono: 'Courier',        // Monospace for code
  },
  sizes: {
    xs: 11,
    sm: 13,
    base: 15,
    lg: 17,
    xl: 19,
    '2xl': 23,
    '3xl': 28,
    '4xl': 34,
    '5xl': 42,
    '6xl': 56,
  },
  weights: {
    light: '300' as const,
    regular: '400' as const,
    medium: '500' as const,
    semibold: '600' as const,
    bold: '700' as const,
    extrabold: '800' as const,
    black: '900' as const,
  },
  lineHeights: {
    none: 1,
    tight: 1.2,
    snug: 1.375,
    normal: 1.5,
    relaxed: 1.625,
    loose: 2,
  },
  letterSpacing: {
    tighter: -0.8,
    tight: -0.4,
    normal: 0,
    wide: 0.4,
    wider: 0.8,
    widest: 1.6,
  },
};

export const spacing = {
  0: 0,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  '2xl': 32,
  '3xl': 40,
  '4xl': 48,
  '5xl': 64,
  '6xl': 80,
  '7xl': 96,
};

export const borderRadius = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  '2xl': 24,
  '3xl': 28,
  full: 9999,
};

export const shadows = {
  // Ombre eleganti e minimaliste - Solo nero, mai colorate
  none: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  xs: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 1,
    elevation: 1,
  },
  sm: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  md: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  lg: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 3,
  },
  xl: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  '2xl': {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 5,
  },
};

export const animations = {
  duration: {
    instant: 100,
    fast: 200,
    normal: 300,
    slow: 400,
    slower: 600,
  },
  easing: {
    linear: 'linear',
    easeIn: 'ease-in',
    easeOut: 'ease-out',
    easeInOut: 'ease-in-out',
  },
};

// Layout constants
export const layout = {
  screenPadding: 20,
  cardPadding: 16,
  buttonHeight: {
    sm: 36,
    md: 44,
    lg: 52,
  },
  iconSize: {
    xs: 16,
    sm: 20,
    md: 24,
    lg: 32,
    xl: 40,
  },
  avatarSize: {
    xs: 32,
    sm: 40,
    md: 48,
    lg: 64,
    xl: 96,
    '2xl': 128,
  },
};

// Opacity levels
export const opacity = {
  disabled: 0.4,
  overlay: 0.8,
  hover: 0.9,
  pressed: 0.7,
};

// Z-index layers
export const zIndex = {
  base: 0,
  dropdown: 1000,
  sticky: 1100,
  overlay: 1200,
  modal: 1300,
  popover: 1400,
  toast: 1500,
};

export const theme = {
  colors,
  typography,
  spacing,
  borderRadius,
  shadows,
  animations,
  layout,
  opacity,
  zIndex,
};

export type Theme = typeof theme;
export type ThemeColors = typeof colors;
export type ThemeSpacing = typeof spacing;