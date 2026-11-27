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
import { User, CompatibilityScore } from '@types';
import { theme } from '@theme';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - theme.spacing.md * 3) / 2;

interface UserCardProps {
  user: User;
  compatibility?: CompatibilityScore;
  onPress: () => void;
  variant?: 'grid' | 'list';
}

export const UserCard: React.FC<UserCardProps> = ({
  user,
  compatibility,
  onPress,
  variant = 'grid',
}) => {
  if (variant === 'list') {
    return (
      <TouchableOpacity
        style={styles.listCard}
        onPress={onPress}
        activeOpacity={0.8}
      >
        <Image
          source={user.avatarUrl ? { uri: user.avatarUrl } : require('../../assets/default-avatar.png')}
          style={styles.listAvatar}
          defaultSource={require('../../assets/default-avatar.png')}
        />
        <View style={styles.listInfo}>
          <Text style={styles.listName}>{user.displayName}</Text>
          <Text style={styles.listBio} numberOfLines={1}>
            {user.bio || 'Nuovo su OutCircle'}
          </Text>
          <View style={styles.listInterests}>
            {(Array.isArray(user.interests) ? user.interests : []).slice(0, 3).map((interest, index) => (
              <View key={typeof interest === 'object' ? interest.id : index} style={[styles.interestTag, index > 0 && { marginLeft: theme.spacing.xs - 2 }]}>
                <Text style={styles.interestText}>{typeof interest === 'object' ? interest.name : interest}</Text>
              </View>
            ))}
          </View>
        </View>
        {compatibility && (
          <View style={styles.compatibilityBadge}>
            <Text style={styles.compatibilityText}>
              {compatibility.overall}%
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      style={styles.gridCard}
      onPress={onPress}
      activeOpacity={0.9}
    >
      <Image
        source={user.avatarUrl ? { uri: user.avatarUrl } : require('../../assets/default-avatar.png')}
        style={styles.gridImage}
        defaultSource={require('../../assets/default-avatar.png')}
      />
      
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.8)']}
        style={styles.gradient}
      >
        {compatibility && (
          <View style={styles.gridCompatibilityBadge}>
            <Text style={styles.gridCompatibilityText}>
              {compatibility.overall}%
            </Text>
          </View>
        )}
        
        <View style={styles.gridInfo}>
          <Text style={styles.gridName}>{user.displayName}</Text>
          <Text style={styles.gridAge}>{user.age} anni</Text>
          
          {Array.isArray(user.interests) && user.interests.length > 0 && (
            <View style={styles.gridInterests}>
              {user.interests.slice(0, 2).map((interest, index) => (
                <View key={typeof interest === 'object' ? interest.id : index} style={[styles.gridInterestTag, index > 0 && { marginLeft: theme.spacing.xs - 2 }]}>
                  <Text style={styles.gridInterestText}>{typeof interest === 'object' ? interest.name : interest}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </LinearGradient>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  // Grid variant
  gridCard: {
    width: CARD_WIDTH,
    height: CARD_WIDTH * 1.3,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    backgroundColor: theme.colors.surface.light,
    ...theme.shadows.md,
  },
  gridImage: {
    width: '100%',
    height: '100%',
    position: 'absolute',
  },
  gradient: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: theme.spacing.sm,
  },
  gridCompatibilityBadge: {
    position: 'absolute',
    top: theme.spacing.sm,
    right: theme.spacing.sm,
    backgroundColor: theme.colors.accent[500],
    borderRadius: theme.borderRadius.full,
    paddingVertical: theme.spacing.xs - 2,
    paddingHorizontal: theme.spacing.sm,
  },
  gridCompatibilityText: {
    color: '#FFFFFF',
    fontSize: theme.typography.sizes.xs,
    fontWeight: '700',
  },
  gridInfo: {
    // gap removed
  },
  gridName: {
    color: '#FFFFFF',
    fontSize: theme.typography.sizes.base,
    fontWeight: '700',
    marginBottom: theme.spacing.xs - 2,
  },
  gridAge: {
    color: '#FFFFFF',
    fontSize: theme.typography.sizes.sm,
    opacity: 0.9,
    marginBottom: theme.spacing.xs - 2,
  },
  gridInterests: {
    flexDirection: 'row',
    marginTop: theme.spacing.xs - 2,
  },
  gridInterestTag: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingVertical: 2,
    paddingHorizontal: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  gridInterestText: {
    color: '#FFFFFF',
    fontSize: theme.typography.sizes.xs,
    fontWeight: '500',
  },

  // List variant
  listCard: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface.light,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.sm,
    ...theme.shadows.sm,
    alignItems: 'center',
  },
  listAvatar: {
    width: 60,
    height: 60,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.neutral[200],
  },
  listInfo: {
    flex: 1,
    marginLeft: theme.spacing.sm,
  },
  listName: {
    fontSize: theme.typography.sizes.base,
    fontWeight: '600',
    color: theme.colors.neutral[900],
    marginBottom: theme.spacing.xs - 2,
  },
  listBio: {
    fontSize: theme.typography.sizes.sm,
    color: theme.colors.neutral[600],
    marginBottom: theme.spacing.xs - 2,
  },
  listInterests: {
    flexDirection: 'row',
  },
  interestTag: {
    backgroundColor: theme.colors.primary[100],
    paddingVertical: 2,
    paddingHorizontal: theme.spacing.xs,
    borderRadius: theme.borderRadius.sm,
  },
  interestText: {
    color: theme.colors.primary[700],
    fontSize: theme.typography.sizes.xs,
    fontWeight: '500',
  },
  compatibilityBadge: {
    backgroundColor: theme.colors.accent[500],
    borderRadius: theme.borderRadius.full,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: theme.spacing.sm,
  },
  compatibilityText: {
    color: '#FFFFFF',
    fontSize: theme.typography.sizes.sm,
    fontWeight: '700',
  },
});