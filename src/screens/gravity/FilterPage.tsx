/**
 * FilterPage — Full-screen filter modal (placeholder for MVP).
 * Opened from the filter icon in GravityMapScreenV2.
 */

import { memo, useCallback } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Switch } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft } from 'lucide-react-native';
import type { RootStackScreenProps } from '@/types/navigation';

export const FilterPage = memo(
  ({ navigation }: RootStackScreenProps<'FilterPage'>) => {
    const insets = useSafeAreaInsets();

    const handleBack = useCallback(() => {
      navigation.goBack();
    }, [navigation]);

    return (
      <View style={[styles.container, { paddingTop: insets.top }]}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable onPress={handleBack} style={styles.backButton}>
            <ChevronLeft size={28} color="#3B82F6" />
          </Pressable>
          <Text style={styles.headerTitle}>Filters</Text>
          <Pressable style={styles.resetButton}>
            <Text style={styles.resetText}>Reset</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
        >
          {/* Show me */}
          <SectionHeader title="Show me" />
          <FilterRow label="Friends playing" />
          <FilterRow label="Courts with activity" />

          {/* Court type */}
          <SectionHeader title="Court type" />
          <FilterRow label="Indoor" />
          <FilterRow label="Outdoor" />

          {/* Amenities */}
          <SectionHeader title="Amenities" />
          <FilterRow label="Lit courts" />
          <FilterRow label="Free to play" />
          <FilterRow label="6+ courts" />
          <FilterRow label="Restrooms" />
        </ScrollView>

        {/* Bottom CTA */}
        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 16 }]}>
          <Pressable onPress={handleBack} style={styles.applyButton}>
            <Text style={styles.applyText}>See courts</Text>
          </Pressable>
        </View>
      </View>
    );
  }
);

FilterPage.displayName = 'FilterPage';

// Section header
const SectionHeader = memo(({ title }: { title: string }) => (
  <View style={styles.sectionHeader}>
    <Text style={styles.sectionTitle}>{title}</Text>
  </View>
));

SectionHeader.displayName = 'SectionHeader';

// Filter row with toggle (non-functional placeholder)
const FilterRow = memo(({ label }: { label: string }) => (
  <View style={styles.filterRow}>
    <Text style={styles.filterLabel}>{label}</Text>
    <Switch
      value={false}
      disabled
      trackColor={{ false: '#E5E7EB', true: '#93C5FD' }}
      thumbColor="#FFFFFF"
    />
  </View>
));

FilterRow.displayName = 'FilterRow';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    padding: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
  },
  resetButton: {
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  resetText: {
    fontSize: 15,
    fontWeight: '500',
    color: '#3B82F6',
  },
  scroll: {
    flex: 1,
  },
  sectionHeader: {
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 8,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9CA3AF',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F3F4F6',
  },
  filterLabel: {
    fontSize: 16,
    color: '#1F2937',
  },
  bottomBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  applyButton: {
    backgroundColor: '#3B82F6',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  applyText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
