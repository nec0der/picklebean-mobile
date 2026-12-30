/**
 * FilterChips — Two quick-filter toggle chips: [Friends] [Indoor].
 * ~32px height, minimal map impact. Everything else goes in the filter page.
 */

import { memo, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Users, Home } from 'lucide-react-native';

interface FilterChipsProps {
  friendsActive: boolean;
  indoorActive: boolean;
  onToggleFriends: () => void;
  onToggleIndoor: () => void;
}

export const FilterChips = memo(({
  friendsActive,
  indoorActive,
  onToggleFriends,
  onToggleIndoor,
}: FilterChipsProps) => {
  return (
    <View style={styles.row}>
      <Chip
        label="Friends"
        icon={<Users size={14} color={friendsActive ? '#FFFFFF' : '#6B7280'} />}
        active={friendsActive}
        onPress={onToggleFriends}
      />
      <Chip
        label="Indoor"
        icon={<Home size={14} color={indoorActive ? '#FFFFFF' : '#6B7280'} />}
        active={indoorActive}
        onPress={onToggleIndoor}
      />
    </View>
  );
});

FilterChips.displayName = 'FilterChips';

interface ChipProps {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onPress: () => void;
}

const Chip = memo(({ label, icon, active, onPress }: ChipProps) => {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      {icon}
      <Text style={[styles.chipText, active && styles.chipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
});

Chip.displayName = 'Chip';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  chipActive: {
    backgroundColor: '#3B82F6',
    borderColor: '#3B82F6',
  },
  chipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
});
