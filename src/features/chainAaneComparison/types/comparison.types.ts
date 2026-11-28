export type ComparisonRow = {id: number; sakhali: string; aane: string};
export type CalculatedComparisonRow = ComparisonRow & {normalizedSakhali: number; normalizedAane: number; meters: number | null; error?: string};

export const createComparisonRows = (): ComparisonRow[] =>
  Array.from({length: 10}, (_, index) => ({id: index + 1, sakhali: '0', aane: '0'}));
