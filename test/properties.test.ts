import fc from 'fast-check';
import { type AllocationStrategy, currencies, Mint, USD } from '../src';

const mint = new Mint({ currencies, defaultCurrency: USD });
const params = { numRuns: 200 };

/** Decimal strings like '-123456e-4', within parse limits and up to 6 fraction digits. */
const decimalString = fc
  .tuple(
    fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
    fc.integer({ min: 0, max: 6 })
  )
  .map(([n, s]) => `${n}e-${s}`);

const money = decimalString.map((amount) => mint.Money(amount));

/** Whole minor units, so allocation never has to round the total first. */
const wholeMinorMoney = fc
  .bigInt({ min: -(10n ** 15n), max: 10n ** 15n })
  .map((minor) => mint.fromMinor(minor));

const weights = fc
  .array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 20 })
  .filter((ws) => ws.some((w) => w > 0));

const strategies: AllocationStrategy[] = [
  'roundRobin',
  'roundRobinReverse',
  'nearest',
];

describe('arithmetic', () => {
  it('subtract undoes add', () => {
    fc.assert(
      fc.property(money, money, (a, b) => a.add(b).subtract(b).equals(a)),
      params
    );
  });

  it('compare agrees with gt, lt and equals', () => {
    fc.assert(
      fc.property(money, money, (a, b) => {
        const c = a.compare(b);
        expect(a.gt(b)).toBe(c === 1);
        expect(a.lt(b)).toBe(c === -1);
        expect(a.equals(b)).toBe(c === 0);
        expect(b.compare(a)).toBe(-c || 0);
      }),
      params
    );
  });
});

describe('allocation', () => {
  it.each(strategies)('%s parts sum to the original amount', (strategy) => {
    fc.assert(
      fc.property(wholeMinorMoney, weights, (m, ws) => {
        const parts = m.allocate(ws, { strategy });
        expect(parts).toHaveLength(ws.length);
        const sum = parts.reduce((acc, part) => acc.add(part), mint.Money(0));
        expect(sum.equals(m)).toBe(true);
      }),
      params
    );
  });

  it.each(strategies)('%s gives zero-weight parts nothing', (strategy) => {
    fc.assert(
      fc.property(wholeMinorMoney, weights, (m, ws) => {
        const parts = m.allocate(ws, { strategy });
        ws.forEach((w, i) => {
          if (w === 0) expect(parts[i].isZero()).toBe(true);
        });
      }),
      params
    );
  });
});

describe('serialisation', () => {
  it('fromJSON(toJSON()) round-trips', () => {
    fc.assert(
      fc.property(money, (m) => mint.fromJSON(m.toJSON()).equals(m)),
      params
    );
  });

  it('round-trips through JSON text', () => {
    fc.assert(
      fc.property(money, (m) =>
        mint.fromJSON(JSON.parse(JSON.stringify(m))).equals(m)
      ),
      params
    );
  });
});
