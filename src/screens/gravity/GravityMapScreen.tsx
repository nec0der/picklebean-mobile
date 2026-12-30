/**
 * GravityMapScreen - THE SACRED MAP SCREEN
 *
 * Purpose: Answer one question instantly -
 * "Is it worth going to play right now?"
 *
 * Design: Calm, confident, human.
 * The interface disappears when users focus on playing.
 */

import { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Platform,
  Linking,
  AppState,
} from 'react-native';
import type { AppStateStatus } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import MapView, { PROVIDER_DEFAULT } from 'react-native-maps';
import { Search, Navigation } from 'lucide-react-native';
import { TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { useMapRegion } from '@/hooks/common/useMapRegion';
import { useLocationPreference } from '@/hooks/common/useLocationPreference';
import { useLocation } from '@/hooks/common/useLocation';
import { useAlert } from '@/hooks/common/useAlert';
import { useCourtPresence } from '@/hooks/firestore/useCourtPresence';
import { useAuth } from '@/contexts/AuthContext';
import { requestLocationWithOutcome, checkLocationPermission } from '@/lib/location';
import { clusterCourts } from '@/lib/clustering';
import { MOCK_COURTS } from '@/mocks/courts';
import type { Court } from '@/types/court';
import { CourtBottomSheet } from '@/components/gravity/CourtBottomSheet';
import * as presenceService from '@/services/presenceService';
import { CourtPin } from '@/components/gravity/CourtPin';
import { ClusterPin } from '@/components/gravity/ClusterPin';
import { SettingsPromptSheet } from '@/components/features/play/SettingsPromptSheet';
import { FLOATING_TAB_BAR_HEIGHT } from '@/navigation/tabs/constants';
import type { RootStackParamList } from '@/types/navigation';

// =============================================================================
// DESIGN TOKENS (LOCKED)
// =============================================================================

const SPACING = {
  MICRO: 4,
  TIGHT: 8,
  DEFAULT: 16,
  RELAXED: 24,
  SECTION: 32,
} as const;

const COLORS = {
  PRIMARY: '#3B82F6',       // Blue - actions
  PRIMARY_LIGHT: '#60A5FA', // Lighter blue - calm equality
  ACCENT: '#F97316',        // Orange - activity/presence
  NEUTRAL: '#6B7280',       // Gray - inactive
} as const;

// =============================================================================
// STATUS PILL (replaces StatusBar)
// =============================================================================

interface StatusPillProps {
  courts: Court[];
  followingCount: number;
  mapInteractionCount: number;
  onZoomToFriends: (friendCourts: Court[]) => void;
}

const StatusPill = memo(({ courts, followingCount, mapInteractionCount, onZoomToFriends }: StatusPillProps) => {
  const [hasZoomed, setHasZoomed] = useState(false);
  const zoomVersionRef = useRef(-1);

  const courtsWithFriends = useMemo(
    () => courts.filter(c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0),
    [courts]
  );

  const hasFriendActivity = courtsWithFriends.length > 0;

  const statusText = useMemo(() => {
    if (hasZoomed) {
      return 'Tap a court to see who\'s here';
    }

    const totalFriendCount = courtsWithFriends.reduce(
      (sum, c) => sum + (c.derived.friendAvatars?.length ?? 0),
      0
    );
    const activeCourts = courts.filter(c => c.derived.activePlayersNow > 0);

    if (totalFriendCount > 0 && courtsWithFriends.length > 0) {
      const friendWord = totalFriendCount === 1 ? 'friend' : 'friends';
      const courtWord = courtsWithFriends.length === 1 ? 'court' : 'courts';
      return `${totalFriendCount} ${friendWord} playing at ${courtsWithFriends.length} ${courtWord}`;
    }

    if (activeCourts.length > 0) {
      return 'Courts are active near you';
    }

    if (followingCount > 0) {
      return "Your friends aren't playing yet";
    }

    const hour = new Date().getHours();
    if (hour >= 20 || hour < 6) {
      return 'Courts are winding down. See you tomorrow!';
    }

    if (followingCount === 0) {
      return 'Follow friends to see them on the map';
    }

    return 'Courts are active near you';
  }, [courts, courtsWithFriends, followingCount, hasZoomed]);

  const handlePress = useCallback(() => {
    if (!hasFriendActivity) return;
    setHasZoomed(true);
    zoomVersionRef.current = mapInteractionCount;
    onZoomToFriends(courtsWithFriends);
  }, [hasFriendActivity, courtsWithFriends, mapInteractionCount, onZoomToFriends]);

  // Reset zoomed state when friend courts change
  useEffect(() => {
    setHasZoomed(false);
  }, [courtsWithFriends.length]);

  // Reset hasZoomed when user interacts with the map after auto-zoom settles
  // The +1 accounts for the auto-zoom animation's own onRegionChangeComplete event
  useEffect(() => {
    if (hasZoomed && mapInteractionCount > zoomVersionRef.current + 1) {
      setHasZoomed(false);
    }
  }, [mapInteractionCount, hasZoomed]);

  return (
    <Pressable
      onPress={handlePress}
      disabled={!hasFriendActivity}
      style={statusPillStyles.container}
    >
      {hasFriendActivity && <View style={statusPillStyles.greenDot} />}
      <Text style={statusPillStyles.text}>{statusText}</Text>
    </Pressable>
  );
});

StatusPill.displayName = 'StatusPill';

const statusPillStyles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 6,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
    }),
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  text: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
});

// =============================================================================
// MAIN SCREEN
// =============================================================================

export const GravityMapScreen = memo(() => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { region, updateRegion } = useMapRegion();
  const { firebaseUser, userDocument } = useAuth();
  const alert = useAlert();
  const [selectedCourt, setSelectedCourt] = useState<Court | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [showSettingsPrompt, setShowSettingsPrompt] = useState(false);
  const [mapInteractionCount, setMapInteractionCount] = useState(0);
  const mapRef = useRef<MapView>(null);

  // Memoize following array to avoid re-subscribing on every render
  const following = useMemo(() => userDocument?.following ?? [], [userDocument?.following]);

  const { presenceList, isCurrentUserPresent, myPresence } = useCourtPresence(
    selectedCourt?.id ?? null,
    firebaseUser?.uid ?? '',
    following
  );

  // Track if a marker was just pressed to prevent race condition
  const markerPressedRef = useRef(false);

  // Live region for real-time clustering while zooming
  const [liveRegion, setLiveRegion] = useState(region);

  // Sync liveRegion when region updates from async load
  useEffect(() => {
    setLiveRegion(region);
  }, [region]);

  // Update live region while user is zooming (real-time)
  const handleRegionChange = useCallback((newRegion: typeof region) => {
    setLiveRegion(newRegion);
  }, []);

  // Track region changes for StatusPill reset logic
  const handleRegionChangeComplete = useCallback((newRegion: typeof region) => {
    updateRegion(newRegion);
    setMapInteractionCount(prev => prev + 1);
  }, [updateRegion]);

  // Cluster courts based on LIVE region (updates while zooming)
  const clusteredData = clusterCourts(MOCK_COURTS, liveRegion.latitudeDelta, liveRegion.longitudeDelta);

  // Location state management
  const {
    state: locationState,
    setPreference,
  } = useLocationPreference();

  // Map center for location hook
  const mapCenter = {
    lat: region.latitude,
    lng: region.longitude,
  };

  const { fetchGPS, recenterMap } = useLocation({
    preference: locationState.preference,
    mapCenter,
  });

  // Request permission on mount
  useEffect(() => {
    const requestInitialPermission = async () => {
      try {
        const current = await checkLocationPermission();

        if (current) {
          await setPreference('gps_active');
          return;
        }

        if (locationState.preference === 'undecided') {
          const result = await requestLocationWithOutcome();

          if (result.granted) {
            await setPreference('gps_active');
            await fetchGPS();
          } else if (result.denied) {
            await setPreference('map_preferred');
          }
        }
      } catch (error) {
        console.error('Error requesting initial permission:', error);
      }
    };

    requestInitialPermission();
  }, []);

  // Listen for app state changes (returning from Settings)
  useEffect(() => {
    const recheckPermission = async (nextAppState: AppStateStatus) => {
      if (nextAppState === 'active') {
        try {
          const current = await checkLocationPermission();
          if (current && locationState.preference !== 'gps_active') {
            await setPreference('gps_active');
          } else if (!current && locationState.preference === 'gps_active') {
            await setPreference('map_preferred');
          }
        } catch (error) {
          console.error('Error rechecking permission:', error);
        }
      }
    };

    const subscription = AppState.addEventListener('change', recheckPermission);
    return () => subscription.remove();
  }, [locationState.preference, setPreference]);

  // Presence handlers
  const handleCheckIn = useCallback(async () => {
    if (isCheckingIn || !selectedCourt || !firebaseUser || !userDocument) return;
    setIsCheckingIn(true);
    try {
      await presenceService.checkIn(selectedCourt, firebaseUser, userDocument, 0);
    } catch {
      alert.show('Check-in failed', 'Couldn\'t check in. Try again.');
    } finally {
      setIsCheckingIn(false);
    }
  }, [isCheckingIn, selectedCourt, firebaseUser, userDocument, alert]);

  const handleLeave = useCallback(() => {
    if (!selectedCourt || !firebaseUser) return;
    const courtId = selectedCourt.id;
    const courtName = selectedCourt.name;
    const uid = firebaseUser.uid;
    alert.confirm(`Leave ${courtName}?`, 'Your presence will be removed.', {
      confirmText: 'Leave',
      confirmStyle: 'destructive',
      onConfirm: async () => {
        try {
          await presenceService.checkOut(courtId, uid);
        } catch {
          alert.show('Check-out failed', 'Couldn\'t check out. Try again.');
        }
      },
    });
  }, [selectedCourt, firebaseUser, alert]);

  const handleSchedule = useCallback(() => {
    if (!selectedCourt) return;
    navigation.navigate('CreateSession', {
      courtId: selectedCourt.id,
      courtName: selectedCourt.name,
    });
  }, [selectedCourt, navigation]);

  // Handle pin press - center map and show preview
  const handlePinPress = useCallback((court: Court) => {
    markerPressedRef.current = true;
    setSelectedCourt(court);

    // Offset pin above the bottom sheet so it's visible in the top half
    const sheetFraction = 0.55;
    const latOffset = region.latitudeDelta * sheetFraction / 2;

    mapRef.current?.animateToRegion({
      latitude: court.latitude - latOffset,
      longitude: court.longitude,
      latitudeDelta: region.latitudeDelta,
      longitudeDelta: region.longitudeDelta,
    }, 300);

    setTimeout(() => {
      markerPressedRef.current = false;
    }, 100);
  }, [region]);

  // Handle map press - dismiss sheet ONLY if not pressing a marker
  const handleMapPress = useCallback(() => {
    if (markerPressedRef.current) {
      return;
    }

    if (selectedCourt) {
      setSelectedCourt(null);
    }
  }, [selectedCourt]);

  // Handle search icon press
  const handleSearchPress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    console.log('Search pressed');
  }, []);

  // Location button handler
  const handleLocationButtonPress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const pref = locationState.preference;

    if (pref === 'gps_active') {
      const coords = await fetchGPS();
      if (coords && mapRef.current) {
        recenterMap(mapRef as any, coords);
      }
    } else {
      setShowSettingsPrompt(true);
    }
  }, [locationState.preference, fetchGPS, recenterMap]);

  // Settings prompt handlers
  const handleChangeSettings = useCallback(() => {
    setShowSettingsPrompt(false);
    Linking.openSettings();
  }, []);

  const handleMaybeLater = useCallback(() => {
    setShowSettingsPrompt(false);
  }, []);

  // Zoom map to frame all courts where friends are playing
  const handleZoomToFriends = useCallback((friendCourts: Court[]) => {
    if (friendCourts.length === 0 || !mapRef.current) return;

    let minLat = Infinity, maxLat = -Infinity;
    let minLng = Infinity, maxLng = -Infinity;
    for (const c of friendCourts) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLng) minLng = c.longitude;
      if (c.longitude > maxLng) maxLng = c.longitude;
    }

    const latDelta = Math.max((maxLat - minLat) * 1.4, 0.005);
    const lngDelta = Math.max((maxLng - minLng) * 1.4, 0.005);

    mapRef.current.animateToRegion({
      latitude: (minLat + maxLat) / 2,
      longitude: (minLng + maxLng) / 2,
      latitudeDelta: latDelta,
      longitudeDelta: lngDelta,
    }, 400);
  }, []);

  return (
    <GestureHandlerRootView style={styles.container}>
      <View style={styles.container}>
        {/* MAP - 90% of screen, edge-to-edge */}
        <MapView
          ref={mapRef}
          style={styles.map}
          provider={PROVIDER_DEFAULT}
          mapType="standard"
          region={region}
          onRegionChange={handleRegionChange}
          onRegionChangeComplete={handleRegionChangeComplete}
          onPress={handleMapPress}
          showsUserLocation={locationState.preference === 'gps_active'}
          showsMyLocationButton={false}
          showsCompass={false}
          showsPointsOfInterests={false}
          showsBuildings={false}
          showsTraffic={false}
          mapPadding={{
            top: insets.top + 56,
            bottom: FLOATING_TAB_BAR_HEIGHT + 20,
            left: 0,
            right: 0,
          }}
        >
          {/* Render clustered data - either individual courts or clusters */}
          {clusteredData.map((item) => {
            if (item.type === 'court') {
              return (
                <CourtPin
                  key={item.data.id}
                  court={item.data}
                  isSelected={selectedCourt?.id === item.data.id}
                  onPress={() => handlePinPress(item.data)}
                />
              );
            } else {
              return (
                <ClusterPin
                  key={item.data.id}
                  cluster={item.data}
                  latitudeDelta={liveRegion.latitudeDelta}
                  onPress={() => {
                    const newRegion = {
                      latitude: item.data.latitude,
                      longitude: item.data.longitude,
                      latitudeDelta: liveRegion.latitudeDelta / 3,
                      longitudeDelta: liveRegion.longitudeDelta / 3,
                    };
                    setLiveRegion(newRegion);
                    mapRef.current?.animateToRegion(newRegion, 300);
                  }}
                />
              );
            }
          })}
        </MapView>

        {/* TOP CONTROLS - Search bar + contextual status */}
        <View style={[styles.topControls, { top: insets.top + SPACING.TIGHT }]}>
          <View style={styles.searchBar}>
            <Search size={18} color={COLORS.NEUTRAL} />
            <TextInput
              placeholder="Search courts..."
              placeholderTextColor={COLORS.NEUTRAL}
              style={styles.searchInput}
              onPressIn={handleSearchPress}
            />
          </View>

          <StatusPill
            courts={MOCK_COURTS}
            followingCount={following.length}
            mapInteractionCount={mapInteractionCount}
            onZoomToFriends={handleZoomToFriends}
          />
        </View>

        {/* LOCATION BUTTON - Bottom right, closer to tab bar */}
        <View
          style={[
            styles.locationButtonContainer,
            { bottom: 30 }
          ]}
        >
          <Pressable
            onPress={handleLocationButtonPress}
            style={styles.locationButton}
          >
            <Navigation size={22} color={COLORS.NEUTRAL} />
          </Pressable>
        </View>

        {/* COURT BOTTOM SHEET */}
        <CourtBottomSheet
          court={selectedCourt}
          presenceList={presenceList}
          isCurrentUserPresent={isCurrentUserPresent}
          myPresence={myPresence}
          followersCount={userDocument?.followersCount ?? 0}
          isCheckingIn={isCheckingIn}
          onClose={() => setSelectedCourt(null)}
          onCheckIn={handleCheckIn}
          onLeave={handleLeave}
          onSchedule={handleSchedule}
        />

        {/* Settings prompt (AllTrails style) */}
        <SettingsPromptSheet
          visible={showSettingsPrompt}
          onChangeSettings={handleChangeSettings}
          onMaybeLater={handleMaybeLater}
        />
      </View>
    </GestureHandlerRootView>
  );
});

GravityMapScreen.displayName = 'GravityMapScreen';

// =============================================================================
// STYLES
// =============================================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },

  // Top controls container
  topControls: {
    position: 'absolute',
    left: SPACING.DEFAULT,
    right: SPACING.DEFAULT,
    gap: SPACING.MICRO,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: SPACING.DEFAULT,
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
    gap: SPACING.TIGHT,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#1F2937',
    padding: 0,
  },

  // Location button - Bottom right
  locationButtonContainer: {
    position: 'absolute',
    right: SPACING.DEFAULT,
  },
  locationButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5E7EB',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
      android: {
        elevation: 3,
      },
    }),
  },
});
