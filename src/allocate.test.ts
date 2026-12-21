import { readFileSync } from 'node:fs';
import fc from 'fast-check';
import { runs } from '../test/helpers';
import { type AllocationStrategy, allocateMinor, splitMinor } from './allocate';
import { parseDecimal } from './decimal';
import { InvalidAllocationError } from './errors';

function w(...values: (string | number)[]) {
  return values.map((v) => parseDecimal(v));
}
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

  it('ranks nearest by exact remainders, however close', () => {
    // With a = 10^50 the exact shares a / (3a + 1) and (a + 1) / (3a + 1)
    // first differ at the 51st decimal place.
    const a = 10n ** 50n;
    function near(...weights: bigint[]) {
      return w(...weights.map(String));
    }
    expect(allocateMinor(1n, near(a, a + 1n, a), 'nearest')).toEqual([
      0n,
      1n,
      0n,
    ]);
    expect(allocateMinor(-2n, near(a, a, a + 1n), 'nearest')).toEqual([
      -1n,
      0n,
      -1n,
    ]);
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

  it.each<[string, () => unknown, string]>([
    ['no ratios', () => allocateMinor(10n, []), 'no ratios given'],
    [
      'a negative ratio',
      () => allocateMinor(10n, w(-1, 2)),
      'ratios must not be negative',
    ],
    [
      'all-zero ratios',
      () => allocateMinor(10n, w(0, 0)),
      'ratios must not all be zero',
    ],
    [
      'an unknown strategy',
      () => allocateMinor(10n, w(1, 1), 'bogus' as never),
      'unknown strategy "bogus"',
    ],
  ])('throws InvalidAllocationError for %s', (_, fn, reason) => {
    expect(fn).toThrow(new InvalidAllocationError(reason));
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

/**
 * Shares recorded from the straightforward decimal computation on an
 * independent decimal implementation (floor each exact share, leftovers in
 * strategy order, 'nearest' by exact largest remainder), for totals up to 10^20 and up to 12 weights
 * with up to 60 digits at scales from -1000 to 1000, plus nearest near-ties
 * whose remainders agree to 5–60 digits. Never regenerate them from
 * allocateMinor's own output.
 */
const allocationVectors = (
  JSON.parse(
    readFileSync(
      new URL('../test/fixtures/decimal-vectors.json', import.meta.url),
      'utf8'
    )
  ) as {
    allocate: [
      total: string,
      weights: string[],
      shares: Record<AllocationStrategy, string[]>,
    ][];
  }
).allocate;

describe('allocateMinor matches the plain decimal computation', () => {
  it.each(strategies)('for weights at mixed scales (%s)', (strategy) => {
    expect(allocationVectors.length).toBeGreaterThan(0);
    const cases = allocationVectors.map(([total, weights, shares]) => ({
      total,
      weights,
      shares: shares[strategy],
    }));
    expect(
      cases.map((c) => ({
        ...c,
        shares: allocateMinor(BigInt(c.total), w(...c.weights), strategy).map(
          String
        ),
      }))
    ).toEqual(cases);
  });
});

describe('splitMinor', () => {
  it.each(strategies)(
    'matches allocateMinor with equal weights (%s)',
    (strategy) => {
      fc.assert(
        fc.property(
          fc.oneof(
            fc.bigInt({ min: -1000n, max: 1000n }),
            fc.bigInt({ min: -(10n ** 1000n), max: 10n ** 1000n })
          ),
          fc.integer({ min: 1, max: 40 }),
          (total, parts) => {
            expect(splitMinor(total, parts, strategy)).toEqual(
              allocateMinor(total, w(...Array<number>(parts).fill(1)), strategy)
            );
          }
        ),
        runs(500)
      );
    }
  );

  it.each<[bigint, number, AllocationStrategy | undefined, bigint[]]>([
    [10000n, 3, undefined, [3334n, 3333n, 3333n]],
    [10000n, 3, 'roundRobinReverse', [3333n, 3333n, 3334n]],
    [10000n, 3, 'nearest', [3334n, 3333n, 3333n]],
    [-10000n, 3, undefined, [-3334n, -3333n, -3333n]],
    [-10000n, 3, 'roundRobinReverse', [-3333n, -3333n, -3334n]],
    [-1n, 3, undefined, [-1n, 0n, 0n]],
    [2n, 3, 'roundRobinReverse', [0n, 1n, 1n]],
    [0n, 2, undefined, [0n, 0n]],
    [7n, 1, undefined, [7n]],
  ])('splits %s into %d (%s)', (total, parts, strategy, expected) => {
    expect(splitMinor(total, parts, strategy)).toEqual(expected);
  });

  it('rejects an unknown strategy, even with nothing left over', () => {
    expect(() => splitMinor(9n, 3, 'bogus' as never)).toThrow(
      'Invalid allocation: unknown strategy "bogus"'
    );
    expect(() => splitMinor(9n, 3, null as never)).toThrow(
      InvalidAllocationError
    );
  });
});
