import {calculateChainAane, calculateComparisonRow, METRES_PER_FOOT} from '../utils/chainAaneCalculator';

describe('Sakhali + Aane calculation', () => {
  it('returns zero for zero values', () => expect(calculateChainAane(0, 0)).toMatchObject({feet: 0, meters: 0}));
  it('converts one Sakhali to 33 feet', () => expect(calculateChainAane(1, 0).meters).toBeCloseTo(33 * METRES_PER_FOOT));
  it('converts one Aane as one-sixteenth of a Sakhali', () => expect(calculateChainAane(0, 1).meters).toBeCloseTo((33 / 16) * METRES_PER_FOOT));
  it('normalizes exactly 16 Aane', () => expect(calculateChainAane(2, 16)).toMatchObject({normalizedSakhali: 3, normalizedAane: 0}));
  it('normalizes Aane over 16 without changing distance', () => {
    const result = calculateChainAane(2, 18);
    expect(result).toMatchObject({normalizedSakhali: 3, normalizedAane: 2});
    expect(result.feet).toBeCloseTo((2 * 33) + (18 * 33 / 16));
  });
  it('supports decimal Sakhali values', () => expect(calculateChainAane(1.5, 8).feet).toBeCloseTo(66));
  it('reports empty and invalid input safely', () => {
    expect(calculateComparisonRow({id:1,sakhali:'',aane:'0'}).meters).toBeNull();
    expect(calculateComparisonRow({id:1,sakhali:'one',aane:'0'}).error).toBeDefined();
    expect(calculateComparisonRow({id:1,sakhali:'1',aane:'2.5'}).error).toBeDefined();
  });
});
