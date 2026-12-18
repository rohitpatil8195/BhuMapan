import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AppState, Platform} from 'react-native';
import MapView, {type LatLng, type MapType} from 'react-native-maps';
import RBush from 'rbush';
import type {ParcelFeature} from '../../../types/cadastral';
import {mahaParcelApi} from '../../../services/api/mahaParcelApi';
import type {RootStackParamList} from '../../../navigation/types';
import {prepareFeaturePolygons, simplifyRingCoordinates, validateLatLngRing, type PolygonDiagnostics, type PreparedPolygon, type ViewportBBox} from '../polygonGeometry';
import {getAreaOfPolygon} from 'geolib';

type Route = RootStackParamList['VillageMap'];
type MapViewMode = 'street' | 'satellite' | 'boundary';
type PolygonScenario =
  | 'live'
  | 'zero'
  | 'hardcoded'
  | 'first-real'
  | 'progressive';

const ENABLE_GEOMETRY_DIAGNOSTICS = __DEV__;
const ENABLE_POLYGON_STRESS_HARNESS = __DEV__ && Platform.OS === 'ios';
const IOS_SAFE_RENDER_LIMIT = 120;
const IOS_BATCH_RENDER_SIZE = 24;
const IOS_INITIAL_RENDER_SIZE = 24;

type IndexedPolygon = PreparedPolygon & {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type PlotIndexVillage = {
  districtId: string;
  talukaId: string;
  villageId: string;
  path: string;
  bbox: [number, number, number, number];
  featureCount: number;
};

type IndexedVillage = PlotIndexVillage & {
  key: string;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

type FeatureWithSource = {
  parcel: ParcelFeature;
  sourceKey: string;
  sourceIndex: number;
};

type ViewportCacheEntry = {
  visibleIds: string[];
  activeVillageKeys: string[];
  simplificationStep: number;
};

const VIEWPORT_DEBOUNCE_MS = 180;
const CURRENT_LOCATION_DELTA = 0.015;
const MAX_RENDER_POLYGONS = 900;
const MAX_CACHED_VILLAGES = 24;
const ZOOM_IN_REQUIRED_SPAN = 1.2;
const MAX_VILLAGE_FETCH_CONCURRENCY = 2;
const MAX_PRECISE_INTERSECTION_CANDIDATES = 320;
const INITIAL_RENDER_BATCH = 220;
const RENDER_BATCH_SIZE = 180;
const VIEWPORT_CACHE_BUCKET = 0.02;
const MAX_VIEWPORT_CACHE_ENTRIES = 80;
const ENABLE_LOW_END_PROFILE = true;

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

const plotsIndexRaw = require('../../../data/plots-index.json') as {
  villages?: PlotIndexVillage[];
};

const indexedVillagesSource: IndexedVillage[] = (plotsIndexRaw.villages ?? [])
  .filter(
    village =>
      Array.isArray(village.bbox) &&
      village.bbox.length === 4 &&
      village.bbox.every(value => Number.isFinite(value)),
  )
  .map(village => ({
    ...village,
    key: `${village.districtId}:${village.talukaId}:${village.villageId}`,
    minX: village.bbox[0],
    minY: village.bbox[1],
    maxX: village.bbox[2],
    maxY: village.bbox[3],
  }));

function bboxForRing(ring: LatLng[]): ViewportBBox {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const point of ring) {
    minX = Math.min(minX, point.longitude);
    minY = Math.min(minY, point.latitude);
    maxX = Math.max(maxX, point.longitude);
    maxY = Math.max(maxY, point.latitude);
  }

  return {minX, minY, maxX, maxY};
}

function bboxIntersects(a: ViewportBBox, b: ViewportBBox): boolean {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY);
}

function bboxOverlapArea(a: ViewportBBox, b: ViewportBBox): number {
  if (!bboxIntersects(a, b)) {
    return 0;
  }
  const width = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const height = Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY));
  return width * height;
}

function pointInBbox(point: LatLng, bbox: ViewportBBox): boolean {
  return (
    point.longitude >= bbox.minX &&
    point.longitude <= bbox.maxX &&
    point.latitude >= bbox.minY &&
    point.latitude <= bbox.maxY
  );
}

function pointInPolygon(point: LatLng, ring: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].longitude;
    const yi = ring[i].latitude;
    const xj = ring[j].longitude;
    const yj = ring[j].latitude;

    const intersects =
      yi > point.latitude !== yj > point.latitude &&
      point.longitude < ((xj - xi) * (point.latitude - yi)) / (yj - yi || 1e-12) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function orientation(a: LatLng, b: LatLng, c: LatLng): number {
  return (b.latitude - a.latitude) * (c.longitude - b.longitude) -
    (b.longitude - a.longitude) * (c.latitude - b.latitude);
}

function onSegment(a: LatLng, b: LatLng, c: LatLng): boolean {
  return (
    b.longitude <= Math.max(a.longitude, c.longitude) &&
    b.longitude >= Math.min(a.longitude, c.longitude) &&
    b.latitude <= Math.max(a.latitude, c.latitude) &&
    b.latitude >= Math.min(a.latitude, c.latitude)
  );
}

function segmentsIntersect(a1: LatLng, a2: LatLng, b1: LatLng, b2: LatLng): boolean {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);

  if ((o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0)) {
    return true;
  }

  if (o1 === 0 && onSegment(a1, b1, a2)) {
    return true;
  }
  if (o2 === 0 && onSegment(a1, b2, a2)) {
    return true;
  }
  if (o3 === 0 && onSegment(b1, a1, b2)) {
    return true;
  }
  if (o4 === 0 && onSegment(b1, a2, b2)) {
    return true;
  }

  return false;
}

function polygonIntersectsBbox(ring: LatLng[], bbox: ViewportBBox): boolean {
  if (ring.some(point => pointInBbox(point, bbox))) {
    return true;
  }

  const corners: LatLng[] = [
    {latitude: bbox.minY, longitude: bbox.minX},
    {latitude: bbox.minY, longitude: bbox.maxX},
    {latitude: bbox.maxY, longitude: bbox.maxX},
    {latitude: bbox.maxY, longitude: bbox.minX},
  ];

  if (corners.some(corner => pointInPolygon(corner, ring))) {
    return true;
  }

  const bboxEdges: Array<[LatLng, LatLng]> = [
    [corners[0], corners[1]],
    [corners[1], corners[2]],
    [corners[2], corners[3]],
    [corners[3], corners[0]],
  ];

  for (let i = 0; i < ring.length; i += 1) {
    const start = ring[i];
    const end = ring[(i + 1) % ring.length];
    for (const [edgeStart, edgeEnd] of bboxEdges) {
      if (segmentsIntersect(start, end, edgeStart, edgeEnd)) {
        return true;
      }
    }
  }

  return false;
}

function pruneVillageCache(
  cache: Record<string, ParcelFeature[]>,
  activeKeys: string[],
): Record<string, ParcelFeature[]> {
  const keys = Object.keys(cache);
  if (keys.length <= MAX_CACHED_VILLAGES) {
    return cache;
  }

  const keepSet = new Set(activeKeys);
  const survivors: Record<string, ParcelFeature[]> = {};
  const activeFirst = keys.filter(key => keepSet.has(key));
  const inactive = keys.filter(key => !keepSet.has(key));
  const keepOrder = [...activeFirst, ...inactive.slice(-MAX_CACHED_VILLAGES)];

  keepOrder.slice(0, MAX_CACHED_VILLAGES).forEach(key => {
    const value = cache[key];
    if (value) {
      survivors[key] = value;
    }
  });

  return survivors;
}

function sameStringArray(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function normalizedIdList(ids: string[]): string[] {
  return [...ids].sort();
}

function sameIdSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const left = normalizedIdList(a);
  const right = normalizedIdList(b);
  return sameStringArray(left, right);
}

function quantize(value: number, bucket: number): number {
  return Math.round(value / bucket) * bucket;
}

function viewportCacheKey(bbox: ViewportBBox, span: number): string {
  const bucket = VIEWPORT_CACHE_BUCKET;
  return [
    quantize(bbox.minX, bucket).toFixed(3),
    quantize(bbox.minY, bucket).toFixed(3),
    quantize(bbox.maxX, bucket).toFixed(3),
    quantize(bbox.maxY, bucket).toFixed(3),
    quantize(span, bucket).toFixed(3),
  ].join('|');
}


export function useVillageMapScreen(route: {params: Route}) {
  const mapRef = useRef<MapView>(null);
  const viewportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renderBatchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const appIsActiveRef = useRef(AppState.currentState === 'active');
  const refreshSeqRef = useRef(0);
  const appliedVisibleIdsRef = useRef<string[]>([]);
  const inFlightVillageLoadsRef = useRef<Set<string>>(new Set());
  const queuedVillageKeysRef = useRef<Set<string>>(new Set());
  const villageLoadQueueRef = useRef<IndexedVillage[]>([]);
  const activeVillageFetchesRef = useRef(0);
  const villageParcelsByKeyRef = useRef<Record<string, ParcelFeature[]>>({});
  const viewportCacheRef = useRef<Map<string, ViewportCacheEntry>>(new Map());
  const viewportDiagCacheRef = useRef<Set<string>>(new Set());
  const isRegionChangingRef = useRef(false);
  const pendingVisibleIdsRef = useRef<string[] | null>(null);

  const [mapViewMode, setMapViewMode] = useState<MapViewMode>('street');
  const [selectedPlotId, setSelectedPlotId] = useState<string | null>(null);
  const [selectedParcel, setSelectedParcel] = useState<ParcelFeature | null>(null);
  const [visibleIds, setVisibleIds] = useState<Set<string>>(new Set());
  const [simplificationStep, setSimplificationStep] = useState(1);
  const [isRegionChanging, setIsRegionChanging] = useState(false);
  const [renderBudget, setRenderBudget] = useState(INITIAL_RENDER_BATCH);
  const [activeVillageKeys, setActiveVillageKeys] = useState<string[]>([]);
  const [villageParcelsByKey, setVillageParcelsByKey] = useState<Record<string, ParcelFeature[]>>({});
  const [polygonScenario, setPolygonScenario] = useState<PolygonScenario>('live');
  const [progressiveCount, setProgressiveCount] = useState(1);
  // Manual survey drawing is kept separate from the loaded cadastral polygons.
  const [isManualDrawing, setIsManualDrawing] = useState(false);
  const [manualPoints, setManualPoints] = useState<LatLng[]>([]);

  const {parcels, districtName, talukaName, villageName, currentLocation} = route.params;
  const isViewportVillageMode = parcels.length === 0 && Boolean(currentLocation);

  const perf = useMemo(
    () =>
      ENABLE_LOW_END_PROFILE
        ? {
            debounceMs: Platform.OS === 'ios' ? 340 : 260,
            maxRenderPolygons: Platform.OS === 'ios' ? IOS_SAFE_RENDER_LIMIT : 400,
            maxPreciseIntersectionCandidates: 140,
            initialRenderBatch:
              Platform.OS === 'ios' ? IOS_INITIAL_RENDER_SIZE : 120,
            renderBatchSize: Platform.OS === 'ios' ? IOS_BATCH_RENDER_SIZE : 80,
            zoomInRequiredSpan: 0.85,
          }
        : {
            debounceMs: VIEWPORT_DEBOUNCE_MS,
            maxRenderPolygons: MAX_RENDER_POLYGONS,
            maxPreciseIntersectionCandidates: MAX_PRECISE_INTERSECTION_CANDIDATES,
            initialRenderBatch: INITIAL_RENDER_BATCH,
            renderBatchSize: RENDER_BATCH_SIZE,
            zoomInRequiredSpan: ZOOM_IN_REQUIRED_SPAN,
          },
    [],
  );

  const mapType =
    Platform.OS === 'android'
      ? MAP_TYPES_ANDROID[mapViewMode]
      : MAP_TYPES_IOS[mapViewMode];

  const villageSpatialIndex = useMemo(() => {
    const tree = new RBush<IndexedVillage>();
    if (isViewportVillageMode) {
      tree.load(indexedVillagesSource);
    }
    return tree;
  }, [isViewportVillageMode]);

  const applyVisibleIds = useCallback(
    (ids: string[], allowDuringGesture = false) => {
      if (isRegionChangingRef.current && !allowDuringGesture) {
        pendingVisibleIdsRef.current = ids;
        return;
      }

    if (sameIdSet(appliedVisibleIdsRef.current, ids)) {
      return;
    }
    const canonicalIds = normalizedIdList(ids);
    appliedVisibleIdsRef.current = canonicalIds;
    setVisibleIds(new Set(canonicalIds));
    },
    [],
  );

  const indexedVillageByKey = useMemo(() => {
    const map = new Map<string, IndexedVillage>();
    indexedVillagesSource.forEach(village => {
      map.set(village.key, village);
    });
    return map;
  }, []);

  useEffect(() => {
    villageParcelsByKeyRef.current = villageParcelsByKey;
  }, [villageParcelsByKey]);

  const pumpVillageQueue = useCallback(() => {
    if (!appIsActiveRef.current || isRegionChangingRef.current) {
      return;
    }

    while (
      appIsActiveRef.current &&
      activeVillageFetchesRef.current < MAX_VILLAGE_FETCH_CONCURRENCY &&
      villageLoadQueueRef.current.length > 0
    ) {
      const entry = villageLoadQueueRef.current.shift();
      if (!entry) {
        return;
      }

      queuedVillageKeysRef.current.delete(entry.key);
      if (
        inFlightVillageLoadsRef.current.has(entry.key) ||
        villageParcelsByKeyRef.current[entry.key]
      ) {
        continue;
      }

      activeVillageFetchesRef.current += 1;
      inFlightVillageLoadsRef.current.add(entry.key);

      (async () => {
        try {
          const response = await mahaParcelApi.plots(
            entry.districtId,
            entry.talukaId,
            entry.villageId,
          );
          if (!isMountedRef.current || !appIsActiveRef.current) {
            return;
          }
          if (
            response.type !== 'FeatureCollection' ||
            !Array.isArray(response.features)
          ) {
            return;
          }
          setVillageParcelsByKey(previous => {
            if (previous[entry.key]) {
              return previous;
            }
            return {
              ...previous,
              [entry.key]: response.features,
            };
          });
        } catch {
          // Ignore transient village fetch failures; viewport updates can retry.
        } finally {
          inFlightVillageLoadsRef.current.delete(entry.key);
          activeVillageFetchesRef.current -= 1;
          if (isMountedRef.current && appIsActiveRef.current) {
            pumpVillageQueue();
          }
        }
      })();
    }
  }, []);

  const queueVillageLoad = useCallback(
    (entry: IndexedVillage) => {
      if (!appIsActiveRef.current) {
        return;
      }

      if (
        isRegionChangingRef.current ||
        villageParcelsByKeyRef.current[entry.key] ||
        inFlightVillageLoadsRef.current.has(entry.key) ||
        queuedVillageKeysRef.current.has(entry.key)
      ) {
        return;
      }
      villageLoadQueueRef.current.push(entry);
      queuedVillageKeysRef.current.add(entry.key);
      pumpVillageQueue();
    },
    [pumpVillageQueue],
  );

  const effectiveFeatures = useMemo<FeatureWithSource[]>(() => {
    if (!isViewportVillageMode) {
      return parcels.map((parcel, sourceIndex) => ({
        parcel,
        sourceKey: 'selected-village',
        sourceIndex,
      }));
    }

    return activeVillageKeys.flatMap(key =>
      (villageParcelsByKey[key] ?? []).map((parcel, sourceIndex) => ({
        parcel,
        sourceKey: key,
        sourceIndex,
      })),
    );
  }, [activeVillageKeys, isViewportVillageMode, parcels, villageParcelsByKey]);

  const logInvalidGeometry = useCallback((diagnostic: PolygonDiagnostics) => {
    if (!ENABLE_GEOMETRY_DIAGNOSTICS) {
      return;
    }

    console.warn('[VillageMap] Invalid geometry dropped', diagnostic);
  }, []);

  const indexedPolygons = useMemo<IndexedPolygon[]>(() => {
    const next: IndexedPolygon[] = [];
    const seenIds = new Set<string>();

    effectiveFeatures.forEach(({parcel, sourceKey, sourceIndex}) => {
      const prepared = prepareFeaturePolygons({
        feature: parcel,
        sourceKey,
        sourceIndex,
        seenIds,
        onInvalid: logInvalidGeometry,
      });

      prepared.forEach(polygon => {
        const bbox = bboxForRing(polygon.outerRing);
        next.push({
          ...polygon,
          ...bbox,
        });
      });
    });

    return next;
  }, [effectiveFeatures, logInvalidGeometry]);

  useEffect(() => {
    // Prevent stale empty viewport snapshots after async village parcel loads.
    viewportCacheRef.current.clear();
  }, [indexedPolygons.length]);

  const parcelSpatialIndex = useMemo(() => {
    const tree = new RBush<IndexedPolygon>();
    tree.load(indexedPolygons);
    return tree;
  }, [indexedPolygons]);

  const visiblePolygons = useMemo(() => {
    if (!visibleIds.size) {
      return [] as PreparedPolygon[];
    }

    return indexedPolygons
      .filter(item => visibleIds.has(item.id))
      .flatMap(item => {
        const simplifiedOuter = simplifyRingCoordinates(
          item.outerRing,
          simplificationStep,
        );
        const outerReason = validateLatLngRing(simplifiedOuter);

        const outerRing = outerReason ? item.outerRing : simplifiedOuter;
        const fallbackOuterReason = outerReason
          ? validateLatLngRing(item.outerRing)
          : null;
        if (fallbackOuterReason) {
          logInvalidGeometry({
            plotId: item.plotId,
            geometryType: item.geometryType,
            sourceKey: 'render',
            sourceIndex: -1,
            polygonIndex: item.polygonIndex,
            polygonCount: 1,
            ringCount: 1 + item.holes.length,
            coordinateCount: item.outerRing.length,
            invalidCoordinateCount: 0,
            reason: fallbackOuterReason,
          });
          return [];
        }

        const holes = item.holes.map(hole => {
          const simplifiedHole = simplifyRingCoordinates(hole, simplificationStep);
          return validateLatLngRing(simplifiedHole) ? hole : simplifiedHole;
        });

        for (let holeIndex = 0; holeIndex < holes.length; holeIndex += 1) {
          const holeReason = validateLatLngRing(holes[holeIndex]);
          if (holeReason) {
            logInvalidGeometry({
              plotId: item.plotId,
              geometryType: item.geometryType,
              sourceKey: 'render',
              sourceIndex: -1,
              polygonIndex: item.polygonIndex,
              polygonCount: 1,
              ringCount: 1 + holes.length,
              coordinateCount: holes[holeIndex].length,
              invalidCoordinateCount: 0,
              ringIndex: holeIndex + 1,
              ringRole: 'hole',
              reason: holeReason,
            });
            return [];
          }
        }

        return [{...item, outerRing, holes}];
      });
  }, [indexedPolygons, logInvalidGeometry, simplificationStep, visibleIds]);

  const displayedPolygons = useMemo(
    () => visiblePolygons.slice(0, renderBudget),
    [visiblePolygons, renderBudget],
  );

  const debugHardcodedPolygon = useMemo<PreparedPolygon | null>(() => {
    if (!ENABLE_POLYGON_STRESS_HARNESS) {
      return null;
    }

    const parcelTemplate =
      effectiveFeatures[0]?.parcel ??
      ({
        type: 'Feature',
        properties: {
          PIN: 'debug-hardcoded-1',
          VIL_NAME: 'Debug Polygon',
        },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [75.7128, 19.753],
              [75.7158, 19.753],
              [75.7158, 19.7555],
              [75.7128, 19.7555],
              [75.7128, 19.753],
            ],
          ],
        },
      } as ParcelFeature);

    return {
      id: 'debug-hardcoded-1',
      plotId: 'debug-hardcoded-1',
      geometryType: 'Polygon',
      polygonIndex: 0,
      outerRing: [
        {latitude: 19.753, longitude: 75.7128},
        {latitude: 19.753, longitude: 75.7158},
        {latitude: 19.7555, longitude: 75.7158},
        {latitude: 19.7555, longitude: 75.7128},
        {latitude: 19.753, longitude: 75.7128},
      ],
      holes: [],
      parcel: parcelTemplate,
    };
  }, [effectiveFeatures]);

  useEffect(() => {
    if (!ENABLE_POLYGON_STRESS_HARNESS || polygonScenario !== 'progressive') {
      return;
    }

    setProgressiveCount(1);
    const timer = setInterval(() => {
      setProgressiveCount(previous => {
        const next = previous + 10;
        const maxVisible = Math.max(1, visiblePolygons.length || 1);
        const bounded = Math.min(next, maxVisible);
        if (ENABLE_GEOMETRY_DIAGNOSTICS) {
          console.debug('[VillageMap] Progressive polygon count step', {
            previous,
            next: bounded,
            maxVisible,
          });
        }
        return bounded;
      });
    }, 1400);

    return () => {
      clearInterval(timer);
    };
  }, [polygonScenario, visiblePolygons.length]);

  const polygonsToRender = useMemo(() => {
    if (!ENABLE_POLYGON_STRESS_HARNESS || polygonScenario === 'live') {
      return displayedPolygons;
    }

    if (polygonScenario === 'zero') {
      return [] as PreparedPolygon[];
    }

    if (polygonScenario === 'hardcoded') {
      return debugHardcodedPolygon ? [debugHardcodedPolygon] : [];
    }

    if (polygonScenario === 'first-real') {
      return displayedPolygons.length ? [displayedPolygons[0]] : [];
    }

    const ordered = [...displayedPolygons].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
    return ordered.slice(0, progressiveCount);
  }, [
    debugHardcodedPolygon,
    displayedPolygons,
    polygonScenario,
    progressiveCount,
  ]);

  useEffect(() => {
    if (!ENABLE_POLYGON_STRESS_HARNESS || !ENABLE_GEOMETRY_DIAGNOSTICS) {
      return;
    }

    console.debug('[VillageMap] Polygon scenario render snapshot', {
      scenario: polygonScenario,
      renderedCount: polygonsToRender.length,
      displayedCount: displayedPolygons.length,
      visibleCount: visiblePolygons.length,
    });
  }, [displayedPolygons.length, polygonScenario, polygonsToRender.length, visiblePolygons.length]);

  const coordinates = useMemo(
    () =>
      indexedPolygons.flatMap(polygon => [
        ...polygon.outerRing,
        ...polygon.holes.flat(),
      ]),
    [indexedPolygons],
  );

  const selectedPin = useMemo(() => {
    if (!selectedParcel) {
      return '—';
    }
    return String(selectedParcel.properties.PIN ?? '—');
  }, [selectedParcel]);

  const selectedAreaHectares = useMemo(() => {
    if (!selectedParcel) {
      return null;
    }
    const areaAcres = Number(selectedParcel.properties.area);
    if (!Number.isFinite(areaAcres) || areaAcres < 0) {
      return null;
    }
    return areaAcres * 0.40468564224;
  }, [selectedParcel]);

  const fitVillage = useCallback(
    (animated: boolean) => {
      if (!mapRef.current) {
        return;
      }

      if (coordinates.length >= 3) {
        mapRef.current.fitToCoordinates(coordinates, {
          edgePadding: {top: 90, right: 50, bottom: 150, left: 50},
          animated,
        });
        return;
      }

      if (currentLocation) {
        mapRef.current.animateToRegion(
          {
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
            latitudeDelta: CURRENT_LOCATION_DELTA,
            longitudeDelta: CURRENT_LOCATION_DELTA,
          },
          450,
        );
      }
    },
    [coordinates, currentLocation],
  );

  const refreshVisiblePolygons = useCallback(async () => {
    if (!mapRef.current || !appIsActiveRef.current || isRegionChangingRef.current) {
      return;
    }

    const requestSeq = ++refreshSeqRef.current;

    try {
      const bounds = await mapRef.current.getMapBoundaries();
      if (
        !isMountedRef.current ||
        !appIsActiveRef.current ||
        requestSeq !== refreshSeqRef.current
      ) {
        return;
      }

      const viewportBBox: ViewportBBox = {
        minX: Math.min(bounds.northEast.longitude, bounds.southWest.longitude),
        minY: Math.min(bounds.northEast.latitude, bounds.southWest.latitude),
        maxX: Math.max(bounds.northEast.longitude, bounds.southWest.longitude),
        maxY: Math.max(bounds.northEast.latitude, bounds.southWest.latitude),
      };

      const latSpan = Math.abs(bounds.northEast.latitude - bounds.southWest.latitude);
      const lngSpan = Math.abs(bounds.northEast.longitude - bounds.southWest.longitude);
      const span = Math.max(latSpan, lngSpan);
      const step =
        span > 2.5 ? 8 : span > 1.2 ? 6 : span > 0.7 ? 4 : span > 0.3 ? 2 : 1;

      const cacheKey = viewportCacheKey(viewportBBox, span);
      const cached = viewportCacheRef.current.get(cacheKey);
      if (cached) {
        setSimplificationStep(previous =>
          previous === cached.simplificationStep
            ? previous
            : cached.simplificationStep,
        );
        setActiveVillageKeys(previous =>
          sameStringArray(previous, cached.activeVillageKeys)
            ? previous
            : cached.activeVillageKeys,
        );
        applyVisibleIds(cached.visibleIds);

        if (isViewportVillageMode) {
          cached.activeVillageKeys.forEach(key => {
            const village = indexedVillageByKey.get(key);
            if (village) {
              queueVillageLoad(village);
            }
          });
        }
        return;
      }

      setSimplificationStep(previous => (previous === step ? previous : step));
      let nextActiveVillageKeys: string[] = [];

      if (isViewportVillageMode) {
        if (span > perf.zoomInRequiredSpan) {
          setActiveVillageKeys([]);
          applyVisibleIds([]);
          viewportCacheRef.current.set(cacheKey, {
            activeVillageKeys: [],
            simplificationStep: step,
            visibleIds: [],
          });
          return;
        }

        const villageHits = villageSpatialIndex.search(viewportBBox);
        const maxVillages = span > 0.9 ? 2 : span > 0.6 ? 3 : span > 0.35 ? 5 : 7;
        const bestVillages = villageHits
          .sort((left, right) => {
            const overlapRight = bboxOverlapArea(viewportBBox, right);
            const overlapLeft = bboxOverlapArea(viewportBBox, left);
            if (overlapRight !== overlapLeft) {
              return overlapRight - overlapLeft;
            }
            return left.featureCount - right.featureCount;
          })
          .slice(0, maxVillages);

        const nextActiveKeys = bestVillages.map(village => village.key);
        nextActiveVillageKeys = nextActiveKeys;
        setActiveVillageKeys(previous =>
          sameStringArray(previous, nextActiveKeys) ? previous : nextActiveKeys,
        );

        setVillageParcelsByKey(previous => pruneVillageCache(previous, nextActiveKeys));

        bestVillages.forEach(queueVillageLoad);
      }

      const roughHits = parcelSpatialIndex
        .search(viewportBBox)
        .sort(
          (left, right) =>
            bboxOverlapArea(viewportBBox, right) - bboxOverlapArea(viewportBBox, left),
        )
        .slice(0, perf.maxRenderPolygons * 2);

      const candidates =
        isRegionChanging || roughHits.length > perf.maxPreciseIntersectionCandidates
          ? roughHits
          : roughHits.filter(item =>
              polygonIntersectsBbox(item.outerRing, viewportBBox),
            );

      const preciseVisible = candidates
        .slice(0, perf.maxRenderPolygons)
        .map(item => item.id);
      applyVisibleIds(preciseVisible, true);

      if (ENABLE_GEOMETRY_DIAGNOSTICS && !viewportDiagCacheRef.current.has(cacheKey)) {
        viewportDiagCacheRef.current.add(cacheKey);
        console.debug('[VillageMap] Viewport selection', {
          viewportBBox,
          selectedPolygonCount: preciseVisible.length,
          candidateCount: candidates.length,
          activeVillageCount: nextActiveVillageKeys.length,
        });
      }

      viewportCacheRef.current.set(cacheKey, {
        activeVillageKeys: nextActiveVillageKeys,
        simplificationStep: step,
        visibleIds: preciseVisible,
      });

      if (viewportCacheRef.current.size > MAX_VIEWPORT_CACHE_ENTRIES) {
        const oldestKey = viewportCacheRef.current.keys().next().value as
          | string
          | undefined;
        if (oldestKey) {
          viewportCacheRef.current.delete(oldestKey);
        }
      }
    } catch {
      applyVisibleIds(indexedPolygons.map(item => item.id), true);
    }
  }, [
    applyVisibleIds,
    indexedVillageByKey,
    indexedPolygons,
    isViewportVillageMode,
    parcelSpatialIndex,
    perf.maxPreciseIntersectionCandidates,
    perf.maxRenderPolygons,
    perf.zoomInRequiredSpan,
    isRegionChanging,
    queueVillageLoad,
    villageSpatialIndex,
  ]);

  const scheduleViewportRefresh = useCallback(() => {
    if (viewportTimerRef.current) {
      clearTimeout(viewportTimerRef.current);
    }
    viewportTimerRef.current = setTimeout(() => {
      refreshVisiblePolygons();
    }, perf.debounceMs);
  }, [perf.debounceMs, refreshVisiblePolygons]);

  useEffect(() => {
    if (!isViewportVillageMode) {
      applyVisibleIds(indexedPolygons.map(item => item.id));
    }
    scheduleViewportRefresh();
  }, [
    applyVisibleIds,
    indexedPolygons,
    isViewportVillageMode,
    scheduleViewportRefresh,
  ]);

  useEffect(() => {
    if (renderBatchTimerRef.current) {
      clearTimeout(renderBatchTimerRef.current);
    }

    setRenderBudget(perf.initialRenderBatch);

    if (visiblePolygons.length <= perf.initialRenderBatch) {
      return;
    }

    const pumpRender = () => {
      setRenderBudget(previous => {
        const next = Math.min(previous + perf.renderBatchSize, visiblePolygons.length);
        if (next < visiblePolygons.length) {
          renderBatchTimerRef.current = setTimeout(pumpRender, 16);
        }
        return next;
      });
    };

    renderBatchTimerRef.current = setTimeout(pumpRender, 16);

    return () => {
      if (renderBatchTimerRef.current) {
        clearTimeout(renderBatchTimerRef.current);
      }
    };
  }, [perf.initialRenderBatch, perf.renderBatchSize, visiblePolygons]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextState => {
      appIsActiveRef.current = nextState === 'active';

      if (!appIsActiveRef.current) {
        refreshSeqRef.current += 1;
        villageLoadQueueRef.current = [];
        queuedVillageKeysRef.current.clear();
        if (viewportTimerRef.current) {
          clearTimeout(viewportTimerRef.current);
        }
        if (renderBatchTimerRef.current) {
          clearTimeout(renderBatchTimerRef.current);
        }
      } else {
        scheduleViewportRefresh();
      }
    });

    isMountedRef.current = true;
    return () => {
      subscription.remove();
      isMountedRef.current = false;
      refreshSeqRef.current += 1;
      villageLoadQueueRef.current = [];
      if (viewportTimerRef.current) {
        clearTimeout(viewportTimerRef.current);
      }
      if (renderBatchTimerRef.current) {
        clearTimeout(renderBatchTimerRef.current);
      }
    };
  }, [scheduleViewportRefresh]);

  useEffect(() => {
    if (!selectedPlotId) {
      return;
    }
    if (!visibleIds.has(selectedPlotId)) {
      setSelectedPlotId(null);
      setSelectedParcel(null);
    }
  }, [selectedPlotId, visibleIds]);

  const handleManualMapPress = useCallback(
    (event: {nativeEvent: {coordinate: LatLng}}) => {
      if (!isManualDrawing) {
        return;
      }
      const point = event.nativeEvent.coordinate;
      if (
        !Number.isFinite(point.latitude) ||
        !Number.isFinite(point.longitude) ||
        point.latitude < -90 ||
        point.latitude > 90 ||
        point.longitude < -180 ||
        point.longitude > 180
      ) {
        return;
      }
      setManualPoints(previous => [...previous, point]);
    },
    [isManualDrawing],
  );

  const moveManualPoint = useCallback((index: number, coordinate: LatLng) => {
    setManualPoints(previous =>
      previous.map((point, pointIndex) =>
        pointIndex === index ? coordinate : point,
      ),
    );
  }, []);

  const subtitle = [villageName, talukaName, districtName]
    .filter(Boolean)
    .join(' · ');

  const totalParcels = isViewportVillageMode
    ? activeVillageKeys.reduce(
        (sum, key) => sum + (villageParcelsByKey[key]?.length ?? 0),
        0,
      )
    : parcels.length;

  const titleText =
    villageName || (isViewportVillageMode ? 'Current Location Area' : 'Selected Village');
  const placeText =
    subtitle ||
    (isViewportVillageMode
      ? 'Viewport loading from cadastral index'
      : 'Maharashtra cadastral map');

  const zoomInWarning = isViewportVillageMode && activeVillageKeys.length === 0;

  const getPolygonCenter = (coordinates: LatLng[]): LatLng => {
  const points = coordinates.slice(0, -1); // Ignore duplicate closing point

  const total = points.reduce(
    (acc, point) => ({
      latitude: acc.latitude + point.latitude,
      longitude: acc.longitude + point.longitude,
    }),
    {latitude: 0, longitude: 0},
  );

  return {
    latitude: total.latitude / points.length,
    longitude: total.longitude / points.length,
  };
};

const manualAreaSqM = useMemo(() => {
  if (manualPoints.length < 3) {
    return 0;
  }

  return getAreaOfPolygon(
    manualPoints.map(point => ({
      latitude: point.latitude,
      longitude: point.longitude,
    })),
  );
}, [manualPoints]);

const manualAreaSqFt = manualAreaSqM * 10.7639104;
const manualAreaGuntha = manualAreaSqM / 101.1714106;
const manualAreaAcres = manualAreaSqM / 4046.8564224;
const manualAreaHectares = manualAreaSqM / 10000;


  return {
    mapRef,
    getPolygonCenter,
    setManualPoints,
    setIsManualDrawing,
    mapType,
    handleManualMapPress,
    currentLocation,
    scheduleViewportRefresh,
    fitVillage,
    isRegionChangingRef,
    setIsRegionChanging,
    pendingVisibleIdsRef,
    applyVisibleIds,
    pumpVillageQueue,
    polygonsToRender,
    isRegionChanging,
    isManualDrawing,
    selectedPlotId,
    setSelectedPlotId,
    setSelectedParcel,
    selectedPin,
    selectedAreaHectares,
    selectedParcel,
    manualPoints,
    moveManualPoint,
    manualAreaGuntha,
    manualAreaSqM,
    manualAreaSqFt,
    manualAreaAcres,
    manualAreaHectares,
    mapViewMode,
    setMapViewMode,
    titleText,
    placeText,
    totalParcels,
    visiblePolygons,
    zoomInWarning,
    polygonScenario,
    setPolygonScenario
  };
}
