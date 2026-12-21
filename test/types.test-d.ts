import * as library from '@bloombug/money';
import {
  type AllocationStrategy,
  type Currency,
  CurrencyMismatchError,
  Exchange,
  Mint,
  type Money,
  type MoneyV2,
  type RoundingMode,
  type Scalar,
  StaticRateProvider,
  UnknownCurrencyError,
  USD,
} from '@bloombug/money';
import * as app from './fixtures/money';

const mint = new Mint({ currencies: { USD }, defaultCurrency: USD });
const price = mint.Money('19.99');

describe('Money', () => {
  it('is exported as a type only', () => {
    expectTypeOf(price).toEqualTypeOf<Money>();
    // @ts-expect-error Money has no runtime export; use isMoney().
    expectTypeOf(library.Money).toBeAny();
  });

  it('takes a currency as a code or a Currency', () => {
    expectTypeOf(mint.Money).parameter(0).toEqualTypeOf<Scalar>();
    expectTypeOf(mint.Money)
      .parameter(1)
      .toEqualTypeOf<Currency | string | undefined>();
    // @ts-expect-error A numeric ISO code is not a currency.
    mint.Money('1', 840);
  });

  it('takes plain amounts, not Money, as factors and divisors', () => {
    expectTypeOf<Scalar>().toEqualTypeOf<string | number | bigint>();
    // @ts-expect-error Use ratio() to divide money by money.
    price.divide(price);
    // @ts-expect-error add() takes Money, not a number.
    price.add(1);
  });

  it('returns the documented types', () => {
    expectTypeOf(price.amount).toEqualTypeOf<string>();
    expectTypeOf(price.currency).toEqualTypeOf<Currency>();
    expectTypeOf(price.add(price)).toEqualTypeOf<Money>();
    expectTypeOf(price.compare(price)).toEqualTypeOf<-1 | 0 | 1>();
    expectTypeOf(price.ratio(price)).toEqualTypeOf<string>();
    expectTypeOf(price.toMinor()).toEqualTypeOf<bigint>();
    expectTypeOf(price.toJSON()).toEqualTypeOf<MoneyV2>();
    expectTypeOf(price.split(3)).toEqualTypeOf<Money[]>();
    expectTypeOf(price.allocate([1, 2])).toEqualTypeOf<Money[]>();
    const weights = [70, 30] as const;
    expectTypeOf(price.allocate(weights)).toEqualTypeOf<Money[]>();
    expectTypeOf(price.format()).toEqualTypeOf<string>();
    expectTypeOf(price.formatToParts()).toEqualTypeOf<
      Intl.NumberFormatPart[]
    >();
  });
});

describe('An app module', () => {
  it('exports Money as both the factory and the type', () => {
    const total: app.Money = app.Money('1');
    expectTypeOf(total).toEqualTypeOf<Money>();
    expectTypeOf(app.fromMinor(100)).toEqualTypeOf<app.Money>();
    expectTypeOf(app.fromJSON).returns.toEqualTypeOf<app.Money>();
  });
});

describe('Mint', () => {
  it('returns Money from sum, min and max', () => {
    expectTypeOf(mint.sum([price])).toEqualTypeOf<Money>();
    expectTypeOf(mint.min([price])).toEqualTypeOf<Money>();
    expectTypeOf(mint.max(new Set([price]))).toEqualTypeOf<Money>();
    // @ts-expect-error min() takes an iterable, not Money arguments.
    mint.min(price, price);
  });

  it('returns a Money formatter', () => {
    expectTypeOf(mint.formatter()).toEqualTypeOf<(money: Money) => string>();
  });

  it('reads MoneyV2', () => {
    expectTypeOf(mint.fromJSON).parameter(0).toEqualTypeOf<MoneyV2>();
    // @ts-expect-error Both fields are required.
    mint.fromJSON({ amount: '1' });
  });
});

describe('MoneyV2', () => {
  it('is a decimal string amount and a currency code', () => {
    expectTypeOf<MoneyV2>().toEqualTypeOf<{
      amount: string;
      currencyCode: string;
    }>();
  });
});

describe('RoundingMode and AllocationStrategy', () => {
  it('are unions of the documented names', () => {
    expectTypeOf<RoundingMode>().toEqualTypeOf<
      | 'ceil'
      | 'floor'
      | 'expand'
      | 'trunc'
      | 'halfCeil'
      | 'halfFloor'
      | 'halfExpand'
      | 'halfTrunc'
      | 'halfEven'
    >();
    expectTypeOf<AllocationStrategy>().toEqualTypeOf<
      'roundRobin' | 'roundRobinReverse' | 'nearest'
    >();
    // @ts-expect-error Not a rounding mode.
    price.round('bankers');
    // @ts-expect-error Not an allocation strategy.
    price.split(2, { strategy: 'random' });
  });
});

describe('Exchange and errors', () => {
  it('convert Money to Money', () => {
    const exchange = new Exchange(new StaticRateProvider({}));
    expectTypeOf(exchange.convert(price, 'EUR')).toEqualTypeOf<Money>();
  });

  it('expose their documented fields', () => {
    expectTypeOf<CurrencyMismatchError['left']>().toEqualTypeOf<string>();
    expectTypeOf<CurrencyMismatchError['detail']>().toEqualTypeOf<
      string | undefined
    >();
    expectTypeOf<UnknownCurrencyError['code']>().toEqualTypeOf<string>();
  });
});
