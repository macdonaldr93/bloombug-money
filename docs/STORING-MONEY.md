# Storing money

Money keeps every digit you give it and only rounds when you call `round()`.
Your database should be just as careful. This guide covers which columns to
use, how to read values back without going through floats, and how to get
money from an API to the browser intact.

Samples that need a database driver or a framework are marked `no-run`; every
other sample here runs as part of the test suite.

## Unsettled and settled amounts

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

## Choosing columns

Always store the currency next to the amount. An amount without its currency
is just a number. `char(3)` fits ISO codes; use `text` if you have custom ones
like `POINTS`.

| Columns                              | Holds              | Use it for                                          |
| ------------------------------------ | ------------------ | --------------------------------------------------- |
| `NUMERIC(p, s)` + `char(3)`          | Unsettled, settled | Most tables. Exact, and SQL can sum and compare it. |
| `BIGINT` minor units + `char(3)`     | Settled only       | Charges and payouts; matches cart.js and Stripe.    |
| `JSONB` holding `toJSON()` (MoneyV2) | Unsettled, settled | Snapshots, event logs, API payloads kept verbatim.  |

### NUMERIC and a currency code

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

### BIGINT minor units

Write `money.toMinor()`. It throws if the amount isn't a whole number of minor
units, which makes it a good guard on a settled column: an unsettled amount
can't sneak in.

What a minor unit means depends on the currency definition. ISO occasionally
changes a currency's minor unit (v5 updated `MGA` and `MRU`), and the same
`1999` would then mean a different amount. If that worries you, prefer
`NUMERIC`.

### JSONB with MoneyV2

`toJSON()` gives `{ amount: '19.99', currencyCode: 'USD' }` with the amount as
a string, so nothing is lost in JSON. It's handy when you store whole
documents. You can still query it, e.g. `(price->>'amount')::numeric`.

## Round once, then allocate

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

## Reading values back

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

### node-postgres (pg)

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

### Prisma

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

### Drizzle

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

### mysql2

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
`structuredClone` (used by `postMessage` and some frameworks) copies only own
properties, so you get a plain object with no methods, no `amount` (it's a
getter) and no `currencyCode`:

```js
import { isMoney, Mint, USD } from '@bloombug/money';

const { Money, fromJSON } = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
});
const copy = structuredClone(Money('19.99'));

isMoney(copy); // => false
Object.keys(copy); // => ['currency']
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
