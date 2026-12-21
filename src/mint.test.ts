import { BHD, CAD, JPY, USD } from './currencies';
import type { Currency } from './currency';
import {
  CurrencyMismatchError,
  InvalidAmountError,
  InvalidCurrencyError,
  InvalidRoundingModeError,
  MissingCurrencyError,
  MoneyError,
  ResultTooLargeError,
  UnknownCurrencyError,
} from './errors';
import { Mint } from './mint';
import { thrown } from '../test/helpers';

const currencies = { USD, CAD, JPY, BHD };
const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };

describe('Mint', () => {
  describe('constructor', () => {
    it('needs at least one currency', () => {
      const error = thrown(() => new Mint({ currencies: {} }));
      expect(error).toBeInstanceOf(InvalidCurrencyError);
      expect(error).toBeInstanceOf(MoneyError);
      expect(error).toMatchObject({
        code: '',
        reason: 'needs at least one currency',
        message: 'Invalid Mint config: needs at least one currency',
      });
    });

    it('rejects a currency registered under another code', () => {
      expect(
        () => new Mint({ currencies: { USD: { isoCode: 'CAD', exponent: 2 } } })
      ).toThrow(InvalidCurrencyError);
      expect(
        thrown(
          () =>
            new Mint({ currencies: { USD: { isoCode: 'CAD', exponent: 2 } } })
        )
      ).toMatchObject({
        code: 'USD',
        reason: 'isoCode must equal its key',
      });
    });

    it.each([0, 1001, 1.5, NaN, '34' as never])(
      'throws RangeError for an invalid divisionPrecision (%s)',
      (divisionPrecision) => {
        const error = thrown(() => new Mint({ currencies, divisionPrecision }));
        expect(error).toBeInstanceOf(RangeError);
        expect(error).not.toBeInstanceOf(InvalidCurrencyError);
        expect((error as Error).message).toMatch(
          /^Invalid Mint divisionPrecision .+: must be an integer between 1 and 1000$/
        );
      }
    );

    it('names the invalid divisionPrecision in the message', () => {
      expect(() => new Mint({ currencies, divisionPrecision: 0 })).toThrow(
        'Invalid Mint divisionPrecision 0: must be an integer between 1 and 1000'
      );
      expect(
        () => new Mint({ currencies, divisionPrecision: '34' as never })
      ).toThrow(
        'Invalid Mint divisionPrecision "34": must be an integer between 1 and 1000'
      );
    });

    it.each([1, 1000])('accepts divisionPrecision %d', (divisionPrecision) => {
      expect(
        new Mint({ currencies, divisionPrecision }).divisionPrecision
      ).toBe(divisionPrecision);
    });

    it('rejects an unknown rounding mode', () => {
      expect(
        () => new Mint({ currencies, roundingMode: 'nope' as never })
      ).toThrow(InvalidRoundingModeError);
      expect(
        thrown(() => new Mint({ currencies, roundingMode: 'nope' as never }))
      ).toMatchObject({ name: 'InvalidRoundingModeError', mode: 'nope' });
    });

    it('rejects an unregistered default currency', () => {
      expect(
        () => new Mint({ currencies: { USD }, defaultCurrency: 'CAD' })
      ).toThrow(UnknownCurrencyError);
    });

    it('resolves a default currency given as a string', () => {
      const mint = new Mint({ currencies, defaultCurrency: 'CAD' });
      expect(mint.defaultCurrency).toBe(CAD);
    });

    it.each([42, null, ['en-US'], {}])(
      'throws TypeError for a defaultLocale that is not a string (%j)',
      (defaultLocale) => {
        expect(
          () => new Mint({ currencies, defaultLocale: defaultLocale as never })
        ).toThrow(
          new TypeError('Expected defaultLocale to be a locale tag string')
        );
      }
    );

    it('throws RangeError for an invalid defaultLocale tag', () => {
      expect(() => new Mint({ currencies, defaultLocale: 'x y' })).toThrow(
        RangeError
      );
    });

    it('stores the canonical defaultLocale tag', () => {
      expect(
        new Mint({ currencies, defaultLocale: 'EN-gb' }).defaultLocale
      ).toBe('en-GB');
      expect(new Mint({ currencies }).defaultLocale).toBe('en-US');
    });

    it('is frozen', () => {
      expect(Object.isFrozen(new Mint({ currencies }))).toBe(true);
    });
  });

  describe('currency validation', () => {
    function make(currency: Currency) {
      return new Mint({ currencies: { [currency.isoCode]: currency } });
    }

    it('rejects codes with odd characters', () => {
      expect(
        thrown(() => make({ isoCode: 'X->Y', exponent: 2 }))
      ).toMatchObject({
        name: 'InvalidCurrencyError',
        code: '"X->Y"',
        reason: 'isoCode must be 1-16 letters, digits or underscores',
      });
    });

    it('rejects a definition that is not an object, or a code that is not a string', () => {
      expect(
        thrown(() => new Mint({ currencies: { USD: 5 as never } }))
      ).toMatchObject({ code: 'USD', reason: 'must be an object' });
      expect(
        thrown(
          () =>
            new Mint({
              currencies: { '1': { isoCode: 1, exponent: 2 } as never },
            })
        )
      ).toMatchObject({
        code: '1',
        reason: 'isoCode must be 1-16 letters, digits or underscores',
      });
    });

    it('rejects a currency needing more decimal places than Intl can show', () => {
      // 256 = 2^8, so exponent 13 needs 8 * 13 = 104 places; Intl allows 100.
      expect(
        thrown(() => make({ isoCode: 'ZZZ', exponent: 13, base: 256 }))
      ).toMatchObject({
        name: 'InvalidCurrencyError',
        code: 'ZZZ',
        reason: 'base and exponent need 104 decimal places; at most 100',
      });
    });

    it('accepts a currency within that limit', () => {
      // 512 = 2^9, so exponent 11 needs 99 places.
      const mint = make({ isoCode: 'ZZZ', exponent: 11, base: 512 });
      expect(mint.Money('1', 'ZZZ').format()).toMatch(/^ZZZ\s1\.0{99}$/);
    });

    it('rejects a base whose minor units do not terminate in decimal', () => {
      expect(
        thrown(() => make({ isoCode: 'XTS', exponent: 1, base: 3 }))
      ).toMatchObject({
        name: 'InvalidCurrencyError',
        code: 'XTS',
        reason:
          'base must be an integer between 2 and 1000 whose minor units are finite decimals',
      });
    });

    it('accepts base 5', () => {
      expect(() =>
        make({ isoCode: 'MRU', exponent: 1, base: 5 })
      ).not.toThrow();
    });

    it('accepts the limits: exponent 18, and bases 2 and 1000', () => {
      expect(make({ isoCode: 'XAA', exponent: 18 }).getCurrency('XAA')).toEqual(
        { isoCode: 'XAA', exponent: 18 }
      );
      for (const base of [2, 1000]) {
        expect(() => make({ isoCode: 'XAB', exponent: 1, base })).not.toThrow();
      }
    });

    it.each([1, 1024])('rejects base %d', (base) => {
      expect(
        thrown(() => make({ isoCode: 'XAB', exponent: 1, base }))
      ).toMatchObject({
        name: 'InvalidCurrencyError',
        reason:
          'base must be an integer between 2 and 1000 whose minor units are finite decimals',
      });
    });

    it('keeps its own copy, unaffected by later mutation', () => {
      const usd = { isoCode: 'USD', exponent: 2 };
      const mint = new Mint({ currencies: { USD: usd }, defaultCurrency: usd });
      usd.exponent = 6;
      usd.isoCode = 'X->Y';

      const money = mint.Money(1, 'USD');
      expect(money.amount).toBe('1.00');
      // Strict, so a copy with an extra `base: undefined` key fails.
      expect(money.currency).toStrictEqual({ isoCode: 'USD', exponent: 2 });
      expect(mint.defaultCurrency).toStrictEqual({
        isoCode: 'USD',
        exponent: 2,
      });
    });

    it('reads each field once, so getters cannot bypass validation', () => {
      let reads = 0;
      const tricky = {
        isoCode: 'USD',
        get exponent() {
          return reads++ % 2 === 0 ? 2 : 1e9;
        },
      };
      const mint = new Mint({ currencies: { USD: tricky } });

      expect(mint.Money(1, 'USD').currency.exponent).toBe(2);
      expect(mint.Money(1, 'USD').amount).toBe('1.00');
    });

    it('keeps built-in currencies as-is', () => {
      const mint = new Mint({ currencies, defaultCurrency: USD });

      expect(mint.Money('1', 'USD').currency).toBe(USD);
      expect(mint.getCurrency('CAD')).toBe(CAD);
      expect(mint.defaultCurrency).toBe(USD);
    });

    it('keeps frozen plain currencies as-is, with a base or no prototype', () => {
      const fives = Object.freeze({ isoCode: 'XB5', exponent: 1, base: 5 });
      const bare = Object.freeze(
        Object.assign(Object.create(null) as object, {
          isoCode: 'NUL',
          exponent: 2,
        })
      );
      const mint = new Mint({ currencies: { XB5: fives, NUL: bare } });
      expect(mint.getCurrency('XB5')).toBe(fives);
      expect(mint.getCurrency('NUL')).toBe(bare);
    });

    it('copies a frozen currency that has a getter', () => {
      const tricky = Object.freeze({
        isoCode: 'USD',
        get exponent() {
          return 2;
        },
      });
      const mint = new Mint({ currencies: { USD: tricky } });
      const stored = mint.getCurrency('USD');

      expect(stored).not.toBe(tricky);
      expect(stored).toEqual({ isoCode: 'USD', exponent: 2 });
      expect(
        Object.getOwnPropertyDescriptor(stored, 'exponent')
      ).toHaveProperty('value', 2);
    });

    it('copies a frozen currency that has extra properties', () => {
      const extra = Object.freeze({ isoCode: 'USD', exponent: 2, symbol: '$' });
      const mint = new Mint({ currencies: { USD: extra } });

      expect(mint.getCurrency('USD')).not.toBe(extra);
      expect(mint.getCurrency('USD')).toEqual({ isoCode: 'USD', exponent: 2 });
    });

    it('copies a frozen currency with a custom prototype', () => {
      let reads = 0;
      const proto = {
        get base() {
          return reads++ === 0 ? undefined : 7;
        },
      };
      const sneaky = Object.freeze(
        Object.assign(Object.create(proto) as object, {
          isoCode: 'USD',
          exponent: 2,
        })
      );
      const mint = new Mint({ currencies: { USD: sneaky } });

      expect(mint.getCurrency('USD')).not.toBe(sneaky);
      expect(mint.getCurrency('USD').base).toBeUndefined();
    });

    it('still validates a frozen currency', () => {
      const bad = Object.freeze({ isoCode: 'USD', exponent: 1e9 });

      expect(
        thrown(() => new Mint({ currencies: { USD: bad } }))
      ).toMatchObject({
        name: 'InvalidCurrencyError',
        code: 'USD',
        reason: 'exponent must be an integer between 0 and 18',
      });
      expect(
        thrown(() => new Mint({ currencies: { USD: null as never } }))
      ).toMatchObject({ code: 'USD', reason: 'must be an object' });
    });

    it('stores frozen currencies', () => {
      const mint = new Mint({
        currencies: { USD: { isoCode: 'USD', exponent: 2 }, XB5 },
        defaultCurrency: 'USD',
      });

      expect(Object.isFrozen(mint.getCurrency('USD'))).toBe(true);
      expect(Object.isFrozen(mint.defaultCurrency)).toBe(true);
      expect(Object.isFrozen(mint.Money(1, 'XB5').currency)).toBe(true);
      expect(mint.getCurrency('XB5')).toEqual(XB5);
    });
  });

  describe('getCurrency', () => {
    const mint = new Mint({ currencies });

    it('accepts an equal definition of a registered currency', () => {
      expect(mint.getCurrency({ isoCode: 'USD', exponent: 2 })).toBe(USD);
      expect(mint.getCurrency({ isoCode: 'USD', exponent: 2, base: 10 })).toBe(
        USD
      );
      expect(mint.Money('1', { isoCode: 'JPY', exponent: 0 }).currency).toBe(
        JPY
      );
    });

    it('rejects a currency object that disagrees with the registry', () => {
      expect(() => mint.getCurrency({ isoCode: 'USD', exponent: 3 })).toThrow(
        CurrencyMismatchError
      );
      expect(() =>
        mint.getCurrency({ isoCode: 'USD', exponent: 2, base: 5 })
      ).toThrow(CurrencyMismatchError);
      expect(
        thrown(() => mint.getCurrency({ isoCode: 'USD', exponent: 2, base: 5 }))
      ).toMatchObject({ left: 'USD', right: 'USD', detail: 'base 10 vs 5' });
      expect(
        thrown(() => mint.getCurrency({ isoCode: 'USD', exponent: 3, base: 5 }))
      ).toMatchObject({ detail: 'exponent 2 vs 3, base 10 vs 5' });
      expect(
        thrown(() =>
          mint.getCurrency({ isoCode: 'USD', exponent: '\u202e' as never })
        )
      ).toMatchObject({ detail: 'exponent 2 vs "\\u202e"' });
      expect(() => mint.Money('1', { isoCode: 'JPY', exponent: 2 })).toThrow(
        CurrencyMismatchError
      );
      expect(() => mint.fromMinor(1, { isoCode: 'BHD', exponent: 2 })).toThrow(
        CurrencyMismatchError
      );
    });

    it('checks a default currency given as an object', () => {
      expect(
        () =>
          new Mint({
            currencies,
            defaultCurrency: { isoCode: 'USD', exponent: 0 },
          })
      ).toThrow(CurrencyMismatchError);
    });

    it('never runs user code for an unknown code', () => {
      const toString = vi.fn(() => '\u001b[31mUSD');
      const isoCode = { toString };

      expect(() => mint.getCurrency({ isoCode } as never)).toThrow(
        new UnknownCurrencyError(isoCode)
      );
      expect(() => mint.getCurrency({ isoCode } as never)).toThrow(
        "Currency object isn't registered with this Mint"
      );
      expect(toString).not.toHaveBeenCalled();
    });

    it('keeps the message short for a huge code', () => {
      let message = '';
      try {
        mint.getCurrency('A'.repeat(1_400_000));
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toMatch(/^Currency .+ isn't registered with this Mint$/);
      expect(message.length).toBeLessThan(120);
    });
  });

  describe('currency code case', () => {
    const mint = new Mint({ currencies });
    const POINTS: Currency = Object.freeze({ isoCode: 'points', exponent: 0 });
    const XpT: Currency = Object.freeze({ isoCode: 'XpT', exponent: 1 });

    it('matches a registered code in any case', () => {
      for (const code of ['usd', 'Usd', 'uSD', 'USD']) {
        expect(mint.getCurrency(code)).toBe(USD);
      }
      expect(mint.Money('1', 'usd').currency).toBe(USD);
      expect(mint.fromMinor(1999, 'usd').amount).toBe('19.99');
      expect(mint.zero('cad').currency).toBe(CAD);
      expect(mint.sum([], 'jpy').currency).toBe(JPY);
      expect(mint.sum([mint.Money('1', 'USD')], 'usd').amount).toBe('1.00');
    });

    it('reads a lowercase MoneyV2 code and writes the registered spelling', () => {
      const money = mint.fromJSON({ amount: '1', currencyCode: 'usd' });
      expect(money.currency).toBe(USD);
      expect(money.toJSON()).toEqual({ amount: '1.00', currencyCode: 'USD' });
      expect(mint.fromJSON({ amount: '5', currencyCode: 'jpy' }).currency).toBe(
        JPY
      );
    });

    it('accepts a defaultCurrency in any case', () => {
      const m = new Mint({ currencies, defaultCurrency: 'usd' });
      expect(m.defaultCurrency).toBe(USD);
      expect(m.Money('1').currency).toBe(USD);
    });

    it('converts to a code in any case', () => {
      const converted = mint.Money('2', 'USD').convert('cad', '1.5');
      expect(converted.currency).toBe(CAD);
      expect(converted.amount).toBe('3.00');
    });

    it('finds custom codes in any case and keeps their spelling', () => {
      const custom = new Mint({ currencies: { points: POINTS, XpT } });
      expect(custom.getCurrency('POINTS')).toBe(POINTS);
      expect(custom.getCurrency('Points')).toBe(POINTS);
      expect(custom.getCurrency('xpt')).toBe(XpT);
      expect(custom.getCurrency('XPT')).toBe(XpT);
      expect(custom.Money('3', 'POINTS').toJSON()).toEqual({
        amount: '3',
        currencyCode: 'points',
      });
    });

    it('rejects codes that differ only in case', () => {
      const error = thrown(
        () =>
          new Mint({
            currencies: {
              points: POINTS,
              POINTS: { isoCode: 'POINTS', exponent: 2 },
            },
          })
      );
      expect(error).toBeInstanceOf(InvalidCurrencyError);
      expect(error).toMatchObject({
        code: 'POINTS',
        reason: "isoCode differs only in case from 'points'",
      });
    });

    it('keeps the code as given in UnknownCurrencyError', () => {
      const error = thrown(() => mint.Money('1', 'eur'));
      expect(error).toBeInstanceOf(UnknownCurrencyError);
      expect((error as UnknownCurrencyError).code).toBe('eur');
    });

    it('folds only ASCII letters', () => {
      // 'ſ' (long s) uppercases to 'S' and 'ı' (dotless i) to 'I'.
      expect(() => mint.getCurrency('uſd')).toThrow(UnknownCurrencyError);
      const isk = new Mint({
        currencies: { ISK: { isoCode: 'ISK', exponent: 0 } },
      });
      expect(() => isk.getCurrency('ısk')).toThrow(UnknownCurrencyError);
      expect(isk.getCurrency('isk').isoCode).toBe('ISK');
    });

    it('matches currency objects by exact code', () => {
      expect(() => mint.getCurrency({ isoCode: 'usd', exponent: 2 })).toThrow(
        UnknownCurrencyError
      );
    });
  });

  describe('Money', () => {
    it('says that a missing amount is required', () => {
      const mint = new Mint({ currencies, defaultCurrency: USD });
      expect(() => mint.Money(undefined as never)).toThrow(
        /^amount is required$/
      );
      expect(() => mint.fromMinor(undefined as never)).toThrow(
        /^amount is required$/
      );
      expect(() => mint.fromMinor(null as never)).toThrow(
        /^amount is required$/
      );
    });

    it('needs a currency when there is no default', () => {
      const mint = new Mint({ currencies });
      expect(() => mint.Money('10')).toThrow(MissingCurrencyError);
    });

    it('uses the default currency', () => {
      const mint = new Mint({ currencies, defaultCurrency: USD });
      expect(mint.Money('10').currency).toBe(USD);
    });

    it('rejects unknown currencies', () => {
      const mint = new Mint({ currencies });
      expect(() => mint.Money('1', 'XYZ')).toThrow(UnknownCurrencyError);
      expect(() => mint.Money('1', '__proto__')).toThrow(UnknownCurrencyError);
    });

    it('works when destructured', () => {
      const { Money } = new Mint({ currencies });
      expect(Money('1', 'USD').amount).toBe('1.00');
    });

    it('rejects a number that may already have lost precision', () => {
      const mint = new Mint({ currencies, defaultCurrency: USD });
      expect(() => mint.Money(2 ** 53 + 1)).toThrow(InvalidAmountError);
      expect(() => mint.Money(1e21)).toThrow(/string or bigint/);
      expect(() => mint.Money('1').multiply(1e21)).toThrow(InvalidAmountError);
      expect(mint.Money(Number.MAX_SAFE_INTEGER).amount).toBe(
        '9007199254740991.00'
      );
      expect(mint.Money(0.1).amount).toBe('0.10');
      expect(mint.Money('9007199254740993').amount).toBe('9007199254740993.00');
      expect(mint.Money(9007199254740993n).amount).toBe('9007199254740993.00');
    });

    it('throws TypeError for Money passed as the amount', () => {
      const mint = new Mint({ currencies, defaultCurrency: USD });
      const money = mint.Money('1');
      expect(() => mint.Money(money as never)).toThrow(TypeError);
      expect(() => mint.fromMinor(money as never)).toThrow(TypeError);
    });
  });

  describe('divisionPrecision', () => {
    const mint = new Mint({ currencies, divisionPrecision: 5 });

    it('never truncates fromMinor', () => {
      expect(mint.fromMinor(1234567, 'USD').amount).toBe('12345.67');
    });

    it('never truncates Money', () => {
      expect(mint.Money('123456789.123', 'USD').amount).toBe('123456789.123');
    });
  });

  describe('fromMinor', () => {
    const mint = new Mint({ currencies });

    it('tells a fraction apart from an unsafe integer', () => {
      expect(() => mint.fromMinor(1.5, 'USD')).toThrow(
        '1.5 is not a whole number of minor units'
      );
      expect(() => mint.fromMinor(2 ** 60, 'USD')).toThrow(
        /is not a safe integer/
      );
    });

    it.each<[number | bigint | string, string, string]>([
      [1999, 'USD', '19.99'],
      [1999n, 'JPY', '1999'],
      [1999, 'BHD', '1.999'],
    ])('fromMinor(%s, %s) is %s', (minor, code, expected) => {
      expect(mint.fromMinor(minor, code).amount).toBe(expected);
    });

    it('rejects fractional minor units', () => {
      expect(() => mint.fromMinor('19.5', 'USD')).toThrow(InvalidAmountError);
    });

    it.each([2 ** 53, -(2 ** 53), 1e21, Number.MAX_VALUE])(
      'rejects the unsafe integer number %s',
      (minor) => {
        expect(() => mint.fromMinor(minor, 'USD')).toThrow(InvalidAmountError);
        expect(() => mint.fromMinor(minor, 'USD')).toThrow(/safe integer/);
      }
    );

    it('names minor units in the unsafe integer message', () => {
      expect(() => mint.fromMinor(2 ** 53, 'USD')).toThrow(
        'pass minor units this large as a bigint or string'
      );
    });

    it('accepts large minor units as a bigint or string', () => {
      expect(mint.fromMinor(2n ** 53n, 'USD').amount).toBe('90071992547409.92');
      expect(mint.fromMinor('9007199254740993', 'USD').amount).toBe(
        '90071992547409.93'
      );
      expect(mint.fromMinor(Number.MAX_SAFE_INTEGER, 'USD').amount).toBe(
        '90071992547409.91'
      );
    });

    it('handles non-decimal minor units', () => {
      const MRU: Currency = { isoCode: 'MRU', exponent: 1, base: 5 };
      const ouguiya = new Mint({ currencies: { MRU } });
      expect(ouguiya.fromMinor(3, MRU).amount).toBe('0.6');
    });
  });

  describe('fromJSON', () => {
    const mint = new Mint({ currencies });

    it('keeps every digit', () => {
      expect(
        mint.fromJSON({ amount: '29.999', currencyCode: 'USD' }).amount
      ).toBe('29.999');
    });

    it('rejects things that are not MoneyV2', () => {
      expect(() => mint.fromJSON(null as never)).toThrow(InvalidAmountError);
      expect(() => mint.fromJSON('1.00' as never)).toThrow(
        new InvalidAmountError('1.00', 'is not a MoneyV2 object')
      );
      expect(() =>
        mint.fromJSON({ amount: '1', currencyCode: 5 } as never)
      ).toThrow('object is not a MoneyV2 object');
    });

    it('says that a missing amount is required', () => {
      for (const input of [
        { currencyCode: 'USD' },
        { amount: null, currencyCode: 'USD' },
      ]) {
        expect(() => mint.fromJSON(input as never)).toThrow(
          /^amount is required$/
        );
      }
      expect(() =>
        mint.fromJSON({ amount: true, currencyCode: 'USD' } as never)
      ).toThrow('true is not a MoneyV2 amount');
    });

    it('rejects a missing amount instead of reading it as zero', () => {
      expect(() => mint.fromJSON({ currencyCode: 'USD' } as never)).toThrow(
        InvalidAmountError
      );
      expect(() =>
        mint.fromJSON({ amount: null, currencyCode: 'USD' } as never)
      ).toThrow(InvalidAmountError);
      expect(() =>
        mint.fromJSON({ amount: true, currencyCode: 'USD' } as never)
      ).toThrow(InvalidAmountError);
    });

    it.each([5, 2 ** 53 + 2, 5n])(
      'rejects the non-string amount %s',
      (amount) => {
        const input = { amount, currencyCode: 'USD' } as never;
        expect(() => mint.fromJSON(input)).toThrow(InvalidAmountError);
        expect(() => mint.fromJSON(input)).toThrow(
          "is not a MoneyV2 amount: amounts are decimal strings, such as '19.99'"
        );
      }
    );

    it('needs a currencyCode even when the Mint has a default currency', () => {
      const withDefault = new Mint({ currencies, defaultCurrency: 'CAD' });
      for (const m of [mint, withDefault]) {
        for (const input of [
          { amount: '1' },
          { amount: '1', currencyCode: undefined },
        ]) {
          expect(() => m.fromJSON(input as never)).toThrow(
            MissingCurrencyError
          );
          expect(() => m.fromJSON(input as never)).toThrow(
            /^MoneyV2 object has no currencyCode$/
          );
        }
      }
    });

    it('suggests currencyCode for a snake_case payload', () => {
      const withDefault = new Mint({ currencies, defaultCurrency: USD });
      const payload = { amount: '1', currency_code: 'CAD' };
      expect(() => withDefault.fromJSON(payload as never)).toThrow(
        MissingCurrencyError
      );
      expect(() => withDefault.fromJSON(payload as never)).toThrow(
        'MoneyV2 object has no currencyCode; did you mean currencyCode instead of currency_code?'
      );
    });

    it('rejects a currencyCode that is not a string', () => {
      expect(() =>
        mint.fromJSON({ amount: '1', currencyCode: 840 } as never)
      ).toThrow(InvalidAmountError);
    });
  });

  describe('zero, sum, min and max', () => {
    const mint = new Mint({ currencies: { ...currencies, XB5 } });
    const withDefault = new Mint({ currencies, defaultCurrency: USD });
    const { Money } = mint;
    function usd(a: string) {
      return Money(a, 'USD');
    }

    describe('zero', () => {
      it('is Money(0) in the given or default currency', () => {
        expect(mint.zero('JPY').amount).toBe('0');
        expect(mint.zero(BHD).currency).toBe(BHD);
        expect(withDefault.zero().equals(withDefault.Money(0))).toBe(true);
      });

      it('needs a currency unless the Mint has a default', () => {
        expect(() => mint.zero()).toThrow(MissingCurrencyError);
        expect(() => mint.zero('EUR')).toThrow(UnknownCurrencyError);
      });

      it('works destructured', () => {
        const { zero } = withDefault;
        expect(zero().amount).toBe('0.00');
      });
    });

    describe('sum', () => {
      it('is zero for an empty list', () => {
        expect(mint.sum([], 'CAD').equals(Money(0, 'CAD'))).toBe(true);
        expect(withDefault.sum([]).currency).toBe(USD);
        expect(() => mint.sum([])).toThrow(MissingCurrencyError);
      });

      it('returns an equal Money for one item', () => {
        expect(mint.sum([usd('1.5')]).equals(usd('1.5'))).toBe(true);
      });

      it('adds many items exactly', () => {
        const list = [usd('0.1'), usd('0.2'), usd('-0.05'), usd('29.999')];
        const total = mint.sum(list);
        expect(total.amount).toBe('30.249');
        expect(total.equals(list.reduce((a, b) => a.add(b)))).toBe(true);
        expect(mint.sum(list, 'USD').equals(total)).toBe(true);
        expect(
          mint.sum([Money('0.6', 'XB5'), Money('0.8', 'XB5')]).amount
        ).toBe('1.4');
      });

      it('accepts any iterable, such as a generator', () => {
        function* items() {
          yield usd('1');
          yield usd('2');
        }
        expect(mint.sum(items()).amount).toBe('3.00');
        expect(mint.sum(new Set([usd('1'), usd('4')])).amount).toBe('5.00');
      });

      it('rejects mixed currencies', () => {
        expect(() => mint.sum([usd('1'), Money('1', 'CAD')])).toThrow(
          CurrencyMismatchError
        );
        expect(() => mint.sum([usd('1')], 'CAD')).toThrow(
          CurrencyMismatchError
        );
      });

      it('rejects items that are not Money', () => {
        expect(() => mint.sum([usd('1'), 1 as never])).toThrow(TypeError);
        expect(() => mint.sum([{ amount: '1' } as never], 'USD')).toThrow(
          TypeError
        );
        // A string is iterable, so it is rejected as a list, not per character.
        expect(() => mint.sum('12' as never, 'USD')).toThrow(
          /take an iterable of Money/
        );
      });

      it('rejects a list that is not iterable, or Money as the currency', () => {
        const message = /take an iterable of Money/;
        expect(() => mint.sum(null as never)).toThrow(message);
        expect(() => mint.sum(usd('1') as never)).toThrow(message);
        expect(() => mint.sum(usd('1') as never, usd('2') as never)).toThrow(
          message
        );
      });

      it('accepts Money from another Mint with the same definition', () => {
        const other = new Mint({ currencies: { USD }, roundingMode: 'trunc' });
        const total = mint.sum([usd('1'), other.Money('2', 'USD')]);
        expect(total.amount).toBe('3.00');
        // the result belongs to this Mint: it rounds with halfExpand
        expect(
          mint
            .sum([other.Money('0.005', 'USD')])
            .round()
            .toMinor()
        ).toBe(1n);
      });

      it('rejects Money whose code this Mint lacks or defines differently', () => {
        const other = new Mint({
          currencies: {
            EUR: { isoCode: 'EUR', exponent: 2 },
            USD: { isoCode: 'USD', exponent: 3 },
          },
        });
        expect(() => mint.sum([other.Money('1', 'EUR')])).toThrow(
          UnknownCurrencyError
        );
        expect(() => mint.sum([other.Money('1', 'USD')])).toThrow(
          CurrencyMismatchError
        );
        expect(() => mint.sum([usd('1'), other.Money('1', 'USD')])).toThrow(
          CurrencyMismatchError
        );
      });

      it('is bounded', () => {
        const precise = [usd('1e1000'), usd('1e-1000')];
        expect(() => precise[0].add(precise[1])).toThrow(ResultTooLargeError);
        expect(() => mint.sum(precise)).toThrow(ResultTooLargeError);
      });

      it('works destructured', () => {
        const { sum } = mint;
        expect(sum([usd('1')]).amount).toBe('1.00');
      });
    });

    it('min returns the smallest value', () => {
      const [a, b, c] = [usd('1'), usd('-2'), usd('3')];
      expect(mint.min([a, b, c]).equals(b)).toBe(true);
      expect(mint.min([Money('0.6', 'XB5'), Money('0.8', 'XB5')]).amount).toBe(
        '0.6'
      );
    });

    it('max returns the largest value', () => {
      const [a, b, c] = [usd('1'), usd('-2'), usd('3')];
      expect(mint.max([a, b, c]).equals(c)).toBe(true);
      expect(mint.max([Money('0.6', 'XB5'), Money('0.8', 'XB5')]).amount).toBe(
        '0.8'
      );
    });

    describe.each(['min', 'max'] as const)('%s', (name) => {
      function pick(...list: ReturnType<typeof usd>[]) {
        return mint[name](list);
      }

      it('returns an equal Money for one item', () => {
        const a = usd('1');
        expect(pick(a).equals(a)).toBe(true);
      });

      it('keeps the first of equal values', () => {
        const [a, b] = [usd('1'), usd('1.00')];
        expect(pick(a, b).amount).toBe('1.00');
        const z = usd('0');
        expect(pick(z, a, b).amount).toBe(name === 'min' ? '0.00' : '1.00');
      });

      it('throws RangeError for an empty list', () => {
        const message = `${name}() needs at least one Money`;
        expect(() => mint[name]([], 'CAD')).toThrow(new RangeError(message));
        expect(() => withDefault[name]([])).toThrow(RangeError);
        expect(() => mint[name]([])).toThrow(RangeError);
        expect(() => mint[name](new Set())).toThrow(RangeError);
        expect(() => mint[name]([], 'EUR')).toThrow(UnknownCurrencyError);
      });

      it('accepts any iterable, such as a generator', () => {
        function* items() {
          yield usd('1');
          yield usd('2');
        }
        expect(mint[name](items()).amount).toBe(
          name === 'min' ? '1.00' : '2.00'
        );
        expect(mint[name](new Set([usd('4')])).amount).toBe('4.00');
      });

      it('rejects mixed currencies and non-Money', () => {
        expect(() => pick(usd('1'), Money('1', 'CAD'))).toThrow(
          CurrencyMismatchError
        );
        expect(() => mint[name]([usd('1')], 'CAD')).toThrow(
          CurrencyMismatchError
        );
        expect(() => pick(1 as never)).toThrow(TypeError);
        expect(() => pick(usd('1'), 1 as never)).toThrow(TypeError);
        expect(() => mint[name](usd('1') as never)).toThrow(TypeError);
      });

      it('throws a clear TypeError for Money spread as arguments', () => {
        const message = /take an iterable of Money/;
        expect(() => mint[name](usd('1') as never, usd('2') as never)).toThrow(
          message
        );
        expect(() => mint[name]({} as never)).toThrow(message);
      });

      it('returns Money of this Mint, also for Money from another Mint', () => {
        const other = new Mint({
          currencies: { USD },
          roundingMode: 'trunc',
        });
        const one = other.Money('0.005', 'USD');
        const result = mint[name]([one]);
        expect(result).not.toBe(one);
        // this Mint rounds with halfExpand
        expect(result.round().toMinor()).toBe(1n);
        const five = other.Money('5', 'USD');
        expect(pick(usd('1'), five).amount).toBe(
          name === 'min' ? '1.00' : '5.00'
        );
      });

      it('rejects Money whose code this Mint defines differently', () => {
        const other = new Mint({
          currencies: { USD: { isoCode: 'USD', exponent: 3 } },
        });
        expect(() => pick(other.Money('1', 'USD'))).toThrow(
          CurrencyMismatchError
        );
      });

      it('works destructured', () => {
        const fn = mint[name];
        expect(fn([usd('1')]).amount).toBe('1.00');
      });
    });
  });
});
