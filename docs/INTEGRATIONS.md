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
so an amount that hasn't been settled can't reach Stripe by accident:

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
fromMinor(intent.amount_received, intent.currency.toUpperCase()).format(); // => '$19.99'
```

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

const { fromMoneyV2, sum } = new Mint({
  currencies: { CAD, USD },
  defaultCurrency: USD,
});

// cart.lines[].cost.totalAmount from the Storefront API
const lines = [
  { amount: '4.35', currencyCode: 'USD' },
  { amount: '2.20', currencyCode: 'USD' },
  { amount: '0.10', currencyCode: 'USD' },
];

sum(lines.map(fromMoneyV2)).amount; // => '6.65'
```

Orders carry a `MoneyBag`: the same price in the shop's currency and in the
customer's. Mixing the two up is an easy mistake, and here it throws instead
of producing a total that's neither:

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { fromMoneyV2 } = new Mint({ currencies: { CAD, USD } });

// order.totalPriceSet from the Admin API
const totalPriceSet = {
  shopMoney: { amount: '25.00', currencyCode: 'USD' },
  presentmentMoney: { amount: '34.25', currencyCode: 'CAD' },
};

const shop = fromMoneyV2(totalPriceSet.shopMoney);
const customer = fromMoneyV2(totalPriceSet.presentmentMoney);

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

Money keeps every digit you give it and only rounds when you call `round()`.
Your database should be just as careful. Exact column types such as
Postgres's `NUMERIC` come back from most drivers as strings, which Money takes
as they are; the usual mistake is turning that off, or calling `parseFloat` on
the way in.

### Unsettled and settled amounts

It helps to sort amounts into two kinds before picking a column.

**Unsettled** amounts are still being worked on: a per-unit price of
`0.0042`, a usage fee before it's billed, the result of a currency conversion,
or a Shopify `MoneyV2` such as `{ amount: '29.999', currencyCode: 'USD' }`.
They can have more digits than the currency's minor unit, and rounding them
early loses money. Store them at full precision.

**Settled** amounts are what actually moved: the total you charged, a refund,
an invoice line. They're whole minor units, and they're the numbers your
payment provider and your accountant will see.

Settling is the moment you round, once, on purpose. `toMinor()`, `split()` and
`allocate()` refuse to do it for you:

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const usage = Money('0.0042').multiply(3931); // unsettled

usage.amount; // => '16.5102'
usage.toMinor(); // throws InvalidAmountError

// Settled: rounded once, on purpose
usage.round().toMinor(); // => 1651n
```

### Choosing columns

Always store the currency next to the amount. An amount without its currency
is just a number. `char(3)` fits ISO codes; use `text` if you have custom ones
like `POINTS`.

| Columns                              | Holds              | Use it for                                          |
| ------------------------------------ | ------------------ | --------------------------------------------------- |
| `NUMERIC(p, s)` + `char(3)`          | Unsettled, settled | Most tables. Exact, and SQL can sum and compare it. |
| `BIGINT` minor units + `char(3)`     | Settled only       | Charges and payouts; matches cart.js and Stripe.    |
| `JSONB` holding `toJSON()` (MoneyV2) | Unsettled, settled | Snapshots, event logs, API payloads kept verbatim.  |

#### NUMERIC and a currency code

Write `money.amount` (a string) and `money.currency.isoCode`. Pick a scale
that covers your data: 4 fits every ISO 4217 currency's minor unit, and
unsettled amounts may need more, say `NUMERIC(30, 10)`.

The scale matters because Postgres doesn't complain when a value has more
fraction digits than the column allows. It rounds the value on the way in:

```sql
CREATE TABLE prices (amount numeric(19, 2), currency char(3));
INSERT INTO prices VALUES ('29.999', 'USD');
SELECT amount FROM prices; -- 30.00
```

That's an implicit rounding step hiding in your schema. Other databases may
round, truncate or reject the value depending on their settings, so check
yours. A value with too many digits before the decimal point is an error in
Postgres, not a rounding.

#### BIGINT minor units

Write `money.toMinor()`. It throws if the amount isn't a whole number of minor
units, which makes it a good guard on a settled column: an unsettled amount
can't sneak in.

What a minor unit means depends on the currency definition. ISO occasionally
changes a currency's minor unit (v5 updated `MGA` and `MRU`), and the same
`1999` would then mean a different amount. If that worries you, prefer
`NUMERIC`.

#### JSONB with MoneyV2

`toJSON()` gives `{ amount: '19.99', currencyCode: 'USD' }` with the amount as
a string, so nothing is lost in JSON. It's handy when you store whole
documents. You can still query it, e.g. `(price->>'amount')::numeric`.

### Round once, then allocate

When a total is split across lines (tax, discounts, shipping), round the total
once and allocate it. Rounding every line and adding them up drifts:

```js
import { Mint, USD } from '@bloombug/money';

const { Money, sum } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const lines = [Money('0.10'), Money('0.10'), Money('0.10')];
const rate = '0.15';

// Wrong: three roundings, one cent too much
sum(lines.map((line) => line.multiply(rate).round())).amount; // => '0.06'

// Right: round the total, then share it out
const tax = sum(lines).multiply(rate).round();
tax.amount; // => '0.05'

const perLine = tax.allocate(lines.map((line) => line.amount));
perLine.map((t) => t.amount); // => ['0.02', '0.02', '0.01']
sum(perLine).equals(tax); // => true
```

The per-line shares always add up to the total, so the lines you store agree
with the amount you charged.

### Reading values back

Read amounts as strings or integers, never as JavaScript numbers. Most
drivers already do this for exact column types, so the job is mostly not
turning it off.

Once you have a row, build Money from it:

```js
import { Mint, USD } from '@bloombug/money';

const { Money, fromMinor } = new Mint({ currencies: { USD } });

// What a driver gives you for NUMERIC, BIGINT and char(3) columns
const row = { amount: '29.999', cents: '2999', currency: 'USD' };

Money(row.amount, row.currency).amount; // => '29.999'
fromMinor(row.cents, row.currency).amount; // => '29.99'
```

#### node-postgres (pg)

`pg` returns `NUMERIC` (type 1700) and `BIGINT` (`INT8`, type 20) as strings
by default. Keep it that way: don't register a type parser that runs them
through `parseFloat` or `Number`.

```js no-run
const { rows } = await pool.query(
  'SELECT amount, currency FROM prices WHERE id = $1',
  [id]
);
const price = Money(rows[0].amount, rows[0].currency);

await pool.query('INSERT INTO prices (amount, currency) VALUES ($1, $2)', [
  price.amount,
  price.currency.isoCode,
]);
```

#### Prisma

Prisma returns `Decimal` fields as Decimal.js objects. Turn them into a
string before handing them over; `BigInt` fields come back as `bigint`, which
`fromMinor` accepts directly. When writing, a string works for a `Decimal`
field.

```ts no-run
const order = await prisma.order.findUniqueOrThrow({ where: { id } });
const total = Money(String(order.total), order.currency);
const paid = fromMinor(order.paidCents, order.currency);

await prisma.order.update({
  where: { id },
  data: { total: total.amount },
});
```

#### Drizzle

Drizzle's `numeric` column reads and writes strings by default, which is what
you want. Don't switch it to `mode: 'number'`.

```ts no-run
const prices = pgTable('prices', {
  amount: numeric('amount', { precision: 19, scale: 4 }).notNull(),
  currency: char('currency', { length: 3 }).notNull(),
});

const [row] = await db.select().from(prices).where(eq(prices.id, id));
const price = Money(row.amount, row.currency);
```

#### mysql2

mysql2 returns `DECIMAL` as a string unless you set `decimalNumbers: true`.
Leave it off. `BIGINT` handling depends on the `supportBigNumbers` and
`bigNumberStrings` options; check your driver's docs so large values don't come
back as lossy numbers.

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
const price = mint.fromMoneyV2({ amount: '29.999', currencyCode: 'USD' });

// 2. Store it unsettled, every digit kept (NUMERIC + char(3))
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

// 5. At checkout, settle it explicitly
shown.round().toMinor(); // => 3000n
```

Display rounds, but the value doesn't change, so the browser still has
`29.999` if it needs to do more arithmetic.

## Server-rendered apps

### Pass MoneyV2 across the server/client boundary

Money's state is private, so copying a Money instance doesn't copy a Money.
`structuredClone` (used by `postMessage` and some frameworks) gives you a
plain object with no methods and no `currencyCode`:

```js
import { isMoney, Mint, USD } from '@bloombug/money';

const { Money, fromJSON } = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
});
const copy = structuredClone(Money('19.99'));

isMoney(copy); // => false
fromJSON(copy); // throws MissingCurrencyError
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

// app/products/[id]/price.tsx
('use client');

import type { MoneyV2 } from '@bloombug/money';
import { mint } from '@/lib/money';

export function Price({ price }: { price: MoneyV2 }) {
  return <span>{mint.fromJSON(price).format()}</span>;
}
```

### Format the same way on both sides

Hydration fails if the server and the browser render different text.
`format()` uses the Mint's `defaultLocale`, not the runtime's locale, so set
it explicitly on the Mint you share between server and client. If you show
each visitor their own locale, choose it on the server (from the
`Accept-Language` header, say) and pass it down, rather than reading
`navigator.language` during render.
