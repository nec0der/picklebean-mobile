/**
 * Web shim for react-native-maps
 * Provides no-op exports so modules that import react-native-maps
 * don't crash on web (e.g., ChatDetailScreen).
 */

import { View } from 'react-native';

const noop = () => null;

// Main MapView component — renders nothing on web
const MapView = View as any;
MapView.displayName = 'MapView';

// Marker, Polygon, etc. — all no-ops
const Marker = View as any;
const Polyline = View as any;
const Polygon = View as any;
const Circle = View as any;
const Overlay = View as any;
const Callout = View as any;
const CalloutSubview = View as any;
const Heatmap = View as any;
const Geojson = View as any;

// Provider constants
const PROVIDER_DEFAULT = null;
const PROVIDER_GOOGLE = 'google';

export default MapView;
export {
  Marker,
  Polyline,
  Polygon,
  Circle,
  Overlay,
  Callout,
  CalloutSubview,
  Heatmap,
  Geojson,
  PROVIDER_DEFAULT,
  PROVIDER_GOOGLE,
};
