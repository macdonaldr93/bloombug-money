import { CAD, JPY, USD } from './currencies';
import type { Currency } from './currency';
import {
  CurrencyMismatchError,
  InvalidAmountError,
  UnknownCurrencyError,
  UnknownRateError,
} from './errors';
import { Exchange, type RateProvider, StaticRateProvider } from './exchange';
import { Mint } from './mint';

const mint = new Mint({ currencies: { USD, CAD, JPY }, defaultCurrency: USD });
const { Money } = mint;

describe('StaticRateProvider', () => {
  const provider = new StaticRateProvider({
    USD: { JPY: '151.20', CAD: '1.3542' },
    CAD: { USD: '0.7384' },
  });

  it('looks up rates by from and to', () => {
    expect(provider.getRate('USD', 'JPY')).toBe('151.20');
    expect(provider.getRate('USD', 'CAD')).toBe('1.3542');
    expect(provider.getRate('CAD', 'USD')).toBe('0.7384');
  });

  it('returns undefined for missing pairs', () => {
    expect(provider.getRate('JPY', 'USD')).toBeUndefined();
    expect(provider.getRate('USD', 'EUR')).toBeUndefined();
  });

  it.each([
    ['constructor', 'x'],
    ['__proto__', 'USD'],
    ['USD', 'toString'],
    ['USD', '__proto__'],
    ['hasOwnProperty', 'USD'],
  ])('does not leak inherited keys for getRate(%j, %j)', (from, to) => {
    expect(provider.getRate(from, to)).toBeUndefined();
  });

  it('does not let joined keys collide', () => {
    const p = new StaticRateProvider({
      'A->B': { C: '1' },
      A: { 'B->C': '2' },
    });
    expect(p.getRate('A->B', 'C')).toBe('1');
    expect(p.getRate('A', 'B->C')).toBe('2');
  });

  it('copies the table at construction', () => {
    const table: Record<string, Record<string, string>> = {
      USD: { JPY: '151.20' },
    };
    const p = new StaticRateProvider(table);
    table.USD.JPY = '1';
    table.USD.CAD = '2';
    table.CAD = { USD: '3' };
    expect(p.getRate('USD', 'JPY')).toBe('151.20');
    expect(p.getRate('USD', 'CAD')).toBeUndefined();
    expect(p.getRate('CAD', 'USD')).toBeUndefined();
  });

  it('ignores inherited and non-enumerable entries', () => {
    const inherited = Object.create({ USD: { JPY: '1' } }) as Record<
      string,
      Record<string, string>
    >;
    Object.defineProperty(inherited, 'CAD', {
      value: { USD: '1' },
      enumerable: false,
    });
    const p = new StaticRateProvider(inherited);
    expect(p.getRate('USD', 'JPY')).toBeUndefined();
    expect(p.getRate('CAD', 'USD')).toBeUndefined();
  });

  it('is frozen', () => {
    expect(Object.isFrozen(provider)).toBe(true);
  });

  it.each([null, undefined, 'USD', 42, []])(
    'rejects a non-object table %j',
    (table) => {
      expect(
        () =>
          new StaticRateProvider(
            table as unknown as Record<string, Record<string, string>>
          )
      ).toThrow(TypeError);
    }
  );

  it('looks up rates in any case', () => {
    expect(provider.getRate('usd', 'jpy')).toBe('151.20');
    expect(provider.getRate('Usd', 'CAD')).toBe('1.3542');
    const p = new StaticRateProvider({ usd: { jpy: '151.20' } });
    expect(p.getRate('USD', 'JPY')).toBe('151.20');
    expect(p.getRate('usd', 'jpy')).toBe('151.20');
  });

  it('folds only ASCII letters', () => {
    // 'ſ' (long s) uppercases to 'S'.
    expect(provider.getRate('uſd', 'JPY')).toBeUndefined();
  });

  it('rejects keys that differ only in case', () => {
    expect(
      () => new StaticRateProvider({ USD: { JPY: '1' }, usd: { CAD: '2' } })
    ).toThrow(new TypeError("Rate table has both 'USD' and 'usd'"));
    expect(
      () => new StaticRateProvider({ USD: { JPY: '1', jpy: '2' } })
    ).toThrow(new TypeError(`Rates for "USD" have both 'JPY' and 'jpy'`));
  });

  it('bounds table keys in error messages', () => {
    const long = 'X'.repeat(10_000);
    const messages = [
      () => new StaticRateProvider({ [long]: null as never }),
      () => new StaticRateProvider({ [long]: { A: '1', a: '1' } }),
    ].map((fn) => {
      try {
        fn();
      } catch (error) {
        return (error as Error).message;
      }
      throw new Error('expected a throw');
    });
    for (const message of messages) expect(message.length).toBeLessThan(200);
  });

  it.each([null, 'USD', 42, []])('rejects a non-object row %j', (row) => {
    expect(
      () =>
        new StaticRateProvider({
          USD: row as unknown as Record<string, string>,
        })
    ).toThrow(TypeError);
  });

  it.each([null, undefined, {}, 10n, true])(
    'rejects a rate that is not a string or number: %s',
    (rate) => {
      expect(
        () =>
          new StaticRateProvider({
            USD: { JPY: rate as string },
          })
      ).toThrow(InvalidAmountError);
    }
  );
});

describe('StaticRateProvider rate validation', () => {
  it.each(['abc', '', '1,000', '0', '-1.5', '0.000', 'NaN', '1e99999999999'])(
    'rejects %j at construction',
    (rate) => {
      expect(() => new StaticRateProvider({ USD: { JPY: rate } })).toThrow(
        InvalidAmountError
      );
    }
  );

  it('says what is wrong with a malformed table', () => {
    expect(() => new StaticRateProvider(null as never)).toThrow(
      new TypeError('Expected rate table to be an object')
    );
    expect(() => new StaticRateProvider({ USD: 5 } as never)).toThrow(
      new TypeError('Expected rates for "USD" to be an object')
    );
    expect(
      () => new StaticRateProvider({ USD: { JPY: null } } as never)
    ).toThrow('null is not a rate');
  });

  it('accepts positive decimal rates in any notation', () => {
    const p = new StaticRateProvider({ USD: { JPY: '1.512e2', CAD: '.5' } });
    expect(p.getRate('USD', 'JPY')).toBe('1.512e2');
    expect(p.getRate('USD', 'CAD')).toBe('.5');
  });

  it('accepts finite number rates and returns them as strings', () => {
    const p = new StaticRateProvider({
      USD: { JPY: 151.2, CAD: 1.3542, EUR: 1e-7 },
    });
    expect(p.getRate('USD', 'JPY')).toBe('151.2');
    expect(p.getRate('USD', 'CAD')).toBe('1.3542');
    expect(p.getRate('USD', 'EUR')).toBe('1e-7');
  });

  it.each([NaN, Infinity, -Infinity, 0, -0, -1.5])(
    'rejects the number %s at construction',
    (rate) => {
      expect(() => new StaticRateProvider({ USD: { JPY: rate } })).toThrow(
        InvalidAmountError
      );
    }
  );

  it('converts with a number rate', () => {
    const exchange = new Exchange(
      new StaticRateProvider({ USD: { JPY: 151.2 } })
    );
    expect(exchange.convert(Money('19.99'), 'JPY').amount).toBe('3022.488');
  });
});

describe('Exchange', () => {
  const exchange = new Exchange(
    new StaticRateProvider({ USD: { JPY: '151.20', CAD: '1.3542' } })
  );

  it('converts with the provider rate', () => {
    const yen = exchange.convert(Money('19.99', 'USD'), 'JPY');
    expect(yen.currency.isoCode).toBe('JPY');
    expect(yen.amount).toBe('3022.488');
  });

  it('converts to a code in any case', () => {
    const yen = exchange.convert(Money('19.99', 'usd'), 'jpy');
    expect(yen.currency).toBe(JPY);
    expect(yen.toJSON()).toEqual({ amount: '3022.488', currencyCode: 'JPY' });
  });

  it('accepts a Currency object as the target', () => {
    expect(exchange.convert(Money('1', 'USD'), CAD).amount).toBe('1.3542');
  });

  it('throws TypeError for anything but Money', () => {
    expect(() => exchange.convert({} as never, 'JPY')).toThrow(
      new TypeError('Expected a Money value')
    );
  });

  it('returns the input for the same currency', () => {
    const m = Money('19.99', 'USD');
    expect(exchange.convert(m, 'USD')).toBe(m);
    expect(exchange.convert(m, USD)).toBe(m);
  });

  it('throws UnknownRateError for a missing rate', () => {
    expect(() => exchange.convert(Money('1', 'JPY'), 'USD')).toThrow(
      UnknownRateError
    );
    expect(() => exchange.convert(Money('1', 'JPY'), 'USD')).toThrow(
      "No conversion rate known for 'JPY' -> 'USD'"
    );
  });

  it('works with a custom RateProvider', () => {
    const calls: [string, string][] = [];
    const provider: RateProvider = {
      getRate(from, to) {
        calls.push([from, to]);
        return '2';
      },
    };
    const ex = new Exchange(provider);
    expect(ex.provider).toBe(provider);
    expect(ex.convert(Money('1.50', 'USD'), 'CAD').amount).toBe('3.00');
    expect(calls).toEqual([['USD', 'CAD']]);
  });

  it('throws UnknownRateError when the provider returns null', () => {
    const ex = new Exchange({ getRate: () => null });
    expect(() => ex.convert(Money('1', 'USD'), 'CAD')).toThrow(
      UnknownRateError
    );
  });

  it('throws InvalidAmountError for an invalid rate from the provider', () => {
    const ex = new Exchange({ getRate: () => 'abc' });
    expect(() => ex.convert(Money('1', 'USD'), 'CAD')).toThrow(
      InvalidAmountError
    );
  });

  it('throws UnknownCurrencyError when the target is not in the Mint', () => {
    const ex = new Exchange({ getRate: () => '1' });
    expect(() => ex.convert(Money('1', 'USD'), 'XYZ')).toThrow(
      UnknownCurrencyError
    );
  });

  it('checks the target before asking the provider for a rate', () => {
    const getRate = vi.fn(() => undefined);
    const ex = new Exchange({ getRate });
    expect(() => ex.convert(Money('1', 'USD'), 'XYZ')).toThrow(
      UnknownCurrencyError
    );
    expect(getRate).not.toHaveBeenCalled();
  });

  it('rejects another definition of the target currency', () => {
    const getRate = vi.fn(() => '1');
    const ex = new Exchange({ getRate });
    const CAD4: Currency = { isoCode: 'CAD', exponent: 4 };
    expect(() => ex.convert(Money('1', 'USD'), CAD4)).toThrow(
      CurrencyMismatchError
    );
    expect(getRate).not.toHaveBeenCalled();
  });

  it('rejects another definition of the same currency', () => {
    const USD6: Currency = { isoCode: 'USD', exponent: 6 };
    expect(() => exchange.convert(Money('1', 'USD'), USD6)).toThrow(
      CurrencyMismatchError
    );
  });

  it('is frozen', () => {
    expect(Object.isFrozen(exchange)).toBe(true);
  });
});
