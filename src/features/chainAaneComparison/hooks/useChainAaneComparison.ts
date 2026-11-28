import {useCallback, useMemo, useState} from 'react';
import {createComparisonRows, type ComparisonRow} from '../types/comparison.types';
import {calculateComparisonRow} from '../utils/chainAaneCalculator';
import {isAllowedInput} from '../validation/comparisonSchema';

export function useChainAaneComparison() {
  const [rows, setRows] = useState<ComparisonRow[]>(createComparisonRows);
  const update = useCallback((id: number, field: 'sakhali' | 'aane', value: string) => {
    if (!isAllowedInput(value, field === 'aane')) return;
    setRows(current => current.map(row => row.id === id ? {...row, [field]: value} : row));
  }, []);
  const normalize = useCallback((id: number) => setRows(current => current.map(row => {
    if (row.id !== id) return row;
    const calculated = calculateComparisonRow(row);
    if (calculated.error || calculated.meters === null) return row;
    return {...row, sakhali: String(calculated.normalizedSakhali), aane: String(calculated.normalizedAane)};
  })), []);
  return {rows: useMemo(() => rows.map(calculateComparisonRow), [rows]), update, normalize, reset: () => setRows(createComparisonRows())};
}
