/**
 * Payload shapes as Shopify documents them (shopify.dev):
 * - Storefront/Admin GraphQL `MoneyV2`: decimal string in major units plus an ISO code.
 * - REST Admin Order `*_set` fields: shop and presentment money, snake_case keys.
 * - Ajax cart.js: integer amounts in minor units with one top-level `currency`.
 */

/** GraphQL MoneyV2. Amounts can carry more digits than the currency's minor unit. */
export const moneyV2 = { amount: '29.999', currencyCode: 'USD' };

/** REST Admin Order `total_price_set` for a CAD shop selling to a USD buyer. */
export const restOrder = {
  id: 450789469,
  currency: 'CAD',
  presentment_currency: 'USD',
  total_price: '41.37',
  total_price_set: {
    shop_money: { amount: '41.37', currency_code: 'CAD' },
    presentment_money: { amount: '30.55', currency_code: 'USD' },
  },
};

/** Ajax API `GET /cart.js`, trimmed to the money fields. */
export const cart = {
  token: 'c1-7a2c4e9f0b',
  currency: 'CAD',
  item_count: 3,
  total_price: 2925,
  items: [
    {
      id: 39072856,
      quantity: 2,
      price: 1000,
      line_price: 2000,
      final_line_price: 2000,
    },
    {
      id: 49148385,
      quantity: 1,
      price: 925,
      line_price: 925,
      final_line_price: 925,
    },
  ],
};
