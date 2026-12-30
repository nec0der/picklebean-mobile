/**
 * GravityMapScreenV2 — Zillow three-state bottom sheet model.
 *
 * Three components: top bar (search + filter icon + chips),
 * map + floating buttons, bottom sheet (3 states, 2 modes).
 */

import { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import { View, Pressable, StyleSheet, Platform, Linking, AppState, TextInput } from 'react-native';
import type { AppStateStatus } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import MapView, { PROVIDER_DEFAULT } from 'react-native-maps';
import { Search, SlidersHorizontal, Navigation } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import BottomSheet from '@gorhom/bottom-sheet';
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
import { CourtPin } from '@/components/gravity/CourtPin';
import { ClusterPin } from '@/components/gravity/ClusterPin';
import { CourtListSheet } from '@/components/gravity/CourtListSheet';
import { FilterChips } from '@/components/gravity/FilterChips';
import { SettingsPromptSheet } from '@/components/features/play/SettingsPromptSheet';
import { FLOATING_TAB_BAR_HEIGHT } from '@/navigation/tabs/constants';
import * as presenceService from '@/services/presenceService';
import type { RootStackParamList } from '@/types/navigation';

const COLORS = {
  NEUTRAL: '#6B7280',
} as const;

export const GravityMapScreenV2 = memo(() => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { region, updateRegion } = useMapRegion();
  const { firebaseUser, userDocument } = useAuth();
  const alert = useAlert();
  const mapRef = useRef<MapView>(null);
  const bottomSheetRef = useRef<BottomSheet>(null);

  // State
  const [selectedCourt, setSelectedCourt] = useState<Court | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [showSettingsPrompt, setShowSettingsPrompt] = useState(false);
  const [liveRegion, setLiveRegion] = useState(region);
  const [friendsFilter, setFriendsFilter] = useState(false);
  const [indoorFilter, setIndoorFilter] = useState(false);

  const markerPressedRef = useRef(false);
  const following = useMemo(() => userDocument?.following ?? [], [userDocument?.following]);

  const { presenceList, isCurrentUserPresent, myPresence } = useCourtPresence(
    selectedCourt?.id ?? null,
    firebaseUser?.uid ?? '',
    following
  );

  // Sync liveRegion when region updates from async load
  useEffect(() => { setLiveRegion(region); }, [region]);

  const handleRegionChange = useCallback((newRegion: typeof region) => {
    setLiveRegion(newRegion);
  }, []);

  const handleRegionChangeComplete = useCallback((newRegion: typeof region) => {
    updateRegion(newRegion);
  }, [updateRegion]);

  const clusteredData = clusterCourts(MOCK_COURTS, liveRegion.latitudeDelta, liveRegion.longitudeDelta);

  // Location
  const { state: locationState, setPreference } = useLocationPreference();
  const mapCenter = { lat: region.latitude, lng: region.longitude };
  const { fetchGPS, recenterMap } = useLocation({ preference: locationState.preference, mapCenter });

  useEffect(() => {
    const init = async () => {
      try {
        const current = await checkLocationPermission();
        if (current) { await setPreference('gps_active'); return; }
        if (locationState.preference === 'undecided') {
          const result = await requestLocationWithOutcome();
          if (result.granted) { await setPreference('gps_active'); await fetchGPS(); }
          else if (result.denied) { await setPreference('map_preferred'); }
        }
      } catch (e) { console.error('Location init error:', e); }
    };
    init();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', async (next: AppStateStatus) => {
      if (next === 'active') {
        try {
          const current = await checkLocationPermission();
          if (current && locationState.preference !== 'gps_active') await setPreference('gps_active');
          else if (!current && locationState.preference === 'gps_active') await setPreference('map_preferred');
        } catch (e) { console.error('Recheck error:', e); }
      }
    });
    return () => sub.remove();
  }, [locationState.preference, setPreference]);

  // Handlers
  const handleCheckIn = useCallback(async () => {
    if (isCheckingIn || !selectedCourt || !firebaseUser || !userDocument) return;
    setIsCheckingIn(true);
    try { await presenceService.checkIn(selectedCourt, firebaseUser, userDocument, 0); }
    catch { alert.show('Check-in failed', "Couldn't check in. Try again."); }
    finally { setIsCheckingIn(false); }
  }, [isCheckingIn, selectedCourt, firebaseUser, userDocument, alert]);

  const handleLeave = useCallback(() => {
    if (!selectedCourt || !firebaseUser) return;
    const { id, name } = selectedCourt;
    const uid = firebaseUser.uid;
    alert.confirm(`Leave ${name}?`, 'Your presence will be removed.', {
      confirmText: 'Leave', confirmStyle: 'destructive',
      onConfirm: async () => {
        try { await presenceService.checkOut(id, uid); }
        catch { alert.show('Check-out failed', "Couldn't check out. Try again."); }
      },
    });
  }, [selectedCourt, firebaseUser, alert]);

  const handleSchedule = useCallback(() => {
    if (!selectedCourt) return;
    navigation.navigate('CreateSession', { courtId: selectedCourt.id, courtName: selectedCourt.name });
  }, [selectedCourt, navigation]);

  const handlePinPress = useCallback((court: Court) => {
    markerPressedRef.current = true;
    setSelectedCourt(court);
    bottomSheetRef.current?.snapToIndex(1);

    const sheetFraction = 0.55;
    const latOffset = region.latitudeDelta * sheetFraction / 2;
    mapRef.current?.animateToRegion({
      latitude: court.latitude - latOffset,
      longitude: court.longitude,
      latitudeDelta: region.latitudeDelta,
      longitudeDelta: region.longitudeDelta,
    }, 300);

    setTimeout(() => { markerPressedRef.current = false; }, 100);
  }, [region]);

  const handleMapPress = useCallback(() => {
    if (markerPressedRef.current) return;
    if (selectedCourt) {
      setSelectedCourt(null);
      bottomSheetRef.current?.snapToIndex(0);
    }
  }, [selectedCourt]);

  const handleLocationPress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (locationState.preference === 'gps_active') {
      const coords = await fetchGPS();
      if (coords && mapRef.current) recenterMap(mapRef as any, coords);
    } else { setShowSettingsPrompt(true); }
  }, [locationState.preference, fetchGPS, recenterMap]);

  const handleFilterPress = useCallback(async () => {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    navigation.navigate('FilterPage');
  }, [navigation]);

  return (
    <GestureHandlerRootView style={styles.container}>
      <View style={styles.container}>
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
          mapPadding={{ top: insets.top + 100, bottom: FLOATING_TAB_BAR_HEIGHT + 100, left: 0, right: 0 }}
        >
          {clusteredData.map((item) =>
            item.type === 'court' ? (
              <CourtPin
                key={item.data.id}
                court={item.data}
                isSelected={selectedCourt?.id === item.data.id}
                onPress={() => handlePinPress(item.data)}
              />
            ) : (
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
            )
          )}
        </MapView>

        {/* TOP BAR: Search + Filter Icon + Chips */}
        <View style={[styles.topControls, { top: insets.top + 8 }]}>
          <View style={styles.searchRow}>
            <View style={styles.searchBar}>
              <Search size={18} color={COLORS.NEUTRAL} />
              <TextInput
                placeholder="Search courts..."
                placeholderTextColor={COLORS.NEUTRAL}
                style={styles.searchInput}
              />
            </View>
            <Pressable onPress={handleFilterPress} style={styles.filterButton}>
              <SlidersHorizontal size={20} color={COLORS.NEUTRAL} />
            </Pressable>
          </View>
          <FilterChips
            friendsActive={friendsFilter}
            indoorActive={indoorFilter}
            onToggleFriends={() => setFriendsFilter(prev => !prev)}
            onToggleIndoor={() => setIndoorFilter(prev => !prev)}
          />
        </View>

        {/* LOCATE ME — bottom left (D11 spec) */}
        <View style={[styles.locateContainer, { bottom: 100 }]}>
          <Pressable onPress={handleLocationPress} style={styles.locateButton}>
            <Navigation size={22} color={COLORS.NEUTRAL} />
          </Pressable>
        </View>

        {/* COURT LIST SHEET */}
        <CourtListSheet
          ref={bottomSheetRef}
          courts={MOCK_COURTS}
          selectedCourt={selectedCourt}
          onSelectCourt={handlePinPress}
          onDeselectCourt={() => { setSelectedCourt(null); bottomSheetRef.current?.snapToIndex(0); }}
          presenceList={presenceList}
          isCurrentUserPresent={isCurrentUserPresent}
          myPresence={myPresence}
          followersCount={userDocument?.followersCount ?? 0}
          isCheckingIn={isCheckingIn}
          onCheckIn={handleCheckIn}
          onLeave={handleLeave}
          onSchedule={handleSchedule}
          friendsFilter={friendsFilter}
          indoorFilter={indoorFilter}
        />

        <SettingsPromptSheet
          visible={showSettingsPrompt}
          onChangeSettings={() => { setShowSettingsPrompt(false); Linking.openSettings(); }}
          onMaybeLater={() => setShowSettingsPrompt(false)}
        />
      </View>
    </GestureHandlerRootView>
  );
});

GravityMapScreenV2.displayName = 'GravityMapScreenV2';

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { ...StyleSheet.absoluteFillObject },
  topControls: { position: 'absolute', left: 16, right: 16 },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBar: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF',
    borderRadius: 22, paddingHorizontal: 16, height: 44, gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  searchInput: { flex: 1, fontSize: 16, color: '#1F2937', padding: 0 },
  filterButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  locateContainer: { position: 'absolute', left: 16 },
  locateButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4 },
      android: { elevation: 3 },
    }),
  },
});
