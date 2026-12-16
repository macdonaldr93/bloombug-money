import { BHD, CAD, JPY, USD } from './currencies';
import type { Currency } from './currency';
import {
  InvalidAmountError,
  MissingCurrencyError,
  MoneyError,
  UnknownCurrencyError,
} from './errors';
import { Mint } from './mint';

const currencies = { USD, CAD, JPY, BHD };

describe('Mint', () => {
  describe('constructor', () => {
    it('needs at least one currency', () => {
      expect(() => new Mint({ currencies: {} })).toThrow(MoneyError);
    });

    it('rejects a currency registered under another code', () => {
      expect(
        () => new Mint({ currencies: { USD: { isoCode: 'CAD', exponent: 2 } } })
      ).toThrow(MoneyError);
    });

    it('rejects a precision below 1', () => {
      expect(() => new Mint({ currencies, precision: 0 })).toThrow(MoneyError);
    });

    it('rejects an unknown rounding mode', () => {
      expect(
        () => new Mint({ currencies, roundingMode: 'nope' as never })
      ).toThrow(MoneyError);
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

    it('is frozen', () => {
      expect(Object.isFrozen(new Mint({ currencies }))).toBe(true);
    });
  });

  describe('currency validation', () => {
    const make = (currency: Currency) =>
      new Mint({ currencies: { [currency.isoCode]: currency } });

    it('rejects codes with odd characters', () => {
      expect(() => make({ isoCode: 'X->Y', exponent: 2 })).toThrow(MoneyError);
    });

    it('rejects a base whose minor units do not terminate in decimal', () => {
      expect(() => make({ isoCode: 'XTS', exponent: 1, base: 3 })).toThrow(
        MoneyError
      );
    });

    it('accepts base 5', () => {
      expect(() =>
        make({ isoCode: 'MRU', exponent: 1, base: 5 })
      ).not.toThrow();
    });
  });

  describe('Money', () => {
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
  });

  describe('precision', () => {
    const mint = new Mint({ currencies, precision: 5 });

    it('never truncates fromMinor', () => {
      expect(mint.fromMinor(1234567, 'USD').amount).toBe('12345.67');
    });

    it('never truncates Money', () => {
      expect(mint.Money('123456789.123', 'USD').amount).toBe('123456789.123');
    });
  });

  describe('fromMinor', () => {
    const mint = new Mint({ currencies });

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

    it('handles non-decimal minor units', () => {
      const MRU: Currency = { isoCode: 'MRU', exponent: 1, base: 5 };
      const ouguiya = new Mint({ currencies: { MRU } });
      expect(ouguiya.fromMinor(3, MRU).amount).toBe('0.6');
    });
  });

  describe('fromMoneyV2', () => {
    const mint = new Mint({ currencies });

    it('keeps every digit', () => {
      expect(
        mint.fromMoneyV2({ amount: '29.999', currencyCode: 'USD' }).amount
      ).toBe('29.999');
    });

    it('rejects things that are not MoneyV2', () => {
      expect(() => mint.fromMoneyV2(null as never)).toThrow(InvalidAmountError);
    });

    it('is the same function as fromJSON', () => {
      expect(mint.fromJSON).toBe(mint.fromMoneyV2);
    });
  });
});
