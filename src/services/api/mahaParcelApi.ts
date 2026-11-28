import {API_TIMEOUT_MS, MAHAPARCEL_API_BASE} from '../../constants/config';
import type {CatalogItem, CatalogStats, ParcelCollection} from '../../types/cadastral';

type Params = Record<string, string | number | undefined>;

export class MahaParcelApiError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
    this.name = 'MahaParcelApiError';
  }
}

async function request<T>(path: string, params: Params = {}): Promise<T> {
  const url = new URL(`/api/${path}`, MAHAPARCEL_API_BASE);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== '') url.searchParams.set(key, String(value));
  });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const response = await fetch(url.toString(), {signal: controller.signal});
    if (!response.ok) {
      let message = `Request failed (${response.status})`;
      try {
        const payload = (await response.json()) as {error?: string};
        message = payload.error ?? message;
      } catch {
        // The endpoint did not return JSON; retain the safe status message.
      }
      throw new MahaParcelApiError(message, response.status);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof MahaParcelApiError) throw error;
    if ((error as Error).name === 'AbortError') {
      throw new MahaParcelApiError('The cadastral service took too long to respond.');
    }
    throw new MahaParcelApiError('Could not reach the cadastral service. Check your connection and retry.');
  } finally {
    clearTimeout(timer);
  }
}

const assertCatalog = (items: CatalogItem[]) =>
  items.filter(item => typeof item?.id === 'string' && typeof item?.name === 'string');

export const mahaParcelApi = {
  districts: async () => assertCatalog(await request<CatalogItem[]>('districts')),
  talukas: async (district: string) =>
    assertCatalog(await request<CatalogItem[]>('talukas', {district})),
  villages: async (district: string, taluka: string) =>
    assertCatalog(await request<CatalogItem[]>('villages', {district, taluka})),
  plots: (district: string, taluka: string, village: string) =>
    request<ParcelCollection>('plots', {district, taluka, village}),
  stats: () => request<CatalogStats>('stats'),
};
