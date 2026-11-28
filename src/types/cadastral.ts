export type CatalogItem = {id: string; name: string};

export type ParcelProperties = {
  PIN?: string | number;
  DTENAME?: string;
  THENAME?: string;
  VIL_NAME?: string;
  [key: string]: unknown;
};

export type ParcelFeature = {
  type: 'Feature';
  properties: ParcelProperties;
  geometry: {
    type: 'Polygon' | 'MultiPolygon';
    coordinates: number[][][] | number[][][][];
  };
};

export type ParcelCollection = {
  type: 'FeatureCollection';
  features: ParcelFeature[];
};

export type CatalogStats = {
  districts: number;
  talukas: number;
  villages: number;
};
