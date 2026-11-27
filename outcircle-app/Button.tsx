import React from 'react';
import {
  TouchableOpacity,
  Text,
  StyleSheet,
  ActivityIndicator,
  ViewStyle,
  TextStyle,
  View,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '@theme';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost';
  size?: 'small' | 'medium' | 'large';
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: ViewStyle;
  textStyle?: TextStyle;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  title,
  onPress,
  variant = 'primary',
  size = 'medium',
  disabled = false,
  loading = false,
  fullWidth = false,
  style,
  textStyle,
  icon,
}) => {
  const isPrimary = variant === 'primary';
  const isOutline = variant === 'outline';
  const isGhost = variant === 'ghost';

  // Gestione dell'opacità quando disabilitato
  const opacityStyle = disabled || loading ? { opacity: 0.6 } : { opacity: 1 };

  const content = (
    <View style={[styles.contentWrapper, styles[`content_${size}`]]}>
      {loading ? (
        <ActivityIndicator color={isPrimary || variant === 'secondary' ? '#FFF' : theme.colors.primary[500]} />
      ) : (
        <>
          {icon && <View style={styles.iconWrapper}>{icon}</View>}
          <Text style={[
            styles.text, 
            styles[`text_${size}`], 
            styles[`text_${variant}`], 
            textStyle
          ]}>
            {title}
          </Text>
        </>
      )}
    </View>
  );

  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled || loading}
      activeOpacity={0.8}
      style={[
        styles.baseButton,
        fullWidth && styles.fullWidth,
        !isPrimary && styles[`button_${variant}`],
        opacityStyle,
        style,
      ]}
    >
      {isPrimary ? (
        <LinearGradient
          colors={
            Array.isArray(theme.colors.gradients?.warm) && theme.colors.gradients.warm.length >= 2
              ? theme.colors.gradients.warm
              : ['#6C5CE7', '#A78BFA']  // fallback viola se warm è undefined
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.gradient}
        >
          {content}
        </LinearGradient>
      ) : (
        content
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  baseButton: {
    borderRadius: 16, // Più moderno e "soft"
    overflow: 'hidden',
    // Ombre sicure per Android
    ...Platform.select({
      android: { elevation: 4 },
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.15,
        shadowRadius: 6,
      }
    }),
  },
  fullWidth: {
    width: '100%',
  },
  gradient: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contentWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Altezze fisse per evitare calcoli strani che causano crash
  content_small: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  content_medium: {
    paddingVertical: 14,
    paddingHorizontal: 24,
  },
  content_large: {
    paddingVertical: 18,
    paddingHorizontal: 32,
  },
  button_secondary: {
    backgroundColor: theme.colors.secondary[500],
  },
  button_outline: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: theme.colors.primary[500],
    elevation: 0, // Rimuove ombra per outline
  },
  button_ghost: {
    backgroundColor: 'transparent',
    elevation: 0,
  },
  iconWrapper: {
    marginRight: 8,
  },
  text: {
    fontWeight: '700', // Un po' più grassetto per leggibilità
    textAlign: 'center',
  },
  text_small: { fontSize: 14 },
  text_medium: { fontSize: 16 },
  text_large: { fontSize: 18 },
  text_primary: { color: '#FFFFFF' },
  text_secondary: { color: '#FFFFFF' },
  text_outline: { color: theme.colors.primary[500] },
  text_ghost: { color: theme.colors.primary[500] },
});