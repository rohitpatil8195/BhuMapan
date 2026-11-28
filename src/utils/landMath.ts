export type AreaUnit = 'sq_m' | 'sq_ft' | 'acre' | 'hectare' | 'guntha';

const squareMetresPerUnit: Record<AreaUnit, number> = {
  sq_m: 1,
  sq_ft: 0.09290304,
  acre: 4046.8564224,
  hectare: 10000,
  guntha: 101.17141056,
};

export function calculateRectangleArea(length: number, width: number): number {
  if (!Number.isFinite(length) || !Number.isFinite(width) || length <= 0 || width <= 0) {
    throw new Error('Length and width must be positive numbers.');
  }
  return length * width;
}

export function convertArea(value: number, from: AreaUnit, to: AreaUnit): number {
  if (!Number.isFinite(value) || value < 0) throw new Error('Enter a valid non-negative area.');
  return (value * squareMetresPerUnit[from]) / squareMetresPerUnit[to];
}

export const formatArea = (value: number) =>
  new Intl.NumberFormat('en-IN', {maximumFractionDigits: 4}).format(value);
