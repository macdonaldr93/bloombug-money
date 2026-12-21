import fc from 'fast-check';
import { runs } from '../test/helpers';
import {
  alignedCoefficients,
  assertRoundingMode,
  compare,
  type Decimal,
  decimalParts,
  divide,
  minorUnitsIfExact,
  fromMinorUnits,
  assertWithinLimits,
  multiply,
  negate,
  normaliseTo,
  parseDecimal,
  type RoundingMode,
  roundToScale,
  sign,
  subtract,
  toBigInt,
  toDecimalString,
  toMinorUnits,
  toPlainString,
} from './decimal';
import {
  InvalidAmountError,
  InvalidRoundingModeError,
  MoneyError,
  ResultTooLargeError,
} from './errors';

function d(input: string): Decimal {
  return parseDecimal(input);
}

describe('alignedCoefficients', () => {
  it('brings every coefficient to the largest scale', () => {
    expect(
      alignedCoefficients([d('1.5'), d('2'), d('0.25'), d('3e2')])
    ).toEqual([150n, 200n, 25n, 30000n]);
  });

  it('keeps zero and a single value as they are', () => {
    expect(alignedCoefficients([d('0'), d('1.10')])).toEqual([0n, 110n]);
    expect(alignedCoefficients([d('-7.5')])).toEqual([-75n]);
  });
});

describe('compare', () => {
  it.each([
    ['-1', '-1.00', 0],
    ['-1.50', '-1.5', 0],
    ['1.0', '1', 0],
    ['-2', '-1', -1],
    ['-1', '-2', 1],
    ['0', '-0.00', 0],
    ['1e3', '1000.0', 0],
    ['-1e3', '-999.99', -1],
    ['0.001', '-1e5', 1],
  ] as const)('compare(%s, %s) is exactly %s', (a, b, expected) => {
    // Never -0, even for equal negatives of different scale.
    expect(Object.is(compare(d(a), d(b)), expected)).toBe(true);
  });
});

describe('parseDecimal', () => {
  describe.each<[unknown, string]>([
    ['19.99', '19.99'],
    ['-5', '-5'],
    ['.5', '0.5'],
    ['5.', '5'],
    ['1e3', '1000'],
    ['1.5E-7', '0.00000015'],
    [19.99, '19.99'],
    [0.1 + 0.2, '0.30000000000000004'],
    [10n ** 30n, `1${'0'.repeat(30)}`],
  ])('valid %s', (input, expected) => {
    it(`parses to ${expected}`, () => {
      expect(toPlainString(parseDecimal(input))).toBe(expected);
    });
  });

  describe.each<[string, unknown]>([
    ['1,000.00', '1,000.00'],
    ['leading space', ' 1'],
    ['trailing space', '1 '],
    ['$1', '$1'],
    ['empty string', ''],
    ['abc', 'abc'],
    ['1.2.3', '1.2.3'],
    ['0x10', '0x10'],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['null', null],
    ['undefined', undefined],
    ['{}', {}],
    ['1101 digits', '1'.repeat(1101)],
    // One significant digit, so only the length limit rejects it.
    ['1101 characters', `${'0'.repeat(1100)}1`],
  ])('invalid %s', (_label, input) => {
    it('throws InvalidAmountError', () => {
      expect(() => parseDecimal(input)).toThrow(InvalidAmountError);
    });
  });

  // Without the exponent guard this expands a billion digits. The timeout is
  // generous so a loaded machine can't fail it; a regression still blows it.
  it('rejects huge exponents quickly', { timeout: 5000 }, () => {
    expect(() => parseDecimal('1e999999999')).toThrow(InvalidAmountError);
    expect(() => parseDecimal('1e-1001')).toThrow(InvalidAmountError);
  });

  it.each(['1e2147483649', '1e-2147483648', '0e999999999999'])(
    'normalises exponent overflow for %s',
    (input) => {
      expect(() => parseDecimal(input)).toThrow(InvalidAmountError);
    }
  );
});

describe('fromMinorUnits', () => {
  it('converts base 10', () => {
    expect(toPlainString(fromMinorUnits(1234567n, 10, 2))).toBe('12345.67');
  });

  it('stays exact for 40-digit values', () => {
    const minor = '1234567890123456789012345678901234567890';
    expect(toPlainString(fromMinorUnits(BigInt(minor), 10, 2))).toBe(
      '12345678901234567890123456789012345678.90'
    );
  });

  it('converts non-base-10', () => {
    expect(toPlainString(fromMinorUnits(3n, 5, 1))).toBe('0.6');
  });
});

describe('toDecimalString', () => {
  it.each([
    ['10', 2, '10.00'],
    ['1e3', 2, '1000.00'],
    ['-0.00', 2, '0.00'],
    ['29.999', 2, '29.999'],
    ['1.5e-7', 2, '0.00000015'],
    ['1000', 0, '1000'],
  ])('%s with scale %d -> %s', (input, minScale, expected) => {
    expect(toDecimalString(d(input), minScale)).toBe(expected);
  });
});

describe('normaliseTo', () => {
  it.each([
    ['10', 2, '10.00'],
    ['1e3', 2, '1000.00'],
    ['1.5', 2, '1.50'],
    ['15.000', 2, '15.00'],
    ['29.9990', 2, '29.999'],
    ['29.999', 2, '29.999'],
    ['0.000', 2, '0.00'],
    ['-12.3400', 2, '-12.34'],
    ['100', 0, '100'],
    ['1.10', 0, '1.1'],
  ])('%s at %d places is %s', (input, places, expected) => {
    expect(toPlainString(normaliseTo(d(input), places))).toBe(expected);
  });

  it('gives equal values the same coefficient and scale', () => {
    const values = ['1.5', '1.50', '1.500', '15e-1'].map((input) =>
      decimalParts(normaliseTo(d(input), 2))
    );
    for (const value of values) expect(value).toEqual(values[0]);
  });

  it('returns a value already in that form', () => {
    const value = d('19.99');
    expect(normaliseTo(value, 2)).toBe(value);
  });
});

describe('assertRoundingMode', () => {
  it('rejects unknown modes', () => {
    expect(() => assertRoundingMode('nope' as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => assertRoundingMode('nope' as never)).toThrow(MoneyError);
  });

  it('rejects prototype keys', () => {
    expect(() => assertRoundingMode('toString' as never)).toThrow(
      InvalidRoundingModeError
    );
  });

  it('describes non-string modes by type without calling user code', () => {
    function mode() {
      return 0;
    }
    const toString = vi.fn(() => 'halfExpand');
    mode.toString = toString;

    expect(() => assertRoundingMode(mode as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => assertRoundingMode(mode as never)).toThrow(
      'Unknown rounding mode function'
    );
    expect(toString).not.toHaveBeenCalled();
  });

  it('escapes string modes', () => {
    expect(() => assertRoundingMode('\u001b[2J\u202e' as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => assertRoundingMode('\u001b[2J\u202e' as never)).toThrow(
      'Unknown rounding mode "\\u001b[2J\\u202e"'
    );
  });
});

describe('parseDecimal edge cases', () => {
  it.each([
    ['+1', 1n, 0],
    ['-.5', -5n, 1],
    ['5.', 5n, 0],
    ['.5', 5n, 1],
    ['00012.3400', 123400n, 4],
    ['1e3', 1n, -3],
    ['1E+3', 1n, -3],
    ['1.50e-3', 150n, 5],
    ['-0', 0n, 0],
    ['-0.00', 0n, 2],
    ['0e-1000', 0n, 1000],
  ] as const)(
    '%s is coefficient %s at scale %d',
    (input, coefficient, scale) => {
      expect(decimalParts(d(input))).toEqual({ coefficient, scale });
    }
  );

  it.each([
    ['1000 digits', '9'.repeat(1000)],
    ['scale 1000', `0.${'0'.repeat(999)}1`],
    ['scale -1000', '1e1000'],
    [
      'leading zeros past the digit limit',
      `${'0'.repeat(100)}${'9'.repeat(1000)}`,
    ],
  ])('accepts %s', (_label, input) => {
    expect(() => d(input)).not.toThrow();
  });

  it.each([
    ['1001 digits', '9'.repeat(1001)],
    ['scale 1001', `0.${'0'.repeat(1000)}1`],
    ['scale -1001', '1e1001'],
    ['1100 digits', '1'.repeat(1100)],
  ])('rejects %s as too large or too precise', (_label, input) => {
    expect(() => d(input)).toThrow('is too large or too precise');
  });

  it.each([
    '.',
    '-',
    '+',
    'e5',
    '.e5',
    '1e',
    '1e+',
    '--1',
    '1e1.5',
    '1e1234567890',
  ])('rejects %j', (input) => {
    expect(() => d(input)).toThrow(InvalidAmountError);
  });

  it.each([
    ['999999999999999', 999999999999999n, 0],
    ['-9999999999999999', -9999999999999999n, 0],
    ['+.999999999999999', 999999999999999n, 15],
    ['0.000000000000001', 1n, 15],
    ['-12345678901234.5678', -123456789012345678n, 4],
    ['-0.', 0n, 0],
    ['+0', 0n, 0],
  ] as const)(
    '%s is coefficient %s at scale %d around the 15-digit boundary',
    (input, coefficient, scale) => {
      expect(decimalParts(d(input))).toEqual({ coefficient, scale });
    }
  );

  it.each(['-.', '+.', '1..', '..1', '+-1', '-+1', '1-', '1.2.', '1_0', '١'])(
    'rejects short input %j',
    (input) => {
      expect(() => d(input)).toThrow(InvalidAmountError);
    }
  );

  it('reads every plain decimal as its digits over 10^(fraction length)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('', '-', '+'),
        fc.stringMatching(/^\d{0,12}$/),
        fc.option(fc.stringMatching(/^\d{0,12}$/)),
        (signText, integer, fraction) => {
          const text = `${signText}${integer}${fraction === null ? '' : `.${fraction}`}`;
          const digits = integer + (fraction ?? '');
          fc.pre(digits !== ''); // no digits: rejected, tested above
          const magnitude = BigInt(digits);
          expect(decimalParts(d(text))).toEqual({
            coefficient: signText === '-' ? -magnitude : magnitude,
            scale: fraction?.length ?? 0,
          });
        }
      ),
      runs(2000)
    );
  });

  it('takes safe integers and fractions from numbers', () => {
    expect(decimalParts(parseDecimal(-0))).toEqual({
      coefficient: 0n,
      scale: 0,
    });
    expect(decimalParts(parseDecimal(Number.MAX_SAFE_INTEGER))).toEqual({
      coefficient: 9007199254740991n,
      scale: 0,
    });
    expect(toPlainString(parseDecimal(0.1))).toBe('0.1');
    expect(toPlainString(parseDecimal(1e-7))).toBe('0.0000001');
    expect(toPlainString(parseDecimal(5e-324))).toBe(`0.${'0'.repeat(323)}5`);
  });

  it.each([2 ** 53, -(2 ** 53), 2 ** 60, 1e21, Number.MAX_VALUE])(
    'rejects the unsafe integer number %s',
    (input) => {
      expect(() => parseDecimal(input)).toThrow(InvalidAmountError);
      expect(() => parseDecimal(input)).toThrow(
        'is not a safe integer; pass amounts this large as a string or bigint'
      );
    }
  );
});

describe('roundToScale', () => {
  // Java's RoundingMode table plus halfCeil and halfFloor, with the ±5.5, ±2.5
  // and ±1.6 ties and near-ties.
  const table: [string, Record<RoundingMode, string>][] = [
    [
      '5.5',
      {
        expand: '6',
        trunc: '5',
        ceil: '6',
        floor: '5',
        halfExpand: '6',
        halfTrunc: '5',
        halfCeil: '6',
        halfFloor: '5',
        halfEven: '6',
      },
    ],
    [
      '2.5',
      {
        expand: '3',
        trunc: '2',
        ceil: '3',
        floor: '2',
        halfExpand: '3',
        halfTrunc: '2',
        halfCeil: '3',
        halfFloor: '2',
        halfEven: '2',
      },
    ],
    [
      '1.6',
      {
        expand: '2',
        trunc: '1',
        ceil: '2',
        floor: '1',
        halfExpand: '2',
        halfTrunc: '2',
        halfCeil: '2',
        halfFloor: '2',
        halfEven: '2',
      },
    ],
    [
      '1.1',
      {
        expand: '2',
        trunc: '1',
        ceil: '2',
        floor: '1',
        halfExpand: '1',
        halfTrunc: '1',
        halfCeil: '1',
        halfFloor: '1',
        halfEven: '1',
      },
    ],
    [
      '0.5',
      {
        expand: '1',
        trunc: '0',
        ceil: '1',
        floor: '0',
        halfExpand: '1',
        halfTrunc: '0',
        halfCeil: '1',
        halfFloor: '0',
        halfEven: '0',
      },
    ],
    [
      '-0.5',
      {
        expand: '-1',
        trunc: '0',
        ceil: '0',
        floor: '-1',
        halfExpand: '-1',
        halfTrunc: '0',
        halfCeil: '0',
        halfFloor: '-1',
        halfEven: '0',
      },
    ],
    [
      '-1.1',
      {
        expand: '-2',
        trunc: '-1',
        ceil: '-1',
        floor: '-2',
        halfExpand: '-1',
        halfTrunc: '-1',
        halfCeil: '-1',
        halfFloor: '-1',
        halfEven: '-1',
      },
    ],
    [
      '-1.6',
      {
        expand: '-2',
        trunc: '-1',
        ceil: '-1',
        floor: '-2',
        halfExpand: '-2',
        halfTrunc: '-2',
        halfCeil: '-2',
        halfFloor: '-2',
        halfEven: '-2',
      },
    ],
    [
      '-2.5',
      {
        expand: '-3',
        trunc: '-2',
        ceil: '-2',
        floor: '-3',
        halfExpand: '-3',
        halfTrunc: '-2',
        halfCeil: '-2',
        halfFloor: '-3',
        halfEven: '-2',
      },
    ],
    [
      '-5.5',
      {
        expand: '-6',
        trunc: '-5',
        ceil: '-5',
        floor: '-6',
        halfExpand: '-6',
        halfTrunc: '-5',
        halfCeil: '-5',
        halfFloor: '-6',
        halfEven: '-6',
      },
    ],
  ];
  describe.each(table)('%s', (input, expected) => {
    it.each(Object.entries(expected))('%s -> %s', (mode, output) => {
      expect(
        toPlainString(roundToScale(d(input), 0, mode as RoundingMode))
      ).toBe(output);
    });
  });

  it('rounds at a scale other than 0', () => {
    expect(toPlainString(roundToScale(d('-0.125'), 2, 'halfEven'))).toBe(
      '-0.12'
    );
    expect(toPlainString(roundToScale(d('0.135'), 2, 'halfEven'))).toBe('0.14');
    expect(toPlainString(roundToScale(d('1250'), -2, 'halfTrunc'))).toBe(
      '1200'
    );
  });

  it('pads to a larger scale without rounding', () => {
    expect(decimalParts(roundToScale(d('1.5'), 3, 'trunc'))).toEqual({
      coefficient: 1500n,
      scale: 3,
    });
  });

  it('rejects an unknown mode', () => {
    expect(() => roundToScale(d('1'), 0, 'nope' as never)).toThrow(
      InvalidRoundingModeError
    );
  });
});

describe('no negative zero', () => {
  it.each<[string, () => Decimal]>([
    ['-0', () => d('-0')],
    ['-0.00', () => d('-0.00')],
    ['-1 × 0', () => multiply(d('-1'), d('0'))],
    ['-(0)', () => negate(d('0'))],
    ['1.5 - 1.5', () => subtract(d('1.5'), d('1.50'))],
    ['-0.4 rounded', () => roundToScale(d('-0.4'), 0, 'halfExpand')],
    ['-0.4 ceiling', () => roundToScale(d('-0.4'), 0, 'ceil')],
    [
      '-0 / 7',
      () =>
        divide(d('-0'), d('7'), {
          divisionPrecision: 34,
          roundingMode: 'floor',
        }),
    ],
    ['-0.001 to minor', () => toMinorUnits(d('-0.001'), 10, 2, 'halfExpand')],
  ])('%s is plain zero', (_label, make) => {
    const value = make();
    expect(sign(value)).toBe(0);
    expect(toDecimalString(value, 2)).toBe('0.00');
    expect(Object.is(toBigInt(value), 0n)).toBe(true);
  });
});

describe('divide', () => {
  function quotient(
    a: string,
    b: string,
    precision = 34,
    mode: RoundingMode = 'halfExpand'
  ) {
    return toPlainString(
      divide(d(a), d(b), { divisionPrecision: precision, roundingMode: mode })
    );
  }

  it.each([
    ['1', '4', '0.25'],
    ['10', '4', '2.5'],
    ['6', '2', '3'],
    ['6.00', '2', '3.00'],
    ['6.00', '0.02', '300'],
    ['1e3', '1', '1000'],
    ['0.00', '3', '0.00'],
  ])('%s / %s terminates at the preferred scale: %s', (a, b, expected) => {
    expect(quotient(a, b)).toBe(expected);
  });

  it('keeps an exact quotient that needs more digits than the preferred scale', () => {
    expect(
      decimalParts(
        divide(d('1'), d('1024'), {
          divisionPrecision: 34,
          roundingMode: 'halfExpand',
        })
      )
    ).toEqual({
      coefficient: 9765625n,
      scale: 10,
    });
  });

  it('rounds a non-terminating quotient to exactly precision digits', () => {
    expect(quotient('1', '3')).toBe(`0.${'3'.repeat(34)}`);
    expect(quotient('2', '3', 5)).toBe('0.66667');
    expect(quotient('2', '3', 5, 'trunc')).toBe('0.66666');
    expect(quotient('-2', '3', 5, 'floor')).toBe('-0.66667');
    expect(quotient('-2', '3', 5, 'ceil')).toBe('-0.66666');
    expect(quotient('100', '3', 1)).toBe('30');
    expect(
      decimalParts(
        divide(d('100'), d('3'), {
          divisionPrecision: 1,
          roundingMode: 'halfExpand',
        })
      )
    ).toEqual({
      coefficient: 3n,
      scale: -1,
    });
  });

  it('carries 9s into a shorter result', () => {
    expect(quotient('9.95', '1', 2)).toBe('10');
    expect(quotient('-9.95', '1', 2)).toBe('-10');
    expect(quotient('99999', '1.00001', 3, 'expand')).toBe('100000');
  });

  it.each([
    'halfExpand',
    'halfTrunc',
    'halfCeil',
    'halfFloor',
    'halfEven',
  ] as const)('breaks exact ties with %s', (mode) => {
    const expected = {
      halfExpand: ['0.13', '-0.13'],
      halfTrunc: ['0.12', '-0.12'],
      halfCeil: ['0.13', '-0.12'],
      halfFloor: ['0.12', '-0.13'],
      halfEven: ['0.12', '-0.12'],
    }[mode];
    expect(quotient('0.25', '2', 2, mode)).toBe(expected[0]);
    expect(quotient('-0.25', '2', 2, mode)).toBe(expected[1]);
  });

  it.each([1, 2, 100, 999, 1000])(
    'gives %d digits at precision %d',
    (precision) => {
      const { coefficient } = decimalParts(
        divide(d('1'), d('7'), {
          divisionPrecision: precision,
          roundingMode: 'halfEven',
        })
      );
      expect(coefficient.toString()).toHaveLength(precision);
    }
  );

  it('is exact at precision 1000', () => {
    const third = toPlainString(
      divide(d('2'), d('3'), {
        divisionPrecision: 1000,
        roundingMode: 'halfExpand',
      })
    );
    expect(third).toBe(`0.${'6'.repeat(999)}7`);
  });
});

describe('minor units', () => {
  it.each([
    [10, 2, 1234n, '12.34'],
    [5, 1, 3n, '0.6'],
    [2, 3, 1n, '0.125'],
    [4, 2, 1n, '0.0625'],
    [20, 1, 1n, '0.05'],
    [5, 2, 25n, '1'],
    [4, 1, 0n, '0'],
  ])('base %d^%d: %s minor is %s', (base, exponent, minor, expected) => {
    const major = fromMinorUnits(minor, base, exponent);
    expect(toPlainString(major)).toBe(expected);
    expect(minorUnitsIfExact(major, base, exponent)).toBe(minor);
  });

  it.each<[string, number, bigint | undefined]>([
    ['12.34', 2, 1234n],
    ['-12.34', 2, -1234n],
    ['0', 2, 0n],
    ['-0.00', 2, 0n],
    ['12.3', 2, 1230n],
    ['1e3', 2, 100000n],
    ['12.3400', 2, 1234n],
    ['-12.3401', 2, undefined],
    ['0.001', 2, undefined],
    ['15e-1', 0, undefined],
    ['15e-1', 1, 15n],
    ['1e-1000', 18, undefined],
    [`1e1000`, 0, 10n ** 1000n],
  ])('base 10: %s at exponent %d is %s', (input, exponent, expected) => {
    expect(minorUnitsIfExact(d(input), 10, exponent)).toBe(expected);
  });

  it('returns undefined for fractions of a minor unit', () => {
    expect(minorUnitsIfExact(d('0.1'), 2, 3)).toBeUndefined();
    expect(minorUnitsIfExact(d('29.999'), 10, 2)).toBeUndefined();
    expect(minorUnitsIfExact(d('0.3'), 5, 1)).toBeUndefined();
  });

  it('rounds to whole minor units', () => {
    expect(toBigInt(toMinorUnits(d('0.13'), 5, 1, 'halfExpand'))).toBe(1n);
    expect(toBigInt(toMinorUnits(d('-0.03'), 20, 1, 'halfExpand'))).toBe(-1n);
    expect(toBigInt(toMinorUnits(d('-0.125'), 10, 2, 'halfEven'))).toBe(-12n);
  });

  it('never leaves a negative scale for base 10', () => {
    expect(decimalParts(fromMinorUnits(d('1e3'), 10, 2))).toEqual({
      coefficient: 10n,
      scale: 0,
    });
  });
});

describe('assertWithinLimits', () => {
  const nines = d('9'.repeat(1000));

  it('allows twice the input limits', () => {
    expect(() => assertWithinLimits(multiply(nines, nines))).not.toThrow();
    expect(() =>
      assertWithinLimits(multiply(d('1e-1000'), d('1e-1000')))
    ).not.toThrow();
  });

  it('rejects anything past them', () => {
    expect(() =>
      assertWithinLimits(multiply(multiply(nines, nines), d('10')))
    ).toThrow(ResultTooLargeError);
    expect(() =>
      assertWithinLimits(
        multiply(multiply(d('1e-1000'), d('1e-1000')), d('0.1'))
      )
    ).toThrow(ResultTooLargeError);
    expect(() =>
      assertWithinLimits(multiply(multiply(d('1e1000'), d('1e1000')), d('1e1')))
    ).toThrow(ResultTooLargeError);
  });
});
