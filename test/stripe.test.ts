import {
  type Currency,
  currencies,
  InvalidAmountError,
  ISK,
  JPY,
  Mint,
  type Money,
  UnknownCurrencyError,
  USD,
} from '../src';
import {
  balanceTransactionEur,
  balanceTransactionJpy,
  charge,
  chargeEur,
  chargeJpy,
  checkoutSession,
  paymentIntentIsk,
  paymentIntentJpy,
  paymentIntentSucceeded,
  paymentIntentUsd,
  priceLicensed,
  priceMetered,
  refunds,
} from './fixtures/stripe';

const mint = new Mint({ currencies, defaultLocale: 'en-US' });

interface StripeAmount {
  amount: number;
  currency: string;
}

function fromStripe({ amount, currency }: StripeAmount): Money {
  return mint.fromMinor(amount, currency);
}

/** Same as the toStripe() helper in docs/INTEGRATIONS.md. */
function toStripe(money: Money): StripeAmount {
  const amount = Number(money.toMinor());
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`${money.amount} is too large to send as a number`);
  }
  return { amount, currency: money.currency.isoCode.toLowerCase() };
}

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}

/** Stripe's exchange_rate maps minor units to minor units; convert() takes whole units. */
function convertStripe(source: Money, to: Currency, exchangeRate: number) {
  return source
    .convert(to, exchangeRate)
    .multiply(10 ** source.currency.exponent)
    .divide(10 ** to.exponent);
}

describe('reading Stripe amounts', () => {
  it('reads minor units in the currency of the payload', () => {
    const usd = fromStripe(paymentIntentUsd);
    expect(usd.currency).toBe(USD);
    expect(usd.amount).toBe('19.99');
    expect(usd.format()).toBe('$19.99');

    const jpy = fromStripe(paymentIntentJpy);
    expect(jpy.currency).toBe(JPY);
    expect(jpy.amount).toBe('500');
    expect(jpy.format()).toBe('¥500');
  });

  it('reads the lowercase code Stripe sends as the registered currency', () => {
    const money = mint.fromMinor(
      paymentIntentUsd.amount,
      paymentIntentUsd.currency
    );
    expect(paymentIntentUsd.currency).toBe('usd');
    expect(money.currency).toBe(USD);
    expect(money.toJSON()).toEqual({ amount: '19.99', currencyCode: 'USD' });
  });

  it('reports an unregistered code as Stripe sent it', () => {
    const error = thrown(() => fromStripe({ amount: 100, currency: 'xyz' }));
    expect(error).toBeInstanceOf(UnknownCurrencyError);
    expect((error as UnknownCurrencyError).code).toBe('xyz');
  });

  it('reads the PaymentIntent inside a webhook event', () => {
    expect(paymentIntentSucceeded.type).toBe('payment_intent.succeeded');
    const intent = paymentIntentSucceeded.data.object;
    const received = fromStripe({
      amount: intent.amount_received,
      currency: intent.currency,
    });
    expect(received.equals(fromStripe(intent))).toBe(true);
    expect(received.format()).toBe('$19.99');
  });
});

describe('writing Stripe amounts', () => {
  it('writes minor units and a lowercase code', () => {
    expect(toStripe(mint.Money('19.99', 'USD'))).toEqual({
      amount: 1999,
      currency: 'usd',
    });
    expect(toStripe(mint.Money('500', 'JPY'))).toEqual({
      amount: 500,
      currency: 'jpy',
    });
  });

  it('refuses an amount that is not whole minor units until rounded', () => {
    const price = mint.Money('1.005', 'USD');
    expect(() => toStripe(price)).toThrow(InvalidAmountError);
    expect(toStripe(price.round())).toEqual({ amount: 101, currency: 'usd' });
  });

  it('round-trips Stripe payloads', () => {
    const payloads: StripeAmount[] = [
      paymentIntentUsd,
      paymentIntentJpy,
      charge,
      ...refunds,
      { amount: checkoutSession.amount_total, currency: 'usd' },
      balanceTransactionEur,
    ];
    for (const { amount, currency } of payloads) {
      expect(toStripe(fromStripe({ amount, currency }))).toEqual({
        amount,
        currency,
      });
    }
  });
});

describe('unsafe integers', () => {
  it('rejects a minor amount past Number.MAX_SAFE_INTEGER', () => {
    const amount = Number.MAX_SAFE_INTEGER + 2;
    expect(() => fromStripe({ amount, currency: 'usd' })).toThrow(
      InvalidAmountError
    );
  });

  it('refuses to send an amount that would not survive as a number', () => {
    const huge = mint.Money('100000000000000', 'USD');
    expect(huge.toMinor()).toBe(10_000_000_000_000_000n);
    expect(() => toStripe(huge)).toThrow(RangeError);
  });
});

describe('Charge and Refund', () => {
  it('leaves amount minus amount_refunded to refund', () => {
    const remaining = fromStripe(charge).subtract(
      fromStripe({ amount: charge.amount_refunded, currency: charge.currency })
    );
    expect(remaining.amount).toBe('35.00');
    expect(toStripe(remaining).amount).toBe(3500);
  });

  it('adds the refunds up to amount_refunded', () => {
    const refunded = mint.sum(refunds.map(fromStripe), 'USD');
    expect(refunded.toMinor()).toBe(BigInt(charge.amount_refunded));
    expect(refunded.lte(fromStripe(charge))).toBe(true);
  });
});

describe('Checkout Session', () => {
  const { currency, total_details, line_items } = checkoutSession;
  const read = (amount: number) => fromStripe({ amount, currency });

  it('totals subtotal - discount + shipping + tax', () => {
    const total = read(checkoutSession.amount_subtotal)
      .subtract(read(total_details.amount_discount))
      .add(read(total_details.amount_shipping))
      .add(read(total_details.amount_tax));
    expect(total.equals(read(checkoutSession.amount_total))).toBe(true);
    expect(total.format()).toBe('$49.15');
  });

  it('matches each line to quantity × unit_amount', () => {
    for (const line of line_items.data) {
      const subtotal = read(line.price.unit_amount).multiply(line.quantity);
      expect(toStripe(subtotal).amount).toBe(line.amount_subtotal);
    }
  });

  it('allocates the session discount across lines without losing a cent', () => {
    const parts = read(total_details.amount_discount).allocate(
      line_items.data.map((line) => line.amount_subtotal)
    );
    expect(parts.map((part) => toStripe(part).amount)).toEqual(
      line_items.data.map((line) => line.amount_discount)
    );
  });

  it('allocates the session tax across lines so the parts sum to the total', () => {
    const tax = read(total_details.amount_tax);
    const taxable = line_items.data.map(
      (line) => line.amount_subtotal - line.amount_discount
    );
    // $3.65 by 2:1 is 243.33… and 121.67… cents; the leftover cent goes first by default.
    const parts = tax.allocate(taxable);
    expect(parts.map((part) => part.toMinor())).toEqual([244n, 121n]);
    expect(mint.sum(parts, 'USD').equals(tax)).toBe(true);

    // 'nearest' gives it to the largest remainder, matching each line's amount_tax.
    const nearest = tax.allocate(taxable, { strategy: 'nearest' });
    expect(nearest.map((part) => toStripe(part).amount)).toEqual(
      line_items.data.map((line) => line.amount_tax)
    );
    expect(mint.sum(nearest, 'USD').equals(tax)).toBe(true);
  });
});

describe('Price', () => {
  it('reads unit_amount as whole minor units', () => {
    const seat = fromStripe({
      amount: priceLicensed.unit_amount,
      currency: priceLicensed.currency,
    });
    expect(seat.format()).toBe('$10.00');
  });

  it('reads a fractional unit_amount_decimal as major units, not with fromMinor', () => {
    const { unit_amount_decimal, currency } = priceMetered;
    expect(() => mint.fromMinor(unit_amount_decimal, 'USD')).toThrow(
      InvalidAmountError
    );

    const perCall = mint.Money(unit_amount_decimal, 'USD').multiply('0.01');
    expect(perCall.amount).toBe('0.0042');

    const usage = perCall.multiply(1250);
    expect(usage.amount).toBe('5.25');
    expect(toStripe(usage.round())).toEqual({ amount: 525, currency });
  });
});

describe('Balance transaction', () => {
  it('nets the fee out of the amount', () => {
    for (const txn of [balanceTransactionEur, balanceTransactionJpy]) {
      const { currency } = txn;
      const net = fromStripe(txn).subtract(
        fromStripe({ amount: txn.fee, currency })
      );
      expect(toStripe(net)).toEqual({ amount: txn.net, currency });
    }
  });

  it('adds fee_details up to the fee', () => {
    const fees = mint.sum(
      balanceTransactionEur.fee_details.map(fromStripe),
      'USD'
    );
    expect(toStripe(fees).amount).toBe(balanceTransactionEur.fee);
  });

  it('converts the source charge with exchange_rate between two-decimal currencies', () => {
    const settled = convertStripe(
      fromStripe(chargeEur),
      USD,
      balanceTransactionEur.exchange_rate
    );
    expect(settled.equals(fromStripe(balanceTransactionEur))).toBe(true);
  });

  it('scales exchange_rate when the minor units differ', () => {
    const source = fromStripe(chargeJpy);
    // 0.64 is cents per yen: as a whole-unit rate it would turn ¥1,000 into $640.
    expect(
      source.convert(USD, balanceTransactionJpy.exchange_rate).amount
    ).toBe('640.00');
    const settled = convertStripe(
      source,
      USD,
      balanceTransactionJpy.exchange_rate
    );
    expect(settled.amount).toBe('6.40');
    expect(toStripe(settled).amount).toBe(balanceTransactionJpy.amount);
  });
});

describe('ISK, which Stripe writes with two decimals', () => {
  it('needs the minor amount divided by 100 on the way in', () => {
    // Read naively, 50000 is 50,000 krónur.
    expect(fromStripe(paymentIntentIsk).amount).toBe('50000');

    const kronur = mint.fromMinor(
      BigInt(paymentIntentIsk.amount) / 100n,
      paymentIntentIsk.currency
    );
    expect(kronur.currency).toBe(ISK);
    expect(kronur.amount).toBe('500');
  });

  it('needs toMinor() multiplied by 100 on the way out', () => {
    const kronur = mint.Money('500', 'ISK');
    expect(kronur.toMinor()).toBe(500n);
    expect(toStripe(kronur).amount).toBe(500);
    expect(Number(kronur.toMinor() * 100n)).toBe(paymentIntentIsk.amount);
  });
});
