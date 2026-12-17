import { Big, RoundingMode } from 'bigdecimal.js';
import fc from 'fast-check';
import { type AllocationStrategy, allocateMinor } from './allocate';
import { type Decimal, parseDecimal, sign, toPlainString } from './decimal';
import { InvalidAllocationError } from './errors';

const w = (...values: (string | number)[]) =>
  values.map((v) => parseDecimal(v));
const strategies: AllocationStrategy[] = [
  'roundRobin',
  'roundRobinReverse',
  'nearest',
];

describe('allocateMinor', () => {
  it('gives leftover units first to last by default', () => {
    expect(allocateMinor(10000n, w(1, 1, 1))).toEqual([3334n, 3333n, 3333n]);
  });

  it('gives leftover units last to first with roundRobinReverse', () => {
    expect(allocateMinor(10000n, w(1, 1, 1), 'roundRobinReverse')).toEqual([
      3333n,
      3333n,
      3334n,
    ]);
  });

  it('spreads leftovers over the first parts of a 7-way split', () => {
    const shares = allocateMinor(100n, w(1, 1, 1, 1, 1, 1, 1));
    expect(shares).toEqual([15n, 15n, 14n, 14n, 14n, 14n, 14n]);
    expect(shares.reduce((a, b) => a + b, 0n)).toBe(100n);
  });

  it('gives leftovers to the largest remainder with nearest', () => {
    const weights = w('0.333', '0.333', '0.334');
    expect(allocateMinor(100n, weights, 'nearest')).toEqual([33n, 33n, 34n]);
    expect(allocateMinor(100n, weights, 'roundRobin')).toEqual([34n, 33n, 33n]);
  });

  it('breaks nearest ties by index', () => {
    expect(allocateMinor(5n, w(3, 7), 'nearest')).toEqual([2n, 3n]);
  });

  it.each(strategies)('needs no leftover for exact shares (%s)', (strategy) => {
    expect(allocateMinor(10n, w(2, 3, 5), strategy)).toEqual([2n, 3n, 5n]);
  });

  it.each(strategies)(
    'never gives leftover units to zero weights (%s)',
    (strategy) => {
      const shares = allocateMinor(1n, w(0, 1, 1), strategy);
      expect(shares[0]).toBe(0n);
      expect(shares.reduce((a, b) => a + b, 0n)).toBe(1n);
    }
  );

  it('gives the single unit to the first non-zero weight', () => {
    expect(allocateMinor(1n, w(0, 1, 1))).toEqual([0n, 1n, 0n]);
  });

  it('mirrors negative totals', () => {
    expect(allocateMinor(-10000n, w(1, 1, 1))).toEqual([
      -3334n,
      -3333n,
      -3333n,
    ]);
  });

  it('allocates zero', () => {
    expect(allocateMinor(0n, w(1, 2))).toEqual([0n, 0n]);
  });

  it.each<[string, () => unknown]>([
    ['no ratios', () => allocateMinor(10n, [])],
    ['a negative ratio', () => allocateMinor(10n, w(-1, 2))],
    ['all-zero ratios', () => allocateMinor(10n, w(0, 0))],
    [
      'an unknown strategy',
      () => allocateMinor(10n, w(1, 1), 'bogus' as never),
    ],
  ])('throws InvalidAllocationError for %s', (_, fn) => {
    expect(fn).toThrow(InvalidAllocationError);
  });

  it('describes an unknown strategy without calling user code', () => {
    const toString = vi.fn(() => 'nearest');
    const strategy = { toString };

    expect(() => allocateMinor(1n, w(1, 1), strategy as never)).toThrow(
      'Invalid allocation: unknown strategy object'
    );
    expect(toString).not.toHaveBeenCalled();
  });
});

/** The straightforward decimal version on bigdecimal.js: floor each exact share at 40 digits. */
function referenceAllocate(
  total: bigint,
  weights: Decimal[],
  strategy: AllocationStrategy
): bigint[] {
  const ratios = weights.map((x) => Big(toPlainString(x)));
  const sum = ratios.reduce((a, b) => a.add(b), Big(0));
  const negative = total < 0n;
  const absTotal = Big(negative ? -total : total);
  const exact = ratios.map((x) =>
    absTotal.multiply(x).divide(sum, 40, RoundingMode.DOWN)
  );
  const shares = exact.map((e) => e.setScale(0, RoundingMode.DOWN).toBigInt());
  const remainders = exact.map((e, i) => e.subtract(Big(shares[i])));
  let leftover = absTotal.toBigInt() - shares.reduce((a, b) => a + b, 0n);
  const eligible = ratios
    .map((_, i) => i)
    .filter((i) => ratios[i].signum() > 0);
  const order =
    strategy === 'roundRobin'
      ? eligible
      : strategy === 'roundRobinReverse'
        ? [...eligible].reverse()
        : [...eligible].sort((a, b) => {
            const order = remainders[b].compareTo(remainders[a]);
            return order !== 0 ? order : a - b;
          });
  for (const i of order) {
    if (leftover === 0n) break;
    shares[i] += 1n;
    leftover -= 1n;
  }
  return negative ? shares.map((x) => -x) : shares;
}

describe('allocateMinor matches the plain decimal computation', () => {
  const weight = fc
    .tuple(
      fc.oneof(
        fc.bigInt({ min: 0n, max: 1000n }),
        fc.bigInt({ min: 0n, max: 10n ** 60n })
      ),
      fc.oneof(
        fc.integer({ min: -3, max: 8 }),
        fc.integer({ min: -1000, max: 1000 })
      )
    )
    .map(([c, e]) => parseDecimal(`${c}e${e}`));
  it('for weights at mixed scales in every strategy', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -(10n ** 20n), max: 10n ** 20n }),
        fc.array(weight, { minLength: 1, maxLength: 12 }),
        fc.constantFrom(...strategies),
        (total, weights, strategy) => {
          fc.pre(weights.some((x) => sign(x) > 0));
          expect(allocateMinor(total, weights, strategy)).toEqual(
            referenceAllocate(total, weights, strategy)
          );
        }
      ),
      { numRuns: 1000 }
    );
  });
});
