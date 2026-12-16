import {
  CurrencyMismatchError,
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

  it('accepts a currency object for UnknownCurrencyError', () => {
    const error = new UnknownCurrencyError({
      isoCode: 'XYZ',
      base: 10,
      exponent: 2,
    });
    expect(error.code).toBe('XYZ');
    expect(error.message).toBe("Unknown currency 'XYZ'");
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
});
