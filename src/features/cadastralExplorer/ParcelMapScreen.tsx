
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import MapView, {
  Polygon,
  PROVIDER_GOOGLE,
  UrlTile,
  type LatLng,
  type MapType,
} from 'react-native-maps';

import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ParcelFeature } from '../../types/cadastral';
import type { RootStackParamList } from '../../navigation/types';
import {
  prepareFeaturePolygons,
  type PolygonDiagnostics,
} from './polygonGeometry';

type Props = NativeStackScreenProps<RootStackParamList, 'ParcelMap'>;

type MapViewMode = 'street' | 'satellite' | 'boundary';

const IS_ANDROID = Platform.OS === 'android';
const IS_IOS = Platform.OS === 'ios';
const IS_GOOGLE_PROVIDER = IS_ANDROID || IS_IOS;

const MAP_TYPES_ANDROID: Record<MapViewMode, MapType> = {
  street: 'standard',
  satellite: 'hybrid',
  boundary: 'terrain',
};

const MAP_TYPES_IOS: Record<MapViewMode, MapType> = {
  street: 'standard',
  satellite: 'hybrid',
  boundary: 'standard',
};

// Parcel area is assumed to be stored in acres.
function sourceAreaAcres(feature: ParcelFeature): number | null {
  const value = Number(feature.properties.area);

  return Number.isFinite(value) && value >= 0 ? value : null;
}

// Calculate approximate parcel center.
function destinationFor(points: LatLng[]): LatLng | null {
  if (points.length < 3) return null;

  return {
    latitude:
      points.reduce((total, point) => total + point.latitude, 0) /
      points.length,

    longitude:
      points.reduce((total, point) => total + point.longitude, 0) /
      points.length,
  };
}

export function ParcelMapScreen({ route }: Props) {
  const map = useRef<MapView>(null);

  const { parcel } = route.params;

  // Map state
  const [mapViewMode, setMapViewMode] =
    useState<MapViewMode>('street');

  const [mapReady, setMapReady] = useState(false);
  const [mapLoaded, setMapLoaded] = useState(false);

  // Fallback state
  const [useOsmFallback, setUseOsmFallback] = useState(false);
  const [showMapHint, setShowMapHint] = useState(false);

  // Remount map when retrying Google Maps.
  const [mapRetryCount, setMapRetryCount] = useState(0);

  // Parcel calculations
  const logInvalidGeometry = useCallback((diagnostic: PolygonDiagnostics) => {
    if (!__DEV__) {
      return;
    }
    console.warn('[ParcelMap] Invalid geometry dropped', diagnostic);
  }, []);

  const preparedPolygons = useMemo(
    () =>
      prepareFeaturePolygons({
        feature: parcel,
        sourceKey: 'selected-parcel',
        sourceIndex: 0,
        onInvalid: logInvalidGeometry,
      }),
    [logInvalidGeometry, parcel],
  );

  const coordinates = useMemo(
    () =>
      preparedPolygons.flatMap(polygon => [
        ...polygon.outerRing,
        ...polygon.holes.flat(),
      ]),
    [preparedPolygons],
  );

  const destination = useMemo(
    () => destinationFor(coordinates),
    [coordinates],
  );

  const areaAcres = useMemo(
    () => sourceAreaAcres(parcel),
    [parcel],
  );

  const areaHectares =
    areaAcres === null
      ? null
      : areaAcres * 0.40468564224;

  const p = parcel.properties;

  // Select map type based on platform.
  const selectedMapType =
    IS_ANDROID
      ? MAP_TYPES_ANDROID[mapViewMode]
      : MAP_TYPES_IOS[mapViewMode];

  // OSM tiles are displayed over a map with its base tiles disabled.
  const mapType: MapType = useOsmFallback
    ? 'none'
    : selectedMapType;

  // Fit parcel boundary.
  const fitBoundary = useCallback(
    (animated: boolean) => {
      if (!map.current || coordinates.length < 3) {
        return;
      }

      try {
        map.current.fitToCoordinates(coordinates, {
          edgePadding: {
            top: 120,
            right: 60,
            bottom: 180,
            left: 60,
          },
          animated,
        });
      } catch (error) {
        console.warn('Parcel boundary fitting failed:', error);
      }
    },
    [coordinates],
  );

  // Automatically switch to OSM if Google Maps does not load.
  // Note: this is a timeout fallback, not actual tile-error detection.
  useEffect(() => {
    if (
      !IS_ANDROID ||
      !mapReady ||
      mapLoaded ||
      useOsmFallback
    ) {
      return;
    }

    const timer = setTimeout(() => {
      console.warn(
        'Google Maps did not report map loading within 25 seconds. Switching to OSM fallback.',
      );

      setUseOsmFallback(true);
      setShowMapHint(true);
    }, 25000);

    return () => clearTimeout(timer);
  }, [mapReady, mapLoaded, useOsmFallback]);

  // Retry Google Maps manually.
  const retryGoogleMaps = useCallback(() => {
    setMapReady(false);
    setMapLoaded(false);
    setUseOsmFallback(false);
    setShowMapHint(false);

    setMapRetryCount(previous => previous + 1);
  }, []);

  // Navigate to parcel.
  const navigateToParcel = useCallback(async () => {
    if (!destination) {
      Alert.alert(
        'Directions unavailable',
        'This parcel does not include a valid destination coordinate.',
      );
      return;
    }

    const { latitude, longitude } = destination;

    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${latitude},${longitude}&dirflg=d`
        : `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}&travelmode=driving`;

    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert(
        'Could not open Maps',
        'Please install or enable a maps application and try again.',
      );
    }
  }, [destination]);

  return (
    <View style={styles.page}>
      <MapView
        key={mapRetryCount}
        ref={map}
        provider={
          IS_GOOGLE_PROVIDER
            ? PROVIDER_GOOGLE
            : undefined
        }
        mapType={mapType}
        style={StyleSheet.absoluteFill}
        initialRegion={{
          latitude: 19.7515,
          longitude: 75.7139,
          latitudeDelta: 8,
          longitudeDelta: 8,
        }}
        onMapReady={() => {
          setMapReady(true);

          requestAnimationFrame(() => {
            fitBoundary(false);
          });
        }}
        onMapLoaded={() => {
          setMapLoaded(true);

          // Do not automatically disable OSM
          // after its fallback has been activated.
          if (!useOsmFallback) {
            setShowMapHint(false);
          }
        }}
      >
        {/* OpenStreetMap fallback tiles */}
        {IS_ANDROID && useOsmFallback && (
          <UrlTile
            urlTemplate="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maximumZ={19}
            flipY={false}
            zIndex={-1}
          />
        )}

        {/* Cadastral parcel boundaries */}
        {preparedPolygons.map(polygon => (
          <Polygon
            key={`selected-parcel-${polygon.id}`}
            coordinates={polygon.outerRing}
            holes={polygon.holes.length ? polygon.holes : undefined}
            fillColor="rgba(125, 210, 146, 0.35)"
            strokeColor="#1f7a3d"
            strokeWidth={3}
            zIndex={10}
          />
        ))}
      </MapView>

      {/* Loading indicator */}
      {IS_ANDROID &&
        !mapLoaded &&
        !useOsmFallback && (
          <View
            style={styles.mapLoadingOverlay}
            pointerEvents="none"
          >
            <ActivityIndicator
              size="small"
              color="#1f5438"
            />

            <Text style={styles.mapLoadingText}>
              Loading Google Maps...
            </Text>
          </View>
        )}

      {/* OSM fallback notification */}
      {IS_ANDROID && showMapHint && useOsmFallback && (
        <View style={styles.mapHint}>
          <View style={styles.mapHintHeader}>
            <Text style={styles.mapHintTitle}>
              OpenStreetMap fallback active
            </Text>

            <Pressable onPress={retryGoogleMaps}>
              <Text style={styles.retryText}>
                Retry Google
              </Text>
            </Pressable>
          </View>

          <Text style={styles.mapHintText}>
            Google Maps did not finish loading. Using
            OpenStreetMap tiles instead. Check your Google
            Maps API key and Android restrictions.
          </Text>

          <Text style={styles.osmAttribution}>
            © OpenStreetMap contributors
          </Text>
        </View>
      )}

      {/* Map view switcher */}
      <View style={styles.viewSwitcher}>
        {(
          [
            ['street', 'Street'],
            ['satellite', 'Satellite'],
            ['boundary', 'Boundary'],
          ] as const
        ).map(([mode, label]) => (
          <Pressable
            key={mode}
            onPress={() => setMapViewMode(mode)}
            style={[
              styles.viewButton,
              mapViewMode === mode &&
                styles.viewButtonActive,
            ]}
          >
            <Text
              style={[
                styles.viewButtonText,
                mapViewMode === mode &&
                  styles.viewButtonTextActive,
              ]}
            >
              {label}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Parcel information */}
      <View style={styles.banner}>
        <View style={styles.bannerTop}>
          <View>
            <Text style={styles.badgeText}>
              SELECTED PARCEL
            </Text>

            <Text style={styles.title}>
              Gat / Gut {p.PIN ?? '—'}
            </Text>
          </View>

          {areaHectares !== null && (
            <View style={styles.areaBox}>
              <Text style={styles.areaLabel}>
                AREA
              </Text>

              <Text style={styles.areaValue}>
                {areaHectares.toFixed(2)} ha
              </Text>
            </View>
          )}
        </View>

        <Text numberOfLines={1} style={styles.place}>
          {[p.VIL_NAME, p.THENAME, p.DTENAME]
            .filter(Boolean)
            .join(' · ') ||
            'Maharashtra cadastral boundary'}
        </Text>

        <View style={styles.actions}>
          <Pressable
            onPress={() => fitBoundary(true)}
            style={styles.action}
          >
            <Text style={styles.actionText}>
              Fit boundary
            </Text>
          </Pressable>

          <Pressable
            disabled={!destination}
            onPress={navigateToParcel}
            style={styles.action}
          >
            <Text
              style={[
                styles.actionText,
                !destination && styles.disabledAction,
              ]}
            >
              Navigate
            </Text>
          </Pressable>
        </View>
      </View>

      {/* Reference notice */}
      {/* <View style={styles.notice}>
        <Text style={styles.noticeText}>
          Reference geometry only · not a certified land record
        </Text>
      </View> */}
    </View>
  );
}

export default ParcelMapScreen;

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: '#dce6df',
  },

  viewSwitcher: {
    position: 'absolute',
    top: 55,
    right: 12,
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 11,
    padding: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },

  viewButton: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 8,
  },

  viewButtonActive: {
    backgroundColor: '#176948',
  },

  viewButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#587068',
  },

  viewButtonTextActive: {
    color: '#fff',
  },

  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 52,
    backgroundColor: '#fff',
    borderRadius: 15,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 6,
  },

  bannerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  badgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#2c7652',
    letterSpacing: 0.8,
  },

  title: {
    fontSize: 18,
    fontWeight: '900',
    color: '#173b2c',
    marginTop: 2,
  },

  place: {
    fontSize: 12,
    color: '#61776c',
    marginTop: 5,
  },

  areaBox: {
    backgroundColor: '#eef7ef',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'flex-end',
  },

  areaLabel: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#46805c',
  },

  areaValue: {
    fontSize: 15,
    fontWeight: '900',
    color: '#1f5438',
    marginTop: 1,
  },

  actions: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 5,
  },

  action: {
    paddingVertical: 4,
  },

  actionText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#18704b',
  },

  disabledAction: {
    opacity: 0.4,
  },

  notice: {
    position: 'absolute',
    top: 12,
    left: 12,
    backgroundColor: 'rgba(19,48,35,.82)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  noticeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },

  mapLoadingOverlay: {
    position: 'absolute',
    top: 92,
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  mapLoadingText: {
    color: '#1f5438',
    fontWeight: '700',
    fontSize: 12,
  },

  mapHint: {
    position: 'absolute',
    top: 132,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(138,29,29,0.94)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  mapHintHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  mapHintTitle: {
    color: '#fff',
    fontWeight: '900',
    fontSize: 12,
  },

  retryText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '900',
    textDecorationLine: 'underline',
  },

  mapHintText: {
    color: '#fff',
    fontSize: 11,
    marginTop: 5,
    lineHeight: 15,
  },

  osmAttribution: {
    color: '#fff',
    fontSize: 9,
    marginTop: 6,
    opacity: 0.85,
  },
});
