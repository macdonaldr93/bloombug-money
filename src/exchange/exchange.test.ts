import { Big } from 'bigdecimal.js';
import { CAD, ISK, JPY, USD } from '../currencies';
import type { Currency } from '../currency';
import { Mint } from '../mint/index';

describe('Exchange', () => {
  const currencies = { CAD, JPY, USD };
  // ISO lists MRU and MGA with two decimal minor units; these model the
  // traditional fifth-unit subdivisions to exercise non-decimal bases.
  const MRU: Currency = { isoCode: 'MRU', exponent: 1, base: 5 };
  const MGA: Currency = { isoCode: 'MGA', exponent: 1, base: 5 };

  it('adds the rate as number', () => {
    const { exchange } = new Mint({ currencies });

    exchange.addRate(USD, CAD, 1.26);
    const rate = exchange.getRate(USD, CAD);

    expect(rate.toString()).toEqual('1.26');
  });

  it('adds the rate as string', () => {
    const { exchange } = new Mint({ currencies });

    exchange.addRate(USD, CAD, '1.26');
    const rate = exchange.getRate(USD, CAD);

    expect(rate.toString()).toEqual('1.26');
  });

  it('adds the rate as bigint', () => {
    const { exchange } = new Mint({ currencies });

    exchange.addRate(USD, CAD, BigInt(2));
    const rate = exchange.getRate(USD, CAD);

    expect(rate.toString()).toEqual('2');
  });

  it('adds the rate as BigDecimal', () => {
    const { exchange } = new Mint({ currencies });

    exchange.addRate(USD, CAD, Big(1.26));
    const rate = exchange.getRate(USD, CAD);

    expect(rate.toString()).toEqual('1.26');
  });

  describe('convert()', () => {
    it('returns expected money', () => {
      const { exchange, Money } = new Mint({
        currencies,
        defaultLocale: 'en-US',
      });
      const money = exchange.convert(Money(100, USD), USD);

      expect(money.toString()).toEqual('$1.00');
    });

    it('returns expected money with exchange rate', () => {
      const { exchange, Money } = new Mint({
        currencies,
        defaultLocale: 'en-US',
      });

      exchange.addRate(CAD, USD, 0.74);

      const money = exchange.convert(Money(3599, CAD), USD);

      expect(money.toString()).toEqual('$26.63');
    });

    it('returns expected money with different exponents', () => {
      const { exchange, Money } = new Mint({
        currencies,
        defaultLocale: 'en-US',
      });

      exchange.addRate(USD, ISK, 136.92);
      exchange.addRate(ISK, USD, 0.0073);

      const money = exchange.convert(Money(3599, ISK), USD);

      expect(money.toString()).toEqual('$26.27');
    });

    it('returns expected money with different base', () => {
      const { exchange, Money } = new Mint({
        currencies: { ...currencies, MRU },
        defaultLocale: 'en-US',
      });

      exchange.addRate(USD, MRU, '39.55');
      exchange.addRate(MRU, USD, '0.0253');

      const usd = exchange.convert(Money(3599, MRU), USD); // 719.8 MRU
      expect(usd.toMinorUnit()).toBe(1821);
      expect(usd.toString()).toEqual('$18.21');

      const mru = exchange.convert(Money(100, USD), MRU); // $1.00
      expect(mru.toNumber()).toBe(39.55);
    });

    it('converts between currencies with different exponents', () => {
      const { exchange, Money } = new Mint({ currencies });

      exchange.addRate(USD, JPY, '150');

      expect(exchange.convert(Money(10000, USD), JPY).toMinorUnit()).toBe(
        15000
      );
    });

    it('converts from a currency without minor units', () => {
      const { exchange, Money } = new Mint({ currencies });

      exchange.addRate(JPY, USD, '0.0066');

      expect(exchange.convert(Money(1000, JPY), USD).toMinorUnit()).toBe(660);
    });

    it('converts between currencies with the same non-decimal base', () => {
      const { exchange, Money } = new Mint({
        currencies: { ...currencies, MGA, MRU },
      });

      exchange.addRate(MRU, MGA, '115');

      expect(exchange.convert(Money(3, MRU), MGA).toMinorUnit()).toBe(345);
    });

    it('converts without losing precision', () => {
      const { exchange, Money } = new Mint({ currencies });

      exchange.addRate(USD, CAD, '1.3333333333333333333');

      const money = Money('123456789012345.67', USD);
      const converted = exchange.convert(money, CAD);
      const expected = money.amount.multiply(exchange.getRate(USD, CAD));

      expect(converted.amount.compareTo(expected)).toBe(0);
    });

    it('rounds to the math context when the division does not terminate', () => {
      const XTB = { isoCode: 'XTB', base: 3, exponent: 1 };
      const { exchange, Money } = new Mint({
        currencies: { ...currencies, XTB },
      });

      exchange.addRate(XTB, USD, '1');

      const converted = exchange.convert(Money(1, XTB), USD);

      expect(converted.amount.toString()).toEqual('33.33333333333333');
    });

    it('throws if rate is unknown', () => {
      const { exchange, Money } = new Mint({ currencies });

      expect(() => exchange.convert(Money(100, USD), CAD)).toThrow(
        "No conversion rate known for 'USD' -> 'CAD'"
      );
    });
  });
});
