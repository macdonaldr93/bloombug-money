import {
  CurrencyMismatchError,
  describeInput,
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
  InvalidCurrencyError,
  InvalidRoundingModeError,
  MintMismatchError,
  MissingCurrencyError,
  MoneyError,
  ResultTooLargeError,
  UnknownCurrencyError,
  UnknownRateError,
} from './errors';
import { growth } from '../test/helpers';

describe('errors', () => {
  describe.each([
    ['MoneyError', () => new MoneyError('boom')],
    ['CurrencyMismatchError', () => new CurrencyMismatchError('USD', 'CAD')],
    ['MissingCurrencyError', () => new MissingCurrencyError()],
    ['UnknownCurrencyError', () => new UnknownCurrencyError('XYZ')],
    ['UnknownRateError', () => new UnknownRateError('USD', 'CAD')],
    ['InvalidAmountError', () => new InvalidAmountError('abc')],
    ['DivisionByZeroError', () => new DivisionByZeroError()],
    ['InvalidAllocationError', () => new InvalidAllocationError('no ratios')],
    ['InvalidCurrencyError', () => new InvalidCurrencyError('USD', 'bad')],
    ['InvalidRoundingModeError', () => new InvalidRoundingModeError('nope')],
    ['ResultTooLargeError', () => new ResultTooLargeError()],
    [
      'MintMismatchError',
      () => new MintMismatchError('roundingMode', 'halfExpand', 'floor'),
    ],
  ])('%s', (name, create) => {
    it('is a MoneyError and an Error with the right name', () => {
      const error = create();

      expect(error).toBeInstanceOf(MoneyError);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe(name);
    });
  });

  it.each([
    [new CurrencyMismatchError('USD', 'CAD'), ['left', 'right', 'detail']],
    [new InvalidCurrencyError('USD', 'bad'), ['reason', 'code']],
    [
      new MintMismatchError('roundingMode', 'halfExpand', 'floor'),
      ['setting', 'left', 'right'],
    ],
    [new UnknownRateError('USD', 'CAD'), ['from', 'to']],
  ])('keeps the own keys of each error in order (%#)', (error, fields) => {
    // toEqual, logs and JSON.stringify(error) show these keys in this order.
    expect(Object.keys(error)).toStrictEqual(['name', ...fields]);
  });

  it('describes a code or mode that is not a string without quoting it', () => {
    const currency = new InvalidCurrencyError(42, 'bad');
    expect(currency.code).toBe('42');
    expect(currency.message).toBe('Invalid currency definition for 42: bad');
    const mode = new InvalidRoundingModeError(42);
    expect(mode.mode).toBe('number');
    expect(mode.message).toBe('Unknown rounding mode number');
  });

  it('formats messages', () => {
    expect(new CurrencyMismatchError('USD', 'CAD').message).toBe(
      'Cannot combine USD with CAD. Convert one of them first.'
    );
    expect(new UnknownCurrencyError('XYZ').message).toBe(
      "Currency 'XYZ' isn't registered with this Mint"
    );
    expect(new UnknownRateError('USD', 'CAD').message).toBe(
      "No conversion rate known for 'USD' -> 'CAD'"
    );
    expect(new InvalidAmountError('abc').message).toBe(
      '"abc" is not a valid decimal amount'
    );
    expect(new InvalidAmountError(undefined).message).toBe(
      'amount is required'
    );
    expect(new InvalidAmountError(null).message).toBe('amount is required');
    expect(new MissingCurrencyError().message).toBe(
      'No currency given and the Mint has no defaultCurrency'
    );
    expect(new DivisionByZeroError().message).toBe('Division by zero');
    expect(new InvalidAllocationError('no ratios').message).toBe(
      'Invalid allocation: no ratios'
    );
    expect(new MintMismatchError('divisionPrecision', 34, 5).message).toBe(
      'Cannot combine Money from Mints with different divisionPrecision (34 vs 5).'
    );
  });

  it('keeps context on the error', () => {
    const mismatch = new CurrencyMismatchError('USD', 'CAD');
    expect(mismatch.left).toBe('USD');
    expect(mismatch.right).toBe('CAD');
    expect(new UnknownCurrencyError('XYZ').code).toBe('XYZ');
  });

  describe('InvalidAmountError input description', () => {
    it('truncates long input', () => {
      expect(
        new InvalidAmountError('x'.repeat(500)).message.length
      ).toBeLessThan(120);
    });

    it('handles objects without a prototype', () => {
      expect(() => new InvalidAmountError(Object.create(null))).not.toThrow();
    });

    it('never calls toString on objects', () => {
      const hostile = {
        toString() {
          throw new Error('called');
        },
      };
      expect(() => new InvalidAmountError(hostile)).not.toThrow();
      expect(new InvalidAmountError([1]).message).toBe(
        'array is not a valid decimal amount'
      );
    });

    it('escapes control characters', () => {
      const { message } = new InvalidAmountError('a\nb\u001b[31m');
      expect(message).not.toContain('\n');
      expect(message).not.toContain('\u001b');
    });
  });

  describe('describeInput', () => {
    it('names functions and symbols without calling user code', () => {
      function fn() {
        return 0;
      }
      const toString = vi.fn(() => 'hostile');
      fn.toString = toString;

      expect(describeInput(fn)).toBe('function');
      expect(describeInput(Symbol('x'))).toBe('symbol');
      expect(toString).not.toHaveBeenCalled();
    });

    it.each([
      ['line separator', '\u2028', '\\u2028'],
      ['paragraph separator', '\u2029', '\\u2029'],
      ['right-to-left override', '\u202e', '\\u202e'],
      ['left-to-right embedding', '\u202a', '\\u202a'],
      ['first strong isolate', '\u2068', '\\u2068'],
      ['pop directional isolate', '\u2069', '\\u2069'],
    ])('escapes the %s', (_, char, escaped) => {
      const text = describeInput(`a${char}b`);
      expect(text).not.toContain(char);
      expect(text).toBe(`"a${escaped}b"`);
    });

    it('shows bigints up to 10^40 and strings up to 64 characters in full', () => {
      expect(describeInput(10n ** 40n)).toBe(`1${'0'.repeat(40)}n`);
      expect(describeInput(-(10n ** 40n) - 1n)).toBe(
        'bigint (too large to show)'
      );
      expect(describeInput('x'.repeat(62))).toBe(`"${'x'.repeat(62)}"`);
      expect(describeInput('x'.repeat(63))).toBe(`"${'x'.repeat(60)}...`);
    });

    it('caps very long strings', () => {
      expect(describeInput('x'.repeat(1_400_000)).length).toBeLessThan(70);
    });

    it('shows bigints up to 40 digits with an n suffix', () => {
      expect(describeInput(12n)).toBe('12n');
      expect(describeInput(-(10n ** 40n))).toBe(`-1${'0'.repeat(40)}n`);
      expect(describeInput(10n ** 40n + 1n)).toBe('bigint (too large to show)');
    });

    it('describes a huge bigint without stringifying it', () => {
      const huge = 7n * 10n ** 1_000_000n;
      const error = new InvalidAmountError(
        -huge,
        'is too large or too precise'
      );
      expect(describeInput(huge)).toBe('bigint (too large to show)');
      expect(error.message.length).toBeLessThan(100);
      // Printing it would take longer the more digits it has; this doesn't.
      function describeHuge(n: number) {
        const big = 7n * 10n ** BigInt(n);
        return () => describeInput(big);
      }
      expect(growth(describeHuge, 100_000)).toBeLessThan(3);
    });
  });

  describe('CurrencyMismatchError detail', () => {
    it('explains a mismatch between two definitions of one code', () => {
      const error = new CurrencyMismatchError('USD', 'USD', 'exponent 2 vs 6');
      expect(error.left).toBe('USD');
      expect(error.right).toBe('USD');
      expect(error.detail).toBe('exponent 2 vs 6');
      expect(error.message).toBe(
        'Cannot combine two definitions of USD (exponent 2 vs 6).'
      );
    });

    it.each([undefined, ''])(
      'leaves out the parentheses when detail is %j',
      (detail) => {
        expect(new CurrencyMismatchError('USD', 'USD', detail).message).toBe(
          'Cannot combine two definitions of USD.'
        );
      }
    );

    it('leaves detail out for different codes', () => {
      const error = new CurrencyMismatchError('USD', 'CAD');
      expect(error.detail).toBeUndefined();
      expect(error.message).toBe(
        'Cannot combine USD with CAD. Convert one of them first.'
      );
    });
  });

  describe('InvalidCurrencyError', () => {
    it('exposes code and reason', () => {
      const error = new InvalidCurrencyError('USD', 'exponent must be 0-18');
      expect(error.code).toBe('USD');
      expect(error.reason).toBe('exponent must be 0-18');
      expect(error.message).toBe(
        "Invalid currency definition for 'USD': exponent must be 0-18"
      );
    });

    it('describes Mint-wide problems without a currency', () => {
      const error = new InvalidCurrencyError(undefined, 'no currencies');
      expect(error.code).toBe('');
      expect(error.message).toBe('Invalid Mint config: no currencies');
    });

    it('describes unsafe codes safely and briefly', () => {
      const error = new InvalidCurrencyError('\u001b[31m'.repeat(1e5), 'bad');
      expect(error.code).not.toContain('\u001b');
      expect(error.message).not.toContain('\u001b');
      expect(error.code.length).toBeLessThanOrEqual(64);
      expect(error.message.length).toBeLessThan(120);
    });
  });

  describe('InvalidRoundingModeError', () => {
    it('keeps a plain mode as given', () => {
      const error = new InvalidRoundingModeError('nope');
      expect(error.mode).toBe('nope');
      expect(error.message).toBe('Unknown rounding mode "nope"');
    });

    it('describes anything else safely', () => {
      function fn() {
        return 0;
      }
      const toString = vi.fn(() => 'halfExpand');
      fn.toString = toString;
      expect(new InvalidRoundingModeError(fn).mode).toBe('function');
      expect(new InvalidRoundingModeError(fn).message).toBe(
        'Unknown rounding mode function'
      );
      expect(toString).not.toHaveBeenCalled();
      const long = new InvalidRoundingModeError('\u202e'.repeat(1e5));
      expect(long.mode).not.toContain('\u202e');
      expect(long.message.length).toBeLessThan(120);
    });
  });

  describe('ResultTooLargeError', () => {
    it('has a fixed message', () => {
      expect(new ResultTooLargeError().message).toBe(
        'Result is too large or too precise'
      );
    });
  });

  describe('UnknownCurrencyError', () => {
    it('quotes plain codes', () => {
      expect(new UnknownCurrencyError('XYZ').message).toBe(
        "Currency 'XYZ' isn't registered with this Mint"
      );
    });

    it('describes anything else safely', () => {
      const hostile = {
        toString() {
          throw new Error('called');
        },
      };
      expect(new UnknownCurrencyError(hostile).message).toBe(
        "Currency object isn't registered with this Mint"
      );
      expect(new UnknownCurrencyError('\u001b[31m').message).toBe(
        `Currency "\\u001b[31m" isn't registered with this Mint`
      );
      expect(
        new UnknownCurrencyError('X'.repeat(1_400_000)).message.length
      ).toBeLessThan(120);
    });

    it('keeps a plain code as given, else quoted and truncated', () => {
      expect(new UnknownCurrencyError('usd').code).toBe('usd');
      expect(new UnknownCurrencyError('US D').code).toBe('"US D"');
      expect(new UnknownCurrencyError(undefined).code).toBe('undefined');
      const long = new UnknownCurrencyError('x'.repeat(1e7));
      expect(long.code.length).toBeLessThanOrEqual(64);
      expect(long.code.startsWith('"xxx')).toBe(true);
    });
  });
});
