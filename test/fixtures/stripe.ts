/**
 * Payload shapes as Stripe documents them (docs.stripe.com/api), trimmed to
 * the money fields. Ids are made up.
 * - Amounts are integers in the currency's minor unit (1999 for $19.99, 500 for ¥500).
 * - Currency codes are lowercase ISO 4217.
 * - ISK and UGX have no minor unit in ISO 4217, but Stripe still writes them as
 *   two-decimal amounts ending in 00 (5 ISK is 500).
 * - Price `unit_amount_decimal` is a decimal string in minor units, up to 12 places.
 * - Balance transaction `exchange_rate` is a number that maps the source amount
 *   to the balance amount, both in minor units.
 */

/** PaymentIntent in a two-decimal currency. */
export const paymentIntentUsd = {
  id: 'pi_3QtestUsd0a1b2c3d4e5f6g7',
  object: 'payment_intent',
  amount: 1999,
  amount_capturable: 0,
  amount_received: 1999,
  currency: 'usd',
  status: 'succeeded',
} as const;

/** PaymentIntent in a zero-decimal currency: 500 is ¥500. */
export const paymentIntentJpy = {
  id: 'pi_3QtestJpy0a1b2c3d4e5f6g7',
  object: 'payment_intent',
  amount: 500,
  amount_capturable: 0,
  amount_received: 500,
  currency: 'jpy',
  status: 'succeeded',
} as const;

/** PaymentIntent in ISK: 50000 is 500 krónur, not 50,000. */
export const paymentIntentIsk = {
  id: 'pi_3QtestIsk0a1b2c3d4e5f6g7',
  object: 'payment_intent',
  amount: 50000,
  amount_capturable: 0,
  amount_received: 50000,
  currency: 'isk',
  status: 'succeeded',
} as const;

/** Charge with a partial refund: `refunded` stays false until it's refunded in full. */
export const charge = {
  id: 'ch_3QtestChg0a1b2c3d4e5f6g7',
  object: 'charge',
  amount: 5000,
  amount_captured: 5000,
  amount_refunded: 1500,
  refunded: false,
  currency: 'usd',
  payment_intent: 'pi_3QtestChg0a1b2c3d4e5f6g7',
  balance_transaction: 'txn_3QtestChg0a1b2c3d4e5f6',
} as const;

/** The refunds that make up `charge.amount_refunded`. */
export const refunds = [
  {
    id: 're_3QtestRe10a1b2c3d4e5f6g7',
    object: 'refund',
    amount: 1000,
    charge: charge.id,
    currency: 'usd',
    payment_intent: charge.payment_intent,
    status: 'succeeded',
  },
  {
    id: 're_3QtestRe20a1b2c3d4e5f6g7',
    object: 'refund',
    amount: 500,
    charge: charge.id,
    currency: 'usd',
    payment_intent: charge.payment_intent,
    status: 'succeeded',
  },
] as const;

/** Checkout Session with `line_items` expanded; shipping is untaxed. */
export const checkoutSession = {
  id: 'cs_test_a1QtestSession0a1b2c3d4e5f6g7',
  object: 'checkout.session',
  amount_subtotal: 4500,
  amount_total: 4915,
  currency: 'usd',
  total_details: {
    amount_discount: 450,
    amount_shipping: 500,
    amount_tax: 365,
  },
  line_items: {
    object: 'list',
    data: [
      {
        id: 'li_1QtestLine10a1b2c3d4e5f6',
        object: 'item',
        amount_discount: 300,
        amount_subtotal: 3000,
        amount_tax: 243,
        amount_total: 2943,
        currency: 'usd',
        description: 'Tote bag',
        quantity: 2,
        price: {
          id: 'price_1QtestTote0a1b2c3d4e5',
          object: 'price',
          currency: 'usd',
          unit_amount: 1500,
          unit_amount_decimal: '1500',
        },
      },
      {
        id: 'li_1QtestLine20a1b2c3d4e5f6',
        object: 'item',
        amount_discount: 150,
        amount_subtotal: 1500,
        amount_tax: 122,
        amount_total: 1472,
        currency: 'usd',
        description: 'Enamel pin',
        quantity: 1,
        price: {
          id: 'price_1QtestPin00a1b2c3d4e5',
          object: 'price',
          currency: 'usd',
          unit_amount: 1500,
          unit_amount_decimal: '1500',
        },
      },
    ],
    has_more: false,
    url: '/v1/checkout/sessions/cs_test_a1QtestSession0a1b2c3d4e5f6g7/line_items',
  },
} as const;

/** Licensed Price in whole cents. */
export const priceLicensed = {
  id: 'price_1QtestSeat0a1b2c3d4e5',
  object: 'price',
  billing_scheme: 'per_unit',
  currency: 'usd',
  recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  unit_amount: 1000,
  unit_amount_decimal: '1000',
} as const;

/** Metered Price at 0.42 cents per unit, which has no whole-cent `unit_amount`. */
export const priceMetered = {
  id: 'price_1QtestCall0a1b2c3d4e5',
  object: 'price',
  billing_scheme: 'per_unit',
  currency: 'usd',
  recurring: { interval: 'month', interval_count: 1, usage_type: 'metered' },
  unit_amount: null,
  unit_amount_decimal: '0.42',
} as const;

/** Balance transaction for a €10.00 charge settled in USD at 1.234. */
export const balanceTransactionEur = {
  id: 'txn_3QtestEur0a1b2c3d4e5f6g',
  object: 'balance_transaction',
  amount: 1234,
  currency: 'usd',
  exchange_rate: 1.234,
  fee: 66,
  fee_details: [
    {
      amount: 66,
      application: null,
      currency: 'usd',
      description: 'Stripe processing fees',
      type: 'stripe_fee',
    },
  ],
  net: 1168,
  source: 'ch_3QtestEur0a1b2c3d4e5f6g7',
  status: 'available',
  type: 'charge',
} as const;

/** The charge behind `balanceTransactionEur`, in the customer's currency. */
export const chargeEur = { amount: 1000, currency: 'eur' } as const;

/** Balance transaction for a ¥1,000 charge settled in USD: 0.64 is cents per yen. */
export const balanceTransactionJpy = {
  id: 'txn_3QtestJpy0a1b2c3d4e5f6g',
  object: 'balance_transaction',
  amount: 640,
  currency: 'usd',
  exchange_rate: 0.64,
  fee: 49,
  net: 591,
  source: 'ch_3QtestJpy0a1b2c3d4e5f6g7',
  status: 'available',
  type: 'charge',
} as const;

/** The charge behind `balanceTransactionJpy`. */
export const chargeJpy = { amount: 1000, currency: 'jpy' } as const;

/** Webhook Event envelope for a succeeded PaymentIntent. */
export const paymentIntentSucceeded = {
  id: 'evt_3QtestEvt0a1b2c3d4e5f6g7',
  object: 'event',
  api_version: '2024-06-20',
  created: 1734307200,
  livemode: false,
  type: 'payment_intent.succeeded',
  data: { object: paymentIntentUsd },
} as const;
