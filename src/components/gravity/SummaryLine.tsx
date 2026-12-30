/**
 * SummaryLine — Contextual one-liner for the collapsed bottom sheet.
 * Complements what the map viewport cannot show: aggregates + off-screen friends.
 */

import { memo, useMemo } from 'react';
import { Text, StyleSheet } from 'react-native';
import type { Court } from '@/types/court';

interface SummaryLineProps {
  courts: Court[];
  friendsFilter: boolean;
  indoorFilter: boolean;
}

export const SummaryLine = memo(({ courts, friendsFilter, indoorFilter }: SummaryLineProps) => {
  const text = useMemo(() => {
    const activeCourts = courts.filter(c => c.derived.activePlayersNow > 0);
    const friendCourts = courts.filter(
      c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0
    );

    // If filters are applied, show filtered context
    if (friendsFilter || indoorFilter) {
      const labels: string[] = [];
      if (indoorFilter) labels.push('indoor');
      if (friendsFilter) labels.push('friend');
      const prefix = labels.join(' ');
      const filtered = courts.filter(c => {
        if (friendsFilter && (!c.derived.friendAvatars || c.derived.friendAvatars.length === 0)) return false;
        if (indoorFilter && !c.isIndoor) return false;
        return true;
      });
      const activeCount = filtered.filter(c => c.derived.activePlayersNow > 0).length;
      if (activeCount > 0) {
        return `${filtered.length} ${prefix} courts · ${activeCount} active`;
      }
      return `${filtered.length} ${prefix} courts nearby`;
    }

    // Friends active — lead with social
    if (friendCourts.length > 0) {
      const allNames = friendCourts.flatMap(
        c => (c.derived.friendAvatars ?? []).map(() => 'Friend')
      );
      const totalFriends = friendCourts.reduce(
        (sum, c) => sum + (c.derived.friendAvatars?.length ?? 0),
        0
      );
      const friendText = totalFriends === 1 ? '1 friend playing' : `${totalFriends} friends playing`;
      if (activeCourts.length > 0) {
        return `${friendText} · ${activeCourts.length} active`;
      }
      return friendText;
    }

    // No friends, but courts are active
    if (activeCourts.length > 0) {
      return `${activeCourts.length} courts active nearby`;
    }

    // Nothing active
    return `${courts.length} courts near you`;
  }, [courts, friendsFilter, indoorFilter]);

  return <Text style={styles.text}>{text}</Text>;
});

SummaryLine.displayName = 'SummaryLine';

const styles = StyleSheet.create({
  text: {
    fontSize: 15,
    fontWeight: '600',
    color: '#374151',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
