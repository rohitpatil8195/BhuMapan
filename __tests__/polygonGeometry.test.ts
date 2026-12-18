import type {ParcelFeature} from '../src/types/cadastral';
import {
  prepareFeaturePolygons,
  simplifyRingCoordinates,
  validateLatLngRing,
} from '../src/features/cadastralExplorer/polygonGeometry';

function featureFromCoordinates(
  coordinates: number[][][] | number[][][][],
  type: 'Polygon' | 'MultiPolygon' = 'Polygon',
  pin: string | number = '42',
): ParcelFeature {
  return {
    type: 'Feature',
    properties: {
      PIN: pin,
    },
    geometry: {
      type,
      coordinates,
    },
  };
}

describe('polygonGeometry preparation', () => {
  it('accepts a valid Polygon ring', () => {
    const feature = featureFromCoordinates([
      [
        [73.1, 19.1],
        [73.2, 19.1],
        [73.2, 19.2],
        [73.1, 19.2],
        [73.1, 19.1],
      ],
    ]);

    const result = prepareFeaturePolygons({
      feature,
      sourceKey: 'v1',
      sourceIndex: 0,
    });

    expect(result).toHaveLength(1);
    expect(result[0].outerRing).toHaveLength(5);
    expect(result[0].holes).toHaveLength(0);
  });

  it('accepts MultiPolygon and preserves both polygons', () => {
    const feature = featureFromCoordinates(
      [
        [
          [
            [73.0, 19.0],
            [73.1, 19.0],
            [73.1, 19.1],
            [73.0, 19.1],
            [73.0, 19.0],
          ],
        ],
        [
          [
            [73.2, 19.2],
            [73.3, 19.2],
            [73.3, 19.3],
            [73.2, 19.3],
            [73.2, 19.2],
          ],
        ],
      ],
      'MultiPolygon',
      'multi-1',
    );

    const result = prepareFeaturePolygons({
      feature,
      sourceKey: 'v2',
      sourceIndex: 2,
    });

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('v2-multi-1-2-0');
    expect(result[1].id).toBe('v2-multi-1-2-1');
  });

  it('preserves holes for valid Polygon geometry', () => {
    const feature = featureFromCoordinates([
      [
        [73.0, 19.0],
        [73.4, 19.0],
        [73.4, 19.4],
        [73.0, 19.4],
        [73.0, 19.0],
      ],
      [
        [73.1, 19.1],
        [73.2, 19.1],
        [73.2, 19.2],
        [73.1, 19.2],
        [73.1, 19.1],
      ],
    ]);

    const result = prepareFeaturePolygons({
      feature,
      sourceKey: 'v3',
      sourceIndex: 0,
    });

    expect(result).toHaveLength(1);
    expect(result[0].holes).toHaveLength(1);
    expect(result[0].holes[0]).toHaveLength(5);
  });

  it('rejects empty coordinates', () => {
    const invalid = featureFromCoordinates([], 'MultiPolygon', 'empty');
    const failures: string[] = [];

    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v4',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('polygon_empty');
  });

  it('rejects missing coordinates', () => {
    const invalid = {
      type: 'Feature',
      properties: {PIN: 'missing'},
      geometry: {
        type: 'Polygon',
      },
    } as unknown as ParcelFeature;

    const failures: string[] = [];
    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v5',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('unsupported_geometry');
  });

  it('rejects NaN and Infinity coordinates', () => {
    const invalid = featureFromCoordinates([
      [
        [73.0, 19.0],
        [Number.NaN, 19.2],
        [Infinity, 19.3],
        [73.0, 19.0],
      ],
    ]);
    const failures: string[] = [];

    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v6',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('invalid_coordinate');
  });

  it('rejects out-of-range latitude and longitude', () => {
    const invalid = featureFromCoordinates([
      [
        [73.0, 95.0],
        [73.1, 19.1],
        [73.2, 19.2],
        [73.0, 95.0],
      ],
    ]);

    const failures: string[] = [];
    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v7',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('invalid_coordinate');
  });

  it('does not swap incorrect coordinate order and rejects invalid values', () => {
    // Incorrect order [lat, lon] where lat exceeds 90 becomes invalid when treated as [lon, lat].
    const invalid = featureFromCoordinates([
      [
        [19.0, 120.0],
        [19.1, 120.1],
        [19.2, 120.2],
        [19.0, 120.0],
      ],
    ]);

    const failures: string[] = [];
    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v8',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('invalid_coordinate');
  });

  it('rejects duplicate vertices that collapse to fewer than 3 unique points', () => {
    const invalid = featureFromCoordinates([
      [
        [73.0, 19.0],
        [73.0, 19.0],
        [73.1, 19.1],
        [73.0, 19.0],
      ],
    ]);

    const failures: string[] = [];
    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v9',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('lt3_unique_vertices');
  });

  it('auto-closes unclosed rings when otherwise valid', () => {
    const unclosed = featureFromCoordinates([
      [
        [73.0, 19.0],
        [73.2, 19.0],
        [73.2, 19.2],
        [73.0, 19.2],
      ],
    ]);

    const result = prepareFeaturePolygons({
      feature: unclosed,
      sourceKey: 'v10',
      sourceIndex: 1,
    });

    expect(result).toHaveLength(1);
    const ring = result[0].outerRing;
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });

  it('rejects insufficient vertices', () => {
    const invalid = featureFromCoordinates([
      [
        [73.0, 19.0],
        [73.1, 19.1],
      ],
    ]);

    const failures: string[] = [];
    const result = prepareFeaturePolygons({
      feature: invalid,
      sourceKey: 'v11',
      sourceIndex: 1,
      onInvalid: diagnostic => failures.push(diagnostic.reason),
    });

    expect(result).toHaveLength(0);
    expect(failures).toContain('ring_too_short');
  });

  it('keeps stable ids and suppresses duplicate polygon components with seenIds', () => {
    const feature = featureFromCoordinates([
      [
        [73.0, 19.0],
        [73.2, 19.0],
        [73.2, 19.2],
        [73.0, 19.2],
        [73.0, 19.0],
      ],
    ], 'Polygon', 'stable-pin');

    const seenIds = new Set<string>();
    const first = prepareFeaturePolygons({
      feature,
      sourceKey: 'v12',
      sourceIndex: 4,
      seenIds,
    });
    const second = prepareFeaturePolygons({
      feature,
      sourceKey: 'v12',
      sourceIndex: 4,
      seenIds,
    });

    expect(first).toHaveLength(1);
    expect(first[0].id).toBe('v12-stable-pin-4-0');
    expect(second).toHaveLength(0);
  });

  it('flags simplification-degenerate rings as invalid so render path can fallback', () => {
    const ring = [
      {longitude: 73.0, latitude: 19.0},
      {longitude: 73.2, latitude: 19.0},
      {longitude: 73.2, latitude: 19.2},
      {longitude: 73.0, latitude: 19.2},
      {longitude: 73.0, latitude: 19.0},
      {longitude: 73.0, latitude: 19.0},
      {longitude: 73.0, latitude: 19.0},
      {longitude: 73.0, latitude: 19.0},
      {longitude: 73.0, latitude: 19.0},
    ];

    const simplified = simplifyRingCoordinates(ring, 4);
    expect(validateLatLngRing(simplified)).not.toBeNull();
    expect(validateLatLngRing(ring)).toBeNull();
  });
});
