import type {ParcelFeature} from '../types/cadastral';

export type RootStackParamList = {
  Main: undefined;
  ParcelMap: {parcel: ParcelFeature};
  VillageMap: {
    parcels: ParcelFeature[];
    districtName?: string;
    talukaName?: string;
    villageName?: string;
    currentLocation?: {
      latitude: number;
      longitude: number;
    };
  };
};
