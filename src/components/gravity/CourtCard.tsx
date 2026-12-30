/**
 * CourtCard — Individual court card for the bottom sheet list.
 * Shows: activity state, court name, meta, friend presence, actions.
 */

import { memo, useCallback } from 'react';
import { View, Text, Pressable, Image, StyleSheet, Platform } from 'react-native';
import type { Court } from '@/types/court';

interface CourtCardProps {
  court: Court;
  onPress: (court: Court) => void;
}

export const CourtCard = memo(({ court, onPress }: CourtCardProps) => {
  const handlePress = useCallback(() => onPress(court), [court, onPress]);

  const { activePlayersNow, friendAvatars } = court.derived;
  const isActive = activePlayersNow > 0;
  const hasFriends = friendAvatars && friendAvatars.length > 0;
  const courtType = court.isIndoor ? 'Indoor' : 'Outdoor';
  const accessText = court.access?.sessionFee ? `$${court.access.sessionFee}/hr` : 'Free';

  return (
    <Pressable
      onPress={handlePress}
      style={({ pressed }) => [styles.container, pressed && styles.pressed]}
    >
      {/* Row 1: Activity dot + Name + Distance */}
      <View style={styles.headerRow}>
        <View style={styles.nameRow}>
          <View style={[styles.activityDot, isActive ? styles.dotActive : styles.dotInactive]} />
          <Text style={styles.courtName} numberOfLines={1}>
            {court.name}
          </Text>
        </View>
        <Text style={styles.distance}>--</Text>
      </View>

      {/* Row 2: Meta line */}
      <Text style={styles.meta}>
        {court.numberOfCourts} {court.numberOfCourts === 1 ? 'court' : 'courts'} · {courtType} · {accessText}
      </Text>

      {/* Row 3: Presence / Activity */}
      {hasFriends ? (
        <View style={styles.presenceRow}>
          {friendAvatars.slice(0, 3).map((uri, i) => (
            <Image
              key={i}
              source={{ uri }}
              style={[styles.avatar, i > 0 && styles.avatarOverlap]}
            />
          ))}
          <Text style={styles.presenceText}>
            {friendAvatars.length} {friendAvatars.length === 1 ? 'friend' : 'friends'}
            {activePlayersNow > friendAvatars.length
              ? ` +${activePlayersNow - friendAvatars.length} playing`
              : ' playing'}
          </Text>
        </View>
      ) : isActive ? (
        <Text style={styles.activityText}>{activePlayersNow} playing</Text>
      ) : (
        <Text style={styles.noActivity}>No activity</Text>
      )}
    </Pressable>
  );
});

CourtCard.displayName = 'CourtCard';

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 3,
      },
      android: { elevation: 1 },
    }),
  },
  pressed: {
    backgroundColor: '#F9FAFB',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  activityDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 8,
  },
  dotActive: {
    backgroundColor: '#F97316',
  },
  dotInactive: {
    backgroundColor: '#9CA3AF',
  },
  courtName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1F2937',
    flex: 1,
  },
  distance: {
    fontSize: 14,
    color: '#9CA3AF',
  },
  meta: {
    fontSize: 13,
    color: '#6B7280',
    marginTop: 4,
    marginLeft: 18,
  },
  presenceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    marginLeft: 18,
  },
  avatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#10B981',
    backgroundColor: '#E5E7EB',
  },
  avatarOverlap: {
    marginLeft: -8,
  },
  presenceText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#1F2937',
    marginLeft: 8,
  },
  activityText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#F97316',
    marginTop: 6,
    marginLeft: 18,
  },
  noActivity: {
    fontSize: 13,
    color: '#9CA3AF',
    marginTop: 6,
    marginLeft: 18,
  },
});
