import type {ParcelFeature} from '../types/cadastral';

export type RootStackParamList = {
  Main: undefined;
  ParcelMap: {parcel: ParcelFeature};
};
