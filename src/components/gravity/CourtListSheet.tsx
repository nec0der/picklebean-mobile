/**
 * CourtListSheet — Three-state bottom sheet (Zillow model).
 *
 * States: collapsed (summary) → mid (first card) → expanded (full list + sort + Map button).
 * Modes: LIST (no court selected) → COURT (pin tapped, shows detail).
 */

import { memo, useCallback, useMemo, useRef, forwardRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import BottomSheet, { BottomSheetFlatList, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import type { BottomSheetMethods } from '@gorhom/bottom-sheet/lib/typescript/types';
import { Map as MapIcon } from 'lucide-react-native';
import type { Court } from '@/types/court';
import type { CourtPresenceWithDisplay } from '@/types/presence';
import { SummaryLine } from './SummaryLine';
import { CourtCard } from './CourtCard';
import { CourtDetailContent } from './CourtDetailContent';

type SortOption = 'recommended' | 'nearest' | 'most_active';

interface CourtListSheetProps {
  courts: Court[];
  selectedCourt: Court | null;
  onSelectCourt: (court: Court) => void;
  onDeselectCourt: () => void;
  presenceList: CourtPresenceWithDisplay[];
  isCurrentUserPresent: boolean;
  myPresence: CourtPresenceWithDisplay | null;
  followersCount: number;
  isCheckingIn: boolean;
  onCheckIn: () => void;
  onLeave: () => void;
  onSchedule: () => void;
  friendsFilter: boolean;
  indoorFilter: boolean;
}

const SORT_LABELS: Record<SortOption, string> = {
  recommended: 'Recommended',
  nearest: 'Nearest',
  most_active: 'Most active',
};

const sortCourts = (courts: Court[], sortBy: SortOption): Court[] => {
  const sorted = [...courts];
  switch (sortBy) {
    case 'recommended':
      return sorted.sort((a, b) => {
        const aFriends = a.derived.friendAvatars?.length ?? 0;
        const bFriends = b.derived.friendAvatars?.length ?? 0;
        if (aFriends !== bFriends) return bFriends - aFriends;
        return b.derived.activePlayersNow - a.derived.activePlayersNow;
      });
    case 'most_active':
      return sorted.sort((a, b) => b.derived.activePlayersNow - a.derived.activePlayersNow);
    case 'nearest':
      return sorted;
  }
};

export const CourtListSheet = memo(forwardRef<BottomSheetMethods, CourtListSheetProps>(({
  courts,
  selectedCourt,
  onSelectCourt,
  onDeselectCourt,
  presenceList,
  isCurrentUserPresent,
  myPresence,
  followersCount,
  isCheckingIn,
  onCheckIn,
  onLeave,
  onSchedule,
  friendsFilter,
  indoorFilter,
}, ref) => {
  const snapPoints = useMemo(() => [90, '50%', '95%'], []);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [sortBy, setSortBy] = useState<SortOption>('recommended');
  const internalRef = useRef<BottomSheet>(null);
  const sheetRef = (ref as React.RefObject<BottomSheet>) ?? internalRef;

  const handleSheetChange = useCallback((index: number) => {
    setSheetIndex(index);
  }, []);

  const handleCollapseToMap = useCallback(() => {
    sheetRef.current?.snapToIndex(0);
  }, [sheetRef]);

  const handleCycleSortBy = useCallback(() => {
    setSortBy(prev => {
      const options: SortOption[] = ['recommended', 'nearest', 'most_active'];
      const next = options[(options.indexOf(prev) + 1) % options.length];
      return next;
    });
  }, []);

  // Filter + sort courts
  const processedCourts = useMemo(() => {
    let result = courts;
    if (friendsFilter) {
      result = result.filter(c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0);
    }
    if (indoorFilter) {
      result = result.filter(c => c.isIndoor);
    }
    return sortCourts(result, sortBy);
  }, [courts, friendsFilter, indoorFilter, sortBy]);

  const isExpanded = sheetIndex === 2;
  const isCourtMode = selectedCourt !== null;

  const renderCourtCard = useCallback(({ item }: { item: Court }) => (
    <CourtCard court={item} onPress={onSelectCourt} />
  ), [onSelectCourt]);

  const keyExtractor = useCallback((item: Court) => item.id, []);

  const ListHeader = useMemo(() => (
    <View>
      <SummaryLine courts={courts} friendsFilter={friendsFilter} indoorFilter={indoorFilter} />
      {isExpanded && (
        <Pressable onPress={handleCycleSortBy} style={styles.sortRow}>
          <Text style={styles.sortText}>Sort: {SORT_LABELS[sortBy]}</Text>
        </Pressable>
      )}
    </View>
  ), [courts, friendsFilter, indoorFilter, isExpanded, sortBy, handleCycleSortBy]);

  return (
    <>
      <BottomSheet
        ref={sheetRef}
        index={0}
        snapPoints={snapPoints}
        onChange={handleSheetChange}
        enablePanDownToClose={false}
        backgroundStyle={styles.sheetBackground}
        handleIndicatorStyle={styles.handleIndicator}
      >
        {isCourtMode ? (
          <BottomSheetScrollView contentContainerStyle={styles.contentContainer}>
            <CourtDetailContent
              court={selectedCourt}
              presenceList={presenceList}
              isCurrentUserPresent={isCurrentUserPresent}
              myPresence={myPresence}
              followersCount={followersCount}
              isCheckingIn={isCheckingIn}
              onCheckIn={onCheckIn}
              onLeave={onLeave}
              onSchedule={onSchedule}
              onBack={onDeselectCourt}
            />
          </BottomSheetScrollView>
        ) : (
          <BottomSheetFlatList
            data={processedCourts}
            renderItem={renderCourtCard}
            keyExtractor={keyExtractor}
            ListHeaderComponent={ListHeader}
            contentContainerStyle={styles.listContent}
          />
        )}
      </BottomSheet>

      {/* Floating "Map" button — visible only when sheet is fully expanded in list mode */}
      {isExpanded && !isCourtMode && (
        <View style={styles.mapButtonContainer}>
          <Pressable onPress={handleCollapseToMap} style={styles.mapButton}>
            <MapIcon size={18} color="#3B82F6" />
            <Text style={styles.mapButtonText}>Map</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}));

CourtListSheet.displayName = 'CourtListSheet';

const styles = StyleSheet.create({
  sheetBackground: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: { elevation: 16 },
    }),
  },
  handleIndicator: {
    backgroundColor: '#D1D5DB',
    width: 36,
  },
  contentContainer: {
    paddingBottom: 100,
  },
  listContent: {
    paddingBottom: 100,
  },
  sortRow: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  sortText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#3B82F6',
  },
  mapButtonContainer: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    zIndex: 100,
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 8,
      },
      android: { elevation: 4 },
    }),
  },
  mapButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3B82F6',
  },
});
