import {
  CurrencyMismatchError,
  describeInput,
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
  MissingCurrencyError,
  MoneyError,
  UnknownCurrencyError,
  UnknownRateError,
} from './errors';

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
  ])('%s', (name, create) => {
    it('is a MoneyError and an Error with the right name', () => {
      const error = create();

      expect(error).toBeInstanceOf(MoneyError);
      expect(error).toBeInstanceOf(Error);
      expect(error.name).toBe(name);
    });
  });

  it('formats messages', () => {
    expect(new CurrencyMismatchError('USD', 'CAD').message).toBe(
      'Cannot combine USD with CAD. Convert one of them first.'
    );
    expect(new UnknownCurrencyError('XYZ').message).toBe(
      "Unknown currency 'XYZ'"
    );
    expect(new UnknownRateError('USD', 'CAD').message).toBe(
      "No conversion rate known for 'USD' -> 'CAD'"
    );
    expect(new InvalidAmountError('abc').message).toBe(
      '"abc" is not a valid decimal amount'
    );
    expect(new InvalidAllocationError('no ratios').message).toBe(
      'Invalid allocation: no ratios'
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
      const fn = () => 0;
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

    it('caps very long strings', () => {
      expect(describeInput('x'.repeat(1_400_000)).length).toBeLessThan(70);
    });
  });

  describe('UnknownCurrencyError', () => {
    it('quotes plain codes', () => {
      expect(new UnknownCurrencyError('XYZ').message).toBe(
        "Unknown currency 'XYZ'"
      );
    });

    it('describes anything else safely', () => {
      const hostile = {
        toString() {
          throw new Error('called');
        },
      };
      expect(new UnknownCurrencyError(hostile).message).toBe(
        'Unknown currency object'
      );
      expect(new UnknownCurrencyError('\u001b[31m').message).toBe(
        'Unknown currency "\\u001b[31m"'
      );
      expect(
        new UnknownCurrencyError('X'.repeat(1_400_000)).message.length
      ).toBeLessThan(120);
    });
  });
});
