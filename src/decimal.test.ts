import { Big } from 'bigdecimal.js';
import {
  cmp,
  fromMinorUnits,
  isDecimalFriendlyBase,
  parseDecimal,
  toBigRoundingMode,
  toCanonical,
} from './decimal';
import {
  InvalidAmountError,
  InvalidRoundingModeError,
  MoneyError,
} from './errors';

describe('cmp', () => {
  it.each([
    ['-1', '-1.00', 0],
    ['-1.50', '-1.5', 0],
    ['1.0', '1', 0],
    ['-2', '-1', -1],
    ['-1', '-2', 1],
  ] as const)('cmp(%s, %s) is exactly %s', (a, b, expected) => {
    // bigdecimal.js compareTo gives -0 for equal negatives of different scale
    expect(Object.is(cmp(Big(a), Big(b)), expected)).toBe(true);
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
    [10n ** 30n, '1' + '0'.repeat(30)],
  ])('valid %s', (input, expected) => {
    it(`parses to ${expected}`, () => {
      expect(parseDecimal(input).toPlainString()).toBe(expected);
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
    expect(fromMinorUnits(Big(1234567), 10, 2).toPlainString()).toBe(
      '12345.67'
    );
  });

  it('stays exact for 40-digit values', () => {
    const minor = '1234567890123456789012345678901234567890';
    expect(fromMinorUnits(Big(minor), 10, 2).toPlainString()).toBe(
      '12345678901234567890123456789012345678.90'
    );
  });

  it('converts non-base-10', () => {
    expect(fromMinorUnits(Big(3), 5, 1).toPlainString()).toBe('0.6');
  });
});

describe('isDecimalFriendlyBase', () => {
  it.each([2, 5, 10, 20, 100])('%d is friendly', (base) => {
    expect(isDecimalFriendlyBase(base)).toBe(true);
  });

  it.each([3, 6, 12])('%d is not friendly', (base) => {
    expect(isDecimalFriendlyBase(base)).toBe(false);
  });
});

describe('toCanonical', () => {
  it.each([
    ['10', 2, '10.00'],
    ['1e3', 2, '1000.00'],
    ['-0.00', 2, '0.00'],
    ['29.999', 2, '29.999'],
    ['1.5e-7', 2, '0.00000015'],
    ['1000', 0, '1000'],
  ])('%s with scale %d -> %s', (input, minScale, expected) => {
    expect(toCanonical(Big(input), minScale)).toBe(expected);
  });
});

describe('toBigRoundingMode', () => {
  it('rejects unknown modes', () => {
    expect(() => toBigRoundingMode('nope' as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => toBigRoundingMode('nope' as never)).toThrow(MoneyError);
  });

  it('rejects prototype keys', () => {
    expect(() => toBigRoundingMode('toString' as never)).toThrow(
      InvalidRoundingModeError
    );
  });

  it('describes non-string modes by type without calling user code', () => {
    const mode = () => 0;
    const toString = vi.fn(() => 'halfUp');
    mode.toString = toString;

    expect(() => toBigRoundingMode(mode as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => toBigRoundingMode(mode as never)).toThrow(
      'Unknown rounding mode function'
    );
    expect(toString).not.toHaveBeenCalled();
  });

  it('escapes string modes', () => {
    expect(() => toBigRoundingMode('\u001b[2J\u202e' as never)).toThrow(
      InvalidRoundingModeError
    );
    expect(() => toBigRoundingMode('\u001b[2J\u202e' as never)).toThrow(
      'Unknown rounding mode "\\u001b[2J\\u202e"'
    );
  });
});
