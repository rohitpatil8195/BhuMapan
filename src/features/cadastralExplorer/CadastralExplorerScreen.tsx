import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Geolocation from '@react-native-community/geolocation';
import {
  ActivityIndicator,
  Alert,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SelectField } from '../../components/SelectField';
import { mahaParcelApi } from '../../services/api/mahaParcelApi';
import type { CatalogItem, ParcelFeature } from '../../types/cadastral';

type LatLng = {latitude: number; longitude: number};

type ReverseAddress = {
  village?: string;
  town?: string;
  hamlet?: string;
  suburb?: string;
  county?: string;
  state_district?: string;
  city_district?: string;
  municipality?: string;
  state?: string;
};

const QUICK_LOCATION_TIMEOUT_MS = 10000;
const PRECISE_LOCATION_TIMEOUT_MS = 20000;
const LOCATION_CACHE_MAX_AGE_MS = 120000;

const normalizeName = (value: string) =>
  value
    .toLowerCase()
    .replace(/district|taluka|tehsil|tahsil|block|village/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const pickByName = (items: CatalogItem[], candidates: Array<string | undefined>) => {
  const cleanedCandidates = candidates
    .filter((entry): entry is string => Boolean(entry && entry.trim()))
    .map(normalizeName)
    .filter(Boolean);

  if (!cleanedCandidates.length) {
    return null;
  }

  return (
    items.find(item => {
      const itemName = normalizeName(item.name);
      return cleanedCandidates.some(candidate =>
        itemName === candidate || itemName.includes(candidate) || candidate.includes(itemName),
      );
    }) ?? null
  );
};

async function reverseGeocode({latitude, longitude}: LatLng): Promise<ReverseAddress | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}`;
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
      },
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as {address?: ReverseAddress};
    return payload.address ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function CadastralExplorerScreen({
  onParcelPress,
  onVillageMapPress,
}: {
  onParcelPress: (parcel: ParcelFeature) => void;
  onVillageMapPress: (params: {
    parcels: ParcelFeature[];
    districtName?: string;
    talukaName?: string;
    villageName?: string;
    currentLocation?: LatLng;
  }) => void;
}) {
  const [districts, setDistricts] = useState<CatalogItem[]>([]);
  const [talukas, setTalukas] = useState<CatalogItem[]>([]);
  const [villages, setVillages] = useState<CatalogItem[]>([]);
  const [district, setDistrict] = useState('');
  const [taluka, setTaluka] = useState('');
  const [village, setVillage] = useState('');
  const [parcels, setParcels] = useState<ParcelFeature[]>([]);
  const [currentLocation, setCurrentLocation] = useState<LatLng | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [locating, setLocating] = useState(false);
  const [message, setMessage] = useState('Connecting to MRSAC cadastral data…');
  const inFlightLocationRef = useRef(false);

  const fail = (error: unknown) => {
    setMessage((error as Error).message);
    Alert.alert('Cadastral data unavailable', (error as Error).message);
  };
  useEffect(() => {
    mahaParcelApi
      .districts()
      .then(rows => {
        setDistricts(rows);
        setMessage(`${rows.length} districts available`);
      })
      .catch(fail)
      .finally(() => setLoading(false));
  }, []);
  const chooseDistrict = useCallback(async (item: CatalogItem) => {
    setDistrict(item.id);
    setTaluka('');
    setVillage('');
    setVillages([]);
    setParcels([]);
    setMessage('Loading talukas…');
    try {
      const rows = await mahaParcelApi.talukas(item.id);
      setTalukas(rows);
      setMessage(`${rows.length} talukas found`);
      return rows;
    } catch (e) {
      fail(e);
      return [] as CatalogItem[];
    }
  }, []);
  const chooseTaluka = useCallback(
    async (item: CatalogItem, districtOverride?: string) => {
      const districtToUse = districtOverride ?? district;
      setTaluka(item.id);
      setVillage('');
      setParcels([]);
      setMessage('Loading villages…');
      try {
        const rows = await mahaParcelApi.villages(districtToUse, item.id);
        setVillages(rows);
        setMessage(`${rows.length} villages found`);
        return rows;
      } catch (e) {
        fail(e);
        return [] as CatalogItem[];
      }
    },
    [district],
  );
  const chooseVillage = useCallback(
    async (item: CatalogItem, districtOverride?: string, talukaOverride?: string) => {
      const districtToUse = districtOverride ?? district;
      const talukaToUse = talukaOverride ?? taluka;
      setVillage(item.id);
      setParcels([]);
      setLoading(true);
      setMessage(`Loading ${item.name} boundaries…`);
      try {
        const response = await mahaParcelApi.plots(districtToUse, talukaToUse, item.id);
        if (
          response.type !== 'FeatureCollection' ||
          !Array.isArray(response.features)
        )
          throw new Error('The service returned invalid parcel data.');
        setParcels(response.features);
        setMessage(
          `${response.features.length.toLocaleString(
            'en-IN',
          )} parcel boundaries loaded`,
        );
        return response.features;
      } catch (e) {
        fail(e);
        return [] as ParcelFeature[];
      } finally {
        setLoading(false);
      }
    },
    [district, taluka],
  );
  const shown = useMemo(
    () =>
      parcels.filter(p =>
        String(p.properties.PIN ?? '')
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      ),
    [parcels, query],
  );
  const districtName = useMemo(
    () => districts.find(row => row.id === district)?.name,
    [districts, district],
  );
  const talukaName = useMemo(
    () => talukas.find(row => row.id === taluka)?.name,
    [talukas, taluka],
  );
  const villageName = useMemo(
    () => villages.find(row => row.id === village)?.name,
    [villages, village],
  );

  const openVillageMap = useCallback(() => {
    if (!district || !taluka || !village || parcels.length === 0) {
      Alert.alert(
        'Village map unavailable',
        'Select district, taluka, village, and wait for boundaries to load.',
      );
      return;
    }
    onVillageMapPress({
      parcels,
      districtName,
      talukaName,
      villageName,
      currentLocation: currentLocation ?? undefined,
    });
  }, [
    district,
    taluka,
    village,
    parcels,
    onVillageMapPress,
    districtName,
    talukaName,
    villageName,
    currentLocation,
  ]);

  const requestLocationPermission = useCallback(async () => {
    if (Platform.OS !== 'android') {
      // iOS permission is requested by the native geolocation module when needed.
      Geolocation.requestAuthorization();
      return true;
    }

    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
    ]);

    const fineGranted =
      result[PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION] ===
      PermissionsAndroid.RESULTS.GRANTED;
    const coarseGranted =
      result[PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION] ===
      PermissionsAndroid.RESULTS.GRANTED;

    // Approximate location is enough to center the map. Precise location is
    // preferable for identifying the correct village boundary.
    return fineGranted || coarseGranted;
  }, []);

  const getCurrentCoordinates = useCallback(async (): Promise<LatLng> => {
    const requestPosition = (
      options: Parameters<typeof Geolocation.getCurrentPosition>[2],
    ) =>
      new Promise<LatLng>((resolve, reject) => {
        Geolocation.getCurrentPosition(
          position => {
            const {latitude, longitude, accuracy} = position.coords;
            console.log('Current location:', {latitude, longitude, accuracy});

            if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
              reject(new Error('The device returned invalid location coordinates.'));
              return;
            }
            resolve({latitude, longitude});
          },
          error => reject(error),
          options,
        );
      });

    try {
      // First use Wi-Fi/cell/network location and a recent cached fix. This is
      // usually much faster than waiting for a fresh GPS satellite fix indoors.
      return await requestPosition({
        enableHighAccuracy: false,
        timeout: QUICK_LOCATION_TIMEOUT_MS,
        maximumAge: LOCATION_CACHE_MAX_AGE_MS,
      });
    } catch (quickError) {
      console.warn('Quick location unavailable; retrying with GPS:', quickError);
      // Fall back to a fresh, more accurate GPS fix when the quick request fails.
      return requestPosition({
        enableHighAccuracy: true,
        timeout: PRECISE_LOCATION_TIMEOUT_MS,
        maximumAge: 0,
      });
    }
  }, []);

  const useCurrentLocation = useCallback(async () => {
    if (inFlightLocationRef.current) {
      return;
    }

    inFlightLocationRef.current = true;
    setLocating(true);
    setMessage('Requesting current location…');

    try {
      const permissionGranted = await requestLocationPermission();
      if (!permissionGranted) {
        setMessage('Location permission denied.');
        Alert.alert(
          'Permission denied',
          'Location permission is required to auto-select district, taluka and village.',
        );
        return;
      }

      const coords = await getCurrentCoordinates();
      setCurrentLocation(coords);
      setMessage('Opening cadastral map near your location…');

      // Open map immediately and let the map screen load viewport-only boundaries.
      onVillageMapPress({
        parcels: [],
        currentLocation: coords,
      });

      setMessage('Resolving district, taluka and village from your location…');

      const reverseAddress = await reverseGeocode(coords);
      if (!reverseAddress) {
        setMessage('Location resolved on map. Could not match district/taluka/village names.');
        return;
      }

      const districtMatch = pickByName(districts, [
        reverseAddress.state_district,
        reverseAddress.county,
        reverseAddress.state,
      ]);

      if (!districtMatch) {
        setMessage('Location resolved on map. District not matched automatically.');
        return;
      }

      const talukaRows = await chooseDistrict(districtMatch);
      const talukaMatch = pickByName(talukaRows, [
        reverseAddress.city_district,
        reverseAddress.municipality,
        reverseAddress.county,
        reverseAddress.suburb,
      ]);

      if (!talukaMatch) {
        setMessage('Location resolved on map. Taluka not matched automatically.');
        return;
      }

      const villageRows = await chooseTaluka(talukaMatch, districtMatch.id);
      const villageMatch = pickByName(villageRows, [
        reverseAddress.village,
        reverseAddress.town,
        reverseAddress.hamlet,
        reverseAddress.suburb,
      ]);

      if (!villageMatch) {
        setMessage('Location resolved on map. Village not matched automatically.');
        return;
      }

      setVillage(villageMatch.id);
      setMessage(
        `Location matched: ${districtMatch.name} · ${talukaMatch.name} · ${villageMatch.name}`,
      );
    } catch (error) {
      const locationError = error as {code?: number; message?: string};
      const errorMessage =
        locationError?.message ?? String(error ?? 'Unknown location error');
      const errorCode = locationError?.code;

      console.warn('Use current location failed:', {
        code: errorCode,
        message: errorMessage,
        error,
      });

      setMessage(`Could not fetch current location: ${errorMessage}`);
      Alert.alert(
        'Location error',
        `Error code: ${errorCode ?? 'Unknown'}\n${errorMessage}\n\nPlease ensure Location is enabled and allow location access for BhuMapan.`,
      );
    } finally {
      inFlightLocationRef.current = false;
      setLocating(false);
    }
  }, [
    requestLocationPermission,
    getCurrentCoordinates,
    districts,
    chooseDistrict,
    chooseTaluka,
    onVillageMapPress,
  ]);

  return (
    <ScrollView
      contentContainerStyle={styles.page}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.eyebrow}>MRSAC DATA API · WGS 84</Text>
      <Text style={styles.title}>Cadastral Explorer</Text>
      <Text style={styles.subtitle}>
        Select a village to retrieve its parcel boundaries.
      </Text>
      <View style={styles.card}>
        <Pressable
          onPress={useCurrentLocation}
          disabled={locating}
          style={({pressed}) => [
            styles.currentLocationButton,
            locating && styles.currentLocationButtonDisabled,
            pressed && styles.currentLocationButtonPressed,
          ]}
        >
          {locating ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.currentLocationButtonText}>Use Current Location</Text>
          )}
        </Pressable>
        <SelectField
          label="District"
          placeholder="Select district"
          value={district}
          options={districts}
          disabled={loading && !districts.length}
          onChange={chooseDistrict}
        />
        <SelectField
          label="Taluka"
          placeholder="Select taluka"
          value={taluka}
          options={talukas}
          disabled={!district}
          onChange={chooseTaluka}
        />
        <SelectField
          label="Village"
          placeholder="Select village"
          value={village}
          options={villages}
          disabled={!taluka}
          onChange={chooseVillage}
        />
        <View style={styles.status}>
          <View style={styles.dot} />
          <Text style={styles.statusText}>{message}</Text>
          {loading && <ActivityIndicator color="#176948" size="small" />}
        </View>
        <Pressable
          onPress={openVillageMap}
          disabled={!district || !taluka || !village || parcels.length === 0}
          style={({pressed}) => [
            styles.villageMapButton,
            (!district || !taluka || !village || parcels.length === 0) &&
              styles.villageMapButtonDisabled,
            pressed && styles.villageMapButtonPressed,
          ]}
        >
          <Text style={styles.villageMapButtonText}>View Village Map</Text>
        </Pressable>
      </View>
      {parcels.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Loaded parcels</Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search Gat / Gut / survey PIN"
            placeholderTextColor="#7b8d85"
            style={styles.search}
          />
          <Text style={styles.count}>
            {shown.length.toLocaleString('en-IN')} shown
          </Text>
          {shown.slice(0, 60).map((parcel, index) => (
            <ParcelRow
              key={`${parcel.properties.PIN ?? 'parcel'}-${index}`}
              parcel={parcel}
              onPress={onParcelPress}
            />
          ))}
          {shown.length > 60 && (
            <Text style={styles.notice}>
              Showing the first 60 results. Refine your search to narrow the
              list.
            </Text>
          )}
        </View>
      )}
      <Text style={styles.disclaimer}>
        Cadastral geometry is supplied by the public MRSAC data service and is
        not a certified land record. Verify measurements and ownership with the
        competent authority.
      </Text>
    </ScrollView>
  );
}

function ParcelRow({
  parcel,
  onPress,
}: {
  parcel: ParcelFeature;
  onPress: (parcel: ParcelFeature) => void;
}) {
  const p = parcel.properties;
  return (
    <Pressable onPress={() => onPress(parcel)} style={styles.parcel}>
      <View>
        <Text style={styles.pin}>Gat / Gut {p.PIN ?? '—'}</Text>
        <Text style={styles.location}>
          {[p.DTENAME, p.THENAME, p.VIL_NAME].filter(Boolean).join(' · ') ||
            'Source attributes available'}
        </Text>
      </View>
      <Text style={styles.arrow}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: {
    padding: 20,
    paddingBottom: 42,
    backgroundColor: '#f5f8f6',
    flexGrow: 1,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#397359',
    marginTop: 8,
  },
  title: { fontSize: 31, fontWeight: '900', color: '#143b2a', marginTop: 5 },
  subtitle: { color: '#5d7068', fontSize: 15, lineHeight: 22, marginTop: 5 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 16,
    marginTop: 20,
    shadowColor: '#1f3b2d',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 2,
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderColor: '#edf1ee',
  },
  dot: { width: 8, height: 8, borderRadius: 5, backgroundColor: '#36a36a' },
  statusText: { color: '#52665d', fontSize: 13, flex: 1 },
  villageMapButton: {
    marginTop: 14,
    backgroundColor: '#176948',
    borderRadius: 11,
    paddingVertical: 11,
    alignItems: 'center',
  },
  villageMapButtonDisabled: { opacity: 0.45 },
  villageMapButtonPressed: { opacity: 0.85 },
  villageMapButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  currentLocationButton: {
    marginBottom: 14,
    backgroundColor: '#0f6f85',
    borderRadius: 11,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentLocationButtonDisabled: {opacity: 0.65},
  currentLocationButtonPressed: {opacity: 0.85},
  currentLocationButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#173b2c' },
  search: {
    borderWidth: 1,
    borderColor: '#d7e1dd',
    borderRadius: 11,
    height: 47,
    paddingHorizontal: 13,
    marginTop: 13,
    color: '#203a2e',
  },
  count: { fontSize: 12, fontWeight: '700', color: '#5e776b', marginTop: 13 },
  parcel: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#edf1ee',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pin: { fontWeight: '800', color: '#1b4732', fontSize: 15 },
  location: { color: '#698078', fontSize: 12, marginTop: 3, maxWidth: 280 },
  arrow: { fontSize: 30, color: '#3a7d5b' },
  notice: { fontSize: 12, color: '#6d7c76', paddingTop: 14 },
  disclaimer: { color: '#63726c', fontSize: 12, lineHeight: 18, margin: 20 },
});
