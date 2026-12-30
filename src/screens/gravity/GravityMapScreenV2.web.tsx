/**
 * GravityMapScreenV2 — Web version using Leaflet + CSS-driven bottom sheet.
 *
 * Since @gorhom/bottom-sheet is native-only, the web version uses a
 * View-based bottom sheet with three snap states driven by CSS transitions.
 */

import { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  ScrollView,
  FlatList,
  StyleSheet,
  TextInput,
  Animated,
  PanResponder,
  Dimensions,
} from 'react-native';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, SlidersHorizontal, Navigation, Map as MapIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NavigationProp } from '@react-navigation/native';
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
import type { CourtCluster } from '@/lib/clustering';
import { SummaryLine } from '@/components/gravity/SummaryLine';
import { CourtCard } from '@/components/gravity/CourtCard';
import { FilterChips } from '@/components/gravity/FilterChips';
import { CourtDetailContent } from '@/components/gravity/CourtDetailContent';
import * as presenceService from '@/services/presenceService';
import { SettingsPromptSheet } from '@/components/features/play/SettingsPromptSheet';
import type { RootStackParamList } from '@/types/navigation';

// =============================================================================
// CONSTANTS
// =============================================================================

const COLORS = {
  NEUTRAL: '#6B7280',
} as const;

type SortOption = 'recommended' | 'nearest' | 'most_active';

const SORT_LABELS: Record<SortOption, string> = {
  recommended: 'Recommended',
  nearest: 'Nearest',
  most_active: 'Most active',
};

// Bottom sheet snap heights (px from bottom)
const COLLAPSED_HEIGHT = 90;
const MID_FRACTION = 0.5;
const EXPANDED_FRACTION = 0.95;

// =============================================================================
// LEAFLET HELPERS (shared with V1 web)
// =============================================================================

const zoomToLatDelta = (zoom: number): number => 360 / Math.pow(2, zoom);
const latDeltaToZoom = (latDelta: number): number =>
  Math.log2(360 / Math.max(latDelta, 0.001));

const makeDivIcon = (html: string, size: [number, number]): L.DivIcon =>
  L.divIcon({
    html,
    className: '',
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  });

// =============================================================================
// V2 PIN ICONS
// =============================================================================

type V2PinState = 'empty' | 'active' | 'friend_active';

const derivePinStateV2 = (court: Court): V2PinState => {
  const { activePlayersNow, friendAvatars } = court.derived;
  if (friendAvatars && friendAvatars.length > 0 && activePlayersNow > 0) return 'friend_active';
  if (activePlayersNow > 0) return 'active';
  return 'empty';
};

const emptyPinIconV2 = makeDivIcon(
  `<div style="
    width:10px;height:10px;border-radius:50%;
    background:#9CA3AF;opacity:0.3;
  "></div>`,
  [10, 10],
);

const activePinIconV2 = makeDivIcon(
  `<div style="position:relative;width:48px;height:48px;display:flex;align-items:center;justify-content:center;">
    <div style="
      position:absolute;width:48px;height:48px;border-radius:50%;
      background:#F97316;opacity:0.3;
      animation:pulseV2 1.8s ease-in-out infinite;
    "></div>
    <div style="
      width:28px;height:28px;border-radius:50%;
      background:#F97316;border:3px solid #fff;
      box-shadow:0 0 12px rgba(249,115,22,0.5);
      position:relative;z-index:1;
    "></div>
  </div>
  <style>
    @keyframes pulseV2{0%,100%{transform:scale(1);opacity:0.3}50%{transform:scale(1.6);opacity:0}}
  </style>`,
  [48, 48],
);

const buildFriendIconV2 = (avatars: string[]): L.DivIcon => {
  const display = avatars.slice(0, 3);
  const avatarHtml = display
    .map(
      (uri, i) =>
        `<div style="
          width:32px;height:32px;border-radius:50%;border:2.5px solid #fff;
          overflow:hidden;background:#D1D5DB;
          margin-left:${i > 0 ? '-10px' : '0'};
          z-index:${3 - i};position:relative;
          box-shadow:0 2px 4px rgba(0,0,0,0.2);
        "><img src="${uri}" style="width:100%;height:100%;object-fit:cover;" /></div>`,
    )
    .join('');

  return makeDivIcon(
    `<div style="display:flex;align-items:center;">${avatarHtml}</div>`,
    [70, 40],
  );
};

const getCourtIconV2 = (court: Court): L.DivIcon => {
  const state = derivePinStateV2(court);
  switch (state) {
    case 'empty': return emptyPinIconV2;
    case 'active': return activePinIconV2;
    case 'friend_active': return buildFriendIconV2(court.derived.friendAvatars || []);
  }
};

const buildClusterIcon = (cluster: CourtCluster, latDelta: number): L.DivIcon => {
  const hasActivity = cluster.totalPlayers > 0;
  const color = hasActivity ? '#F97316' : '#9CA3AF';
  const size = latDelta > 0.05 ? 36 : 32;

  return makeDivIcon(
    `<div style="
      width:${size}px;height:${size}px;border-radius:50%;
      background:${color};border:3px solid #fff;
      display:flex;align-items:center;justify-content:center;
      font-size:12px;font-weight:800;color:#fff;
      box-shadow:0 2px 4px rgba(0,0,0,0.2);
    ">${cluster.courts.length}</div>`,
    [size + 6, size + 6],
  );
};

// =============================================================================
// MAP EVENT BRIDGE
// =============================================================================

interface MapEventsProps {
  onRegionChange: (lat: number, lng: number, latDelta: number, lngDelta: number) => void;
  onMapClick: () => void;
}

const MapEvents = ({ onRegionChange, onMapClick }: MapEventsProps): null => {
  useMapEvents({
    moveend(e) {
      const map = e.target;
      const center = map.getCenter();
      const zoom = map.getZoom();
      const latDelta = zoomToLatDelta(zoom);
      const bounds = map.getBounds();
      const lngDelta = bounds.getEast() - bounds.getWest();
      onRegionChange(center.lat, center.lng, latDelta, lngDelta);
    },
    click() {
      onMapClick();
    },
  });
  return null;
};

interface MapControllerProps {
  flyToRef: React.MutableRefObject<((lat: number, lng: number, zoom?: number) => void) | null>;
}

const MapController = ({ flyToRef }: MapControllerProps): null => {
  const map = useMap();
  useEffect(() => {
    flyToRef.current = (lat: number, lng: number, zoom?: number) => {
      map.flyTo([lat, lng], zoom ?? map.getZoom(), { duration: 0.5 });
    };
  }, [map, flyToRef]);
  return null;
};

// =============================================================================
// WEB BOTTOM SHEET (CSS-transition three-state)
// =============================================================================

type SheetState = 'collapsed' | 'mid' | 'expanded';

const getSheetHeight = (state: SheetState, windowHeight: number): number => {
  switch (state) {
    case 'collapsed': return COLLAPSED_HEIGHT;
    case 'mid': return windowHeight * MID_FRACTION;
    case 'expanded': return windowHeight * EXPANDED_FRACTION;
  }
};

interface WebBottomSheetProps {
  sheetState: SheetState;
  onChangeState: (state: SheetState) => void;
  children: React.ReactNode;
}

const WebBottomSheet = memo(({ sheetState, onChangeState, children }: WebBottomSheetProps) => {
  const windowHeight = Dimensions.get('window').height;
  const height = getSheetHeight(sheetState, windowHeight);

  const handleHandlePress = useCallback(() => {
    const next: Record<SheetState, SheetState> = {
      collapsed: 'mid',
      mid: 'expanded',
      expanded: 'collapsed',
    };
    onChangeState(next[sheetState]);
  }, [sheetState, onChangeState]);

  return (
    <View
      style={[
        sheetStyles.container,
        {
          height,
          // @ts-ignore — web-only CSS property
          transition: 'height 0.3s ease-out',
        },
      ]}
    >
      <Pressable onPress={handleHandlePress} style={sheetStyles.handleArea}>
        <View style={sheetStyles.handle} />
      </Pressable>
      <View style={sheetStyles.content}>
        {children}
      </View>
    </View>
  );
});

WebBottomSheet.displayName = 'WebBottomSheet';

const sheetStyles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    zIndex: 2000,
    overflow: 'hidden',
  },
  handleArea: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
  },
  content: {
    flex: 1,
    overflow: 'hidden',
  },
});

// =============================================================================
// SORT HELPER
// =============================================================================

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

// =============================================================================
// MAIN SCREEN
// =============================================================================

export const GravityMapScreenV2 = memo(() => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const { region, updateRegion } = useMapRegion();
  const { firebaseUser, userDocument } = useAuth();
  const alert = useAlert();
  const flyToRef = useRef<((lat: number, lng: number, zoom?: number) => void) | null>(null);

  // State
  const [selectedCourt, setSelectedCourt] = useState<Court | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const [showSettingsPrompt, setShowSettingsPrompt] = useState(false);
  const [liveRegion, setLiveRegion] = useState(region);
  const [friendsFilter, setFriendsFilter] = useState(false);
  const [indoorFilter, setIndoorFilter] = useState(false);
  const [sheetState, setSheetState] = useState<SheetState>('collapsed');
  const [sortBy, setSortBy] = useState<SortOption>('recommended');

  const following = useMemo(() => userDocument?.following ?? [], [userDocument?.following]);

  const { presenceList, isCurrentUserPresent, myPresence } = useCourtPresence(
    selectedCourt?.id ?? null,
    firebaseUser?.uid ?? '',
    following,
  );

  // Sync region
  useEffect(() => { setLiveRegion(region); }, [region]);

  const handleRegionChange = useCallback(
    (lat: number, lng: number, latDelta: number, lngDelta: number) => {
      const newRegion = { latitude: lat, longitude: lng, latitudeDelta: latDelta, longitudeDelta: lngDelta };
      setLiveRegion(newRegion);
      updateRegion(newRegion);
    },
    [updateRegion],
  );

  const handleMapClick = useCallback(() => {
    if (selectedCourt) {
      setSelectedCourt(null);
      setSheetState('collapsed');
    }
  }, [selectedCourt]);

  // Clustering
  const clusteredData = clusterCourts(MOCK_COURTS, liveRegion.latitudeDelta, liveRegion.longitudeDelta);

  // Filter + sort courts
  const processedCourts = useMemo(() => {
    let result = [...MOCK_COURTS];
    if (friendsFilter) result = result.filter(c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0);
    if (indoorFilter) result = result.filter(c => c.isIndoor);
    return sortCourts(result, sortBy);
  }, [friendsFilter, indoorFilter, sortBy]);

  // Location
  const { state: locationState, setPreference } = useLocationPreference();
  const mapCenter = { lat: region.latitude, lng: region.longitude };
  const { fetchGPS } = useLocation({ preference: locationState.preference, mapCenter });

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
    setSelectedCourt(court);
    setSheetState('mid');
    const sheetFraction = 0.55;
    const latOffset = liveRegion.latitudeDelta * sheetFraction / 2;
    flyToRef.current?.(court.latitude - latOffset, court.longitude);
  }, [liveRegion.latitudeDelta]);

  const handleClusterPress = useCallback((cluster: CourtCluster) => {
    flyToRef.current?.(
      cluster.latitude,
      cluster.longitude,
      latDeltaToZoom(liveRegion.latitudeDelta / 3),
    );
  }, [liveRegion.latitudeDelta]);

  const handleLocationPress = useCallback(async () => {
    if (locationState.preference === 'gps_active') {
      const coords = await fetchGPS();
      if (coords) flyToRef.current?.(coords.lat, coords.lng);
    } else { setShowSettingsPrompt(true); }
  }, [locationState.preference, fetchGPS]);

  const handleFilterPress = useCallback(() => {
    navigation.navigate('FilterPage');
  }, [navigation]);

  const handleDeselectCourt = useCallback(() => {
    setSelectedCourt(null);
    setSheetState('collapsed');
  }, []);

  const handleCollapseToMap = useCallback(() => {
    setSheetState('collapsed');
  }, []);

  const handleCycleSortBy = useCallback(() => {
    setSortBy(prev => {
      const options: SortOption[] = ['recommended', 'nearest', 'most_active'];
      return options[(options.indexOf(prev) + 1) % options.length];
    });
  }, []);

  const handleCourtCardPress = useCallback((court: Court) => {
    handlePinPress(court);
  }, [handlePinPress]);

  const initialZoom = latDeltaToZoom(region.latitudeDelta);
  const isCourtMode = selectedCourt !== null;
  const isExpanded = sheetState === 'expanded';

  return (
    <View style={styles.container}>
      {/* LEAFLET MAP */}
      <View style={styles.mapWrapper}>
        <MapContainer
          center={[region.latitude, region.longitude]}
          zoom={initialZoom}
          style={{ width: '100%', height: '100%' }}
          zoomControl={false}
          attributionControl={false}
        >
          <TileLayer url="https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png" />
          <MapEvents onRegionChange={handleRegionChange} onMapClick={handleMapClick} />
          <MapController flyToRef={flyToRef} />

          {clusteredData.map((item) => {
            if (item.type === 'court') {
              const court = item.data;
              return (
                <Marker
                  key={court.id}
                  position={[court.latitude, court.longitude]}
                  icon={getCourtIconV2(court)}
                  eventHandlers={{
                    click: (e) => {
                      L.DomEvent.stopPropagation(e);
                      handlePinPress(court);
                    },
                  }}
                />
              );
            } else {
              const cluster = item.data;
              return (
                <Marker
                  key={cluster.id}
                  position={[cluster.latitude, cluster.longitude]}
                  icon={buildClusterIcon(cluster, liveRegion.latitudeDelta)}
                  eventHandlers={{
                    click: (e) => {
                      L.DomEvent.stopPropagation(e);
                      handleClusterPress(cluster);
                    },
                  }}
                />
              );
            }
          })}
        </MapContainer>
      </View>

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

      {/* LOCATE ME — bottom left */}
      <View style={[styles.locateContainer, { bottom: getSheetHeight(sheetState, Dimensions.get('window').height) + 16 }]}>
        <Pressable onPress={handleLocationPress} style={styles.locateButton}>
          <Navigation size={22} color={COLORS.NEUTRAL} />
        </Pressable>
      </View>

      {/* BOTTOM SHEET */}
      <WebBottomSheet sheetState={sheetState} onChangeState={setSheetState}>
        {isCourtMode ? (
          <ScrollView contentContainerStyle={styles.sheetScroll}>
            <CourtDetailContent
              court={selectedCourt}
              presenceList={presenceList}
              isCurrentUserPresent={isCurrentUserPresent}
              myPresence={myPresence}
              followersCount={userDocument?.followersCount ?? 0}
              isCheckingIn={isCheckingIn}
              onCheckIn={handleCheckIn}
              onLeave={handleLeave}
              onSchedule={handleSchedule}
              onBack={handleDeselectCourt}
            />
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.sheetScroll}>
            <SummaryLine courts={MOCK_COURTS} friendsFilter={friendsFilter} indoorFilter={indoorFilter} />
            {isExpanded && (
              <Pressable onPress={handleCycleSortBy} style={styles.sortRow}>
                <Text style={styles.sortText}>Sort: {SORT_LABELS[sortBy]}</Text>
              </Pressable>
            )}
            {processedCourts.map((court) => (
              <CourtCard key={court.id} court={court} onPress={handleCourtCardPress} />
            ))}
          </ScrollView>
        )}
      </WebBottomSheet>

      {/* Floating "Map" button — visible when sheet is fully expanded in list mode */}
      {isExpanded && !isCourtMode && (
        <View style={styles.mapButtonContainer}>
          <Pressable onPress={handleCollapseToMap} style={styles.mapButton}>
            <MapIcon size={18} color="#3B82F6" />
            <Text style={styles.mapButtonText}>Map</Text>
          </Pressable>
        </View>
      )}

      {/* Settings prompt */}
      <SettingsPromptSheet
        visible={showSettingsPrompt}
        onChangeSettings={() => { setShowSettingsPrompt(false); }}
        onMaybeLater={() => setShowSettingsPrompt(false)}
      />
    </View>
  );
});

GravityMapScreenV2.displayName = 'GravityMapScreenV2';

// =============================================================================
// STYLES
// =============================================================================

const styles = StyleSheet.create({
  container: { flex: 1 },
  mapWrapper: { ...StyleSheet.absoluteFillObject },
  topControls: { position: 'absolute', left: 16, right: 16, zIndex: 1000 },
  searchRow: { flexDirection: 'row', gap: 8 },
  searchBar: {
    flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF',
    borderRadius: 22, paddingHorizontal: 16, height: 44, gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4,
  },
  searchInput: { flex: 1, fontSize: 16, color: '#1F2937', padding: 0 },
  filterButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 4,
  },
  locateContainer: { position: 'absolute', left: 16, zIndex: 1000 },
  locateButton: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E5E7EB',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 4,
  },
  sheetScroll: { paddingBottom: 100 },
  sortRow: { paddingHorizontal: 16, paddingBottom: 8 },
  sortText: { fontSize: 14, fontWeight: '600', color: '#3B82F6' },
  mapButtonContainer: {
    position: 'absolute',
    bottom: 100,
    alignSelf: 'center',
    zIndex: 3000,
  },
  mapButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#FFFFFF', paddingHorizontal: 20, paddingVertical: 10,
    borderRadius: 20, borderWidth: 1, borderColor: '#E5E7EB',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 8,
  },
  mapButtonText: { fontSize: 15, fontWeight: '600', color: '#3B82F6' },
});
