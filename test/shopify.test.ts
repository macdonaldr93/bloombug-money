import {
  CAD,
  CurrencyMismatchError,
  currencies,
  InvalidAmountError,
  Mint,
  type MoneyV2,
  USD,
} from '../src';
import { cart, moneyV2, restOrder } from './fixtures/shopify';

const mint = new Mint({ currencies, defaultLocale: 'en-US' });

describe('GraphQL MoneyV2', () => {
  it('parses the amount exactly, keeping extra digits', () => {
    const money = mint.fromMoneyV2(moneyV2);
    expect(money.amount).toBe('29.999');
    expect(money.currency).toBe(USD);
  });

  it('rounds only when asked', () => {
    const money = mint.fromMoneyV2(moneyV2);
    expect(money.round().amount).toBe('30.00');
    expect(money.round().toMinor()).toBe(3000n);
    expect(() => money.toMinor()).toThrow(InvalidAmountError);
  });

  it('round-trips through toJSON', () => {
    const money = mint.fromMoneyV2(moneyV2);
    expect(money.toJSON()).toEqual(moneyV2);
    expect(
      mint.fromJSON(JSON.parse(JSON.stringify(money)) as MoneyV2).equals(money)
    ).toBe(true);
  });
});

describe('REST Admin Order *_set', () => {
  const { shop_money, presentment_money } = restOrder.total_price_set;
  const shop = mint.Money(shop_money.amount, shop_money.currency_code);
  const presentment = mint.fromMoneyV2({
    amount: presentment_money.amount,
    currencyCode: presentment_money.currency_code,
  });

  it('reads shop and presentment money in their own currencies', () => {
    expect(shop.currency).toBe(CAD);
    expect(shop.amount).toBe(restOrder.total_price);
    expect(presentment.currency).toBe(USD);
    expect(presentment.amount).toBe('30.55');
  });

  it('never combines shop and presentment money', () => {
    expect(() => shop.add(presentment)).toThrow(CurrencyMismatchError);
    expect(() => shop.subtract(presentment)).toThrow(CurrencyMismatchError);
    expect(() => shop.compare(presentment)).toThrow(CurrencyMismatchError);
    expect(shop.equals(presentment)).toBe(false);
  });

  it('combines them once converted', () => {
    const inCad = presentment.convert('CAD', '1.3542');
    expect(inCad.currency).toBe(CAD);
    expect(shop.add(inCad).round().amount).toBe('82.74');
  });

  it('serialises to MoneyV2, not the REST shape', () => {
    expect(shop.toJSON()).toEqual({ amount: '41.37', currencyCode: 'CAD' });
  });
});

describe('Ajax cart.js', () => {
  const cad = new Mint({ currencies, defaultCurrency: cart.currency });

  it('sums line totals to the cart total', () => {
    const total = cart.items
      .map((item) => cad.fromMinor(item.price).multiply(item.quantity))
      .reduce((sum, line) => sum.add(line), cad.Money(0));
    expect(total.equals(cad.fromMinor(cart.total_price))).toBe(true);
    expect(total.amount).toBe('29.25');
    expect(total.toMinor()).toBe(BigInt(cart.total_price));
  });

  it('matches each line_price', () => {
    for (const item of cart.items) {
      const line = cad.fromMinor(item.price).multiply(item.quantity);
      expect(line.toMinor()).toBe(BigInt(item.line_price));
    }
  });

  it('round-trips the total through toJSON', () => {
    const total = cad.fromMinor(cart.total_price);
    expect(total.toJSON()).toEqual({ amount: '29.25', currencyCode: 'CAD' });
    expect(cad.fromJSON(total.toJSON()).equals(total)).toBe(true);
  });
});
