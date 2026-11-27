import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, borderRadius, typography, shadows } from '../../theme';
import type { Badge } from '../../types';

const { width } = Dimensions.get('window');

interface BadgeWithProgress extends Badge {
  progress?: number;
  maxProgress?: number;
  isLocked?: boolean;
}

export default function BadgesScreen({ navigation }: any) {
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'earned' | 'locked'>('all');

  const badges: BadgeWithProgress[] = [
    {
      id: '1',
      name: 'First Steps',
      description: 'Hai completato il tuo primo evento',
      icon: 'footsteps',
      rarity: 'common',
      earnedAt: new Date(2026, 0, 15),
    },
    {
      id: '2',
      name: 'Social Butterfly',
      description: 'Hai partecipato a 10 eventi diversi',
      icon: 'people',
      rarity: 'rare',
      earnedAt: new Date(2026, 1, 10),
    },
    {
      id: '3',
      name: 'Explorer',
      description: 'Hai visitato 5 città diverse',
      icon: 'compass',
      rarity: 'epic',
      earnedAt: new Date(2026, 1, 14),
    },
    {
      id: '4',
      name: 'Night Owl',
      description: 'Hai partecipato a 20 eventi serali',
      icon: 'moon',
      rarity: 'rare',
      isLocked: true,
      progress: 12,
      maxProgress: 20,
    },
    {
      id: '5',
      name: 'Foodie',
      description: 'Hai provato 15 ristoranti diversi',
      icon: 'restaurant',
      rarity: 'common',
      isLocked: true,
      progress: 8,
      maxProgress: 15,
    },
    {
      id: '6',
      name: 'Legend',
      description: 'Hai raggiunto il livello 50',
      icon: 'trophy',
      rarity: 'legendary',
      isLocked: true,
      progress: 23,
      maxProgress: 50,
    },
  ];

  const userStats = {
    level: 23,
    totalBadges: badges.filter((b) => !b.isLocked).length,
    totalEvents: 32,
    trustScore: 92,
  };

  const filteredBadges = badges.filter((badge) => {
    if (selectedCategory === 'earned') return !badge.isLocked;
    if (selectedCategory === 'locked') return badge.isLocked;
    return true;
  });

  const getRarityColor = (rarity: Badge['rarity']) => {
    const colorMap = {
      common: colors.neutral[500],
      rare: colors.primary[500],
      epic: colors.secondary[500],
      legendary: colors.accent[500],
    };
    return colorMap[rarity];
  };

  const getRarityGradient = (rarity: Badge['rarity']) => {
    const gradientMap = {
      common: [colors.neutral[400], colors.neutral[600]],
      rare: colors.gradients.warm,
      epic: colors.gradients.cool,
      legendary: colors.gradients.sunset,
    };
    return gradientMap[rarity];
  };

  const renderBadge = (badge: BadgeWithProgress) => {
    const isLocked = badge.isLocked || false;
    const rarityColor = getRarityColor(badge.rarity);
    const rarityGradient = getRarityGradient(badge.rarity);

    return (
      <TouchableOpacity key={badge.id} style={styles.badgeCard}>
        {/* Badge Icon */}
        <View style={[styles.badgeIconContainer, isLocked && styles.badgeIconLocked]}>
          <LinearGradient
            colors={isLocked ? [colors.neutral[200], colors.neutral[300]] : rarityGradient}
            style={styles.badgeIconGradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
          >
            <Ionicons
              name={badge.icon as keyof typeof Ionicons.glyphMap}
              size={32}
              color={isLocked ? colors.neutral[400] : '#fff'}
            />
          </LinearGradient>

          {/* Locked Overlay */}
          {isLocked && (
            <View style={styles.lockedOverlay}>
              <Ionicons name="lock-closed" size={20} color={colors.neutral[500]} />
            </View>
          )}
        </View>

        {/* Badge Info */}
        <View style={styles.badgeInfo}>
          <View style={styles.badgeHeader}>
            <Text style={[styles.badgeName, isLocked && styles.badgeNameLocked]}>
              {badge.name}
            </Text>
            <View style={[styles.rarityBadge, { backgroundColor: rarityColor + '20' }]}>
              <Text style={[styles.rarityText, { color: rarityColor }]}>
                {badge.rarity}
              </Text>
            </View>
          </View>

          <Text style={[styles.badgeDescription, isLocked && styles.badgeDescriptionLocked]}>
            {badge.description}
          </Text>

          {/* Progress Bar */}
          {isLocked && badge.progress !== undefined && badge.maxProgress !== undefined && (
            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View
                  style={[
                    styles.progressFill,
                    { width: `${(badge.progress / badge.maxProgress) * 100}%`, backgroundColor: rarityColor },
                  ]}
                />
              </View>
              <Text style={styles.progressText}>
                {badge.progress}/{badge.maxProgress}
              </Text>
            </View>
          )}

          {/* Earned Date */}
          {!isLocked && badge.earnedAt && (
            <Text style={styles.earnedDate}>
              Sbloccato il {badge.earnedAt.toLocaleDateString('it-IT')}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={28} color={colors.neutral[900]} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>I miei Badge</Text>
        <View style={{ width: 28 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Stats Card */}
        <LinearGradient
          colors={colors.gradients.sunset}
          style={styles.statsCard}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <View style={styles.levelContainer}>
            <Text style={styles.levelLabel}>LIVELLO</Text>
            <Text style={styles.levelValue}>{userStats.level}</Text>
          </View>

          <View style={styles.statsGrid}>
            <View style={styles.statItem}>
              <Ionicons name="trophy" size={24} color="rgba(255,255,255,0.9)" />
              <Text style={styles.statValue}>{userStats.totalBadges}</Text>
              <Text style={styles.statLabel}>Badge</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Ionicons name="calendar" size={24} color="rgba(255,255,255,0.9)" />
              <Text style={styles.statValue}>{userStats.totalEvents}</Text>
              <Text style={styles.statLabel}>Eventi</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Ionicons name="shield-checkmark" size={24} color="rgba(255,255,255,0.9)" />
              <Text style={styles.statValue}>{userStats.trustScore}</Text>
              <Text style={styles.statLabel}>Trust Score</Text>
            </View>
          </View>
        </LinearGradient>

        {/* Filter Tabs */}
        <View style={styles.tabsContainer}>
          <TouchableOpacity
            style={[styles.tab, selectedCategory === 'all' && styles.tabActive]}
            onPress={() => setSelectedCategory('all')}
          >
            <Text style={[styles.tabText, selectedCategory === 'all' && styles.tabTextActive]}>
              Tutti
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tab, selectedCategory === 'earned' && styles.tabActive]}
            onPress={() => setSelectedCategory('earned')}
          >
            <Text style={[styles.tabText, selectedCategory === 'earned' && styles.tabTextActive]}>
              Sbloccati
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tab, selectedCategory === 'locked' && styles.tabActive]}
            onPress={() => setSelectedCategory('locked')}
          >
            <Text style={[styles.tabText, selectedCategory === 'locked' && styles.tabTextActive]}>
              Da sbloccare
            </Text>
          </TouchableOpacity>
        </View>

        {/* Badges List */}
        <View style={styles.badgesList}>
          {filteredBadges.map(renderBadge)}
        </View>

        {/* Empty State */}
        {filteredBadges.length === 0 && (
          <View style={styles.emptyState}>
            <Ionicons name="trophy-outline" size={64} color={colors.neutral[300]} />
            <Text style={styles.emptyTitle}>Nessun badge trovato</Text>
            <Text style={styles.emptySubtitle}>
              Partecipa a più eventi per sbloccare nuovi badge!
            </Text>
          </View>
        )}

        <View style={styles.bottomSpacer} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.light,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: 60,
    paddingBottom: spacing.md,
  },
  headerTitle: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: colors.neutral[900],
  },
  statsCard: {
    marginHorizontal: spacing.lg,
    marginVertical: spacing.md,
    padding: spacing.lg,
    borderRadius: borderRadius.xl,
    ...shadows.lg,
  },
  levelContainer: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  levelLabel: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.bold,
    color: 'rgba(255,255,255,0.8)',
    letterSpacing: 2,
  },
  levelValue: {
    fontSize: typography.sizes['5xl'],
    fontWeight: typography.weights.extrabold,
    color: '#fff',
  },
  statsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statItem: {
    alignItems: 'center',
    gap: 4,
  },
  statValue: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: '#fff',
  },
  statLabel: {
    fontSize: typography.sizes.xs,
    color: 'rgba(255,255,255,0.8)',
  },
  statDivider: {
    width: 1,
    height: 40,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  tabsContainer: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    marginVertical: spacing.md,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface.light,
    borderWidth: 1,
    borderColor: colors.neutral[200],
    alignItems: 'center',
  },
  tabActive: {
    backgroundColor: colors.primary[50],
    borderColor: colors.primary[300],
  },
  tabText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
    color: colors.neutral[600],
  },
  tabTextActive: {
    color: colors.primary[600],
    fontWeight: typography.weights.semibold,
  },
  badgesList: {
    paddingHorizontal: spacing.lg,
  },
  badgeCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface.light,
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    ...shadows.sm,
  },
  badgeIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    overflow: 'hidden',
    marginRight: spacing.md,
    position: 'relative',
  },
  badgeIconLocked: {
    opacity: 0.6,
  },
  badgeIconGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lockedOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badgeInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  badgeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  badgeName: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.neutral[900],
  },
  badgeNameLocked: {
    color: colors.neutral[600],
  },
  rarityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  rarityText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semibold,
    textTransform: 'uppercase',
  },
  badgeDescription: {
    fontSize: typography.sizes.sm,
    color: colors.neutral[600],
    marginBottom: spacing.xs,
  },
  badgeDescriptionLocked: {
    color: colors.neutral[500],
  },
  progressContainer: {
    marginTop: spacing.xs,
  },
  progressBar: {
    height: 6,
    backgroundColor: colors.neutral[200],
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
  },
  progressText: {
    fontSize: typography.sizes.xs,
    fontWeight: typography.weights.semibold,
    color: colors.neutral[600],
  },
  earnedDate: {
    fontSize: typography.sizes.xs,
    color: colors.neutral[500],
    fontStyle: 'italic',
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: spacing['3xl'],
  },
  emptyTitle: {
    fontSize: typography.sizes.xl,
    fontWeight: typography.weights.bold,
    color: colors.neutral[900],
    marginTop: spacing.md,
  },
  emptySubtitle: {
    fontSize: typography.sizes.base,
    color: colors.neutral[600],
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    marginTop: spacing.xs,
  },
  bottomSpacer: {
    height: spacing.xl,
  },
});
