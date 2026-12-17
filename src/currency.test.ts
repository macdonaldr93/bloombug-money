import { BHD, JPY, USD } from './currencies';
import { decimalPlaces, isTerminatingDecimalBase } from './currency';

describe('decimalPlaces', () => {
  it.each([
    [USD, 2],
    [JPY, 0],
    [BHD, 3],
    [{ isoCode: 'XB5', exponent: 1, base: 5 }, 1],
    [{ isoCode: 'X25', exponent: 2, base: 5 }, 2],
    [{ isoCode: 'XB2', exponent: 1, base: 2 }, 1],
    [{ isoCode: 'XQ4', exponent: 2, base: 4 }, 4],
    [{ isoCode: 'XBT', exponent: 1, base: 20 }, 2],
    [{ isoCode: 'X40', exponent: 2, base: 40 }, 6],
    [{ isoCode: 'XB0', exponent: 0, base: 4 }, 0],
  ])('%o has %i decimal places', (currency, places) => {
    expect(decimalPlaces(currency)).toBe(places);
  });
});

describe('isTerminatingDecimalBase', () => {
  it.each([2, 5, 10, 20, 100])('%d terminates', (base) => {
    expect(isTerminatingDecimalBase(base)).toBe(true);
  });

  it.each([3, 6, 12])('%d does not terminate', (base) => {
    expect(isTerminatingDecimalBase(base)).toBe(false);
  });
});
