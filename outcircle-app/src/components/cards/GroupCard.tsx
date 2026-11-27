import React from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Group } from '@types';
import { theme } from '@theme';

const { width } = Dimensions.get('window');

interface GroupCardProps {
  group: Group;
  onPress: () => void;
  variant?: 'default' | 'suggested';
}

export const GroupCard: React.FC<GroupCardProps> = ({
  group,
  onPress,
  variant = 'default',
}) => {
  const interests = Array.isArray(group.interests) ? group.interests : [];
  const members = Array.isArray(group.members) ? group.members : [];
  const maxMembers = group.maxMembers ?? 0;

  if (variant === 'suggested') {
    return (
      <TouchableOpacity
        style={styles.suggestedCard}
        onPress={onPress}
        activeOpacity={0.85}
      >
        <Image
          source={group.avatarUrl ? { uri: group.avatarUrl } : require('../../assets/default-group.png')}
          style={styles.suggestedImage}
          defaultSource={require('../../assets/default-group.png')}
        />

        <View style={styles.suggestedInfo}>
          <View style={styles.suggestedNameRow}>
            <Text style={styles.suggestedName} numberOfLines={1}>
              {group.name}
            </Text>
            {group.isPrivate && (
              <Ionicons name="lock-closed" size={13} color={theme.colors.neutral[400]} />
            )}
          </View>

          <Text style={styles.suggestedDescription} numberOfLines={2}>
            {group.description || ''}
          </Text>

          <View style={styles.suggestedMeta}>
            <Ionicons name="people-outline" size={14} color={theme.colors.neutral[500]} />
            <Text style={styles.suggestedMetaText}>
              {members.length}{maxMembers > 0 ? `/${maxMembers}` : ''} membri
            </Text>
          </View>

          {interests.length > 0 && (
            <View style={styles.interestsRow}>
              {interests.slice(0, 2).map((interest) => (
                <View
                  key={typeof interest === 'object' ? interest.id : interest}
                  style={styles.interestTag}
                >
                  <Text style={styles.interestText}>
                    {typeof interest === 'object' ? interest.name : interest}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  }

  // Variante default: card orizzontale larga
  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <Image
        source={group.avatarUrl ? { uri: group.avatarUrl } : require('../../assets/default-group.png')}
        style={styles.avatar}
        defaultSource={require('../../assets/default-group.png')}
      />

      <View style={styles.info}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {group.name}
          </Text>
          {group.isPrivate && (
            <Ionicons name="lock-closed" size={14} color={theme.colors.neutral[400]} />
          )}
        </View>

        <Text style={styles.description} numberOfLines={2}>
          {group.description || ''}
        </Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="people-outline" size={14} color={theme.colors.neutral[500]} />
            <Text style={styles.metaText}>
              {members.length}{maxMembers > 0 ? `/${maxMembers}` : ''} membri
            </Text>
          </View>

          {interests.length > 0 && (
            <View style={styles.metaItem}>
              <Ionicons name="heart-outline" size={14} color={theme.colors.neutral[500]} />
              <Text style={styles.metaText} numberOfLines={1}>
                {interests
                  .slice(0, 2)
                  .map((i) => (typeof i === 'object' ? i.name : i))
                  .join(', ')}
              </Text>
            </View>
          )}
        </View>
      </View>

      <Ionicons name="chevron-forward" size={20} color={theme.colors.neutral[400]} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  // Variante default
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface.base,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing.md,
    ...theme.shadows.sm,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.neutral[200],
    marginRight: theme.spacing.md,
  },
  info: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  name: {
    fontSize: theme.typography.sizes.base,
    fontWeight: '700',
    color: theme.colors.text.primary,
    flex: 1,
  },
  description: {
    fontSize: theme.typography.sizes.sm,
    color: theme.colors.text.secondary,
    lineHeight: 18,
    marginBottom: 8,
  },
  metaRow: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    flexWrap: 'wrap',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.text.tertiary,
  },

  // Variante suggested
  suggestedCard: {
    width: 200,
    backgroundColor: theme.colors.surface.base,
    borderRadius: theme.borderRadius.xl,
    overflow: 'hidden',
    ...theme.shadows.md,
  },
  suggestedImage: {
    width: '100%',
    height: 110,
    backgroundColor: theme.colors.neutral[200],
  },
  suggestedInfo: {
    padding: theme.spacing.md,
  },
  suggestedNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  suggestedName: {
    fontSize: theme.typography.sizes.base,
    fontWeight: '700',
    color: theme.colors.text.primary,
    flex: 1,
  },
  suggestedDescription: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.text.secondary,
    lineHeight: 16,
    marginBottom: 8,
  },
  suggestedMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 8,
  },
  suggestedMetaText: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.text.tertiary,
  },
  interestsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  interestTag: {
    backgroundColor: theme.colors.primary[100] ?? 'rgba(108,92,231,0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.sm,
  },
  interestText: {
    fontSize: theme.typography.sizes.xs,
    color: theme.colors.primary[700] ?? '#6C5CE7',
    fontWeight: '500',
  },
});