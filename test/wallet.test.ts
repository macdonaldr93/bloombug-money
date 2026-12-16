import {
  CAD,
  currencies,
  Exchange,
  InvalidAmountError,
  ISK,
  Mint,
  StaticRateProvider,
  USD,
} from '../src';

describe('wallet', () => {
  const { Money } = new Mint({
    currencies,
    defaultCurrency: USD,
    defaultLocale: 'en-US',
  });
  const exchange = new Exchange(
    new StaticRateProvider({
      USD: { CAD: '1.3475', ISK: '136.92' },
      CAD: { USD: '0.7421' },
      ISK: { USD: '0.0073' },
    })
  );

  it('adds and spends money across currencies', () => {
    let wallet = Money(0);
    expect(wallet.toString()).toBe('$0.00');

    const payment1 = Money('10');
    expect(payment1.toString()).toBe('$10.00');

    wallet = wallet.add(payment1);
    expect(wallet.toString()).toBe('$10.00');

    const payment2 = Money('20', CAD);
    expect(payment2.toString()).toBe('CA$20.00');
    const payment2InUsd = exchange.convert(payment2, USD);
    expect(payment2InUsd.amount).toBe('14.842');
    expect(payment2InUsd.toString()).toBe('$14.84');

    wallet = wallet.add(payment2InUsd);
    expect(wallet.toString()).toBe('$24.84');

    const spending = Money('1000', ISK);
    expect(spending.toString()).toBe('ISK\u00a01,000');
    const spendingInUsd = exchange.convert(spending, USD);
    expect(spendingInUsd.toString()).toBe('$7.30');

    wallet = wallet.subtract(spendingInUsd);
    expect(wallet.amount).toBe('17.542');
    expect(wallet.toString()).toBe('$17.54');
    expect(wallet.round().amount).toBe('17.54');
  });

  it('computes a usage fee from Shopify order totals', () => {
    const orders = ['173.05', '239.58', '138.00'].map((amount) =>
      Money(amount, 'USD')
    );
    const usage = orders
      .reduce((sum, order) => sum.add(order), Money(0, 'USD'))
      .multiply('0.03');

    expect(usage.amount).toBe('16.5189');
    expect(() => usage.toMinor()).toThrow(InvalidAmountError);
    expect(usage.round().toMinor()).toBe(1652n);
    expect(usage.round().amount).toBe('16.52');
    expect(usage.currency).toBe(USD);
  });
});
