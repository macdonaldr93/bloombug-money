import {
  currencies,
  Exchange,
  InvalidAllocationError,
  InvalidAmountError,
  InvalidRoundingModeError,
  Mint,
  type MoneyV2,
  type RoundingMode,
  StaticRateProvider,
  UnknownCurrencyError,
  UnknownRateError,
  USD,
} from '../src';
import { growth, thrown } from './helpers';

const mint = new Mint({ currencies, defaultCurrency: USD });
const { Money, fromMinor, fromJSON } = mint;

// Times are compared with each other, never with a fixed time a slow machine
// could miss. growth() is about 1 for work that ignores the input's size, 10
// for linear work and 100 for quadratic.
/** Rejected before reading the whole input. */
const CONSTANT = 3;
/** No worse than linear, so hostile input can't make work grow faster than it does. */
const LINEAR = 30;

describe('untrusted amounts', () => {
  it.each([
    ' 1',
    '1 ',
    '1\n',
    '1,000',
    '1_000',
    '$5',
    '',
    '.',
    '-',
    '--1',
    '1..2',
    '1e',
    'e5',
    '١٢', // Arabic-Indic digits
    '١٫٥', // Arabic decimal separator
    '１２', // fullwidth digits
    '0x10',
    '0b1',
    '0o7',
    'Infinity',
    'NaN',
    '__proto__',
    'constructor',
    '1\u0000',
  ])('rejects %j with InvalidAmountError', (input) => {
    expect(() => Money(input)).toThrow(InvalidAmountError);
    expect(() => fromMinor(input)).toThrow(InvalidAmountError);
    expect(() => fromJSON({ amount: input, currencyCode: 'USD' })).toThrow(
      InvalidAmountError
    );
  });

  it.each([
    ['1e5', '100000.00'],
    ['1E-2', '0.01'],
    ['+1', '1.00'],
    ['.5', '0.50'],
    ['5.', '5.00'],
    ['-0', '0.00'],
  ])('reads the plain-decimal notation %j as %j', (input, amount) => {
    expect(Money(input).amount).toBe(amount);
  });

  it.each([
    ['an object', {}],
    ['an array', ['1']],
    ['null', null],
    ['undefined', undefined],
    ['NaN', NaN],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['a boolean', true],
    ['a symbol', Symbol('1')],
    ['a function', () => 1],
  ])('rejects %s with InvalidAmountError', (_, input) => {
    expect(() => Money(input as never)).toThrow(InvalidAmountError);
    expect(() => fromMinor(input as never)).toThrow(InvalidAmountError);
    expect(() => Money('1').multiply(input as never)).toThrow(
      InvalidAmountError
    );
  });

  it('never calls toString or valueOf on an object amount', () => {
    const hostile = {
      toString: () => {
        throw new Error('called toString');
      },
      valueOf: () => {
        throw new Error('called valueOf');
      },
    };
    expect(() => Money(hostile as never)).toThrow(InvalidAmountError);
  });

  it('rejects a MoneyV2 whose fields are inherited or not strings', () => {
    const nested = JSON.parse(
      '{"__proto__":{"amount":"1","currencyCode":"USD"}}'
    ) as MoneyV2;
    expect(() => fromJSON(nested)).toThrow(InvalidAmountError);
    expect(() =>
      fromJSON({ amount: {}, currencyCode: 'USD' } as never)
    ).toThrow(InvalidAmountError);
    expect(() => fromJSON({ amount: '1', currencyCode: 1 } as never)).toThrow(
      InvalidAmountError
    );
  });
});

describe('very long or large amounts', () => {
  it.each([
    ['a megabyte of digits', '1'.repeat(1_000_000)],
    ['1001 digits', '9'.repeat(1001)],
    ['1001 decimal places', `0.${'0'.repeat(1000)}1`],
    ['a huge exponent', '1e999999999'],
    ['a tiny exponent', '1e-999999999'],
    ['an over-long exponent', '1e9999999999'],
  ])('rejects %s with InvalidAmountError', (_, input) => {
    expect(() => Money(input)).toThrow(InvalidAmountError);
    expect(() => fromMinor(input)).toThrow(InvalidAmountError);
  });

  it('rejects a bigint with 100,000 digits, with a short message', () => {
    const error = thrown(() => Money(10n ** 100_000n));
    expect(error).toBeInstanceOf(InvalidAmountError);
    expect((error as Error).message.length).toBeLessThan(100);
  });

  it.each([
    ['digits', (n: number) => '1'.repeat(n)],
    ['decimal places', (n: number) => `0.${'0'.repeat(n)}1`],
    ['exponent digits', (n: number) => `1e${'9'.repeat(n)}`],
  ])('rejects long runs of %s without reading them all', (_, make) => {
    function reject(n: number) {
      const input = make(n);
      return () => Money(input);
    }
    expect(growth(reject, 100_000)).toBeLessThan(CONSTANT);
  });

  it('rejects huge bigints without reading them all', () => {
    function reject(n: number) {
      const input = 10n ** BigInt(n);
      return () => Money(input);
    }
    expect(growth(reject, 10_000)).toBeLessThan(CONSTANT);
  });
});

describe('untrusted currency codes', () => {
  it.each([
    '__proto__',
    'constructor',
    'toString',
    'hasOwnProperty',
    'valueOf',
    'uſd', // long s, which toUpperCase() maps to S
    'ＵＳＤ', // fullwidth
    'UЅD', // Cyrillic DZE
    'US​D', // zero-width space
    'USD ',
    ' USD',
    '',
  ])('rejects %j with UnknownCurrencyError', (code) => {
    expect(() => Money('1', code)).toThrow(UnknownCurrencyError);
    expect(() => fromMinor(1, code)).toThrow(UnknownCurrencyError);
    expect(() => fromJSON({ amount: '1', currencyCode: code })).toThrow(
      UnknownCurrencyError
    );
    expect(() => Money('1').convert(code, '1')).toThrow(UnknownCurrencyError);
  });

  it.each([
    ['an object without isoCode', {}],
    ['an object with an inherited key as isoCode', { isoCode: '__proto__' }],
    ['a number', 840],
    ['a boolean', true],
  ])('rejects %s with UnknownCurrencyError', (_, currency) => {
    expect(() => Money('1', currency as never)).toThrow(UnknownCurrencyError);
  });

  it('rejects a megabyte-long code, with a bounded code field', () => {
    const error = thrown(() => Money('1', 'X'.repeat(1_000_000)));
    expect(error).toBeInstanceOf(UnknownCurrencyError);
    expect((error as UnknownCurrencyError).code.length).toBeLessThanOrEqual(64);
  });

  it('rejects long codes without reading them all', () => {
    function reject(n: number) {
      const code = 'X'.repeat(n);
      return () => Money('1', code);
    }
    expect(growth(reject, 100_000)).toBeLessThan(CONSTANT);
  });
});

describe('untrusted currency registries', () => {
  it('registers a __proto__ key from JSON as an own currency', () => {
    const jsonMint = new Mint({
      currencies: JSON.parse(
        '{"__proto__":{"isoCode":"__proto__","exponent":2}}'
      ) as Record<string, { isoCode: string; exponent: number }>,
    });
    expect(Object.keys(jsonMint.currencies)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(jsonMint.currencies)).toBe(Object.prototype);
    expect(jsonMint.Money('1', '__proto__').toJSON()).toEqual({
      amount: '1.00',
      currencyCode: '__proto__',
    });
  });
});

describe('untrusted rate tables', () => {
  it('reads a __proto__ key from JSON as data, without polluting objects', () => {
    const table = JSON.parse(
      '{"__proto__":{"EUR":"2"},"USD":{"__proto__":"3","EUR":"0.92"}}'
    ) as Record<string, Record<string, string>>;
    const rates = new StaticRateProvider(table);
    expect(rates.getRate('__proto__', 'EUR')).toBe('2');
    expect(rates.getRate('USD', 'EUR')).toBe('0.92');
    expect(rates.getRate('USD', 'constructor')).toBeUndefined();
    expect(({} as Record<string, unknown>).EUR).toBeUndefined();

    const exchange = new Exchange(rates);
    expect(() => exchange.convert(Money('1'), '__proto__')).toThrow(
      UnknownCurrencyError
    );
    expect(() => exchange.convert(Money('1'), 'JPY')).toThrow(UnknownRateError);
  });

  it.each(['abc', '', '0', '-1', '1,5', 'Infinity'])(
    'rejects the rate %j with InvalidAmountError',
    (rate) => {
      expect(() => new StaticRateProvider({ USD: { EUR: rate } })).toThrow(
        InvalidAmountError
      );
    }
  );
});

describe('untrusted rounding modes and strategies', () => {
  it.each(['__proto__', 'constructor', 'toString', 'HALFEVEN', ''])(
    'rejects the rounding mode %j',
    (mode) => {
      expect(() => Money('1').round(mode as RoundingMode)).toThrow(
        InvalidRoundingModeError
      );
    }
  );

  it.each(['__proto__', 'constructor', 'toString', ''])(
    'rejects the strategy %j',
    (strategy) => {
      const options = { strategy: strategy as never };
      expect(() => Money('1').split(2, options)).toThrow(
        InvalidAllocationError
      );
      expect(() => Money('1').allocate([1, 1], options)).toThrow(
        InvalidAllocationError
      );
    }
  );
});

describe('untrusted allocation sizes', () => {
  it.each([1e9, 100_001, NaN, Infinity, -1, 1.5])(
    'rejects splitting into %d parts',
    (parts) => {
      expect(() => Money('1').split(parts)).toThrow(InvalidAllocationError);
    }
  );

  it('rejects more than 100,000 ratios without reading them all', () => {
    function reject(n: number) {
      const ratios = new Array<number>(100_001 * n).fill(1);
      return () => Money('1').allocate(ratios);
    }
    expect(reject(1)).toThrow(InvalidAllocationError);
    expect(growth(reject, 1)).toBeLessThan(CONSTANT);
  });

  it('rejects ratios that are not an array or not amounts', () => {
    expect(() => Money('1').allocate('11' as never)).toThrow(
      InvalidAllocationError
    );
    expect(() => Money('1').allocate(['1', 'NaN'])).toThrow(InvalidAmountError);
  });
});

describe('untrusted locales', () => {
  it('rejects a megabyte-long locale with RangeError', () => {
    expect(() => Money('1').format('a'.repeat(1_000_000))).toThrow(RangeError);
  });

  it('rejects long locales in linear time', () => {
    function reject(n: number) {
      const locale = 'a'.repeat(n);
      return () => Money('1').format(locale);
    }
    expect(growth(reject, 100_000)).toBeLessThan(LINEAR);
  });
});

describe('Money values', () => {
  function decimalOf(money: object) {
    const [value] = Object.getOwnPropertySymbols(money).map(
      (key) => (money as Record<symbol, unknown>)[key]
    );
    return value;
  }

  it.each([
    ['max()', (x: ReturnType<typeof Money>) => mint.max([x])],
    ['min()', (x: ReturnType<typeof Money>) => mint.min([x])],
    ['sum() of one item', (x: ReturnType<typeof Money>) => mint.sum([x])],
    ['abs() of a negative', (x: ReturnType<typeof Money>) => x.negate().abs()],
  ])('never share a decimal between two Money values from %s', (_, derive) => {
    const x = Money('1.25');
    const y = derive(x);
    expect(y.equals(x)).toBe(true);
    expect(decimalOf(y)).not.toBe(decimalOf(x));
  });

  it('returns the same Money from abs() of a non-negative amount', () => {
    const x = Money('1.25');
    expect(x.abs()).toBe(x);
  });
});

describe('scaling', () => {
  it('parses amounts up to the length limit in linear time', () => {
    function parse(n: number) {
      const input = '1'.repeat(n);
      return () => Money(input);
    }
    expect(growth(parse, 100)).toBeLessThan(LINEAR);
  });

  // Measured from 1,000 to 10,000 parts: at 100,000, garbage collection on a
  // slow runner pushes even linear work past the bound.
  it('splits into many parts in linear time', () => {
    function split(n: number) {
      return () => Money('1').split(n);
    }
    expect(growth(split, 1_000)).toBeLessThan(LINEAR);
  });

  it('allocates by many ratios in linear time', () => {
    function allocate(n: number) {
      const ratios = new Array<number>(n).fill(1);
      return () => Money('1000').allocate(ratios);
    }
    expect(growth(allocate, 1_000)).toBeLessThan(LINEAR);
  });

  it('sums in linear time', () => {
    function sum(n: number) {
      const list = Array.from({ length: n }, () => Money('1.25'));
      return () => mint.sum(list);
    }
    expect(growth(sum, 10_000)).toBeLessThan(LINEAR);
  });

  it('formats long amounts in linear time', () => {
    function format(n: number) {
      const money = Money('1'.repeat(n));
      return () => money.format();
    }
    expect(growth(format, 90)).toBeLessThan(LINEAR);
  });
});
