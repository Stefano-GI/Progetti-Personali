import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { colors, spacing, borderRadius, typography, shadows } from '../../theme';

const { width, height } = Dimensions.get('window');

interface MapMarker {
  id: string;
  type: 'user' | 'event' | 'group';
  latitude: number;
  longitude: number;
  title: string;
  subtitle?: string;
  avatarUrl?: string;
  participants?: number;
}

export default function MapViewScreen({ navigation }: any) {
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'users' | 'events'>('all');
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);

  // Mock markers - in realtà verrebbero da geolocalizzazione reale
  const markers: MapMarker[] = [
    {
      id: '1',
      type: 'user',
      latitude: 40.8518,
      longitude: 14.2681,
      title: 'Marco Rossi',
      subtitle: 'Disponibile ora',
      avatarUrl: 'https://i.pravatar.cc/150?img=12',
    },
    {
      id: '2',
      type: 'event',
      latitude: 40.8528,
      longitude: 14.2691,
      title: 'Aperitivo Sunset',
      subtitle: 'Tra 2 ore',
      participants: 8,
    },
    {
      id: '3',
      type: 'user',
      latitude: 40.8508,
      longitude: 14.2671,
      title: 'Sofia Bianchi',
      subtitle: 'Online',
      avatarUrl: 'https://i.pravatar.cc/150?img=45',
    },
    {
      id: '4',
      type: 'group',
      latitude: 40.8538,
      longitude: 14.2701,
      title: 'Aperitivi Napoli',
      subtitle: '12 membri attivi',
      participants: 12,
    },
    {
      id: '5',
      type: 'event',
      latitude: 40.8498,
      longitude: 14.2661,
      title: 'Beach Volley',
      subtitle: 'In corso',
      participants: 15,
    },
  ];

  const filteredMarkers = markers.filter((marker) => {
    if (selectedFilter === 'users') return marker.type === 'user';
    if (selectedFilter === 'events') return marker.type === 'event' || marker.type === 'group';
    return true;
  });

  const getMarkerIcon = (type: MapMarker['type']) => {
    const iconMap = {
      user: 'person',
      event: 'calendar',
      group: 'people',
    };
    return iconMap[type];
  };

  const getMarkerColor = (type: MapMarker['type']) => {
    const colorMap = {
      user: colors.primary[500],
      event: colors.accent[500],
      group: colors.secondary[500],
    };
    return colorMap[type];
  };

  const handleMarkerPress = (marker: MapMarker) => {
    setSelectedMarker(marker);
  };

  const handleNavigateToDetail = () => {
    if (!selectedMarker) return;

    if (selectedMarker.type === 'user') {
      navigation.navigate('UserProfile', { userId: selectedMarker.id });
    } else if (selectedMarker.type === 'event') {
      navigation.navigate('EventDetail', { eventId: selectedMarker.id });
    } else if (selectedMarker.type === 'group') {
      navigation.navigate('GroupDetail', { groupId: selectedMarker.id });
    }
  };

  return (
    <View style={styles.container}>
      {/* Map Placeholder - In produzione usare react-native-maps */}
      <View style={styles.mapContainer}>
        <LinearGradient
          colors={['#E0F2FE', '#BFDBFE', '#93C5FD']}
          style={styles.mapGradient}
        >
          {/* Mock Map Markers */}
          {filteredMarkers.map((marker, index) => (
            <TouchableOpacity
              key={marker.id}
              style={[
                styles.mapMarker,
                {
                  left: `${20 + index * 15}%`,
                  top: `${30 + index * 10}%`,
                },
              ]}
              onPress={() => handleMarkerPress(marker)}
            >
              <View
                style={[
                  styles.markerCircle,
                  { backgroundColor: getMarkerColor(marker.type) },
                  selectedMarker?.id === marker.id && styles.markerSelected,
                ]}
              >
                {marker.avatarUrl ? (
                  <Image source={{ uri: marker.avatarUrl }} style={styles.markerAvatar} />
                ) : (
                  <Ionicons
                    name={getMarkerIcon(marker.type) as keyof typeof Ionicons.glyphMap}
                    size={20}
                    color="#fff"
                  />
                )}
              </View>
              {/* Pulse Animation */}
              <View style={[styles.markerPulse, { borderColor: getMarkerColor(marker.type) }]} />
            </TouchableOpacity>
          ))}

          {/* Center Location Icon */}
          <View style={styles.centerMarker}>
            <View style={styles.centerMarkerDot} />
          </View>
        </LinearGradient>
      </View>

      {/* Header Overlay */}
      <View style={styles.headerOverlay}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={colors.neutral[900]} />
        </TouchableOpacity>

        <View style={styles.searchBar}>
          <Ionicons name="search" size={20} color={colors.neutral[400]} />
          <Text style={styles.searchPlaceholder}>Cerca luoghi o persone...</Text>
        </View>

        <TouchableOpacity style={styles.layersButton}>
          <Ionicons name="layers-outline" size={24} color={colors.neutral[900]} />
        </TouchableOpacity>
      </View>

      {/* Filters */}
      <View style={styles.filtersOverlay}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersContent}
        >
          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'all' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('all')}
          >
            <Ionicons
              name="grid"
              size={16}
              color={selectedFilter === 'all' ? colors.primary[500] : colors.neutral[600]}
            />
            <Text
              style={[
                styles.filterText,
                selectedFilter === 'all' && styles.filterTextActive,
              ]}
            >
              Tutti
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'users' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('users')}
          >
            <Ionicons
              name="person"
              size={16}
              color={selectedFilter === 'users' ? colors.primary[500] : colors.neutral[600]}
            />
            <Text
              style={[
                styles.filterText,
                selectedFilter === 'users' && styles.filterTextActive,
              ]}
            >
              Utenti
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterChip, selectedFilter === 'events' && styles.filterChipActive]}
            onPress={() => setSelectedFilter('events')}
          >
            <Ionicons
              name="calendar"
              size={16}
              color={selectedFilter === 'events' ? colors.primary[500] : colors.neutral[600]}
            />
            <Text
              style={[
                styles.filterText,
                selectedFilter === 'events' && styles.filterTextActive,
              ]}
            >
              Eventi
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Selected Marker Details */}
      {selectedMarker && (
        <View style={styles.detailsCard}>
          <TouchableOpacity
            style={styles.detailsContent}
            onPress={handleNavigateToDetail}
          >
            {selectedMarker.avatarUrl ? (
              <Image
                source={{ uri: selectedMarker.avatarUrl }}
                style={styles.detailsAvatar}
              />
            ) : (
              <View
                style={[
                  styles.detailsIcon,
                  { backgroundColor: getMarkerColor(selectedMarker.type) },
                ]}
              >
                <Ionicons
                  name={getMarkerIcon(selectedMarker.type) as keyof typeof Ionicons.glyphMap}
                  size={24}
                  color="#fff"
                />
              </View>
            )}

            <View style={styles.detailsInfo}>
              <Text style={styles.detailsTitle}>{selectedMarker.title}</Text>
              <View style={styles.detailsSubtitleRow}>
                {selectedMarker.subtitle && (
                  <Text style={styles.detailsSubtitle}>{selectedMarker.subtitle}</Text>
                )}
                {selectedMarker.participants && (
                  <>
                    <View style={styles.detailsDot} />
                    <View style={styles.participantsTag}>
                      <Ionicons name="people" size={12} color={colors.neutral[600]} />
                      <Text style={styles.participantsText}>
                        {selectedMarker.participants}
                      </Text>
                    </View>
                  </>
                )}
              </View>
            </View>

            <Ionicons name="chevron-forward" size={24} color={colors.neutral[400]} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.closeButton}
            onPress={() => setSelectedMarker(null)}
          >
            <Ionicons name="close" size={20} color={colors.neutral[600]} />
          </TouchableOpacity>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actionsOverlay}>
        <TouchableOpacity style={styles.actionButton}>
          <LinearGradient
            colors={colors.gradients.warm}
            style={styles.actionButtonGradient}
          >
            <Ionicons name="navigate" size={24} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionButton}>
          <View style={styles.actionButtonWhite}>
            <Ionicons name="filter" size={24} color={colors.neutral[900]} />
          </View>
        </TouchableOpacity>
      </View>

      {/* Bottom Info */}
      <View style={styles.bottomInfo}>
        <View style={styles.infoRow}>
          <View style={styles.infoItem}>
            <View style={[styles.infoDot, { backgroundColor: colors.primary[500] }]} />
            <Text style={styles.infoText}>Utenti online</Text>
          </View>
          <View style={styles.infoItem}>
            <View style={[styles.infoDot, { backgroundColor: colors.accent[500] }]} />
            <Text style={styles.infoText}>Eventi attivi</Text>
          </View>
          <View style={styles.infoItem}>
            <View style={[styles.infoDot, { backgroundColor: colors.secondary[500] }]} />
            <Text style={styles.infoText}>Gruppi</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.light,
  },
  mapContainer: {
    flex: 1,
  },
  mapGradient: {
    flex: 1,
    position: 'relative',
  },
  mapMarker: {
    position: 'absolute',
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  markerCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    ...shadows.md,
  },
  markerSelected: {
    transform: [{ scale: 1.2 }],
  },
  markerAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  markerPulse: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    opacity: 0.3,
  },
  centerMarker: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 20,
    height: 20,
    marginLeft: -10,
    marginTop: -10,
    borderRadius: 10,
    backgroundColor: colors.primary[500],
    borderWidth: 3,
    borderColor: '#fff',
    ...shadows.md,
  },
  centerMarkerDot: {
    position: 'absolute',
    top: 6,
    left: 6,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
  },
  headerOverlay: {
    position: 'absolute',
    top: 60,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  backButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface.light,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.md,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    height: 48,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface.light,
    borderRadius: borderRadius.xl,
    ...shadows.md,
  },
  searchPlaceholder: {
    flex: 1,
    fontSize: typography.sizes.base,
    color: colors.neutral[400],
  },
  layersButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.surface.light,
    justifyContent: 'center',
    alignItems: 'center',
    ...shadows.md,
  },
  filtersOverlay: {
    position: 'absolute',
    top: 130,
    left: 0,
    right: 0,
  },
  filtersContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surface.light,
    ...shadows.sm,
  },
  filterChipActive: {
    backgroundColor: colors.primary[50],
  },
  filterText: {
    fontSize: typography.sizes.sm,
    fontWeight: typography.weights.medium,
    color: colors.neutral[600],
  },
  filterTextActive: {
    color: colors.primary[600],
    fontWeight: typography.weights.semibold,
  },
  detailsCard: {
    position: 'absolute',
    bottom: 100,
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.surface.light,
    borderRadius: borderRadius.xl,
    ...shadows.lg,
    overflow: 'hidden',
  },
  detailsContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
  },
  detailsAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    marginRight: spacing.md,
  },
  detailsIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing.md,
  },
  detailsInfo: {
    flex: 1,
  },
  detailsTitle: {
    fontSize: typography.sizes.lg,
    fontWeight: typography.weights.bold,
    color: colors.neutral[900],
    marginBottom: 4,
  },
  detailsSubtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  detailsSubtitle: {
    fontSize: typography.sizes.sm,
    color: colors.neutral[600],
  },
  detailsDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.neutral[400],
  },
  participantsTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  participantsText: {
    fontSize: typography.sizes.sm,
    color: colors.neutral[600],
  },
  closeButton: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.neutral[100],
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionsOverlay: {
    position: 'absolute',
    bottom: 100,
    right: spacing.lg,
    gap: spacing.md,
  },
  actionButton: {
    borderRadius: 28,
    overflow: 'hidden',
    ...shadows.lg,
  },
  actionButtonGradient: {
    width: 56,
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButtonWhite: {
    width: 56,
    height: 56,
    backgroundColor: colors.surface.light,
    justifyContent: 'center',
    alignItems: 'center',
  },
  bottomInfo: {
    position: 'absolute',
    bottom: 24,
    left: spacing.lg,
    right: spacing.lg,
    backgroundColor: colors.surface.light,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    ...shadows.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  infoDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  infoText: {
    fontSize: typography.sizes.xs,
    color: colors.neutral[700],
  },
});
