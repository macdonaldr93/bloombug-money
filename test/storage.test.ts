import {
  BHD,
  CLF,
  InvalidAmountError,
  JPY,
  Mint,
  type MoneyV2,
  USD,
} from '../src';

const { Money, fromMinor, fromJSON } = new Mint({
  currencies: { USD, JPY, BHD, CLF },
});

// [amount as given, currency, stored amount, minor units]
const values: [string, string, string, bigint][] = [
  ['29.99', 'USD', '29.99', 2999n],
  ['-0.01', 'USD', '-0.01', -1n],
  ['500', 'JPY', '500', 500n],
  ['1.005', 'BHD', '1.005', 1005n],
  ['0.5', 'BHD', '0.500', 500n],
  ['12.3456', 'CLF', '12.3456', 123456n],
  ['-0.0001', 'CLF', '-0.0001', -1n],
  // Past Number.MAX_SAFE_INTEGER in both major and minor units.
  [
    '123456789012345678.99',
    'USD',
    '123456789012345678.99',
    12345678901234567899n,
  ],
];

describe.each(values)('storing %s %s', (given, currency, stored, minor) => {
  const original = Money(given, currency);

  it('reads back from NUMERIC and char(3) columns', () => {
    const row = { amount: original.amount, currencyCode: currency };
    expect(row.amount).toBe(stored);
    expect(Money(row.amount, row.currencyCode).equals(original)).toBe(true);
  });

  it('reads back from a BIGINT minor-units column', () => {
    expect(original.toMinor()).toBe(minor);
    expect(fromMinor(minor, currency).equals(original)).toBe(true);
    expect(fromMinor(String(minor), currency).equals(original)).toBe(true);
  });

  it('reads back from JSON', () => {
    const json = JSON.stringify(original);
    expect(JSON.parse(json)).toEqual({
      amount: stored,
      currencyCode: currency,
    });
    const restored = fromJSON(JSON.parse(json) as MoneyV2);
    expect(restored.equals(original)).toBe(true);
    expect(restored.amount).toBe(stored);
  });
});

describe('storing amounts with more digits than the currency', () => {
  const price = Money('29.999', 'USD');

  it('keeps every digit through the decimal and JSON columns', () => {
    expect(Money(price.amount, 'USD').equals(price)).toBe(true);
    expect(fromJSON(price.toJSON()).amount).toBe('29.999');
  });

  it('must be rounded before it fits a minor-units column', () => {
    expect(() => price.toMinor()).toThrow(InvalidAmountError);
    expect(fromMinor(price.round().toMinor(), 'USD').amount).toBe('30.00');
  });
});

describe('reading back large minor units', () => {
  it('takes them as a bigint or a string, not an unsafe number', () => {
    const minor = 9007199254740993n; // Number.MAX_SAFE_INTEGER + 2
    expect(fromMinor(minor, 'USD').amount).toBe('90071992547409.93');
    expect(fromMinor(String(minor), 'USD').amount).toBe('90071992547409.93');
    expect(() => fromMinor(Number(minor), 'USD')).toThrow(InvalidAmountError);
  });
});
