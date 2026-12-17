// Differential test: src/decimal.ts against a reference implementation on
// bigdecimal.js. Every operation must give the same coefficient and scale (not
// just the same value), so guards and printed forms can't drift either.
//
// `npm run test:oracle` runs the same properties with many more cases.
/// <reference types="vite/client" />
import {
  Big,
  type BigDecimal,
  MathContext,
  RoundingMode as BigRoundingMode,
} from 'bigdecimal.js';
import fc from 'fast-check';
import * as D from '../src/decimal';
import { InvalidAmountError, ResultTooLargeError } from '../src/errors';

const deep = import.meta.env.MODE === 'oracle';
fc.configureGlobal({ numRuns: deep ? 1_000_000 : 2_000 });
const timeout = deep ? 0 : 10_000;

const MODES: readonly D.RoundingMode[] = [
  'up',
  'down',
  'ceiling',
  'floor',
  'halfUp',
  'halfDown',
  'halfEven',
];
const BIG_MODES: Record<D.RoundingMode, BigRoundingMode> = {
  up: BigRoundingMode.UP,
  down: BigRoundingMode.DOWN,
  ceiling: BigRoundingMode.CEILING,
  floor: BigRoundingMode.FLOOR,
  halfUp: BigRoundingMode.HALF_UP,
  halfDown: BigRoundingMode.HALF_DOWN,
  halfEven: BigRoundingMode.HALF_EVEN,
};

/** src/decimal.ts reimplemented on bigdecimal.js. */
const oracle = {
  parse(input: unknown): BigDecimal {
    const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d{1,9})?$/;
    let value: BigDecimal;
    if (typeof input === 'bigint') {
      value = Big(input);
    } else if (typeof input === 'number') {
      if (!Number.isFinite(input)) throw new InvalidAmountError(input);
      value = oracle.big(String(input), input);
    } else if (typeof input === 'string') {
      if (input.length > D.MAX_INPUT_LENGTH || !DECIMAL.test(input)) {
        throw new InvalidAmountError(input);
      }
      value = oracle.big(input, input);
    } else {
      throw new InvalidAmountError(input);
    }
    if (
      Math.abs(value.scale()) > D.MAX_SCALE ||
      value.precision() > D.MAX_DIGITS
    ) {
      throw new InvalidAmountError(input, 'is too large or too precise');
    }
    return value;
  },
  big(value: string, input: unknown): BigDecimal {
    try {
      return Big(value);
    } catch {
      throw new InvalidAmountError(input);
    }
  },
  guardResult(value: BigDecimal): BigDecimal {
    if (
      Math.abs(value.scale()) > 2 * D.MAX_SCALE ||
      value.precision() > 2 * D.MAX_DIGITS
    ) {
      throw new ResultTooLargeError();
    }
    return value;
  },
  cmp(a: BigDecimal, b: BigDecimal): number {
    const order = Math.sign(a.compareTo(b));
    return order === 0 ? 0 : order;
  },
  isInteger(a: BigDecimal): boolean {
    return a.stripTrailingZeros().scale() <= 0;
  },
  toMinorUnits(
    a: BigDecimal,
    base: number,
    exponent: number,
    mode: D.RoundingMode
  ): BigDecimal {
    return a.multiply(Big(base).pow(exponent)).setScale(0, BIG_MODES[mode]);
  },
  exactMinorUnits(
    a: BigDecimal,
    base: number,
    exponent: number
  ): bigint | undefined {
    const minor = a.multiply(Big(base).pow(exponent));
    return oracle.isInteger(minor)
      ? minor.setScale(0, BigRoundingMode.DOWN).toBigInt()
      : undefined;
  },
  fromMinorUnits(
    minor: BigDecimal,
    base: number,
    exponent: number
  ): BigDecimal {
    return base === 10
      ? minor.movePointLeft(exponent)
      : minor.divide(Big(base).pow(exponent));
  },
  toCanonical(value: BigDecimal, minScale: number): string {
    const stripped = value.signum() === 0 ? Big(0) : value.stripTrailingZeros();
    return stripped
      .setScale(Math.max(stripped.scale(), minScale))
      .toPlainString();
  },
};

/** Coefficient and scale, the full identity of a decimal. */
function bigParts(value: BigDecimal) {
  return { coefficient: value.unscaledValue(), scale: value.scale() };
}

/** What a call returned, viewed through `show`, or which error it threw. */
function outcome<T>(run: () => T, show: (value: T) => unknown): unknown {
  try {
    return { value: show(run()) };
  } catch (error) {
    return {
      error: (error as Error).constructor.name,
      message: (error as Error).message,
    };
  }
}

/** Both sides must give the same coefficient and scale, or throw the same error. */
function sameDecimal(actual: () => D.Decimal, expected: () => BigDecimal) {
  expect(outcome(actual, D.decimalParts)).toEqual(outcome(expected, bigParts));
}

// ── inputs

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const digits = (maxLength: number) =>
  fc.string({ unit: fc.constantFrom(...DIGITS), maxLength });

/** Well-formed decimal strings: signs, leading/trailing zeros, '.5', '5.', exponents. */
const decimalString = fc
  .tuple(
    fc.constantFrom('', '', '-', '+'),
    fc.oneof(digits(8), digits(40)),
    fc.option(fc.oneof(digits(6), digits(30)), { nil: undefined }),
    fc.option(
      fc.tuple(
        fc.constantFrom('e', 'E'),
        fc.constantFrom('', '+', '-'),
        fc.integer({ min: 0, max: 40 })
      ),
      { nil: undefined }
    )
  )
  .map(([sign, int, frac, exp]) => {
    const whole = int === '' && (frac ?? '') === '' ? '0' : int;
    const fraction = frac === undefined ? '' : `.${frac}`;
    const exponent = exp === undefined ? '' : `${exp[0]}${exp[1]}${exp[2]}`;
    return `${sign}${whole}${fraction}${exponent}`;
  });

/** Strings near the parse limits: 990–1010 digits or scale/exponent near ±1000. */
const edgeString = fc.oneof(
  fc
    .tuple(fc.integer({ min: 990, max: 1010 }), fc.integer({ min: 0, max: 5 }))
    .map(([n, z]) => '0'.repeat(z) + '9'.repeat(n)),
  fc
    .tuple(fc.integer({ min: 990, max: 1010 }), fc.constantFrom('', '-'))
    .map(([s, sign]) => `1e${sign}${s}`),
  fc.integer({ min: 990, max: 1010 }).map((s) => `0.${'0'.repeat(s - 1)}1`),
  fc.integer({ min: 0, max: 999_999_999 }).map((e) => `1e-${e}`)
);

/** Anything, including malformed strings and non-strings. */
const anyInput = fc.oneof(
  decimalString,
  edgeString,
  fc.string({
    unit: fc.constantFrom(
      ...DIGITS,
      ...['+', '-', '.', 'e', 'E', ' ', 'x', '_', ',']
    ),
    maxLength: 12,
  }),
  fc.string(),
  fc.double(),
  fc.integer(),
  fc.bigInt(),
  fc.constantFrom(null, undefined, {}, [], true, -0)
);

const pair = fc.tuple(decimalString, decimalString);
/** Divisors that make exact halves and carries (…5, 99…9) common. */
const divisor = fc.oneof(
  decimalString,
  fc.constantFrom(
    ...['1', '-1', '10', '2', '-2', '4', '8', '16', '0.5', '0.25', '-0.2'],
    ...['3', '7', '-9', '11', '0.3', '1.1', '999', '0.001', '1e5']
  )
);
const divisionPair = fc.tuple(decimalString, divisor);
/** Mostly below the operands' digit counts, so results round. */
const precision = fc.oneof(
  fc.integer({ min: 1, max: 6 }),
  fc.integer({ min: 1, max: 40 })
);
const mode = fc.constantFrom(...MODES);
const scale = fc.integer({ min: -5, max: 12 });
const base = fc.constantFrom(10, 5, 2, 4, 20);
const exponent = fc.integer({ min: 0, max: 6 });

// ── properties

describe('decimal.ts matches bigdecimal.js', { timeout }, () => {
  it('parse', () => {
    fc.assert(
      fc.property(anyInput, (input) => {
        sameDecimal(
          () => D.parseDecimal(input),
          () => oracle.parse(input)
        );
      })
    );
  });

  it('canonical form', () => {
    fc.assert(
      fc.property(decimalString, fc.integer({ min: 0, max: 6 }), (s, min) => {
        expect(D.toCanonical(D.parseDecimal(s), min)).toBe(
          oracle.toCanonical(oracle.parse(s), min)
        );
      })
    );
  });

  it.each([
    ['add', D.add, (a: BigDecimal, b: BigDecimal) => a.add(b)],
    ['sub', D.sub, (a: BigDecimal, b: BigDecimal) => a.subtract(b)],
    ['mul', D.mul, (a: BigDecimal, b: BigDecimal) => a.multiply(b)],
  ] as const)('%s', (_name, native, big) => {
    fc.assert(
      fc.property(pair, ([x, y]) => {
        sameDecimal(
          () => native(D.parseDecimal(x), D.parseDecimal(y)),
          () => big(oracle.parse(x), oracle.parse(y))
        );
      })
    );
  });

  it('negate and abs', () => {
    fc.assert(
      fc.property(decimalString, (x) => {
        sameDecimal(
          () => D.negate(D.parseDecimal(x)),
          () => oracle.parse(x).negate()
        );
        sameDecimal(
          () => D.abs(D.parseDecimal(x)),
          () => oracle.parse(x).abs()
        );
      })
    );
  });

  it('cmp, sign and isZero', () => {
    fc.assert(
      fc.property(pair, ([x, y]) => {
        const [a, b] = [D.parseDecimal(x), D.parseDecimal(y)];
        const [ba, bb] = [oracle.parse(x), oracle.parse(y)];
        expect(D.cmp(a, b)).toBe(oracle.cmp(ba, bb));
        expect(D.sign(a)).toBe(Math.sign(ba.signum()));
        expect(D.isZero(a)).toBe(ba.signum() === 0);
      })
    );
  });

  it('isInteger and toBigInt', () => {
    fc.assert(
      fc.property(decimalString, (x) => {
        const [a, ba] = [D.parseDecimal(x), oracle.parse(x)];
        expect(D.isInteger(a)).toBe(oracle.isInteger(ba));
        expect(D.toBigInt(a)).toBe(ba.toBigInt());
      })
    );
  });

  it('roundToScale in every mode', () => {
    fc.assert(
      fc.property(decimalString, scale, mode, (x, s, m) => {
        sameDecimal(
          () => D.roundToScale(D.parseDecimal(x), s, m),
          () => oracle.parse(x).setScale(s, BIG_MODES[m])
        );
      })
    );
  });

  it('div at precision 1–40 in every mode', () => {
    fc.assert(
      fc.property(divisionPair, precision, mode, ([x, y], p, m) => {
        fc.pre(oracle.parse(y).signum() !== 0);
        sameDecimal(
          () =>
            D.div(D.parseDecimal(x), D.parseDecimal(y), {
              precision: p,
              roundingMode: m,
            }),
          () =>
            oracle
              .parse(x)
              .divideWithMathContext(
                oracle.parse(y),
                new MathContext(p, BIG_MODES[m])
              )
        );
      })
    );
  });

  it.each([100, 999, 1000])('div at precision %d', (p) => {
    const cases = [
      ['1', '3'],
      ['-2', '3'],
      ['1', '-7'],
      ['10', '9999'],
      ['1e-1000', '3'],
      ['9'.repeat(1000), '7'],
      ['5', '1e-1000'],
      ['1', '1024'],
    ];
    const both = cases.flatMap(([x, y]) =>
      MODES.map((m) => [
        outcome(
          () =>
            D.div(D.parseDecimal(x), D.parseDecimal(y), {
              precision: p,
              roundingMode: m,
            }),
          D.decimalParts
        ),
        outcome(
          () =>
            oracle
              .parse(x)
              .divideWithMathContext(
                oracle.parse(y),
                new MathContext(p, BIG_MODES[m])
              ),
          bigParts
        ),
      ])
    );
    expect(both.map(([native]) => native)).toEqual(both.map(([, big]) => big));
  });

  it('divToScale in every mode', () => {
    fc.assert(
      fc.property(divisionPair, scale, mode, ([x, y], s, m) => {
        fc.pre(oracle.parse(y).signum() !== 0);
        sameDecimal(
          () => D.divToScale(D.parseDecimal(x), D.parseDecimal(y), s, m),
          () => oracle.parse(x).divide(oracle.parse(y), s, BIG_MODES[m])
        );
      })
    );
  });

  it('toMinorUnits and exactMinorUnits', () => {
    fc.assert(
      fc.property(decimalString, base, exponent, mode, (x, b, e, m) => {
        sameDecimal(
          () => D.toMinorUnits(D.parseDecimal(x), b, e, m),
          () => oracle.toMinorUnits(oracle.parse(x), b, e, m)
        );
        expect(D.exactMinorUnits(D.parseDecimal(x), b, e)).toBe(
          oracle.exactMinorUnits(oracle.parse(x), b, e)
        );
      })
    );
  });

  it('fromMinorUnits from bigints and decimals', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.bigInt(), decimalString),
        base,
        exponent,
        (minor, b, e) => {
          sameDecimal(
            () =>
              D.fromMinorUnits(
                typeof minor === 'bigint' ? minor : D.parseDecimal(minor),
                b,
                e
              ),
            () => oracle.fromMinorUnits(oracle.parse(minor), b, e)
          );
        }
      )
    );
  });

  it('guardResult at the limits', () => {
    const big = fc.oneof(edgeString, decimalString).filter((s) => {
      try {
        oracle.parse(s);
        return true;
      } catch {
        return false;
      }
    });
    fc.assert(
      fc.property(big, big, (x, y) => {
        sameDecimal(
          () => D.guardResult(D.mul(D.parseDecimal(x), D.parseDecimal(y))),
          () => oracle.guardResult(oracle.parse(x).multiply(oracle.parse(y)))
        );
      })
    );
  });
});

// ── at the limits
//
// Raw decimals beyond what parsing accepts, as intermediate and guarded
// results can be: coefficients up to 2000 digits (with 99…9, 5·10^n and
// -10^n+5 for carries and exact halves) and scales from -2000 to 2000. These
// are slow, so the default suite runs few cases; `npm run test:oracle` runs
// many more.

const limitRuns = (fast: number) => ({ numRuns: deep ? 40_000 : fast });
const limitTimeout = deep ? 0 : 20_000;

const bigCoefficient = fc.oneof(
  fc.bigInt({ min: -(10n ** 2000n) + 1n, max: 10n ** 2000n - 1n }),
  fc.bigInt({ min: -(10n ** 40n), max: 10n ** 40n }),
  fc.integer({ min: 1, max: 2000 }).map((n) => 10n ** BigInt(n) - 1n),
  fc.integer({ min: 1, max: 2000 }).map((n) => 5n * 10n ** BigInt(n)),
  fc.integer({ min: 1, max: 2000 }).map((n) => -(10n ** BigInt(n)) + 5n)
);
const bigScale = fc.oneof(
  fc.integer({ min: -2000, max: 2000 }),
  fc.integer({ min: -5, max: 5 })
);
type Raw = [coefficient: bigint, scale: number];
const raw: fc.Arbitrary<Raw> = fc.tuple(bigCoefficient, bigScale);
const limitPrecision = fc.oneof(
  fc.integer({ min: 1, max: 1000 }),
  fc.integer({ min: 1, max: 5 })
);
/** Bases whose minor units are finite decimals, up to 1000. */
const limitBase = fc.constantFrom(
  ...[2, 4, 5, 8, 10, 16, 20, 25, 40, 50, 64, 125, 128, 200, 250, 256],
  ...[400, 500, 512, 625, 640, 800, 1000]
);
const limitExponent = fc.integer({ min: 0, max: 18 });

/** Builds coefficient·10^-scale through the public API, past the parse limits. */
function fromRaw([coefficient, scale]: Raw): D.Decimal {
  if (scale >= 0) return D.fromMinorUnits(coefficient, 10, scale);
  const shift = (n: number) => D.parseDecimal(`1e${n}`);
  return D.mul(
    D.mul(D.fromBigInt(coefficient), shift(Math.ceil(-scale / 2))),
    shift(Math.floor(-scale / 2))
  );
}
const bigOf = ([coefficient, scale]: Raw) => Big(coefficient, scale);

describe(
  'decimal.ts matches bigdecimal.js at its limits',
  {
    timeout: limitTimeout,
  },
  () => {
    it('builds raw decimals exactly', () => {
      fc.assert(
        fc.property(raw, (a) => {
          sameDecimal(
            () => fromRaw(a),
            () => bigOf(a)
          );
        }),
        limitRuns(2000)
      );
    });

    it.each([
      ['add', D.add, (a: BigDecimal, b: BigDecimal) => a.add(b)],
      ['sub', D.sub, (a: BigDecimal, b: BigDecimal) => a.subtract(b)],
      ['mul', D.mul, (a: BigDecimal, b: BigDecimal) => a.multiply(b)],
    ] as const)('%s across large scale gaps', (_name, native, big) => {
      fc.assert(
        fc.property(raw, raw, (a, b) => {
          sameDecimal(
            () => native(fromRaw(a), fromRaw(b)),
            () => big(bigOf(a), bigOf(b))
          );
        }),
        limitRuns(1000)
      );
    });

    it('div at precision 1–1000 in every mode', () => {
      fc.assert(
        fc.property(raw, raw, limitPrecision, mode, (a, b, p, m) => {
          fc.pre(b[0] !== 0n);
          sameDecimal(
            () =>
              D.div(fromRaw(a), fromRaw(b), { precision: p, roundingMode: m }),
            () =>
              bigOf(a).divideWithMathContext(
                bigOf(b),
                new MathContext(p, BIG_MODES[m])
              )
          );
        }),
        limitRuns(500)
      );
    });

    it('divToScale in every mode', () => {
      fc.assert(
        fc.property(raw, raw, bigScale, mode, (a, b, s, m) => {
          fc.pre(b[0] !== 0n);
          sameDecimal(
            () => D.divToScale(fromRaw(a), fromRaw(b), s, m),
            () => bigOf(a).divide(bigOf(b), s, BIG_MODES[m])
          );
        }),
        limitRuns(500)
      );
    });

    it('roundToScale, cmp, isInteger and toBigInt', () => {
      fc.assert(
        fc.property(raw, raw, bigScale, mode, (a, b, s, m) => {
          sameDecimal(
            () => D.roundToScale(fromRaw(a), s, m),
            () => bigOf(a).setScale(s, BIG_MODES[m])
          );
          expect(D.cmp(fromRaw(a), fromRaw(b))).toBe(
            oracle.cmp(bigOf(a), bigOf(b))
          );
          expect(D.isInteger(fromRaw(a))).toBe(oracle.isInteger(bigOf(a)));
          expect(D.toBigInt(fromRaw(a))).toBe(bigOf(a).toBigInt());
        }),
        limitRuns(1000)
      );
    });

    it('minor units for bases up to 1000 and exponents up to 18', () => {
      fc.assert(
        fc.property(raw, limitBase, limitExponent, mode, (a, b, e, m) => {
          sameDecimal(
            () => D.toMinorUnits(fromRaw(a), b, e, m),
            () => oracle.toMinorUnits(bigOf(a), b, e, m)
          );
          expect(D.exactMinorUnits(fromRaw(a), b, e)).toBe(
            oracle.exactMinorUnits(bigOf(a), b, e)
          );
          sameDecimal(
            () => D.fromMinorUnits(fromRaw(a), b, e),
            () => oracle.fromMinorUnits(bigOf(a), b, e)
          );
        }),
        limitRuns(1000)
      );
    });
  }
);
