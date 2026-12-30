/**
 * GravityMapScreen — Web version using Leaflet
 *
 * Drop-in replacement for the native MapView-based screen.
 * Uses react-leaflet + OpenStreetMap tiles (free, no API key).
 */

import { memo, useState, useCallback, useRef, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Switch,
  TextInput,
} from 'react-native';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search, Navigation } from 'lucide-react-native';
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
import { CourtBottomSheet } from '@/components/gravity/CourtBottomSheet';
import * as presenceService from '@/services/presenceService';
import { SettingsPromptSheet } from '@/components/features/play/SettingsPromptSheet';
import { FLOATING_TAB_BAR_HEIGHT } from '@/navigation/tabs/constants';
import type { RootStackParamList } from '@/types/navigation';

// =============================================================================
// DESIGN TOKENS
// =============================================================================

const SPACING = {
  MICRO: 4,
  TIGHT: 8,
  DEFAULT: 16,
  RELAXED: 24,
  SECTION: 32,
} as const;

const COLORS = {
  PRIMARY: '#3B82F6',
  PRIMARY_LIGHT: '#60A5FA',
  ACCENT: '#F97316',
  NEUTRAL: '#6B7280',
} as const;

// =============================================================================
// LEAFLET HELPERS
// =============================================================================

/** Convert Leaflet zoom level to latitudeDelta (approx) */
const zoomToLatDelta = (zoom: number): number => 360 / Math.pow(2, zoom);

/** Convert latitudeDelta to Leaflet zoom level (approx) */
const latDeltaToZoom = (latDelta: number): number =>
  Math.log2(360 / Math.max(latDelta, 0.001));

/** Create a Leaflet divIcon from HTML string */
const makeDivIcon = (html: string, size: [number, number]): L.DivIcon =>
  L.divIcon({
    html,
    className: '',
    iconSize: size,
    iconAnchor: [size[0] / 2, size[1] / 2],
  });

// =============================================================================
// PIN ICON BUILDERS
// =============================================================================

type PinState = 'empty' | 'active' | 'friend_active' | 'scheduled_session';

const derivePinState = (court: Court): PinState => {
  const { activePlayersNow, hasActiveSession, friendAvatars, sessionCreatorAvatar } = court.derived;
  if (friendAvatars && friendAvatars.length > 0 && activePlayersNow > 0) return 'friend_active';
  if (activePlayersNow > 0) return 'active';
  if (hasActiveSession && sessionCreatorAvatar) return 'scheduled_session';
  return 'empty';
};

const emptyPinIcon = makeDivIcon(
  `<div style="
    width:16px;height:16px;border-radius:50%;
    background:#9CA3AF;border:3px solid #fff;
    box-shadow:0 1px 3px rgba(0,0,0,0.15);
  "></div>`,
  [22, 22],
);

const activePinIcon = makeDivIcon(
  `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
    <div style="
      position:absolute;width:36px;height:36px;border-radius:50%;
      background:#F97316;opacity:0.35;
      animation:pulse 1.6s ease-in-out infinite;
    "></div>
    <div style="
      width:22px;height:22px;border-radius:50%;
      background:#F97316;border:3px solid #fff;
      box-shadow:0 2px 4px rgba(0,0,0,0.2);
      position:relative;z-index:1;
    "></div>
  </div>
  <style>
    @keyframes pulse{0%,100%{transform:scale(1);opacity:0.35}50%{transform:scale(1.3);opacity:0}}
  </style>`,
  [36, 36],
);

const buildFriendIcon = (avatars: string[], totalCount: number): L.DivIcon => {
  const display = avatars.slice(0, 3);
  const avatarHtml = display
    .map(
      (uri, i) =>
        `<div style="
          width:28px;height:28px;border-radius:50%;border:2.5px solid #fff;
          overflow:hidden;background:#D1D5DB;
          margin-left:${i > 0 ? '-10px' : '0'};
          z-index:${3 - i};position:relative;
          box-shadow:0 2px 4px rgba(0,0,0,0.2);
        "><img src="${uri}" style="width:100%;height:100%;object-fit:cover;" /></div>`,
    )
    .join('');

  return makeDivIcon(
    `<div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
      <div style="display:flex;align-items:center;">${avatarHtml}</div>
      <div style="
        min-width:22px;height:18px;padding:0 6px;border-radius:9px;
        background:#fff;display:flex;align-items:center;justify-content:center;
        font-size:11px;font-weight:700;color:#1F2937;
        box-shadow:0 1px 3px rgba(0,0,0,0.15);
      ">${totalCount}</div>
    </div>`,
    [70, 60],
  );
};

const buildSessionIcon = (avatarUri: string): L.DivIcon =>
  makeDivIcon(
    `<div style="position:relative;width:44px;height:44px;display:flex;align-items:center;justify-content:center;">
      <div style="
        width:28px;height:28px;border-radius:50%;border:2.5px solid #fff;
        overflow:hidden;background:#D1D5DB;
        box-shadow:0 2px 4px rgba(0,0,0,0.2);
      "><img src="${avatarUri}" style="width:100%;height:100%;object-fit:cover;" /></div>
      <div style="
        position:absolute;bottom:4px;right:4px;
        width:16px;height:16px;border-radius:50%;
        background:#3B82F6;border:2px solid #fff;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 1px 3px rgba(0,0,0,0.2);
      ">
        <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
      </div>
    </div>`,
    [44, 44],
  );

const getCourtIcon = (court: Court): L.DivIcon => {
  const state = derivePinState(court);
  switch (state) {
    case 'empty':
      return emptyPinIcon;
    case 'active':
      return activePinIcon;
    case 'friend_active':
      return buildFriendIcon(
        court.derived.friendAvatars || [],
        court.derived.activePlayersNow,
      );
    case 'scheduled_session':
      return buildSessionIcon(court.derived.sessionCreatorAvatar || '');
  }
};

// =============================================================================
// V2 PIN ICON BUILDERS (3-state simplified system)
// =============================================================================

type V2PinState = 'empty' | 'active' | 'friend_active';

const derivePinStateV2 = (court: Court): V2PinState => {
  const { activePlayersNow, friendAvatars } = court.derived;
  if (friendAvatars && friendAvatars.length > 0 && activePlayersNow > 0) return 'friend_active';
  if (activePlayersNow > 0) return 'active';
  return 'empty'; // scheduled_session falls through to empty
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
    case 'empty':
      return emptyPinIconV2;
    case 'active':
      return activePinIconV2;
    case 'friend_active':
      return buildFriendIconV2(court.derived.friendAvatars || []);
  }
};

const buildClusterIcon = (cluster: CourtCluster, latDelta: number): L.DivIcon => {
  const hasActivity = cluster.totalPlayers > 0;
  const color = hasActivity ? '#F97316' : '#9CA3AF';
  const size = latDelta > 0.05 ? 36 : 32;

  const friendAvatar = cluster.courts.reduce<string | null>((found, court) => {
    if (found) return found;
    const avatars = court.derived.friendAvatars;
    return avatars && avatars.length > 0 ? avatars[0] : null;
  }, null);

  const avatarOverlay = friendAvatar
    ? `<div style="
        position:absolute;top:0;right:0;
        width:28px;height:28px;border-radius:50%;
        border:2.5px solid #fff;overflow:hidden;background:#D1D5DB;
        box-shadow:0 2px 4px rgba(0,0,0,0.2);
      "><img src="${friendAvatar}" style="width:100%;height:100%;object-fit:cover;" /></div>`
    : '';

  return makeDivIcon(
    `<div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;">
      <div style="
        width:${size}px;height:${size}px;border-radius:50%;
        background:${color};border:3px solid #fff;
        display:flex;align-items:center;justify-content:center;
        font-size:12px;font-weight:800;color:#fff;
        box-shadow:0 2px 4px rgba(0,0,0,0.2);
      ">${cluster.courts.length}</div>
      ${avatarOverlay}
    </div>`,
    [56, 56],
  );
};

// =============================================================================
// STATUS PILL
// =============================================================================

interface StatusPillProps {
  courts: Court[];
  followingCount: number;
  onZoomToFriends: (friendCourts: Court[]) => void;
}

const StatusPill = memo(({ courts, followingCount, onZoomToFriends }: StatusPillProps) => {
  const courtsWithFriends = useMemo(
    () => courts.filter(c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0),
    [courts],
  );

  const hasFriendActivity = courtsWithFriends.length > 0;

  const statusText = useMemo(() => {
    const totalFriendCount = courtsWithFriends.reduce(
      (sum, c) => sum + (c.derived.friendAvatars?.length ?? 0),
      0,
    );
    const activeCourts = courts.filter(c => c.derived.activePlayersNow > 0);

    if (totalFriendCount > 0 && courtsWithFriends.length > 0) {
      const friendWord = totalFriendCount === 1 ? 'friend' : 'friends';
      const courtWord = courtsWithFriends.length === 1 ? 'court' : 'courts';
      return `${totalFriendCount} ${friendWord} playing at ${courtsWithFriends.length} ${courtWord}`;
    }
    if (activeCourts.length > 0) return 'Courts are active near you';
    if (followingCount > 0) return "Your friends aren't playing yet";

    const hour = new Date().getHours();
    if (hour >= 20 || hour < 6) return 'Courts are winding down. See you tomorrow!';
    if (followingCount === 0) return 'Follow friends to see them on the map';
    return 'Courts are active near you';
  }, [courts, courtsWithFriends, followingCount]);

  const handlePress = useCallback(() => {
    if (hasFriendActivity) onZoomToFriends(courtsWithFriends);
  }, [hasFriendActivity, courtsWithFriends, onZoomToFriends]);

  return (
    <Pressable onPress={handlePress} disabled={!hasFriendActivity} style={statusPillStyles.container}>
      {hasFriendActivity && <View style={statusPillStyles.greenDot} />}
      <Text style={statusPillStyles.text}>{statusText}</Text>
    </Pressable>
  );
});

StatusPill.displayName = 'StatusPill';

// =============================================================================
// OVERVIEW PILL (V2 — aggregated bottom pill with expandable panel)
// =============================================================================

interface OverviewPillProps {
  courts: Court[];
  flyToRef: React.MutableRefObject<((lat: number, lng: number, zoom?: number) => void) | null>;
  setSelectedCourt: (court: Court | null) => void;
  liveRegion: { latitudeDelta: number };
}

const OverviewPill = memo(({ courts, flyToRef, setSelectedCourt, liveRegion }: OverviewPillProps) => {
  const [expanded, setExpanded] = useState(false);

  const friendCourts = useMemo(
    () => courts.filter(c => c.derived.friendAvatars && c.derived.friendAvatars.length > 0 && c.derived.activePlayersNow > 0),
    [courts],
  );
  const activeCourts = useMemo(
    () => courts.filter(c => c.derived.activePlayersNow > 0),
    [courts],
  );
  const scheduledCourts = useMemo(
    () => courts.filter(c => c.derived.sessionCreatorAvatar && c.derived.activePlayersNow === 0),
    [courts],
  );

  const totalFriends = friendCourts.reduce((sum, c) => sum + (c.derived.friendAvatars?.length ?? 0), 0);

  const handleCourtTap = useCallback((court: Court) => {
    setExpanded(false);
    setSelectedCourt(court);
    const sheetFraction = 0.55;
    const latOffset = liveRegion.latitudeDelta * sheetFraction / 2;
    flyToRef.current?.(court.latitude - latOffset, court.longitude, 15);
  }, [flyToRef, setSelectedCourt, liveRegion.latitudeDelta]);

  const parts: string[] = [];
  if (totalFriends > 0) parts.push(`${totalFriends} friend${totalFriends === 1 ? '' : 's'}`);
  if (activeCourts.length > 0) parts.push(`${activeCourts.length} active`);
  if (scheduledCourts.length > 0) parts.push(`${scheduledCourts.length} later`);
  const summaryText = parts.join(' \u00B7 ') || 'No activity';

  return (
    <>
      {/* Backdrop when expanded */}
      {expanded && (
        <Pressable
          onPress={() => setExpanded(false)}
          style={overviewStyles.backdrop}
        />
      )}

      <View style={overviewStyles.wrapper}>
        {/* Expanded panel */}
        {expanded && (
          <View style={overviewStyles.panel}>
            {/* FRIENDS PLAYING */}
            {friendCourts.length > 0 && (
              <View style={overviewStyles.section}>
                <Text style={overviewStyles.sectionTitle}>FRIENDS PLAYING</Text>
                {friendCourts.map(court => (
                  <Pressable
                    key={court.id}
                    onPress={() => handleCourtTap(court)}
                    style={overviewStyles.row}
                  >
                    <View style={overviewStyles.rowAvatarStack}>
                      {(court.derived.friendAvatars || []).slice(0, 2).map((uri, i) => (
                        <View key={i} style={[overviewStyles.rowAvatar, { marginLeft: i > 0 ? -8 : 0, zIndex: 3 - i }]}>
                          <img src={uri} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 } as any} />
                        </View>
                      ))}
                    </View>
                    <View style={overviewStyles.rowText}>
                      <Text style={overviewStyles.rowPrimary}>
                        {court.derived.friendAvatars?.length} friend{(court.derived.friendAvatars?.length ?? 0) > 1 ? 's' : ''}
                      </Text>
                      <Text style={overviewStyles.rowSecondary}>{court.name}</Text>
                    </View>
                    <Text style={overviewStyles.rowArrow}>{'\u203A'}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {/* COMING UP */}
            {scheduledCourts.length > 0 && (
              <View style={overviewStyles.section}>
                <Text style={overviewStyles.sectionTitle}>COMING UP</Text>
                {scheduledCourts.map(court => (
                  <Pressable
                    key={court.id}
                    onPress={() => handleCourtTap(court)}
                    style={overviewStyles.row}
                  >
                    <View style={[overviewStyles.rowAvatar, { marginLeft: 0 }]}>
                      <img
                        src={court.derived.sessionCreatorAvatar}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 12 } as any}
                      />
                    </View>
                    <View style={overviewStyles.rowText}>
                      <Text style={overviewStyles.rowPrimary}>{court.name}</Text>
                      <Text style={overviewStyles.rowSecondary}>Session planned</Text>
                    </View>
                    <Text style={overviewStyles.rowArrow}>{'\u203A'}</Text>
                  </Pressable>
                ))}
              </View>
            )}

            {/* EXPLORE */}
            <View style={overviewStyles.section}>
              <Text style={overviewStyles.sectionTitle}>EXPLORE</Text>
              <View style={overviewStyles.filterRow}>
                {['Indoor Courts', 'Open Now', 'Friends Nearby'].map(label => (
                  <View key={label} style={overviewStyles.filterChip}>
                    <Text style={overviewStyles.filterChipText}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}

        {/* Pill */}
        <Pressable onPress={() => setExpanded(prev => !prev)} style={overviewStyles.pill}>
          <View style={overviewStyles.pillDot} />
          <Text style={overviewStyles.pillText}>{summaryText}</Text>
          <Text style={overviewStyles.pillChevron}>{expanded ? '\u2304' : '\u2303'}</Text>
        </Pressable>
      </View>
    </>
  );
});

OverviewPill.displayName = 'OverviewPill';

const overviewStyles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1500,
  },
  wrapper: {
    position: 'absolute',
    bottom: 30,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 1600,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  pillText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#374151',
  },
  pillChevron: {
    fontSize: 16,
    color: '#9CA3AF',
    marginLeft: 2,
  },
  panel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    marginBottom: 8,
    width: 320,
    maxHeight: 360,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
  },
  section: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#9CA3AF',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 10,
  },
  rowAvatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#D1D5DB',
  },
  rowText: {
    flex: 1,
  },
  rowPrimary: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1F2937',
  },
  rowSecondary: {
    fontSize: 12,
    color: '#6B7280',
  },
  rowArrow: {
    fontSize: 18,
    color: '#9CA3AF',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterChip: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#374151',
  },
});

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
// MAP EVENT BRIDGE — syncs Leaflet events to RN state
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

// =============================================================================
// MAP CONTROLLER — imperative map operations
// =============================================================================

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
  const [v2Mode, setV2Mode] = useState(false);

  // Leaflet flyTo ref for imperative map control
  const flyToRef = useRef<((lat: number, lng: number, zoom?: number) => void) | null>(null);

  // Live region for clustering
  const [liveRegion, setLiveRegion] = useState(region);

  useEffect(() => {
    setLiveRegion(region);
  }, [region]);

  const following = useMemo(() => userDocument?.following ?? [], [userDocument?.following]);

  const { presenceList, isCurrentUserPresent, myPresence } = useCourtPresence(
    selectedCourt?.id ?? null,
    firebaseUser?.uid ?? '',
    following,
  );

  // Handle Leaflet region changes
  const handleRegionChange = useCallback(
    (lat: number, lng: number, latDelta: number, lngDelta: number) => {
      const newRegion = { latitude: lat, longitude: lng, latitudeDelta: latDelta, longitudeDelta: lngDelta };
      setLiveRegion(newRegion);
      updateRegion(newRegion);
    },
    [updateRegion],
  );

  const handleMapClick = useCallback(() => {
    if (selectedCourt) setSelectedCourt(null);
  }, [selectedCourt]);

  // Cluster
  const clusteredData = clusterCourts(MOCK_COURTS, liveRegion.latitudeDelta, liveRegion.longitudeDelta);

  // Location state
  const { state: locationState, setPreference } = useLocationPreference();
  const mapCenter = { lat: region.latitude, lng: region.longitude };
  const { fetchGPS } = useLocation({ preference: locationState.preference, mapCenter });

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

  // Presence handlers
  const handleCheckIn = useCallback(async () => {
    if (isCheckingIn || !selectedCourt || !firebaseUser || !userDocument) return;
    setIsCheckingIn(true);
    try {
      await presenceService.checkIn(selectedCourt, firebaseUser, userDocument, 0);
    } catch {
      alert.show('Check-in failed', "Couldn't check in. Try again.");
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
          alert.show('Check-out failed', "Couldn't check out. Try again.");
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

  // Pin press — select court + pan map
  const handlePinPress = useCallback(
    (court: Court) => {
      setSelectedCourt(court);
      const sheetFraction = 0.55;
      const latOffset = liveRegion.latitudeDelta * sheetFraction / 2;
      flyToRef.current?.(court.latitude - latOffset, court.longitude);
    },
    [liveRegion.latitudeDelta],
  );

  // Cluster press — zoom in
  const handleClusterPress = useCallback(
    (cluster: CourtCluster) => {
      flyToRef.current?.(
        cluster.latitude,
        cluster.longitude,
        latDeltaToZoom(liveRegion.latitudeDelta / 3),
      );
    },
    [liveRegion.latitudeDelta],
  );

  // Location button
  const handleLocationButtonPress = useCallback(async () => {
    if (locationState.preference === 'gps_active') {
      const coords = await fetchGPS();
      if (coords) flyToRef.current?.(coords.lat, coords.lng);
    } else {
      setShowSettingsPrompt(true);
    }
  }, [locationState.preference, fetchGPS]);

  const handleChangeSettings = useCallback(() => {
    setShowSettingsPrompt(false);
  }, []);

  const handleMaybeLater = useCallback(() => {
    setShowSettingsPrompt(false);
  }, []);

  // Zoom to friends
  const handleZoomToFriends = useCallback((friendCourts: Court[]) => {
    if (friendCourts.length === 0) return;
    let minLat = Infinity, maxLat = -Infinity;
    let minLng = Infinity, maxLng = -Infinity;
    for (const c of friendCourts) {
      if (c.latitude < minLat) minLat = c.latitude;
      if (c.latitude > maxLat) maxLat = c.latitude;
      if (c.longitude < minLng) minLng = c.longitude;
      if (c.longitude > maxLng) maxLng = c.longitude;
    }
    const centerLat = (minLat + maxLat) / 2;
    const centerLng = (minLng + maxLng) / 2;
    const latDelta = Math.max((maxLat - minLat) * 1.4, 0.005);
    flyToRef.current?.(centerLat, centerLng, latDeltaToZoom(latDelta));
  }, []);

  const initialZoom = latDeltaToZoom(region.latitudeDelta);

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
          <TileLayer url={v2Mode
            ? "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
            : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"} />
          <MapEvents onRegionChange={handleRegionChange} onMapClick={handleMapClick} />
          <MapController flyToRef={flyToRef} />

          {clusteredData.map((item) => {
            if (item.type === 'court') {
              const court = item.data;
              return (
                <Marker
                  key={court.id}
                  position={[court.latitude, court.longitude]}
                  icon={v2Mode ? getCourtIconV2(court) : getCourtIcon(court)}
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

      {/* TOP CONTROLS */}
      <View style={[styles.topControls, { top: insets.top + SPACING.TIGHT }]}>
        <View style={styles.searchBar}>
          <Search size={18} color={COLORS.NEUTRAL} />
          <TextInput
            placeholder="Search courts..."
            placeholderTextColor={COLORS.NEUTRAL}
            style={styles.searchInput}
          />
        </View>

        {!v2Mode && (
          <StatusPill
            courts={MOCK_COURTS}
            followingCount={following.length}
            onZoomToFriends={handleZoomToFriends}
          />
        )}
      </View>

      {/* V2 MAP IA TOGGLE */}
      <View style={[styles.v2Toggle, { bottom: 30 }]}>
        <Text style={styles.v2Label}>V2</Text>
        <Switch
          value={v2Mode}
          onValueChange={setV2Mode}
          trackColor={{ false: '#D1D5DB', true: '#F97316' }}
          thumbColor="#FFFFFF"
          style={{ transform: [{ scaleX: 0.75 }, { scaleY: 0.75 }] }}
        />
      </View>

      {/* OVERVIEW PILL (V2 only) */}
      {v2Mode && (
        <OverviewPill
          courts={MOCK_COURTS}
          flyToRef={flyToRef}
          setSelectedCourt={setSelectedCourt}
          liveRegion={liveRegion}
        />
      )}

      {/* LOCATION BUTTON */}
      <View style={[styles.locationButtonContainer, { bottom: 30 }]}>
        <Pressable onPress={handleLocationButtonPress} style={styles.locationButton}>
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

      {/* Settings prompt */}
      <SettingsPromptSheet
        visible={showSettingsPrompt}
        onChangeSettings={handleChangeSettings}
        onMaybeLater={handleMaybeLater}
      />
    </View>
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
  mapWrapper: {
    ...StyleSheet.absoluteFillObject,
  },
  topControls: {
    position: 'absolute',
    left: SPACING.DEFAULT,
    right: SPACING.DEFAULT,
    gap: SPACING.MICRO,
    zIndex: 1000,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#1F2937',
    padding: 0,
  },
  v2Toggle: {
    position: 'absolute',
    left: SPACING.DEFAULT,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(107,114,128,0.85)',
    borderRadius: 16,
    paddingLeft: 10,
    paddingRight: 4,
    paddingVertical: 2,
    gap: 2,
    zIndex: 1000,
  },
  v2Label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  locationButtonContainer: {
    position: 'absolute',
    right: SPACING.DEFAULT,
    zIndex: 1000,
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
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
});
