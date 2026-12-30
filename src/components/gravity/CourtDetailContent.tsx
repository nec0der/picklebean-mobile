/**
 * CourtDetailContent — Court detail view for use inside CourtListSheet.
 * Replicates CourtBottomSheet's inner layout without the animation wrapper.
 */

import { memo, useCallback, useState, useEffect, useRef } from 'react';
import { View, Text, Pressable, Image, StyleSheet, Platform } from 'react-native';
import { ChevronLeft } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import type { Court } from '@/types/court';
import type { CourtPresenceWithDisplay } from '@/types/presence';

interface CourtDetailContentProps {
  court: Court;
  presenceList: CourtPresenceWithDisplay[];
  isCurrentUserPresent: boolean;
  myPresence: CourtPresenceWithDisplay | null;
  followersCount: number;
  isCheckingIn: boolean;
  onCheckIn: () => void;
  onLeave: () => void;
  onSchedule: () => void;
  onBack: () => void;
}

const buildPresenceText = (list: CourtPresenceWithDisplay[]): string => {
  const names = list.filter(p => p.displayType === 'present' && p.displayName).map(p => p.displayName);
  if (names.length === 0) return 'People here';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names[0]}, ${names[1]}, and ${names.length - 2} ${names.length - 2 === 1 ? 'other' : 'others'}`;
};

const getTodayHours = (court: Court): string | null => {
  const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;
  const today = days[new Date().getDay()];
  const hours = court.operatingHours?.[today];
  if (!hours) return null;
  const formatTime = (time: string): string => {
    const [h, m] = time.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return m === 0 ? `${hour12} ${period}` : `${hour12}:${String(m).padStart(2, '0')} ${period}`;
  };
  return `Open until ${formatTime(hours.close)}`;
};

export const CourtDetailContent = memo(({
  court,
  presenceList,
  isCurrentUserPresent,
  myPresence,
  followersCount,
  isCheckingIn,
  onCheckIn,
  onLeave,
  onSchedule,
  onBack,
}: CourtDetailContentProps) => {
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const prevRef = useRef<CourtPresenceWithDisplay | null>(null);

  useEffect(() => {
    if (prevRef.current === null && myPresence !== null && court) {
      const msg = followersCount > 0
        ? `Your ${followersCount} follower${followersCount === 1 ? '' : 's'} can now see you at ${court.name}`
        : "Check in to let your friends know you're here";
      setConfirmation(msg);
      const timer = setTimeout(() => setConfirmation(null), 3000);
      prevRef.current = myPresence;
      return () => clearTimeout(timer);
    }
    prevRef.current = myPresence;
  }, [myPresence, followersCount, court]);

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

  const anyPresence = presenceList.length > 0;
  const isCheckedIn = myPresence !== null;
  const courtType = court.isIndoor ? 'Indoor' : 'Outdoor';

  return (
    <View style={styles.container}>
      {/* Back to list */}
      <Pressable onPress={onBack} style={styles.backRow}>
        <ChevronLeft size={20} color="#3B82F6" />
        <Text style={styles.backText}>Back to list</Text>
      </Pressable>

      {/* Court Identity */}
      <View style={styles.section}>
        <Text style={styles.courtName}>{court.name}</Text>
        <Text style={styles.courtLocation}>Chicago · {courtType}</Text>
      </View>

      {/* Live Presence */}
      <View style={styles.section}>
        <View style={styles.activityRow}>
          <View style={[styles.dot, anyPresence ? styles.dotActive : styles.dotInactive]} />
          <Text style={styles.activityPrimary}>
            {anyPresence ? buildPresenceText(presenceList) : 'No activity right now'}
          </Text>
        </View>

        {anyPresence && (
          <View style={styles.avatarRow}>
            {presenceList.slice(0, 4).map((p, i) => (
              <View key={p.userId} style={[styles.avatarWrap, i > 0 && { marginLeft: -8, zIndex: 4 - i }]}>
                {p.photoURL ? (
                  <Image source={{ uri: p.photoURL }} style={styles.avatar} />
                ) : (
                  <View style={[styles.avatar, styles.avatarPlaceholder]} />
                )}
              </View>
            ))}
          </View>
        )}

        {!anyPresence && (
          <View style={styles.emptyDetails}>
            <Text style={styles.emptyText}>
              {court.numberOfCourts} {court.numberOfCourts === 1 ? 'court' : 'courts'}
            </Text>
            {getTodayHours(court) && <Text style={styles.emptyText}>{getTodayHours(court)}</Text>}
          </View>
        )}

        {confirmation && <Text style={styles.confirmation}>{confirmation}</Text>}
      </View>

      {/* Actions */}
      <View style={styles.section}>
        <View style={styles.actionsRow}>
          {isCheckedIn ? (
            <>
              <Pressable style={[styles.btn, styles.leaveBtn]} onPress={handleLeave}>
                <Text style={[styles.btnText, styles.leaveText]}>Leave</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.primaryBtn]} onPress={handleSchedule}>
                <Text style={[styles.btnText, styles.primaryBtnText]}>Schedule</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Pressable
                style={[styles.btn, styles.checkInBtn, isCheckingIn && styles.disabled]}
                onPress={handleCheckIn}
                disabled={isCheckingIn}
              >
                <Text style={[styles.btnText, { color: '#FFFFFF' }]}>Check In</Text>
              </Pressable>
              <Pressable style={[styles.btn, styles.primaryBtn]} onPress={handleSchedule}>
                <Text style={[styles.btnText, styles.primaryBtnText]}>Schedule</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </View>
  );
});

CourtDetailContent.displayName = 'CourtDetailContent';

const styles = StyleSheet.create({
  container: { padding: 16 },
  backRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  backText: { fontSize: 15, color: '#3B82F6', fontWeight: '500', marginLeft: 2 },
  section: { marginBottom: 20 },
  courtName: { fontSize: 22, fontWeight: '600', color: '#1F2937', letterSpacing: -0.3 },
  courtLocation: { fontSize: 15, color: '#6B7280', marginTop: 4 },
  activityRow: { flexDirection: 'row', alignItems: 'flex-start' },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 5, marginRight: 8 },
  dotActive: { backgroundColor: '#10B981' },
  dotInactive: { backgroundColor: '#9CA3AF' },
  activityPrimary: { fontSize: 16, fontWeight: '500', color: '#1F2937', flex: 1 },
  avatarRow: { flexDirection: 'row', marginTop: 8 },
  avatarWrap: { zIndex: 1 },
  avatar: {
    width: 32, height: 32, borderRadius: 16, borderWidth: 2,
    borderColor: '#10B981', backgroundColor: '#E5E7EB', overflow: 'hidden',
  },
  avatarPlaceholder: { backgroundColor: '#E5E7EB' },
  emptyDetails: { marginTop: 8, gap: 2 },
  emptyText: { fontSize: 13, color: '#6B7280' },
  confirmation: { fontSize: 13, color: '#10B981', marginTop: 8, fontWeight: '500' },
  actionsRow: { flexDirection: 'row', gap: 8, marginTop: 8 },
  btn: {
    flex: 1, paddingVertical: 14, borderRadius: 12,
    alignItems: 'center', borderWidth: 1, borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
  },
  btnText: { fontSize: 15, fontWeight: '600', color: '#1F2937' },
  checkInBtn: { backgroundColor: '#10B981', borderColor: '#10B981' },
  primaryBtn: { backgroundColor: '#3B82F6', borderColor: '#3B82F6' },
  primaryBtnText: { color: '#FFFFFF' },
  leaveBtn: { borderColor: '#EF4444' },
  leaveText: { color: '#EF4444' },
  disabled: { opacity: 0.5 },
});
