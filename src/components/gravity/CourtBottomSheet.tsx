/**
 * CourtBottomSheet V1 - LOCKED DESIGN CONTRACT
 *
 * PURPOSE: Answer "Is this court a good choice for me right now?"
 *
 * SECTIONS (STRICT ORDER):
 * 1. Court Identity - name + location + type
 * 2. Live Presence - MOST IMPORTANT (avatars, no numbers)
 * 3. Primary Actions - MAX 2 buttons
 * 4. Near-Future Context - optional upcoming
 *
 * HARD NOs:
 * - No player counts/numbers
 * - No skill levels
 * - No ratings
 * - No reviews
 * - No booking
 * - No organizer tools
 */

import { memo, useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Animated,
  PanResponder,
  Platform,
  Image,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import type { Court } from '@/types/court';
import type { CourtPresenceWithDisplay } from '@/types/presence';

// =============================================================================
// DESIGN TOKENS (LOCKED)
// =============================================================================

const SPACING = {
  MICRO: 4,
  TIGHT: 8,
  DEFAULT: 16,
  RELAXED: 24,
  SECTION: 20,
} as const;

const COLORS = {
  TEXT_PRIMARY: '#1F2937',
  TEXT_SECONDARY: '#6B7280',
  TEXT_TERTIARY: '#9CA3AF',
  ACCENT: '#3B82F6',
  SURFACE: '#FFFFFF',
  SURFACE_SUBTLE: '#F9FAFB',
  DIVIDER: '#E5E7EB',
  GREEN: '#10B981',
  RED: '#EF4444',
} as const;

const SHEET_HEIGHT = 340;

// =============================================================================
// PRESENCE AVATAR ROW (solid = present, ring = incoming)
// =============================================================================

interface PresenceAvatarRowProps {
  presenceList: CourtPresenceWithDisplay[];
}

const PresenceAvatarRow = memo(({ presenceList }: PresenceAvatarRowProps) => {
  const display = presenceList.slice(0, 4);
  if (display.length === 0) return null;

  return (
    <View style={avatarStyles.row}>
      {display.map((p, index) => {
        const isIncoming = p.displayType === 'incoming';
        const minutesLeft = Math.round((p.activatesAt.toMillis() - Date.now()) / 60_000);

        return (
          <View
            key={p.userId}
            style={[
              avatarStyles.wrapper,
              { marginLeft: index > 0 ? -8 : 0, zIndex: 4 - index },
            ]}
          >
            <View
              style={[
                avatarStyles.container,
                isIncoming ? avatarStyles.incomingBorder : avatarStyles.presentBorder,
              ]}
            >
              {p.photoURL ? (
                <Image source={{ uri: p.photoURL }} style={avatarStyles.image} />
              ) : (
                <View style={avatarStyles.placeholder} />
              )}
            </View>
            {isIncoming && minutesLeft > 0 && (
              <Text style={avatarStyles.incomingLabel}>~{minutesLeft}m</Text>
            )}
          </View>
        );
      })}
    </View>
  );
});

PresenceAvatarRow.displayName = 'PresenceAvatarRow';

const avatarStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    marginTop: SPACING.TIGHT,
    alignItems: 'flex-end',
  },
  wrapper: {
    alignItems: 'center',
  },
  container: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    backgroundColor: COLORS.DIVIDER,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.1,
        shadowRadius: 2,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  presentBorder: {
    borderColor: COLORS.GREEN,
  },
  incomingBorder: {
    borderColor: COLORS.TEXT_TERTIARY,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#E5E7EB',
  },
  incomingLabel: {
    fontSize: 10,
    color: COLORS.TEXT_TERTIARY,
    marginTop: 2,
  },
});

// =============================================================================
// ACTIVITY STATE DERIVATION
// =============================================================================

type ActivityState = 'empty' | 'presence' | 'session';

interface ActivityInfo {
  state: ActivityState;
  text: string;
  subtext?: string;
  avatars: CourtPresenceWithDisplay[];
  sessionAvatars?: string[];
}

/**
 * Build "Sarah, Jenny, and 6 others" text from presence display names
 */
const buildPresenceText = (presenceList: CourtPresenceWithDisplay[]): string => {
  const names = presenceList
    .filter(p => p.displayType === 'present' && p.displayName)
    .map(p => p.displayName);

  if (names.length === 0) return 'People here';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;

  const othersCount = names.length - 2;
  const otherWord = othersCount === 1 ? 'other' : 'others';
  return `${names[0]}, ${names[1]}, and ${othersCount} ${otherWord}`;
};

/**
 * Get today's operating hours from court data
 */
const getTodayHours = (court: Court): string | null => {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
  const today = days[new Date().getDay()];
  const hours = court.operatingHours?.[today];
  if (!hours) return null;

  // Convert "22:00" → "10:00 PM"
  const formatTime = (time: string): string => {
    const [h, m] = time.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return m === 0 ? `${hour12} ${period}` : `${hour12}:${String(m).padStart(2, '0')} ${period}`;
  };

  return `Open until ${formatTime(hours.close)}`;
};

/**
 * Build amenities string from court data
 */
const buildAmenities = (court: Court): string => {
  const parts: string[] = [];
  if (court.lighting?.available) parts.push('Lit courts');
  if (court.amenities?.restrooms) parts.push('Restrooms');
  if (court.amenities?.waterFountain) parts.push('Water');
  if (court.amenities?.parking?.available) {
    parts.push(court.access?.sessionFee ? 'Parking' : 'Free parking');
  }
  return parts.join(' · ');
};

const deriveActivityInfo = (
  court: Court,
  presenceList: CourtPresenceWithDisplay[]
): ActivityInfo => {
  const { hasActiveSession, sessionAvatars } = court.derived;

  // Session wins when active
  if (hasActiveSession && sessionAvatars && sessionAvatars.length > 0) {
    return {
      state: 'session',
      text: 'Session happening',
      subtext: 'Active now',
      avatars: [],
      sessionAvatars,
    };
  }

  const anyPresence = presenceList.length > 0;

  if (anyPresence) {
    return {
      state: 'presence',
      text: buildPresenceText(presenceList),
      avatars: presenceList,
    };
  }

  return {
    state: 'empty',
    text: 'No activity right now',
    avatars: [],
  };
};

// =============================================================================
// HELPERS
// =============================================================================

function formatMinutesLeft(timestampMs: number): string {
  const diff = Math.max(0, Math.round((timestampMs - Date.now()) / 60_000));
  return `${diff}m`;
}

// =============================================================================
// COMPONENT
// =============================================================================

interface CourtBottomSheetProps {
  court: Court | null;
  onClose: () => void;
  presenceList: CourtPresenceWithDisplay[];
  isCurrentUserPresent: boolean;
  myPresence: CourtPresenceWithDisplay | null;
  followersCount: number;
  isCheckingIn: boolean;
  onCheckIn: () => void;
  onLeave: () => void;
  onSchedule: () => void;
}

export const CourtBottomSheet = memo(({
  court,
  onClose,
  presenceList,
  isCurrentUserPresent,
  myPresence,
  followersCount,
  isCheckingIn,
  onCheckIn,
  onLeave,
  onSchedule,
}: CourtBottomSheetProps) => {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(SHEET_HEIGHT)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  // Reward text shown 3s after first check-in confirmation
  const [checkInConfirmation, setCheckInConfirmation] = useState<string | null>(null);
  const prevMyPresenceRef = useRef<CourtPresenceWithDisplay | null>(null);

  useEffect(() => {
    const wasNull = prevMyPresenceRef.current === null;
    const isNowPresent = myPresence !== null;
    if (wasNull && isNowPresent && court) {
      const msg =
        followersCount > 0
          ? `Your ${followersCount} follower${followersCount === 1 ? '' : 's'} can now see you at ${court.name}`
          : 'Check in to let your friends know you\'re here';
      setCheckInConfirmation(msg);
      const timer = setTimeout(() => setCheckInConfirmation(null), 3000);
      prevMyPresenceRef.current = myPresence;
      return () => clearTimeout(timer);
    }
    prevMyPresenceRef.current = myPresence;
  }, [myPresence, followersCount, court]);

  // Reset confirmation when court changes
  useEffect(() => {
    setCheckInConfirmation(null);
    prevMyPresenceRef.current = null;
  }, [court?.id]);

  // ==========================================================================
  // PAN RESPONDER - Swipe down to dismiss
  // ==========================================================================
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gestureState) => gestureState.dy > 10,
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy > 0) {
          translateY.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy > 80 || gestureState.vy > 0.5) {
          onClose();
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            friction: 8,
            tension: 100,
            useNativeDriver: true,
          }).start();
        }
      },
    })
  ).current;

  // ==========================================================================
  // ANIMATION - Gentle fade/slide
  // ==========================================================================
  useEffect(() => {
    if (court) {
      Animated.parallel([
        Animated.spring(translateY, {
          toValue: 0,
          friction: 8,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(translateY, {
          toValue: SHEET_HEIGHT,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [court, translateY, opacity]);

  // ==========================================================================
  // ACTION HANDLERS
  // ==========================================================================
  const handleCheckIn = useCallback(async () => {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onCheckIn();
  }, [onCheckIn]);

  const handleLeave = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onLeave();
  }, [onLeave]);

  const handleSchedule = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSchedule();
  }, [onSchedule]);

  // ==========================================================================
  // RENDER
  // ==========================================================================
  if (!court) return null;

  const activityInfo = deriveActivityInfo(court, presenceList);
  const courtType = court.isIndoor ? 'Indoor' : 'Outdoor';
  const location = 'Chicago';

  // Checked-in state: user has a presence record (present or incoming)
  const isCheckedIn = myPresence !== null;
  const isIncoming = myPresence?.displayType === 'incoming';

  // Status badge text for checked-in state
  let checkedInBadgeText = '';
  if (myPresence) {
    if (isCurrentUserPresent) {
      const minsLeft = formatMinutesLeft(myPresence.expiresAt.toMillis());
      checkedInBadgeText = `Here · ${minsLeft}`;
    } else {
      const minsToActivate = formatMinutesLeft(myPresence.activatesAt.toMillis());
      checkedInBadgeText = `Heading over · ~${minsToActivate}`;
    }
  }

  return (
    <Animated.View
      style={[
        styles.container,
        {
          transform: [{ translateY }],
          opacity,
          paddingBottom: insets.bottom + SPACING.DEFAULT,
        },
      ]}
      {...panResponder.panHandlers}
    >
      {/* ================================================================== */}
      {/* DRAG HANDLE                                                        */}
      {/* ================================================================== */}
      <View style={styles.handleContainer}>
        <View style={styles.handle} />
      </View>

      <View style={styles.content}>
        {/* ================================================================ */}
        {/* SECTION 1: COURT IDENTITY                                        */}
        {/* ================================================================ */}
        <View style={styles.section}>
          <Text style={styles.courtName}>{court.name}</Text>
          <Text style={styles.courtLocation}>
            {location} · {courtType}
          </Text>
        </View>

        {/* ================================================================ */}
        {/* SECTION 2: LIVE PRESENCE (MOST IMPORTANT)                        */}
        {/* ================================================================ */}
        <View style={styles.section}>
          <View style={styles.activityRow}>
            <View
              style={[
                styles.activityDot,
                activityInfo.state === 'empty'
                  ? styles.activityDotInactive
                  : styles.activityDotActive,
              ]}
            />
            <View style={styles.activityText}>
              <Text style={styles.activityPrimary}>{activityInfo.text}</Text>
              {activityInfo.subtext && (
                <Text style={styles.activitySecondary}>{activityInfo.subtext}</Text>
              )}
            </View>
          </View>

          {/* Presence avatars (solid = present, ring = incoming) */}
          {activityInfo.avatars.length > 0 && (
            <PresenceAvatarRow presenceList={activityInfo.avatars} />
          )}

          {/* Session avatars (from sessionAvatars field) */}
          {activityInfo.state === 'session' && activityInfo.sessionAvatars && activityInfo.sessionAvatars.length > 0 && (
            <View style={avatarStyles.row}>
              {activityInfo.sessionAvatars.slice(0, 4).map((uri, index) => (
                <View
                  key={index}
                  style={[
                    avatarStyles.container,
                    avatarStyles.presentBorder,
                    { marginLeft: index > 0 ? -8 : 0, zIndex: 4 - index },
                  ]}
                >
                  {uri ? (
                    <Image source={{ uri }} style={avatarStyles.image} />
                  ) : (
                    <View style={avatarStyles.placeholder} />
                  )}
                </View>
              ))}
            </View>
          )}

          {/* Enriched empty state — court info when no activity */}
          {activityInfo.state === 'empty' && (
            <View style={styles.emptyDetails}>
              <Text style={styles.emptyDetailText}>
                {court.numberOfCourts} {court.numberOfCourts === 1 ? 'court' : 'courts'}
              </Text>
              {getTodayHours(court) && (
                <Text style={styles.emptyDetailText}>{getTodayHours(court)}</Text>
              )}
              {buildAmenities(court) !== '' && (
                <Text style={styles.emptyDetailText}>{buildAmenities(court)}</Text>
              )}
            </View>
          )}

          {/* Reward confirmation text (3s after check-in) */}
          {checkInConfirmation && (
            <Text style={styles.confirmationText}>{checkInConfirmation}</Text>
          )}
        </View>

        {/* ================================================================ */}
        {/* SECTION 3: PRIMARY ACTIONS                                       */}
        {/* ================================================================ */}
        {isCheckedIn ? (
          // Checked-in state: status badge + Leave + Schedule
          <View style={styles.section}>
            <View style={styles.checkedInBadge}>
              <View style={styles.checkedInDot} />
              <Text style={styles.checkedInText}>{checkedInBadgeText}</Text>
            </View>
            <View style={styles.actionsRow}>
              <Pressable
                style={[styles.actionButton, styles.leaveButton]}
                onPress={handleLeave}
              >
                <Text style={[styles.actionButtonText, styles.leaveButtonText]}>Leave</Text>
              </Pressable>
              <Pressable
                style={[styles.actionButton, styles.actionButtonPrimary]}
                onPress={handleSchedule}
              >
                <Text style={[styles.actionButtonText, styles.actionButtonTextPrimary]}>
                  Schedule
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          // Default state: Check In + Schedule (two equal buttons)
          <View style={styles.section}>
            <View style={styles.actionsRow}>
              <Pressable
                style={[styles.actionButton, styles.checkInButton, isCheckingIn && styles.buttonDisabled]}
                onPress={handleCheckIn}
                disabled={isCheckingIn}
              >
                <Text style={[styles.actionButtonText, styles.checkInButtonText]}>Check In</Text>
              </Pressable>
              <Pressable
                style={[styles.actionButton, styles.actionButtonPrimary]}
                onPress={handleSchedule}
              >
                <Text style={[styles.actionButtonText, styles.actionButtonTextPrimary]}>
                  Schedule
                </Text>
              </Pressable>
            </View>
            <Text style={styles.autoClearText}>Check-in auto-clears in ~90 min.</Text>
          </View>
        )}

        {/* ================================================================ */}
        {/* SECTION 4: NEAR-FUTURE CONTEXT (Optional)                        */}
        {/* TODO: Add when upcoming session data is available                */}
        {/* ================================================================ */}
      </View>
    </Animated.View>
  );
});

CourtBottomSheet.displayName = 'CourtBottomSheet';

// =============================================================================
// STYLES
// =============================================================================

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.SURFACE,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: SPACING.TIGHT,
    paddingHorizontal: SPACING.DEFAULT,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: {
        elevation: 16,
      },
    }),
  },

  // Drag handle
  handleContainer: {
    alignItems: 'center',
    paddingVertical: SPACING.TIGHT,
  },
  handle: {
    width: 36,
    height: 4,
    backgroundColor: COLORS.DIVIDER,
    borderRadius: 2,
  },

  // Content
  content: {
    paddingVertical: SPACING.TIGHT,
  },
  section: {
    marginBottom: SPACING.SECTION,
  },

  // Section 1: Court Identity
  courtName: {
    fontSize: 22,
    fontWeight: '600',
    color: COLORS.TEXT_PRIMARY,
    letterSpacing: -0.3,
  },
  courtLocation: {
    fontSize: 15,
    color: COLORS.TEXT_SECONDARY,
    marginTop: SPACING.MICRO,
  },

  // Section 2: Live Presence
  activityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  activityDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 5,
    marginRight: SPACING.TIGHT,
  },
  activityDotActive: {
    backgroundColor: COLORS.GREEN,
  },
  activityDotInactive: {
    backgroundColor: COLORS.TEXT_TERTIARY,
  },
  activityText: {
    flex: 1,
  },
  activityPrimary: {
    fontSize: 16,
    fontWeight: '500',
    color: COLORS.TEXT_PRIMARY,
  },
  activitySecondary: {
    fontSize: 14,
    color: COLORS.TEXT_SECONDARY,
    marginTop: 2,
  },
  confirmationText: {
    fontSize: 13,
    color: COLORS.GREEN,
    marginTop: SPACING.TIGHT,
    fontWeight: '500',
  },

  // Enriched empty state
  emptyDetails: {
    marginTop: SPACING.TIGHT,
    gap: 2,
  },
  emptyDetailText: {
    fontSize: 13,
    color: COLORS.TEXT_SECONDARY,
  },

  // Section 3: Actions
  checkInButton: {
    backgroundColor: COLORS.GREEN,
    borderColor: COLORS.GREEN,
  },
  checkInButtonText: {
    color: '#FFFFFF',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  autoClearText: {
    fontSize: 12,
    color: COLORS.TEXT_TERTIARY,
    textAlign: 'center',
    marginTop: SPACING.TIGHT,
  },

  // Section 3: Actions — generic row
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.TIGHT,
    marginTop: SPACING.TIGHT,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: COLORS.SURFACE_SUBTLE,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.DIVIDER,
  },
  actionButtonPrimary: {
    backgroundColor: COLORS.ACCENT,
    borderColor: COLORS.ACCENT,
  },
  actionButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.TEXT_PRIMARY,
  },
  actionButtonTextPrimary: {
    color: '#FFFFFF',
  },

  // Checked-in state
  checkedInBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: 8,
    paddingHorizontal: SPACING.DEFAULT,
    paddingVertical: SPACING.TIGHT,
    alignSelf: 'flex-start',
  },
  checkedInDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.GREEN,
    marginRight: SPACING.TIGHT,
  },
  checkedInText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#065F46',
  },
  leaveButton: {
    borderColor: COLORS.RED,
  },
  leaveButtonText: {
    color: COLORS.RED,
  },
});

export type { CourtBottomSheetProps };
