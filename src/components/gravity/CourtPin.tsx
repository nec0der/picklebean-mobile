/**
 * CourtPin — Unified Pin System
 *
 * Single unified view (no map modes). 4 visual states:
 * 1. EMPTY — 16px gray dot (no players, no session)
 * 2. ACTIVE — 22px orange pulsing dot (anonymous players, no friends)
 * 3. FRIEND_ACTIVE — 28px avatar(s) + count pill (friends present)
 * 4. SCHEDULED_SESSION — 28px creator avatar + 12px clock badge (session planned, no one there yet)
 *
 * Rules:
 * - Tap → Court bottom sheet (NEVER user profile)
 * - Press scale: 96% (down, not up)
 * - Max 3 avatars visible in friend_active state
 * - Friend presence takes priority over anonymous activity
 */

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Platform, Image, Animated } from 'react-native';
import { Marker } from 'react-native-maps';
import { Clock } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import type { Court } from '@/types/court';

// =============================================================================
// DESIGN TOKENS
// =============================================================================

const COLORS = {
  DOT: '#9CA3AF',
  DOT_BORDER: '#FFFFFF',
  ACTIVE: '#F97316',
  BRAND: '#3B82F6',
} as const;

const SIZES = {
  DOT: 16,
  DOT_BORDER: 3,
  ACTIVE_DOT: 22,
  ACTIVE_DOT_BORDER: 3,
  AVATAR: 28,
  AVATAR_BORDER: 2.5,
  AVATAR_OVERLAP: 10,
  CLOCK_BADGE: 16,
  CLOCK_ICON: 9,
  COUNT_PILL_MIN_WIDTH: 22,
  COUNT_PILL_HEIGHT: 18,
  CONTAINER: 80,
} as const;

// =============================================================================
// UNIFIED STATE DERIVATION
// =============================================================================

type UnifiedPinState = 'empty' | 'active' | 'friend_active' | 'scheduled_session';

const deriveUnifiedState = (court: Court): UnifiedPinState => {
  const { activePlayersNow, hasActiveSession, friendAvatars, sessionCreatorAvatar } = court.derived;

  if (friendAvatars && friendAvatars.length > 0 && activePlayersNow > 0) {
    return 'friend_active';
  }

  if (activePlayersNow > 0) {
    return 'active';
  }

  if (hasActiveSession && sessionCreatorAvatar) {
    return 'scheduled_session';
  }

  return 'empty';
};

// =============================================================================
// EMPTY DOT — 16px gray dot, no animation
// =============================================================================

const EmptyDot = memo(() => (
  <View style={emptyStyles.container}>
    <View style={emptyStyles.dot} />
  </View>
));

EmptyDot.displayName = 'EmptyDot';

const emptyStyles = StyleSheet.create({
  container: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: SIZES.DOT,
    height: SIZES.DOT,
    borderRadius: SIZES.DOT / 2,
    backgroundColor: COLORS.DOT,
    borderWidth: SIZES.DOT_BORDER,
    borderColor: COLORS.DOT_BORDER,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.12,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
});

// =============================================================================
// ACTIVE DOT — 22px orange pulsing dot
// =============================================================================

interface ActiveDotProps {
  isSelected?: boolean;
}

const ActiveDot = memo(({ isSelected = false }: ActiveDotProps) => {
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.3, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 800, useNativeDriver: true }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  const pulseColor = isSelected ? COLORS.BRAND : COLORS.ACTIVE;

  return (
    <View style={activeStyles.container}>
      <Animated.View
        style={[
          activeStyles.pulseRing,
          {
            backgroundColor: pulseColor,
            transform: [{ scale: pulseAnim }],
            opacity: pulseAnim.interpolate({
              inputRange: [1, 1.3],
              outputRange: [0.4, 0],
            }),
          },
        ]}
      />
      <View style={activeStyles.dot} />
    </View>
  );
});

ActiveDot.displayName = 'ActiveDot';

const activeStyles = StyleSheet.create({
  container: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  pulseRing: {
    position: 'absolute',
    top: 6,
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  dot: {
    width: SIZES.ACTIVE_DOT,
    height: SIZES.ACTIVE_DOT,
    borderRadius: SIZES.ACTIVE_DOT / 2,
    borderWidth: SIZES.ACTIVE_DOT_BORDER,
    borderColor: COLORS.DOT_BORDER,
    backgroundColor: COLORS.ACTIVE,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.15,
        shadowRadius: 3,
      },
      android: { elevation: 3 },
    }),
  },
});

// =============================================================================
// FRIEND ACTIVE PIN — Avatar(s) + count pill
// =============================================================================

interface FriendActivePinProps {
  avatars: string[];
  totalCount: number;
  isSelected?: boolean;
}

const FriendActivePin = memo(({ avatars, totalCount, isSelected = false }: FriendActivePinProps) => {
  const displayAvatars = avatars.slice(0, 3);

  return (
    <View style={friendStyles.container}>
      <View style={friendStyles.avatarRow}>
        {displayAvatars.map((uri, index) => (
          <View
            key={index}
            style={[
              friendStyles.avatarContainer,
              {
                marginLeft: index > 0 ? -SIZES.AVATAR_OVERLAP : 0,
                zIndex: 3 - index,
              },
            ]}
          >
            {uri ? (
              <Image source={{ uri }} style={friendStyles.avatar} />
            ) : (
              <View style={friendStyles.placeholder} />
            )}
          </View>
        ))}
      </View>
      <View style={[friendStyles.countPill, isSelected && friendStyles.countPillSelected]}>
        <Text style={[friendStyles.countText, isSelected && friendStyles.countTextSelected]}>
          {totalCount}
        </Text>
      </View>
    </View>
  );
});

FriendActivePin.displayName = 'FriendActivePin';

const friendStyles = StyleSheet.create({
  container: {
    width: 70,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarContainer: {
    width: SIZES.AVATAR,
    height: SIZES.AVATAR,
    borderRadius: SIZES.AVATAR / 2,
    borderWidth: SIZES.AVATAR_BORDER,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: '#D1D5DB',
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
  avatar: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#D1D5DB',
  },
  countPill: {
    minWidth: SIZES.COUNT_PILL_MIN_WIDTH,
    height: SIZES.COUNT_PILL_HEIGHT,
    paddingHorizontal: 6,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.15,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1F2937',
  },
  countPillSelected: {
    backgroundColor: COLORS.BRAND,
  },
  countTextSelected: {
    color: '#FFFFFF',
  },
});

// =============================================================================
// SCHEDULED SESSION PIN — Creator avatar + clock badge
// =============================================================================

interface ScheduledSessionPinProps {
  avatarUri: string;
  isSelected?: boolean;
}

const ScheduledSessionPin = memo(({ avatarUri, isSelected = false }: ScheduledSessionPinProps) => (
  <View style={sessionStyles.container}>
    <View style={[sessionStyles.avatarContainer, isSelected && sessionStyles.avatarSelected]}>
      {avatarUri ? (
        <Image source={{ uri: avatarUri }} style={sessionStyles.avatar} />
      ) : (
        <View style={sessionStyles.placeholder} />
      )}
    </View>
    <View style={sessionStyles.clockBadge}>
      <Clock size={SIZES.CLOCK_ICON} color="#FFFFFF" strokeWidth={2.5} />
    </View>
  </View>
));

ScheduledSessionPin.displayName = 'ScheduledSessionPin';

const sessionStyles = StyleSheet.create({
  container: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarContainer: {
    width: SIZES.AVATAR,
    height: SIZES.AVATAR,
    borderRadius: SIZES.AVATAR / 2,
    borderWidth: SIZES.AVATAR_BORDER,
    borderColor: '#FFFFFF',
    overflow: 'hidden',
    backgroundColor: '#D1D5DB',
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
  avatarSelected: {
    borderColor: COLORS.BRAND,
  },
  avatar: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#D1D5DB',
  },
  clockBadge: {
    position: 'absolute',
    bottom: 4,
    right: 4,
    width: SIZES.CLOCK_BADGE,
    height: SIZES.CLOCK_BADGE,
    borderRadius: SIZES.CLOCK_BADGE / 2,
    backgroundColor: COLORS.BRAND,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.2,
        shadowRadius: 2,
      },
      android: { elevation: 3 },
    }),
  },
});

// =============================================================================
// COURT PIN COMPONENT
// =============================================================================

interface CourtPinProps {
  court: Court;
  isSelected: boolean;
  onPress: () => void;
}

export const CourtPin = memo(({ court, isSelected, onPress }: CourtPinProps) => {
  const pinState = deriveUnifiedState(court);
  const { activePlayersNow, friendAvatars = [], sessionCreatorAvatar } = court.derived;

  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setIsReady(true), 150);
    return () => clearTimeout(timer);
  }, []);

  const handlePress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  }, [onPress]);

  const renderContent = (): React.ReactNode => {
    switch (pinState) {
      case 'empty':
        return <EmptyDot />;
      case 'active':
        return <ActiveDot isSelected={isSelected} />;
      case 'friend_active':
        return (
          <FriendActivePin
            avatars={friendAvatars}
            totalCount={activePlayersNow}
            isSelected={isSelected}
          />
        );
      case 'scheduled_session':
        return (
          <ScheduledSessionPin
            avatarUri={sessionCreatorAvatar || ''}
            isSelected={isSelected}
          />
        );
    }
  };

  return (
    <Marker
      coordinate={{ latitude: court.latitude, longitude: court.longitude }}
      onPress={handlePress}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={!isReady}
    >
      <View style={styles.container}>
        {renderContent()}
      </View>
    </Marker>
  );
});

CourtPin.displayName = 'CourtPin';

const styles = StyleSheet.create({
  container: {
    width: SIZES.CONTAINER,
    height: SIZES.CONTAINER,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export type { CourtPinProps, UnifiedPinState };
