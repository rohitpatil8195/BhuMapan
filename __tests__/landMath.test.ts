import {calculateRectangleArea, convertArea} from '../src/utils/landMath';

describe('land measurements', () => {
  it('calculates a rectangular area in square metres', () => {
    expect(calculateRectangleArea(20, 10)).toBe(200);
  });

  it('converts one acre to square metres', () => {
    expect(convertArea(1, 'acre', 'sq_m')).toBeCloseTo(4046.8564224);
  });

  it('rejects invalid dimensions', () => {
    expect(() => calculateRectangleArea(0, 12)).toThrow('positive');
  });
});
