import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  Animated,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '@theme';
import { Button } from '@components/common';

const { width } = Dimensions.get('window');

interface OnboardingSlide {
  id: string;
  title: string;
  description: string;
  emoji: string;
  gradient: readonly [string, string, ...string[]];
}

const slides: OnboardingSlide[] = [
  {
    id: '1',
    title: 'Connettiti con Persone Reali',
    description: 'OutCircle ti aiuta a fare amicizie autentiche e creare connessioni vere nel mondo reale.',
    emoji: '🤝',
    gradient: theme.colors.gradients.royal,   // fix: era .warm → non esisteva
  },
  {
    id: '2',
    title: 'Crea e Unisciti a Gruppi',
    description: 'Trova gruppi compatibili o creane uno tuo. Organizza uscite e vivi esperienze indimenticabili.',
    emoji: '👥',
    gradient: theme.colors.gradients.cosmic,  // fix: era .cool → non esisteva
  },
  {
    id: '3',
    title: 'Esci dalla Comfort Zone',
    description: 'Completa missioni sociali, guadagna badge e scopri nuovi lati di te stesso.',
    emoji: '🚀',
    gradient: theme.colors.gradients.sunset,  // ✅ era già corretto
  },
];

interface OnboardingScreenProps {
  onComplete: () => void;
}

export const OnboardingScreen: React.FC<OnboardingScreenProps> = ({ onComplete }) => {

  const [currentIndex, setCurrentIndex] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current;
  const slidesRef = useRef<FlatList>(null);

  const viewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems[0]) {
      setCurrentIndex(viewableItems[0].index);
    }
  }).current;

  const viewConfig = useRef({ viewAreaCoveragePercentThreshold: 50 }).current;

  const scrollTo = () => {
    if (currentIndex < slides.length - 1) {
      slidesRef.current?.scrollToIndex({ index: currentIndex + 1 });
    } else {
      onComplete();
    }
  };

  const skip = () => {
    onComplete();
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={skip} style={styles.skipButton}>
          <Text style={styles.skipText}>Salta</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        ref={slidesRef}
        data={slides}
        renderItem={({ item }) => <OnboardingItem item={item} />}
        horizontal
        showsHorizontalScrollIndicator={false}
        pagingEnabled
        bounces={false}
        keyExtractor={(item) => item.id}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: false }
        )}
        scrollEventThrottle={32}
        onViewableItemsChanged={viewableItemsChanged}
        viewabilityConfig={viewConfig}
      />

      <View style={styles.footer}>
        <View style={styles.pagination}>
          {slides.map((_, i) => {
            const inputRange = [(i - 1) * width, i * width, (i + 1) * width];

            const dotWidth = scrollX.interpolate({
              inputRange,
              outputRange: [8, 24, 8],
              extrapolate: 'clamp',
            });

            const opacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.3, 1, 0.3],
              extrapolate: 'clamp',
            });

            return (
              <Animated.View
                key={i}
                style={[styles.dot, { width: dotWidth, opacity }]}
              />
            );
          })}
        </View>

        <Button
          title={currentIndex === slides.length - 1 ? 'Inizia' : 'Avanti'}
          onPress={scrollTo}
          fullWidth
          size="large"
        />
      </View>
    </SafeAreaView>
  );
};

const OnboardingItem: React.FC<{ item: OnboardingSlide }> = ({ item }) => {
  // Garantisce sempre un tuple valido [string, string, ...string[]] per LinearGradient
  // su entrambe le piattaforme iOS e Android
  const gradientColors: [string, string, ...string[]] =
    Array.isArray(item.gradient) && item.gradient.length >= 2
      ? (item.gradient as [string, string, ...string[]])
      : [theme.colors.primary[500], theme.colors.primary[700]];

  return (
    <View style={styles.slide}>
      <LinearGradient
        colors={gradientColors}
        style={styles.emojiContainer}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        {/* lineHeight esplicito + includeFontPadding: false → fix emoji troncata su Android */}
        <Text style={styles.emoji} numberOfLines={1}>{item.emoji}</Text>
      </LinearGradient>

      <View style={styles.content}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.description}>{item.description}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background.primary,
  },
  header: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    alignItems: 'flex-end',
  },
  skipButton: {
    paddingVertical: theme.spacing.xs,
    paddingHorizontal: theme.spacing.md,
  },
  skipText: {
    color: theme.colors.text.secondary,
    fontSize: theme.typography.sizes.base,
    fontWeight: '600',
  },
  slide: {
    width,
    alignItems: 'center',
    paddingHorizontal: theme.spacing.lg,
    paddingTop: theme.spacing['3xl'],
  },
  emojiContainer: {
    width: 200,
    height: 200,
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
  emoji: {
    fontSize: 80,              // ridotto da 100: evita troncatura su Android
    lineHeight: 100,           // lineHeight esplicito → fix rendering Android
    textAlign: 'center',
    includeFontPadding: false, // rimuove padding extra su Android
  },
  content: {
    marginTop: theme.spacing['3xl'],
    alignItems: 'center',
  },
  title: {
    fontSize: theme.typography.sizes['3xl'],
    fontWeight: '800',
    color: theme.colors.text.primary,
    textAlign: 'center',
    lineHeight: 38,
    marginBottom: theme.spacing.md,
  },
  description: {
    fontSize: theme.typography.sizes.base,
    color: theme.colors.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: theme.spacing.md,
  },
  footer: {
    paddingHorizontal: theme.spacing.lg,
    paddingBottom: theme.spacing.xl,
  },
  pagination: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: theme.spacing.lg,
  },
  dot: {
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.primary[500],
    marginHorizontal: 4,
  },
});