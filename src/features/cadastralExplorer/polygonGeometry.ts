import type {LatLng} from 'react-native-maps';
import type {ParcelFeature} from '../../types/cadastral';

export type ViewportBBox = {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

export type PolygonValidationReason =
  | 'unsupported_geometry'
  | 'polygon_not_array'
  | 'polygon_empty'
  | 'ring_not_array'
  | 'ring_too_short'
  | 'invalid_coordinate'
  | 'lt3_unique_vertices'
  | 'zero_area'
  | 'duplicate_polygon_id';

export type PolygonDiagnostics = {
  plotId: string;
  geometryType: string;
  sourceKey: string;
  sourceIndex: number;
  polygonIndex: number;
  ringIndex?: number;
  ringRole?: 'outer' | 'hole';
  polygonCount: number;
  ringCount: number;
  coordinateCount: number;
  invalidCoordinateCount: number;
  reason: PolygonValidationReason;
  viewportBBox?: ViewportBBox;
  selectedPolygonCount?: number;
};

export type PreparedPolygon = {
  id: string;
  plotId: string;
  geometryType: 'Polygon' | 'MultiPolygon';
  polygonIndex: number;
  outerRing: LatLng[];
  holes: LatLng[][];
  parcel: ParcelFeature;
};

type PreparePolygonInput = {
  feature: ParcelFeature;
  sourceKey: string;
  sourceIndex: number;
  onInvalid?: (diagnostic: PolygonDiagnostics) => void;
  seenIds?: Set<string>;
};

type RingValidation = {
  reason: PolygonValidationReason | null;
  invalidCoordinateCount: number;
  distinctVertices: number;
};

const EPSILON = 1e-14;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function toVertexKey(point: LatLng): string {
  return `${point.longitude.toFixed(7)}:${point.latitude.toFixed(7)}`;
}

function ringSignedArea(ring: LatLng[]): number {
  let doubledArea = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const current = ring[index];
    const next = ring[index + 1];
    doubledArea +=
      current.longitude * next.latitude - next.longitude * current.latitude;
  }
  return doubledArea / 2;
}

function pointsEqual(a: LatLng, b: LatLng): boolean {
  return a.latitude === b.latitude && a.longitude === b.longitude;
}

function removeConsecutiveDuplicatePoints(points: LatLng[]): LatLng[] {
  if (points.length <= 1) {
    return points;
  }

  const cleaned: LatLng[] = [points[0]];
  for (let index = 1; index < points.length; index += 1) {
    const previous = cleaned[cleaned.length - 1];
    const current = points[index];
    if (!pointsEqual(previous, current)) {
      cleaned.push(current);
    }
  }

  if (cleaned.length > 1 && pointsEqual(cleaned[0], cleaned[cleaned.length - 1])) {
    cleaned.pop();
  }

  return cleaned;
}

function validateLatLngRingInternal(ring: LatLng[]): RingValidation {
  let invalidCoordinateCount = 0;
  for (const point of ring) {
    if (
      !isFiniteNumber(point.latitude) ||
      !isFiniteNumber(point.longitude) ||
      Math.abs(point.latitude) > 90 ||
      Math.abs(point.longitude) > 180
    ) {
      invalidCoordinateCount += 1;
    }
  }

  if (invalidCoordinateCount > 0) {
    return {
      reason: 'invalid_coordinate',
      invalidCoordinateCount,
      distinctVertices: 0,
    };
  }

  if (ring.length < 4) {
    return {
      reason: 'ring_too_short',
      invalidCoordinateCount,
      distinctVertices: 0,
    };
  }

  const uniqueVertices = new Set(ring.slice(0, -1).map(toVertexKey));
  if (uniqueVertices.size < 3) {
    return {
      reason: 'lt3_unique_vertices',
      invalidCoordinateCount,
      distinctVertices: uniqueVertices.size,
    };
  }

  if (Math.abs(ringSignedArea(ring)) < EPSILON) {
    return {
      reason: 'zero_area',
      invalidCoordinateCount,
      distinctVertices: uniqueVertices.size,
    };
  }

  return {
    reason: null,
    invalidCoordinateCount,
    distinctVertices: uniqueVertices.size,
  };
}

export function validateLatLngRing(ring: LatLng[]): PolygonValidationReason | null {
  return validateLatLngRingInternal(ring).reason;
}

function normalizeRing(rawRing: unknown): {
  ring: LatLng[];
  coordinateCount: number;
  invalidCoordinateCount: number;
} | {
  ring: null;
  coordinateCount: number;
  invalidCoordinateCount: number;
  reason: PolygonValidationReason;
} {
  if (!Array.isArray(rawRing)) {
    return {
      ring: null,
      coordinateCount: 0,
      invalidCoordinateCount: 0,
      reason: 'ring_not_array',
    };
  }

  const converted: LatLng[] = [];
  let invalidCoordinateCount = 0;

  for (const entry of rawRing) {
    if (!Array.isArray(entry) || entry.length < 2) {
      invalidCoordinateCount += 1;
      continue;
    }

    const [longitudeRaw, latitudeRaw] = entry;
    if (!isFiniteNumber(latitudeRaw) || !isFiniteNumber(longitudeRaw)) {
      invalidCoordinateCount += 1;
      continue;
    }

    if (Math.abs(latitudeRaw) > 90 || Math.abs(longitudeRaw) > 180) {
      invalidCoordinateCount += 1;
      continue;
    }

    converted.push({
      latitude: latitudeRaw,
      longitude: longitudeRaw,
    });
  }

  const coordinateCount = rawRing.length;

  if (invalidCoordinateCount > 0) {
    return {
      ring: null,
      coordinateCount,
      invalidCoordinateCount,
      reason: 'invalid_coordinate',
    };
  }

  if (converted.length < 3) {
    return {
      ring: null,
      coordinateCount,
      invalidCoordinateCount,
      reason: 'ring_too_short',
    };
  }

  const deduped = removeConsecutiveDuplicatePoints(converted);

  if (deduped.length < 3) {
    return {
      ring: null,
      coordinateCount,
      invalidCoordinateCount,
      reason: 'lt3_unique_vertices',
    };
  }

  const first = deduped[0];
  const last = deduped[deduped.length - 1];
  const closed = pointsEqual(first, last)
    ? deduped
    : [...deduped, first];

  const validation = validateLatLngRingInternal(closed);
  if (validation.reason) {
    return {
      ring: null,
      coordinateCount,
      invalidCoordinateCount: validation.invalidCoordinateCount,
      reason: validation.reason,
    };
  }

  return {
    ring: closed,
    coordinateCount,
    invalidCoordinateCount,
  };
}

function asPolygonList(feature: ParcelFeature): unknown[] | null {
  const {geometry} = feature;
  if (!geometry || !geometry.coordinates) {
    return null;
  }

  if (geometry.type === 'Polygon') {
    return [geometry.coordinates as unknown];
  }

  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates as unknown[];
  }

  return null;
}

export function simplifyRingCoordinates(ring: LatLng[], step: number): LatLng[] {
  if (step <= 1 || ring.length <= 8) {
    return ring;
  }

  const sampled = ring.filter((_, index) => index % step === 0);
  if (sampled.length < 3) {
    return ring;
  }

  const first = sampled[0];
  const last = sampled[sampled.length - 1];
  if (!pointsEqual(first, last)) {
    sampled.push(first);
  }

  return sampled;
}

export function prepareFeaturePolygons({
  feature,
  sourceKey,
  sourceIndex,
  onInvalid,
  seenIds,
}: PreparePolygonInput): PreparedPolygon[] {
  const geometry = feature.geometry;
  const geometryType = geometry?.type ?? 'unknown';
  const polygonList = asPolygonList(feature);
  const plotId = String(feature.properties.PIN ?? sourceIndex ?? 'unknown');

  if (!polygonList) {
    onInvalid?.({
      plotId,
      geometryType,
      sourceKey,
      sourceIndex,
      polygonIndex: -1,
      polygonCount: 0,
      ringCount: 0,
      coordinateCount: 0,
      invalidCoordinateCount: 0,
      reason: 'unsupported_geometry',
    });
    return [];
  }

  if (polygonList.length === 0) {
    onInvalid?.({
      plotId,
      geometryType,
      sourceKey,
      sourceIndex,
      polygonIndex: -1,
      polygonCount: 0,
      ringCount: 0,
      coordinateCount: 0,
      invalidCoordinateCount: 0,
      reason: 'polygon_empty',
    });
    return [];
  }

  const output: PreparedPolygon[] = [];

  polygonList.forEach((rawPolygon, polygonIndex) => {
    if (!Array.isArray(rawPolygon)) {
      onInvalid?.({
        plotId,
        geometryType,
        sourceKey,
        sourceIndex,
        polygonIndex,
        polygonCount: polygonList.length,
        ringCount: 0,
        coordinateCount: 0,
        invalidCoordinateCount: 0,
        reason: 'polygon_not_array',
      });
      return;
    }

    if (rawPolygon.length === 0) {
      onInvalid?.({
        plotId,
        geometryType,
        sourceKey,
        sourceIndex,
        polygonIndex,
        polygonCount: polygonList.length,
        ringCount: 0,
        coordinateCount: 0,
        invalidCoordinateCount: 0,
        reason: 'polygon_empty',
      });
      return;
    }

    const normalizedRings: LatLng[][] = [];
    let coordinateCount = 0;
    let invalidCoordinateCount = 0;
    let failed = false;

    for (let ringIndex = 0; ringIndex < rawPolygon.length; ringIndex += 1) {
      const normalized = normalizeRing(rawPolygon[ringIndex]);
      coordinateCount += normalized.coordinateCount;
      invalidCoordinateCount += normalized.invalidCoordinateCount;

      if (!normalized.ring) {
        onInvalid?.({
          plotId,
          geometryType,
          sourceKey,
          sourceIndex,
          polygonIndex,
          polygonCount: polygonList.length,
          ringCount: rawPolygon.length,
          coordinateCount,
          invalidCoordinateCount,
          ringIndex,
          ringRole: ringIndex === 0 ? 'outer' : 'hole',
          reason: normalized.reason,
        });
        failed = true;
        break;
      }

      normalizedRings.push(normalized.ring);
    }

    if (failed || normalizedRings.length === 0) {
      return;
    }

    const outerRing = normalizedRings[0];
    const holes = normalizedRings.slice(1);
    const id = `${sourceKey}-${plotId}-${sourceIndex}-${polygonIndex}`;

    if (seenIds?.has(id)) {
      onInvalid?.({
        plotId,
        geometryType,
        sourceKey,
        sourceIndex,
        polygonIndex,
        polygonCount: polygonList.length,
        ringCount: normalizedRings.length,
        coordinateCount,
        invalidCoordinateCount,
        reason: 'duplicate_polygon_id',
      });
      return;
    }

    seenIds?.add(id);
    output.push({
      id,
      plotId,
      geometryType: geometry.type,
      polygonIndex,
      outerRing,
      holes,
      parcel: feature,
    });
  });

  return output;
}
