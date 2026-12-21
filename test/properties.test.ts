import fc from 'fast-check';
import {
  type AllocationStrategy,
  BHD,
  CLF,
  type Currency,
  currencies,
  InvalidAmountError,
  JPY,
  Mint,
  type MoneyV2,
  USD,
} from '../src';
import { runs } from './helpers';

const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };
const mint = new Mint({
  currencies: { ...currencies, XB5 },
  defaultCurrency: USD,
});
const params = runs(200);

/** Decimal strings like '-123456e-4', within parse limits and up to 6 fraction digits. */
const decimalString = fc
  .tuple(
    fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n }),
    fc.integer({ min: 0, max: 6 })
  )
  .map(([n, s]) => `${n}e-${s}`);

const codes = [USD, JPY, BHD, CLF, XB5].map((c) => c.isoCode);
const code = fc.constantFrom(...codes);

const money = fc
  .tuple(decimalString, code)
  .map(([amount, c]) => mint.Money(amount, c));

/** Same-currency pairs, for operations that need them. */
const moneyPair = fc
  .tuple(decimalString, decimalString, code)
  .map(([a, b, c]) => [mint.Money(a, c), mint.Money(b, c)] as const);

const minorUnits = fc.bigInt({ min: -(10n ** 15n), max: 10n ** 15n });

/** Whole minor units, so allocation never has to round the total first. */
const wholeMinorMoney = fc
  .tuple(minorUnits, code)
  .map(([minor, c]) => mint.fromMinor(minor, c));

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
      fc.property(moneyPair, ([a, b]) => a.add(b).subtract(b).equals(a)),
      params
    );
  });

  it('compare agrees with gt, lt and equals', () => {
    fc.assert(
      fc.property(moneyPair, ([a, b]) => {
        const c = a.compare(b);
        expect(a.gt(b)).toBe(c === 1);
        expect(a.lt(b)).toBe(c === -1);
        expect(a.equals(b)).toBe(c === 0);
        expect(b.compare(a)).toBe(c === 0 ? 0 : -c);
      }),
      params
    );
  });

  it('sum equals adding one by one, and min and max bound every item', () => {
    const sameCurrencyList = fc
      .tuple(code, fc.array(decimalString, { minLength: 1, maxLength: 20 }))
      .map(([c, amounts]) => amounts.map((a) => mint.Money(a, c)));
    fc.assert(
      fc.property(sameCurrencyList, (list) => {
        expect(mint.sum(list).equals(list.reduce((a, b) => a.add(b)))).toBe(
          true
        );
        const [lo, hi] = [mint.min(list), mint.max(list)];
        expect(list.some((m) => m.equals(lo))).toBe(true);
        expect(list.some((m) => m.equals(hi))).toBe(true);
        expect(list.every((m) => m.gte(lo) && m.lte(hi))).toBe(true);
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
        const sum = parts.reduce(
          (acc, part) => acc.add(part),
          mint.Money(0, m.currency)
        );
        expect(sum.equals(m)).toBe(true);
      }),
      params
    );
  });

  it.each(strategies)(
    '%s gives each part within one minor unit of its exact share',
    (strategy) => {
      fc.assert(
        fc.property(wholeMinorMoney, weights, (m, ws) => {
          const total = m.toMinor();
          const sum = BigInt(ws.reduce((a, b) => a + b, 0));
          m.allocate(ws, { strategy }).forEach((part, i) => {
            // |part - total * w / sum| <= 1, scaled by sum to stay in integers.
            // Round-robin can top up a part whose share was already whole, so
            // only 'nearest' is guaranteed to stay strictly under one unit.
            const diff = part.toMinor() * sum - total * BigInt(ws[i]);
            const distance = diff < 0n ? -diff : diff;
            const limit = strategy === 'nearest' ? sum - 1n : sum;
            expect(distance <= limit).toBe(true);
          });
        }),
        params
      );
    }
  );

  it.each(strategies)('%s gives zero-weight parts nothing', (strategy) => {
    fc.assert(
      fc.property(wholeMinorMoney, weights, (m, ws) => {
        const parts = m.allocate(ws, { strategy });
        const zeroWeighted = parts.filter((_, i) => ws[i] === 0);
        expect(zeroWeighted.every((part) => part.isZero())).toBe(true);
      }),
      params
    );
  });
});

describe('minor units', () => {
  it('fromMinor(toMinor()) round-trips whole minor units', () => {
    fc.assert(
      fc.property(minorUnits, code, (minor, c) => {
        const m = mint.fromMinor(minor, c);
        expect(m.toMinor()).toBe(minor);
        expect(mint.fromMinor(m.toMinor(), c).equals(m)).toBe(true);
      }),
      params
    );
  });

  it('round().toMinor() is the minor-unit count of round()', () => {
    fc.assert(
      fc.property(money, (m) =>
        mint.fromMinor(m.round().toMinor(), m.currency).equals(m.round())
      ),
      params
    );
  });

  it('toMinor() and split() throw for fractions of a minor unit', () => {
    const fractional = money.filter((m) => !m.equals(m.round()));
    fc.assert(
      fc.property(fractional, (m) => {
        expect(() => m.toMinor()).toThrow(InvalidAmountError);
        expect(() => m.split(2)).toThrow(InvalidAmountError);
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
        mint.fromJSON(JSON.parse(JSON.stringify(m)) as MoneyV2).equals(m)
      ),
      params
    );
  });
});
