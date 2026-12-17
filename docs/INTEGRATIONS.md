# Integrations

Money passes through a lot of hands: a payment provider, a commerce API, your
database, the browser. Each one has its own idea of what an amount looks like.
This page shows how to cross each boundary without going through floats and
without rounding by accident.

Samples that need an SDK, a database driver or a framework are marked
`no-run`; every other sample here runs as part of the test suite.

## Stripe

Stripe takes and returns amounts as integers in the currency's minor unit,
with a lowercase currency code: `1999` for $19.99, `500` for ¥500. The usual
conversion, `Math.round(price * 100)`, is wrong twice: floats drift, and not
every currency has two decimals.

```js
Math.round(1.005 * 100); // => 100
Math.round(500 * 100); // => 50000
```

The first should be 101 cents. The second charges ¥50,000 for a ¥500 item,
because JPY has no minor unit.

`toMinor()` knows each currency's exponent, and it throws rather than round,
so an amount that hasn't been rounded can't reach Stripe by accident:

```js
import { Mint, JPY, USD } from '@bloombug/money';

const { Money, fromMinor } = new Mint({
  currencies: { JPY, USD },
  defaultCurrency: USD,
});

function toStripe(money) {
  const amount = Number(money.toMinor());
  // Past Number.MAX_SAFE_INTEGER the number would no longer be exact.
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`${money.amount} is too large to send as a number`);
  }
  return { amount, currency: money.currency.isoCode.toLowerCase() };
}

toStripe(Money('1.005').round()); // => { amount: 101, currency: 'usd' }
toStripe(Money('500', 'JPY')); // => { amount: 500, currency: 'jpy' }
toStripe(Money('1.005')); // throws InvalidAmountError
toStripe(Money('100000000000000')); // throws RangeError

// Reading a PaymentIntent back, from the API or a webhook
const intent = { amount_received: 1999, currency: 'usd' };
fromMinor(intent.amount_received, intent.currency).format(); // => '$19.99'
fromMinor(intent.amount_received, intent.currency).currency.isoCode; // => 'USD'
```

Currency codes match in any case, so Stripe's lowercase `'usd'` reads as the
registered `USD` without uppercasing it first; `toStripe()` lowercases on the
way out.

```js no-run
await stripe.paymentIntents.create({
  ...toStripe(total.round()),
  automatic_payment_methods: { enabled: true },
});
```

Stripe has a few currencies it treats differently from ISO 4217. ISK and UGX
have no minor unit in ISO 4217, so `toMinor()` returns whole units, but Stripe
still expects them as two-decimal amounts (5 ISK is sent as `500`). Check
[Stripe's currency list](https://docs.stripe.com/currencies) for the current
special cases.

## Shopify

Shopify's GraphQL Admin and Storefront APIs return prices as `MoneyV2`, with
the amount as a decimal string. `toJSON()` returns the same shape, so there's
nothing to convert in either direction. Running those strings through
`parseFloat` throws away the exactness Shopify gave you:

```js
const amounts = ['4.35', '2.20', '0.10'];

amounts.map(parseFloat).reduce((a, b) => a + b); // => 6.6499999999999995
```

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { fromJSON, sum } = new Mint({
  currencies: { CAD, USD },
  defaultCurrency: USD,
});

// cart.lines[].cost.totalAmount from the Storefront API
const lines = [
  { amount: '4.35', currencyCode: 'USD' },
  { amount: '2.20', currencyCode: 'USD' },
  { amount: '0.10', currencyCode: 'USD' },
];

sum(lines.map(fromJSON)).amount; // => '6.65'
```

Orders carry a `MoneyBag`: the same price in the shop's currency and in the
customer's. Mixing the two up is an easy mistake, and here it throws instead
of producing a total that's neither:

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { fromJSON } = new Mint({ currencies: { CAD, USD } });

// order.totalPriceSet from the Admin API
const totalPriceSet = {
  shopMoney: { amount: '25.00', currencyCode: 'USD' },
  presentmentMoney: { amount: '34.25', currencyCode: 'CAD' },
};

const shop = fromJSON(totalPriceSet.shopMoney);
const customer = fromJSON(totalPriceSet.presentmentMoney);

customer.format('en-CA'); // => '$34.25'
shop.add(customer); // throws CurrencyMismatchError
```

Going the other way, `toJSON()` is a valid `MoneyInput` for mutations, and
`.amount` is a valid `Decimal` for fields such as a variant's price.

Liquid and the Ajax Cart API (`/cart.js`) are the exception: they give
integer minor units, so use `fromMinor`:

```js
import { Mint, CAD } from '@bloombug/money';

const { fromMinor } = new Mint({ currencies: { CAD } });

// fetch('/cart.js') returns { total_price: 3425, currency: 'CAD', ... }
const cart = { total_price: 3425, currency: 'CAD' };

fromMinor(cart.total_price, cart.currency).amount; // => '34.25'
```

## Databases

Store the amount and its currency side by side. Money gives you what each
kind of column needs, and reads it back exactly:

```js
import { Mint, USD } from '@bloombug/money';

const { Money, fromMinor, fromJSON } = new Mint({ currencies: { USD } });
const price = Money('29.99', 'USD');

// NUMERIC + char(3)
price.amount; // => '29.99'
price.currency.isoCode; // => 'USD'

// BIGINT minor units + char(3)
price.toMinor(); // => 2999n

// JSONB
price.toJSON(); // => { amount: '29.99', currencyCode: 'USD' }

// Reading back
Money('29.99', 'USD').equals(price); // => true
fromMinor('2999', 'USD').equals(price); // => true
fromJSON({ amount: '29.99', currencyCode: 'USD' }).equals(price); // => true
```

node-postgres, Drizzle and mysql2 return `NUMERIC` and `DECIMAL` columns as
strings by default, which `Money()` takes as they are. Prisma returns a
`Decimal`; pass `String(value)`. `toMinor()` throws if the amount has more
digits than the currency allows, so call `round()` first. Give `NUMERIC`
columns enough scale for your data: Postgres rounds extra digits without an
error.

## From an API to the browser

Here's the whole trip: a price comes in from Shopify's Admin API, gets stored,
is served as JSON and is shown in the browser.

```js
import { Mint, USD } from '@bloombug/money';

const mint = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
  defaultLocale: 'en-US',
});

// 1. In: a MoneyV2 from the Admin or Storefront API
const price = mint.fromJSON({ amount: '29.999', currencyCode: 'USD' });

// 2. Store it with every digit kept (NUMERIC + char(3))
const row = { amount: price.amount, currency: price.currency.isoCode };

// 3. Serve it: Money serialises as MoneyV2
const body = JSON.stringify({
  price: mint.Money(row.amount, row.currency),
});
body; // => '{"price":{"amount":"29.999","currencyCode":"USD"}}'

// 4. In the browser: rebuild it, then format for display
const shown = mint.fromJSON(JSON.parse(body).price);
shown.amount; // => '29.999'
shown.format(); // => '$30.00'

// 5. At checkout, round it explicitly
shown.round().toMinor(); // => 3000n
```

Display rounds, but the value doesn't change, so the browser still has
`29.999` if it needs to do more arithmetic.

## Server-rendered apps

### Pass MoneyV2 across the server/client boundary

Money's state is private, so copying a Money instance doesn't copy a Money.
`structuredClone` (used by `postMessage` and some frameworks) gives you an
empty plain object, with no methods, `amount` or `currency`:

```js
import { isMoney, Mint, USD } from '@bloombug/money';

const { Money, fromJSON } = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
});
const copy = structuredClone(Money('19.99'));

isMoney(copy); // => false
copy.amount; // => undefined
fromJSON(copy); // throws InvalidAmountError
fromJSON(structuredClone(Money('19.99').toJSON())).format(); // => '$19.99'
```

Frameworks differ here: some reject class instances as props, others pass a
plain copy. Don't depend on either. In Next.js, pass `toJSON()` from a server
component and rebuild with `fromJSON` in the client component:

```tsx no-run
// app/products/[id]/page.tsx (server component)
export default async function Page({ params }) {
  const product = await getProduct(params.id);
  return <Price price={product.price.toJSON()} />;
}
```

```tsx no-run
// app/products/[id]/price.tsx
'use client';

import type { MoneyV2 } from '@bloombug/money';
import { fromJSON } from '@/lib/money';

export function Price({ price }: { price: MoneyV2 }) {
  return <span>{fromJSON(price).format()}</span>;
}
```

`lib/money.ts` is the app module from [TypeScript](README.md#typescript).

### Format the same way on both sides

Hydration fails if the server and the browser render different text.
`format()` uses the Mint's `defaultLocale`, not the runtime's locale, so set
it explicitly on the Mint you share between server and client. If you show
each visitor their own locale, choose it on the server (from the
`Accept-Language` header, say) and pass it down, rather than reading
`navigator.language` during render.
