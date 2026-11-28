import type {CalculatedComparisonRow, ComparisonRow} from '../types/comparison.types';

export const FEET_PER_SAKHALI = 33;
export const AANE_PER_SAKHALI = 16;
export const METRES_PER_FOOT = 0.3048;

export function calculateChainAane(sakhali: number, aane: number) {
  if (!Number.isFinite(sakhali) || !Number.isFinite(aane) || sakhali < 0 || aane < 0) {
    throw new Error('Enter non-negative values.');
  }
  if (!Number.isInteger(aane)) throw new Error('Aane must be a whole number.');
  const normalizedSakhali = sakhali + Math.floor(aane / AANE_PER_SAKHALI);
  const normalizedAane = aane % AANE_PER_SAKHALI;
  const feet = normalizedSakhali * FEET_PER_SAKHALI + (normalizedAane * FEET_PER_SAKHALI) / AANE_PER_SAKHALI;
  return {normalizedSakhali, normalizedAane, feet, meters: feet * METRES_PER_FOOT};
}

export function calculateComparisonRow(row: ComparisonRow): CalculatedComparisonRow {
  if (row.sakhali.trim() === '' || row.aane.trim() === '') return {...row, normalizedSakhali: 0, normalizedAane: 0, meters: null};
  if (!/^\d+(\.\d+)?$/.test(row.sakhali.trim()) || !/^\d+$/.test(row.aane.trim())) {
    return {...row, normalizedSakhali: 0, normalizedAane: 0, meters: null, error: 'Use non-negative numbers; Aane must be whole.'};
  }
  try {
    const result = calculateChainAane(Number(row.sakhali), Number(row.aane));
    return {...row, ...result};
  } catch (error) {
    return {...row, normalizedSakhali: 0, normalizedAane: 0, meters: null, error: (error as Error).message};
  }
}

export const formatMetres = (metres: number | null) => metres === null ? '—' : `${metres.toFixed(3)} m`;
