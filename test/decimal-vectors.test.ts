// Golden vectors: src/decimal.ts against results recorded from bigdecimal.js
// 1.7.2, an independent decimal implementation. Every operation must give the
// same coefficient and scale (not just the same value), so guards and printed
// forms can't drift either.
//
// The vectors in test/fixtures/decimal-vectors.json must never be regenerated
// from this library's own output: that would turn the test into a snapshot of
// whatever the code does. Add cases only from an independent implementation.
//
// Inputs mirror the old differential fuzz test: well-formed decimal strings
// (signs, leading and trailing zeros, '.5', '5.', exponents), strings near the
// parse limits, malformed input and non-strings, divisors that make exact
// halves and carries, and raw decimals past the parse limits (coefficients up
// to 2000 digits, scales from -2000 to 2000, bases up to 1000).
import { readFileSync } from 'node:fs';
import * as D from '../src/decimal';
import { InvalidAmountError } from '../src/errors';

/** [coefficient, scale], or the error thrown. */
type Recorded = [string, number] | { error: string; tooLarge?: true };
/** [trunc, expand, ceil, floor, halfExpand, halfTrunc, halfEven]; see `byMode`. */
type PerMode = [Recorded, ...(Recorded | 0 | 1 | -1)[]];
type Raw = [string, number];
type Input =
  { s: string } | { d: string } | { b: string } | { n: string } | { v: string };

interface Vectors {
  parse: [Input, Recorded][];
  toDecimalString: [string, number, string][];
  add: [string, string, Recorded][];
  subtract: [string, string, Recorded][];
  multiply: [string, string, Recorded][];
  negateAbs: [string, Recorded, Recorded][];
  compare: [string, string, number, number, boolean][];
  isIntegerToBigInt: [string, boolean, string][];
  roundToScale: [string, number, PerMode][];
  divide: [string, string, number, PerMode][];
  divideHighPrecision: [string, string, number, PerMode][];
  minorUnits: [string, number, number, PerMode, string | null][];
  fromMinorUnits: [{ s: string } | { b: string }, number, number, Recorded][];
  assertWithinLimits: [string, string, Recorded][];
  rawBuild: Raw[];
  rawAdd: [Raw, Raw, Recorded][];
  rawSubtract: [Raw, Raw, Recorded][];
  rawMultiply: [Raw, Raw, Recorded][];
  rawDivide: [Raw, Raw, number, PerMode][];
  rawRound: [Raw, Raw, number, PerMode, number, boolean, string][];
  rawMinorUnits: [Raw, number, number, PerMode, string | null, Recorded][];
  rawAssertWithinLimits: [Raw, Recorded][];
  allocate: [string, string[], Record<string, string[]>][];
}

const vectors = JSON.parse(
  readFileSync(
    new URL('fixtures/decimal-vectors.json', import.meta.url),
    'utf8'
  )
) as Vectors;

const MODES = [
  'trunc',
  'expand',
  'ceil',
  'floor',
  'halfExpand',
  'halfTrunc',
  'halfEven',
] as const satisfies readonly D.RoundingMode[];

// ── decoding

/** Expands d{n}, the digit d repeated n times. */
function unpack(text: string) {
  return text.replace(/(\d)\{(\d+)\}/g, (_, d: string, n: string) =>
    d.repeat(Number(n))
  );
}

function decodeInput(input: Input): unknown {
  if ('s' in input) return input.s;
  if ('d' in input) return unpack(input.d);
  if ('b' in input) return BigInt(input.b);
  if ('n' in input) return Number(input.n);
  return { null: null, undefined, true: true, array: [], object: {} }[input.v];
}

/** A number input that is an integer past Number.MAX_SAFE_INTEGER. */
function isUnsafeInteger([input]: [Input, Recorded]): boolean {
  const value = decodeInput(input);
  return Number.isInteger(value) && !Number.isSafeInteger(value);
}

/** What a recorded result means, in the form `outcome` reports. */
function expected(recorded: Recorded, input?: unknown): unknown {
  if (Array.isArray(recorded)) {
    return {
      value: { coefficient: BigInt(unpack(recorded[0])), scale: recorded[1] },
    };
  }
  if (recorded.error === 'InvalidAmountError') {
    const reason = recorded.tooLarge
      ? 'is too large or too precise'
      : undefined;
    return {
      error: 'InvalidAmountError',
      message: new InvalidAmountError(input, reason).message,
    };
  }
  return {
    error: recorded.error,
    message: 'Result is too large or too precise',
  };
}

/** Per-mode results: down in full, then 0 (same as down), ±1 (down's coefficient plus that) or in full. */
function byMode(results: PerMode): Record<D.RoundingMode, Recorded> {
  const [down] = results;
  const out = {} as Record<D.RoundingMode, Recorded>;
  MODES.forEach((mode, i) => {
    const r = results[i];
    out[mode] =
      r === 0
        ? down
        : typeof r === 'number'
          ? [
              (BigInt(unpack((down as Raw)[0])) + BigInt(r)).toString(),
              (down as Raw)[1],
            ]
          : r;
  });
  return out;
}

/** What a call returned, as coefficient and scale, or which error it threw. */
function outcome(run: () => D.Decimal): unknown {
  try {
    return { value: D.decimalParts(run()) };
  } catch (error) {
    return {
      error: (error as Error).constructor.name,
      message: (error as Error).message,
    };
  }
}

function parse(text: string) {
  return D.parseDecimal(unpack(text));
}

/** Builds coefficient·10^-scale through the public API, past the parse limits. */
function fromRaw([coefficient, scale]: Raw): D.Decimal {
  const c = BigInt(unpack(coefficient));
  if (scale >= 0) return D.fromMinorUnits(c, 10, scale);
  let value = D.fromBigInt(c);
  for (let left = -scale; left > 0; left -= D.MAX_SCALE) {
    value = D.multiply(
      value,
      D.parseDecimal(`1e${Math.min(left, D.MAX_SCALE)}`)
    );
  }
  return value;
}

/**
 * Checks every case at once, so a failure lists each case that differs.
 * `check` returns [actual, expected] for one case.
 */
function expectVectors<T>(
  cases: T[],
  check: (c: T) => [unknown, unknown],
  skip: (c: T) => boolean = () => false
) {
  expect(cases.length).toBeGreaterThan(0);
  const results = cases
    .filter((c) => !skip(c))
    .map((c) => ({ c, both: check(c) }));
  expect(results.map(({ c, both }) => ({ c, value: both[0] }))).toEqual(
    results.map(({ c, both }) => ({ c, value: both[1] }))
  );
}

/** Actual and expected results of `run` in every rounding mode. */
function inEveryMode(
  results: PerMode,
  run: (mode: D.RoundingMode) => D.Decimal
): [unknown, unknown] {
  const want = byMode(results);
  return [
    MODES.map((m) => outcome(() => run(m))),
    MODES.map((m) => expected(want[m])),
  ];
}

// ── vectors

describe('decimal.ts matches the recorded vectors', () => {
  it('parse', () => {
    expectVectors(
      vectors.parse,
      ([input, result]) => {
        const value = decodeInput(input);
        return [outcome(() => D.parseDecimal(value)), expected(result, value)];
      },
      isUnsafeInteger
    );
  });

  // The reference reads every number; this library rejects integers past
  // 2^53, which may already be off by a few units, and reads their string.
  it('parse rejects unsafe integer numbers and reads their strings', () => {
    const unsafe = vectors.parse.filter(isUnsafeInteger);
    expect(unsafe.length).toBeGreaterThan(0);
    for (const [input, result] of unsafe) {
      const value = decodeInput(input) as number;
      expect(() => D.parseDecimal(value)).toThrow(
        'is not a safe integer; pass amounts this large as a string or bigint'
      );
      expect(outcome(() => D.parseDecimal(String(value)))).toEqual(
        expected(result, String(value))
      );
    }
  });

  it('canonical form', () => {
    expectVectors(vectors.toDecimalString, ([x, min, text]) => [
      D.toDecimalString(parse(x), min),
      text,
    ]);
  });

  it.each([
    ['add', D.add],
    ['subtract', D.subtract],
    ['multiply', D.multiply],
  ] as const)('%s', (name, op) => {
    expectVectors(vectors[name], ([x, y, result]) => [
      outcome(() => op(parse(x), parse(y))),
      expected(result),
    ]);
  });

  it('negate and abs', () => {
    expectVectors(vectors.negateAbs, ([x, negated, absolute]) => [
      [outcome(() => D.negate(parse(x))), outcome(() => D.abs(parse(x)))],
      [expected(negated), expected(absolute)],
    ]);
  });

  it('compare, sign and isZero', () => {
    expectVectors(vectors.compare, ([x, y, order, sign, zero]) => [
      [D.compare(parse(x), parse(y)), D.sign(parse(x)), D.isZero(parse(x))],
      [order, sign, zero],
    ]);
  });

  it('isInteger and toBigInt', () => {
    expectVectors(vectors.isIntegerToBigInt, ([x, integer, truncated]) => [
      [D.isInteger(parse(x)), D.toBigInt(parse(x))],
      [integer, BigInt(truncated)],
    ]);
  });

  it('roundToScale in every mode', () => {
    expectVectors(vectors.roundToScale, ([x, scale, results]) =>
      inEveryMode(results, (m) => D.roundToScale(parse(x), scale, m))
    );
  });

  it('divide at precision 1–40 in every mode', () => {
    expectVectors(vectors.divide, ([x, y, precision, results]) =>
      inEveryMode(results, (m) =>
        D.divide(parse(x), parse(y), {
          divisionPrecision: precision,
          roundingMode: m,
        })
      )
    );
  });

  it('divide at precision 100, 999 and 1000 in every mode', () => {
    expectVectors(vectors.divideHighPrecision, ([x, y, precision, results]) =>
      inEveryMode(results, (m) =>
        D.divide(parse(x), parse(y), {
          divisionPrecision: precision,
          roundingMode: m,
        })
      )
    );
  });

  it('toMinorUnits and minorUnitsIfExact', () => {
    expectVectors(vectors.minorUnits, ([x, base, exponent, results, exact]) => {
      const [actual, want] = inEveryMode(results, (m) =>
        D.toMinorUnits(parse(x), base, exponent, m)
      );
      return [
        [actual, D.minorUnitsIfExact(parse(x), base, exponent)],
        [want, exact === null ? undefined : BigInt(unpack(exact))],
      ];
    });
  });

  it('fromMinorUnits from bigints and decimals', () => {
    expectVectors(vectors.fromMinorUnits, ([minor, base, exponent, result]) => [
      outcome(() =>
        D.fromMinorUnits(
          's' in minor ? parse(minor.s) : BigInt(minor.b),
          base,
          exponent
        )
      ),
      expected(result),
    ]);
  });

  it('assertWithinLimits at the limits', () => {
    expectVectors(vectors.assertWithinLimits, ([x, y, result]) => [
      outcome(() => D.assertWithinLimits(D.multiply(parse(x), parse(y)))),
      expected(result),
    ]);
  });
});

describe('decimal.ts matches the recorded vectors at its limits', () => {
  it('builds raw decimals exactly', () => {
    expectVectors(vectors.rawBuild, (a) => [
      outcome(() => fromRaw(a)),
      expected(a),
    ]);
  });

  it.each([
    ['rawAdd', D.add],
    ['rawSubtract', D.subtract],
    ['rawMultiply', D.multiply],
  ] as const)('%s across large scale gaps', (name, op) => {
    expectVectors(vectors[name], ([a, b, result]) => [
      outcome(() => op(fromRaw(a), fromRaw(b))),
      expected(result),
    ]);
  });

  it('divide at precision 1–1000 in every mode', () => {
    expectVectors(vectors.rawDivide, ([a, b, precision, results]) =>
      inEveryMode(results, (m) =>
        D.divide(fromRaw(a), fromRaw(b), {
          divisionPrecision: precision,
          roundingMode: m,
        })
      )
    );
  });

  it('roundToScale, compare, isInteger and toBigInt', () => {
    expectVectors(
      vectors.rawRound,
      ([a, b, scale, results, order, integer, truncated]) => {
        const [actual, want] = inEveryMode(results, (m) =>
          D.roundToScale(fromRaw(a), scale, m)
        );
        return [
          [
            actual,
            D.compare(fromRaw(a), fromRaw(b)),
            D.isInteger(fromRaw(a)),
            D.toBigInt(fromRaw(a)),
          ],
          [want, order, integer, BigInt(unpack(truncated))],
        ];
      }
    );
  });

  it('minor units for bases up to 1000 and exponents up to 18', () => {
    expectVectors(
      vectors.rawMinorUnits,
      ([a, base, exponent, results, exact, fromMinor]) => {
        const [actual, want] = inEveryMode(results, (m) =>
          D.toMinorUnits(fromRaw(a), base, exponent, m)
        );
        return [
          [
            actual,
            D.minorUnitsIfExact(fromRaw(a), base, exponent),
            outcome(() => D.fromMinorUnits(fromRaw(a), base, exponent)),
          ],
          [
            want,
            exact === null ? undefined : BigInt(unpack(exact)),
            expected(fromMinor),
          ],
        ];
      }
    );
  });

  it('assertWithinLimits on both sides of the limits', () => {
    expectVectors(vectors.rawAssertWithinLimits, ([a, result]) => [
      outcome(() => D.assertWithinLimits(fromRaw(a))),
      expected(result),
    ]);
  });
});
