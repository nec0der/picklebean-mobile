/**
 * Map Version Preference Hook
 * Persists v1/v2 preference to AsyncStorage.
 * Follows the same pattern as useLocationPreference.
 */

import { useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type MapVersion = 'v1' | 'v2';

const MAP_VERSION_KEY = '@map_version_v1';
const DEFAULT_VERSION: MapVersion = 'v1';

interface UseMapVersionReturn {
  version: MapVersion;
  setVersion: (v: MapVersion) => Promise<void>;
  loading: boolean;
}

export function useMapVersion(): UseMapVersionReturn {
  const [version, setVersionState] = useState<MapVersion>(DEFAULT_VERSION);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadVersion = async () => {
      try {
        const stored = await AsyncStorage.getItem(MAP_VERSION_KEY);
        if (stored === 'v1' || stored === 'v2') {
          setVersionState(stored);
        }
      } catch (error) {
        console.error('Error loading map version:', error);
      } finally {
        setLoading(false);
      }
    };

    loadVersion();
  }, []);

  const setVersion = useCallback(async (v: MapVersion) => {
    try {
      await AsyncStorage.setItem(MAP_VERSION_KEY, v);
      setVersionState(v);
    } catch (error) {
      console.error('Error saving map version:', error);
    }
  }, []);

  return { version, setVersion, loading };
}
