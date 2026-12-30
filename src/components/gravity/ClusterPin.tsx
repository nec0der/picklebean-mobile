/**
 * ClusterPin — Unified Cluster Visualization
 *
 * Single design (no map modes). Visual:
 * - 32px circle: green if any court active, gray if all empty
 * - White number inside = court count
 * - If friend present in any clustered court: 28px avatar overlapping at top-right
 *
 * Rules:
 * - Tap → zooms into cluster (handled by parent)
 * - Medium haptic on press
 */

import { memo, useCallback, useState, useEffect } from 'react';
import { View, Text, StyleSheet, Platform, Image } from 'react-native';
import { Marker } from 'react-native-maps';
import * as Haptics from 'expo-haptics';
import type { CourtCluster } from '@/lib/clustering';

// =============================================================================
// DESIGN TOKENS
// =============================================================================

const COLORS = {
  ACTIVE: '#F97316',
  INACTIVE: '#9CA3AF',
  WHITE: '#FFFFFF',
  TEXT_WHITE: '#FFFFFF',
  AVATAR_BG: '#D1D5DB',
} as const;

const SIZES = {
  CIRCLE: 32,
  CIRCLE_BORDER: 3,
  AVATAR: 28,
  AVATAR_BORDER: 2.5,
  CONTAINER: 56,
} as const;

// =============================================================================
// UNIFIED CLUSTER COMPONENT
// =============================================================================

interface ClusterPinProps {
  cluster: CourtCluster;
  latitudeDelta?: number;
  isSelected?: boolean;
  onPress: () => void;
}

export const ClusterPin = memo(({ cluster, latitudeDelta = 0.05, isSelected = false, onPress }: ClusterPinProps) => {
  // Scale circle: 36px at city zoom, 32px at neighborhood/court zoom
  const circleSize = latitudeDelta > 0.05 ? 36 : 32;
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 150);
    return () => clearTimeout(timer);
  }, []);

  const handlePress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onPress();
  }, [onPress]);

  // Determine if any court in the cluster has active players
  const hasActivity = cluster.totalPlayers > 0;
  const circleColor = hasActivity ? COLORS.ACTIVE : COLORS.INACTIVE;

  // Find first friend avatar across all clustered courts
  const friendAvatar = cluster.courts.reduce<string | null>((found, court) => {
    if (found) return found;
    const avatars = court.derived.friendAvatars;
    return avatars && avatars.length > 0 ? avatars[0] : null;
  }, null);

  return (
    <Marker
      coordinate={{ latitude: cluster.latitude, longitude: cluster.longitude }}
      onPress={handlePress}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={!isReady}
    >
      <View style={styles.container}>
        {/* Main circle with court count — size scales with zoom */}
        <View style={[
          styles.circle,
          {
            backgroundColor: circleColor,
            width: circleSize,
            height: circleSize,
            borderRadius: circleSize / 2,
          },
        ]}>
          <Text style={styles.countText}>{cluster.courts.length}</Text>
        </View>

        {/* Friend avatar overlay at top-right */}
        {friendAvatar && (
          <View style={styles.avatarOverlay}>
            <Image source={{ uri: friendAvatar }} style={styles.avatar} />
          </View>
        )}
      </View>
    </Marker>
  );
});

ClusterPin.displayName = 'ClusterPin';

// =============================================================================
// STYLES
// =============================================================================

const styles = StyleSheet.create({
  container: {
    width: SIZES.CONTAINER,
    height: SIZES.CONTAINER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: SIZES.CIRCLE,
    height: SIZES.CIRCLE,
    borderRadius: SIZES.CIRCLE / 2,
    borderWidth: SIZES.CIRCLE_BORDER,
    borderColor: COLORS.WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 3,
      },
      android: { elevation: 4 },
    }),
  },
  countText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.TEXT_WHITE,
  },
  avatarOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: SIZES.AVATAR,
    height: SIZES.AVATAR,
    borderRadius: SIZES.AVATAR / 2,
    borderWidth: SIZES.AVATAR_BORDER,
    borderColor: COLORS.WHITE,
    overflow: 'hidden',
    backgroundColor: COLORS.AVATAR_BG,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.2,
        shadowRadius: 3,
      },
      android: { elevation: 5 },
    }),
  },
  avatar: {
    width: '100%',
    height: '100%',
  },
});

export type { ClusterPinProps };
