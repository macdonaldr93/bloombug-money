# @bloombug/money

![NPM](https://img.shields.io/npm/l/@bloombug/money)
![npm bundle size (scoped)](https://img.shields.io/bundlephobia/minzip/@bloombug/money)

Exact, immutable money for JavaScript and TypeScript, with human- and API-friendly decimals.

```shell
npm install @bloombug/money
```

Works in any browser or runtime with native `BigInt`, ES2022 and
`Intl.NumberFormat` v3: Chrome and Edge 106+, Firefox 116+, Safari 15.4+
(iOS 15.4+) and Node 22.12+. `BigInt` can't be polyfilled, so there is no
fallback for older browsers.

The package ships ESM, CommonJS and TypeScript types, with no runtime
dependencies: `Mint` and `Money` together are about 7 kB minified and
brotlied. Upgrading from v4? Read the
[migration guide](MIGRATING-v5.md). Working with Stripe, Shopify or a database?
Read [Integrations](INTEGRATIONS.md).

## Why

Money looks like a number, but it doesn't behave like one. Floats can't hold
`0.10` exactly, two amounts in different currencies can't be added, and a
dollar can't be split three ways without someone getting the extra cent.

**@bloombug/money** handles those rules for you:

- **Human-friendly.** You read and write `'19.99'`, not `1999` cents and an
  exponent to keep track of.
- **API-friendly.** Amounts are decimal strings in major units (dollars, not
  cents; cents are the minor unit), the shape Shopify's `MoneyV2` uses and a
  `NUMERIC` database column returns, so values go from your API to your
  database to the browser untouched.
- **Exact.** `'0.10'` plus `'0.20'` is `'0.30'`, always.
- **Currency-safe.** Mixing currencies throws. Converting is something you ask
  for, with a rate.
- **No hidden rounding.** Amounts round only when you call `round()`, or when
  `divide()` or `ratio()` needs more significant digits than the Mint's
  `divisionPrecision` (34 by default). Display rounds without changing the
  value. `toMinor()`, `allocate()` and `split()` need whole minor units and
  throw rather than round for you.

### Why not just numbers and Intl?

`Intl.NumberFormat` is very good at display, and this library uses it for
`format()`. If you only show amounts you received as strings and never
calculate with them, `Intl` alone is enough.

The trouble starts with arithmetic. Numbers are binary floats, so common money
operations go wrong in small ways that are easy to miss:

```js
0.1 + 0.2; // => 0.30000000000000004
Math.round(1.005 * 100) / 100; // => 1
Number((10 / 3).toFixed(2)) * 3; // => 9.99
Number('9007199254740993'); // => 9007199254740992
```

The same operations with Money:

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });

Money('0.1').add(Money('0.2')).amount; // => '0.30'
Money('1.005').round().amount; // => '1.01'
const shares = Money('10').split(3);
shares.map((share) => share.amount); // => ['3.34', '3.33', '3.33']
Money('9007199254740993').amount; // => '9007199254740993.00'
```

On top of exact arithmetic you get the parts numbers don't have: a currency
on every value, one default rounding mode per Mint, decimal places per
currency (0 for JPY, 3 for BHD, 4 for CLF), and strict parsing that rejects
`'$5'` or `'1,000'` instead of guessing.

### Compared with other libraries

- **dinero.js** stores an integer amount in minor units with a currency and a
  scale, so `'19.99'` from an API becomes `1999` at scale 2 on the way in and
  goes back on the way out. It checks currencies and allocates, and leaves
  locale formatting to you.
- **currency.js** works on numbers and rounds every result to a fixed
  precision, two decimals by default, so `19.99 × 1.13` is `22.59`. Values
  carry no currency code, and formatting uses its own patterns, not locales.
- **big.js** gives exact decimals, but has no currencies, allocation or
  formatting.
- **Plain numbers and `Intl`** are usually the fastest and need no library,
  but are inexact, as shown above.

This library keeps exact decimals in major units, so values match the
strings APIs and databases use, with currencies, allocation and `Intl`
formatting built in. See [Performance](PERFORMANCE.md) for speed and memory.

## Concepts

The library has three pieces:

- A `Currency` is plain data: `{ isoCode: 'USD', exponent: 2 }`. Every ISO 4217
  currency with a minor unit is exported.
- A `Mint` holds the currencies your app uses and the defaults for locale,
  rounding and division precision. It creates money.
- `Money` is an immutable value: an amount and a currency. Its public
  properties are read-only, and arithmetic returns Money without changing the
  Money it's called on. It isn't `Object.freeze`d, which would slow every
  operation, so don't write to its internal properties.

## Getting started

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { Money } = new Mint({
  currencies: { CAD, USD },
  defaultCurrency: USD,
});

const price = Money('19.99');
const tax = price.multiply('0.13').round();

tax.amount; // => '2.60'
price.add(tax).format(); // => '$22.59'
Money('30', 'CAD').format(); // => 'CA$30.00'
```

The Mint's methods are bound, so destructuring them (`const { Money } = mint`)
is safe. A Mint is frozen once created.

### TypeScript

Create the Mint once, in a module of your own, and export its methods with
the `Money` type under the same name:

```ts
// money.ts
import { Mint, CAD, USD, type Money as MoneyType } from '@bloombug/money';

const mint = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });

export const { Money, fromMinor, fromJSON } = mint;
export type Money = MoneyType;
```

`import { Money } from './money'` then gives you the factory and the type:

```ts no-run
import { Money } from './money';

function withTax(price: Money): Money {
  return price.multiply('1.13').round();
}

const total: Money = withTax(Money('19.99'));
```

Don't import `type Money` from the package into a file that also destructures
`Money` from a Mint: the two declarations share a name, and TypeScript
rejects the file (error TS2440).

### Mint options

| Option              | Default        | Meaning                                                            |
| ------------------- | -------------- | ------------------------------------------------------------------ |
| `currencies`        | (required)     | The currencies this Mint knows, keyed by code.                     |
| `defaultCurrency`   | none           | Used when you leave the currency out. Must be one of `currencies`. |
| `defaultLocale`     | `'en-US'`      | Used by `format()` when you don't pass a locale. A valid tag.      |
| `roundingMode`      | `'halfExpand'` | Used by `round()`, `divide()`, `ratio()` and display.              |
| `divisionPrecision` | `34`           | Significant digits kept by `divide()` and `ratio()` (1 to 1000).   |

Money keeps the Mint that created it. Adding, subtracting or taking the
`ratio()` of Money from two Mints works when they share `roundingMode`,
`divisionPrecision` and `defaultLocale`, the settings that change arithmetic,
rounding and formatting; otherwise it throws `MintMismatchError`. The result
keeps the left operand's Mint, and that Mint's currencies resolve later
lookups such as `convert()`, so `a.add(b)` can convert to a currency that
`b.add(a)` can't. `equals()` and `compare()` work across any Mints.

```js
import { Mint, USD } from '@bloombug/money';

const store = new Mint({ currencies: { USD }, defaultCurrency: USD });
const report = new Mint({ currencies: { USD }, roundingMode: 'floor' });
const price = store.Money('10');
const fee = report.Money('2', 'USD');

price.gt(fee); // => true
price.add(fee); // throws MintMismatchError
```

Pass `currencies` (every built-in currency) if you'd rather not list them:

```js
import { Mint, currencies } from '@bloombug/money';

const { Money } = new Mint({ currencies, defaultCurrency: 'EUR' });

Money('5').currency.isoCode; // => 'EUR'
Money('5', 'JPY').format(); // => '¥5'
```

## Creating money

The amount is always required. The currency is a code or a currency object;
leave it out and the Mint's `defaultCurrency` is used. Without a default,
leaving it out throws `MissingCurrencyError`.

```js
import { Mint, USD, JPY } from '@bloombug/money';

const mint = new Mint({ currencies: { USD, JPY }, defaultCurrency: USD });
const { Money, fromMinor, fromJSON } = mint;

// Major units, from a string, number or bigint
Money('19.99').amount; // => '19.99'
Money(5).amount; // => '5.00'
Money(10n, JPY).amount; // => '10'

// Integer minor units, like cart.js and Liquid
fromMinor(1999).amount; // => '19.99'
fromMinor(1999, 'JPY').amount; // => '1999'
fromMinor(2 ** 53); // throws InvalidAmountError
Money(2 ** 53); // throws InvalidAmountError
fromMinor('9007199254740993').amount; // => '90071992547409.93'

// Shopify's MoneyV2, which is what toJSON() returns
fromJSON({ amount: '29.99', currencyCode: 'USD' }).format(); // => '$29.99'

// Codes match in any case; output uses the registered spelling
Money('19.99', 'usd').toJSON(); // => { amount: '19.99', currencyCode: 'USD' }
```

Currency codes are matched case-insensitively, so `'usd'` and `'USD'` find the
same registered currency, and `money.currency`, `toJSON()` and `format()` use
the spelling it was registered with.

A whole number passed as a `number` must be a safe integer, for `Money`,
`fromMinor` and every other amount or factor: past `Number.MAX_SAFE_INTEGER`
it may already be off by a few units, so pass larger amounts as a bigint or
string. Fractional numbers are read as they print (see below).

`fromJSON` takes MoneyV2, so `amount` must be a decimal string; a number throws
`InvalidAmountError`, because `JSON.parse` may already have rounded it. It
needs both fields, even when the Mint has a default currency: a
payload you stored or received has to say what currency it's in, so a missing
`currencyCode` throws `MissingCurrencyError` rather than quietly becoming the
default. A snake_case `currency_code` gets a hint in the message. Map other
shapes to `{ amount, currencyCode }` yourself.

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { fromJSON } = new Mint({
  currencies: { CAD, USD },
  defaultCurrency: USD,
});

fromJSON({ amount: '1', currency_code: 'CAD' }); // throws MissingCurrencyError
```

Strings must be plain decimals: `'1000.50'`, `'-3'` and `'1e3'` are fine, while
`'1,000.50'`, `'$5'` and `' 5'` throw `InvalidAmountError`. Parse user input
before it gets here.

Numbers are read through `String(n)`, so you get exactly what JavaScript
prints. Prefer strings when the value came from arithmetic on floats:

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });

Money(0.1 + 0.2).amount; // => '0.30000000000000004'
Money('0.1').add(Money('0.2')).amount; // => '0.30'
```

Money keeps every digit you give it. `.amount` is padded to the currency's
minor unit but never rounded, so `Money('29.999').amount` is `'29.999'`.

Use `isMoney(value)` to check whether something is Money from this package.
`Money` values can't be constructed with `new`; always go through a Mint. The
package exports `Money` as a TypeScript type only, for annotations such as
`(price: Money) => string`; see [TypeScript](#typescript) to use it next to
the `Money` factory.

## Arithmetic and comparison

Arithmetic returns Money and never changes the Money it's called on; `abs()`
of a non-negative amount and `convert()` to the same currency return it as it
is. Adding, subtracting and comparing need both sides to be in the same
currency; anything else throws `CurrencyMismatchError`. `equals()` never throws, it just returns `false`.

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });
const a = Money('10.00');
const b = Money('2.50');

a.add(b).amount; // => '12.50'
a.subtract(b).amount; // => '7.50'
a.multiply(3).amount; // => '30.00'
a.divide(4).amount; // => '2.50'
a.ratio(b); // => '4'
b.negate().amount; // => '-2.50'
Money('-2.50').abs().amount; // => '2.50'

a.gt(b); // => true
a.compare(b); // => 1
a.equals(Money('10')); // => true
a.equals(Money('10', 'CAD')); // => false
a.isZero(); // => false
b.negate().isNegative(); // => true

a.add(Money('1', 'CAD')); // throws CurrencyMismatchError
a.gt(Money('1', 'CAD')); // throws CurrencyMismatchError
```

`multiply` and `divide` take a plain number, string or bigint. To divide money
by money, use `ratio()`, which returns a decimal string.

Money can't be compared with `<` or `>`, or used in numeric expressions:
coercing it to a number throws a `TypeError`, and so does `==` against a
number or string. `==` and `===` between two Money values compare identity,
not amounts, so they're `false` for two equal amounts. Use `compare`, `gt`,
`gte`, `lt`, `lte` and `equals`. Converting to a string works (template
literals and `String(money)` call `toString()`), but `'' + money` throws,
because `+` asks for a number first.

`toString()` is the exact amount and the currency code, the same in every
locale and never rounded, so it suits logs and map keys. Use `format()` to show
money to people.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const total = Money('42');

`Total: ${total}`; // => 'Total: 42.00 USD'
String(Money('29.999')); // => '29.999 USD'
total.format(); // => '$42.00'
total > Money('1'); // throws TypeError
total == Money('42'); // => false
total.equals(Money('42')); // => true
'Total: ' + total; // throws TypeError
```

### Totals, minimums and maximums

The Mint has helpers for lists of money: `sum`, `min` and `max` take any
iterable, such as an array, a `Set` or a generator. `sum` adds exactly.
`sum([])` is zero in the currency you pass or the default currency; with
neither it throws `MissingCurrencyError`. An empty list has no minimum or
maximum, so `min([])` and `max([])` throw `RangeError`.

```js
import { Mint, USD } from '@bloombug/money';

const { Money, zero, sum, min, max } = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
});
const items = [Money('4.99'), Money('12.00'), Money('0.51')];

sum(items).amount; // => '17.50'
sum([], 'USD').amount; // => '0.00'
zero().format(); // => '$0.00'
min(items).amount; // => '0.51'
max(items).amount; // => '12.00'
min([]); // throws RangeError
```

All items must share a currency, and match the currency you pass if you
pass one. The result is a new Money of the Mint you called, so it uses that
Mint's defaults even when the items came from another Mint; `min` and `max`
don't return one of the items themselves.

## Rounding and allocation

Money is stored at full precision. `divide()` and `ratio()` keep
`divisionPrecision` significant digits (34 by default) and round past that
with the Mint's rounding mode, so a quotient that doesn't end, or an exact one
with more digits, is rounded.

`round(mode?)` rounds to the currency's minor unit. `toMinor()` returns the
amount as integer minor units, a `bigint`. It never rounds: if the amount has
fractions of a minor unit it throws `InvalidAmountError`, so call `round()`
first. Apart from division, formatting is the only thing that rounds for you,
and only for display.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const third = Money('10').divide(3);

third.amount; // => '3.333333333333333333333333333333333'
third.round().amount; // => '3.33'
Money('1.005').round().amount; // => '1.01'
Money('1.005').round('halfEven').amount; // => '1.00'
Money('1.005').round('trunc').amount; // => '1.00'
Money('19.999').toMinor(); // throws InvalidAmountError
Money('19.999').round().toMinor(); // => 2000n
```

Rounding modes use the names of `Intl.NumberFormat`'s `roundingMode`:
`'halfExpand'` (the default, ties away from zero), `'halfTrunc'` (ties towards
zero), `'halfEven'`, `'halfCeil'`, `'halfFloor'`, `'expand'` (away from zero),
`'trunc'` (towards zero), `'ceil'` and `'floor'`. Set the default with the
Mint's `roundingMode` option; display formatting uses the same mode.

### Splitting and allocating

`split(n)` divides into `n` equal shares; `allocate(ratios)` divides by
relative weights. Neither loses nor invents a minor unit: the shares always
add up to the original. Both work in whole minor units, so like `toMinor()`
they throw `InvalidAmountError` for an amount such as `10.005` USD. Round it
first.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const amounts = (list) => list.map((m) => m.amount);

amounts(Money('100').split(3)); // => ['33.34', '33.33', '33.33']
amounts(Money('100').allocate([70, 20, 10])); // => ['70.00', '20.00', '10.00']
amounts(Money('0.05').allocate([1, 1, 1])); // => ['0.02', '0.02', '0.01']
Money('10.005').split(3); // throws InvalidAmountError
amounts(Money('10.005').round().split(3)); // => ['3.34', '3.34', '3.33']
```

The leftover minor units are handed out one at a time. Pick who gets them with
`strategy`:

- `'roundRobin'` (default): first to last.
- `'roundRobinReverse'`: last to first.
- `'nearest'`: the shares with the largest exact remainders first, ties first
  to last.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const shares = Money('100').split(3, { strategy: 'roundRobinReverse' });

shares.map((m) => m.amount); // => ['33.33', '33.33', '33.34']
```

Ratios must not be negative or all zero, and there must be at least one;
otherwise `InvalidAllocationError` is thrown.

### Limits

Sizes are capped so hostile or runaway input can't use unbounded time or
memory:

- An amount, factor or rate string is at most 1,100 characters, with at most
  1,000 digits and at most 1,000 decimal places (or a positive
  exponent up to 1,000). Past that it throws `InvalidAmountError`.
- A result, or a stored amount once padded to its currency's decimal places,
  may have twice that: 2,000 digits and 2,000 decimal places. Past that it
  throws `ResultTooLargeError`.
- `split()` and `allocate()` take at most 100,000 parts.
- Custom currencies need an `exponent` from 0 to 18 and a `base` from 2 to
  1,000, and one minor unit may need at most 100 decimal places, the most
  `Intl.NumberFormat` can show (`base: 256, exponent: 13` needs 104).

Exact multiplication adds the factor's decimal places every time, so
compounding without rounding grows each step. Multiplying by `'1.000137'`
adds six places a step and throws `ResultTooLargeError` after 333 steps.
Round between steps:

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
let balance = Money('1000');

for (let day = 0; day < 365; day++)
  balance = balance.multiply('1.000137').round();
balance.amount; // => '1051.10'
```

## Converting currencies

Conversion is always explicit. With a rate in hand, call `convert`. The rate is
how many units of the target currency one unit of this currency buys.

```js
import { Mint, EUR, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { EUR, USD }, defaultCurrency: USD });

Money('100').convert('EUR', '0.92').amount; // => '92.00'
Money('100').convert('USD', '0.92').amount; // => '100.00'
```

Converting to the money's own currency returns it unchanged and ignores the
rate, so code that converts whatever currency it's given needs no special
case. The rate must still be valid.

To look rates up, use an `Exchange` with a `RateProvider`.
`StaticRateProvider` is an in-memory table of `{ from: { to: rate } }`. Rates
are positive decimal strings or finite numbers; numbers are read the same way
`Money` reads them, through `String(rate)`, so `151.2` becomes `'151.2'`.
Prefer strings when a rate has more digits than a float can hold.

```js
import {
  Exchange,
  Mint,
  StaticRateProvider,
  CAD,
  JPY,
  USD,
} from '@bloombug/money';

const { Money } = new Mint({
  currencies: { CAD, JPY, USD },
  defaultCurrency: USD,
});
const exchange = new Exchange(
  new StaticRateProvider({ USD: { JPY: '151.20', CAD: '1.3542' } })
);

const yen = exchange.convert(Money('19.99'), 'JPY');
yen.amount; // => '3022.488'
yen.format(); // => '¥3,022'
exchange.convert(Money('5', 'CAD'), 'USD'); // throws UnknownRateError
```

The converted amount isn't rounded; call `round()` when you need it settled.
Converting to the same currency returns the money unchanged without asking
the provider for a rate. Rates aren't
inverted for you: list both directions if you need both.

```js
import { StaticRateProvider } from '@bloombug/money';

const rates = new StaticRateProvider({ USD: { JPY: 151.2 } });
rates.getRate('USD', 'JPY'); // => '151.2'
new StaticRateProvider({ USD: { JPY: 0 } }); // throws InvalidAmountError
```

### Live rates

Conversion is synchronous, so fetch rates first and convert from a snapshot.
Load the latest rates however you like, build a `StaticRateProvider`, and
build a new `Exchange` each time you refresh. Work that's already running keeps
using the snapshot it started with.

```js
import { Exchange, Mint, StaticRateProvider, EUR, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { EUR, USD }, defaultCurrency: USD });

// Swap this for your rates API, database or cache.
async function fetchRates() {
  return { USD: { EUR: '0.9215' }, EUR: { USD: '1.0852' } };
}

let exchange = new Exchange(new StaticRateProvider(await fetchRates()));

// Later, on a timer or when your cache updates:
exchange = new Exchange(new StaticRateProvider(await fetchRates()));

exchange.convert(Money('100'), 'EUR').amount; // => '92.15'
```

If you already keep rates somewhere, implement `RateProvider` yourself. It has
one method, `getRate(from, to)`, which returns the rate as a decimal string, or
`null` or `undefined` when it doesn't know the pair.

```ts
import { Exchange, Mint, type RateProvider, EUR, USD } from '@bloombug/money';

class CachedRates implements RateProvider {
  readonly #rates = new Map<string, string>();

  set(from: string, to: string, rate: string) {
    this.#rates.set(`${from}:${to}`, rate);
  }

  getRate(from: string, to: string) {
    return this.#rates.get(`${from}:${to}`);
  }
}

const { Money } = new Mint({ currencies: { EUR, USD }, defaultCurrency: USD });
const rates = new CachedRates();
const exchange = new Exchange(rates);

rates.set('USD', 'EUR', '0.92');
exchange.convert(Money('50'), 'EUR').amount; // => '46.00'
```

The target currency must be registered with the money's Mint.

## Formatting

`format(locales?, options?)` uses `Intl.NumberFormat` and formats the exact
decimal, so large amounts never lose digits to floats. `toLocaleString` is the
same method. `toString()` isn't for display: it's the exact amount and code,
such as `'42.00 USD'`.

```js
import { Mint, CAD, EUR, USD } from '@bloombug/money';

const { Money } = new Mint({
  currencies: { CAD, EUR, USD },
  defaultCurrency: USD,
});

Money('1234.5').format(); // => '$1,234.50'
Money('1234.5', 'EUR').format('de-DE'); // => '1.234,50 €'
Money('1234.5', 'EUR').format('fr-FR'); // => '1 234,50 €'
Money('1234.5', 'CAD').format('en-US'); // => 'CA$1,234.50'
Money('1234.5', 'CAD').format('en-CA'); // => '$1,234.50'
Money('10').format(undefined, { currencyDisplay: 'code' }); // => 'USD 10.00'
Money('10').format('en-US', { minimumFractionDigits: 0 }); // => '$10'
Money('10').format({ currencyDisplay: 'code' }); // throws TypeError
```

The samples show plain spaces, but `Intl` puts a no-break space (U+00A0) or a
narrow no-break space (U+202F) in some output, such as `fr-FR`, `de-DE` and
`currencyDisplay: 'code'`. In tests, compare with `format()` output or match
`\s` rather than typing a space.

Options always go second: pass `undefined` as the locale to use the Mint's
default. An options object in the first position throws a `TypeError`, in
`format()`, `toLocaleString()`, `formatToParts()` and `formatter()` alike.

Options are `Intl.NumberFormat` options, minus `style` and `currency`. A few
things are done for you:

- Fraction digits default to the currency's minor unit. Pass only
  `minimumFractionDigits` or `maximumFractionDigits` and the other bound
  stretches to fit it.
- Display rounding uses the Mint's rounding mode (pass `roundingMode` to
  override it), so `Money('29.999').format()` is `'$30.00'`, and what you see
  matches `round().format()`.
- Negative zero is never shown: `Money('-0.001').format()` is `'$0.00'`, not
  `'-$0.00'`.

`formatToParts(locales?, options?)` returns the `Intl.NumberFormat` parts of
what `format()` shows, with the same defaults and rounding, for styling the
symbol or digits separately:

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const price = Money('19.99');
const parts = price.formatToParts();

parts.map((part) => part.type); // => ['currency', 'integer', 'decimal', 'fraction']
```

Codes Intl can't format (anything that isn't three letters) render as the
number followed by the code, like `'150 POINTS'`; in `formatToParts()` the
code is a final `currency` part after a space.

### Formatting many amounts

`mint.formatter(locales?, options?)` returns a function that formats Money
exactly like `money.format(locales, options)`. It checks the locales and
options once, when you create it, so a bad tag throws then rather than on
first use, and it skips that work on every call. Use it for tables, lists and
carts:

```js
import { Mint, EUR, USD } from '@bloombug/money';

const { Money, formatter } = new Mint({
  currencies: { EUR, USD },
  defaultCurrency: USD,
});
const asCode = formatter('en-US', { currencyDisplay: 'code' });
const prices = [Money('1234.5'), Money('5'), Money('-0.001')];

prices.map(formatter()); // => ['$1,234.50', '$5.00', '$0.00']
asCode(Money('10', 'EUR')); // => 'EUR 10.00'
formatter('x y'); // throws RangeError
```

It works for every currency, and uses its Mint's `defaultLocale` and rounding
mode. Money from another Mint is formatted in its own currency with this
Mint's defaults. Anything that isn't Money throws `TypeError`.

The same Mint returns the same function for equal locales and option values,
so you can call `formatter()` where you need it, such as in a React render,
and pass the result to memoized code: it stays the same function from one
render to the next.

```js
import { Mint, USD } from '@bloombug/money';

const { formatter } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const asCode = formatter('en-US', { currencyDisplay: 'code' });

formatter('en-US') === formatter('en-US'); // => true
formatter('EN-us', { currencyDisplay: 'code' }) === asCode; // => true
formatter('en-US') === formatter('de-DE'); // => false
```

Option order, options left `undefined`, and the case of a locale tag don't
matter: `'EN-us'` gives the same function as `'en-US'`, and `formatter()` the
same as `formatter()` with the Mint's `defaultLocale`. An option whose value is
an object or a function, rather than a string, number or boolean, gives a new
function every time. Each Mint keeps the 64 most recently used formatters, so
one you haven't asked for in a while may come back as a new function that
formats the same way.

## JSON

`toJSON()` returns the `MoneyV2` shape: a decimal string amount and an ISO
code. `fromJSON` reads it back.

```js
import { Mint, USD } from '@bloombug/money';

const mint = new Mint({ currencies: { USD }, defaultCurrency: USD });
const price = mint.Money('19.99');

JSON.stringify({ price }); // => '{"price":{"amount":"19.99","currencyCode":"USD"}}'

const parsed = JSON.parse('{"amount":"19.99","currencyCode":"USD"}');
mint.fromJSON(parsed).equals(price); // => true
```

`amount` and `currency` are read-only getters, so `Object.keys()` and spread
(`{ ...price }`) don't include them; use `toJSON()` for plain data. For
comparing Money in tests, see [Testing](#testing).

For Stripe, Shopify, database columns and passing Money from server to
client, see [Integrations](INTEGRATIONS.md).

## Currencies

Every ISO 4217 currency with a minor unit is a named export (`USD`, `EUR`,
`JPY`, …), as are some historical currencies (`HRK`, `VEF`, …) and
non-standard ones (`CUC`, `JEP`, `KID`, `XXX`). `currencies` holds all of
them, keyed by code. The data is generated from the official ISO 4217 list.
Codes the list gives no minor unit are left out: precious metals (`XAU`,
`XAG`, `XPD`, `XPT`), `XDR`, `XSU`, `XUA`, the bond-market units `XBA`–`XBD`
and the testing code `XTS`. Register them as
[custom currencies](#custom-currencies) if you need them.

A currency is plain data:

```ts
interface Currency {
  readonly isoCode: string; // 'USD'
  readonly exponent: number; // minor-unit digits: 2 for USD, 0 for JPY
  readonly base?: number; // radix of the minor unit, 10 if left out
}
```

### Custom currencies

Register your own alongside the built-in ones. The key must match `isoCode`,
which can be 1 to 16 letters, digits or underscores. Codes are found in any
case but keep their registered spelling, so two codes that differ only in case
(`points` and `POINTS`) throw `InvalidCurrencyError`.

```js
import { Mint, USD } from '@bloombug/money';

const POINTS = { isoCode: 'POINTS', exponent: 0 };
const { Money } = new Mint({ currencies: { USD, POINTS } });

Money('150', 'POINTS').format(); // => '150 POINTS'
Money('150', POINTS).add(Money('25', 'POINTS')).amount; // => '175'
```

`base` is for currencies whose minor unit isn't a power of ten. With
`base: 5, exponent: 1`, one minor unit is a fifth of the major unit. The base
can only have 2 and 5 as prime factors (2, 4, 5, 20, …) so that minor units are
always exact decimals, and a minor unit may need at most 100 decimal places
(see [Limits](#limits)). These currencies are rounded to a whole minor unit
before display.

```js
import { Mint } from '@bloombug/money';

const FIFTHS = { isoCode: 'FIFTHS', exponent: 1, base: 5 };
const { Money, fromMinor } = new Mint({ currencies: { FIFTHS } });

fromMinor(7, 'FIFTHS').amount; // => '1.4'
Money('1.3', 'FIFTHS').round().amount; // => '1.4'
Money('1.3', 'FIFTHS').round().toMinor(); // => 7n
```

Mints may register different definitions under the same code (say, `USD` with
four decimal places). Money from two Mints can be combined when the
definitions match; otherwise you get a `CurrencyMismatchError` whose `detail`
says how they differ. `mint.getCurrency(code)` returns the registered
definition.

## Testing

Assert on `String(money)`: `toString()` is the exact amount and code, so a
failure reads `'10.00 USD'` against `'10.01 USD'`. Map lists to strings.

Deep equality (`toEqual`, `assert.deepStrictEqual`) also works. It compares
the exact amount and the currency, like `equals()`, so `Money('10')` equals
`Money('10.00')` but not `Money('10.001')`. It doesn't compare the Mint, so
Money from two differently configured Mints can be deep-equal even though
adding them throws `MintMismatchError`. A failing deep-equality diff shows
Money's internal fields (`Symbol(value)`, a coefficient and scale) rather
than the amount, and `equals()` only reports `expected false to be true`.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const total = Money('7.50').add(Money('2.50'));
const parts = Money('10').split(3);

expect(String(total)).toBe('10.00 USD');
expect(total).toEqual(Money('10'));
expect(parts.map(String)).toEqual(['3.34 USD', '3.33 USD', '3.33 USD']);
```

`expect` here is Vitest's or Jest's. Assert on `format()` output with care: it
can contain no-break spaces (see [Formatting](#formatting)).
`@bloombug/jest-money` was written for v4 and doesn't support v5.

## Errors

Every error in the table below extends `MoneyError`, so one `instanceof`
check catches them all. They cover amounts, currencies, rounding modes,
allocation, conversion and results; other programming mistakes throw native
errors (see below).

Some errors carry the code or mode they were given. A plain code (1–16 ASCII
letters, digits or underscores) is kept as it is; anything else is shown
JSON-quoted and cut to 64 characters, so a message can't carry hostile text.

| Error                      | When                                                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `InvalidAmountError`       | An amount, rate or `MoneyV2` object can't be read, or `toMinor()`, `split()` or `allocate()` met fractions of a minor unit: call `round()` first.                                      |
| `InvalidCurrencyError`     | A currency definition is invalid, or the Mint has no currencies. `code` is the key, quoted if it isn't a plain code.                                                                   |
| `InvalidRoundingModeError` | A rounding mode, for the Mint, `round()` or format options, isn't one of the nine listed above. `mode` is the mode given, quoted if it isn't a plain code; for a non-string, its type. |
| `InvalidAllocationError`   | `allocate()` got ratios that aren't an array, or are negative, all zero, empty or more than 100,000; `split()` got an unusable number of parts; or the `strategy` is unknown.          |
| `CurrencyMismatchError`    | Two currencies were combined. `left` and `right` are the codes; `detail` is optional.                                                                                                  |
| `MintMismatchError`        | Money from Mints with different settings was combined. `setting` names the first that differs; `left` and `right` are its values.                                                      |
| `MissingCurrencyError`     | No currency was given and the Mint has no `defaultCurrency`, or a `MoneyV2` object has no `currencyCode`.                                                                              |
| `UnknownCurrencyError`     | The currency isn't registered with the Mint. `code` is the code given, quoted if it isn't a plain code.                                                                                |
| `UnknownRateError`         | The rate provider has no rate for the pair. `from` and `to` are the codes.                                                                                                             |
| `DivisionByZeroError`      | `divide(0)`, or `ratio()` with a zero amount.                                                                                                                                          |
| `ResultTooLargeError`      | A result is too large or too precise to represent.                                                                                                                                     |

A bad rounding mode always throws `InvalidRoundingModeError`, wherever it's
given: the Mint's `roundingMode`, `round()`, or the `roundingMode` format
option. Other programming mistakes throw native errors, the way `Intl` does:

- `TypeError`: something that isn't Money where Money is expected, or Money
  where a number or currency is expected (as in `min(a, b)`); a list for
  `sum()`, `min()` or `max()` that isn't iterable; constructing Money with
  `new`; coercing Money to a number; a rate table that isn't an object, or
  that has two codes differing only in case; a `defaultLocale` that isn't a
  string; format options passed in place of the locale.
- `RangeError`: a Mint `divisionPrecision` that isn't an integer from 1 to
  1,000; `min()` or `max()` of an empty list; a locale tag or format option
  Intl rejects (the Mint's `defaultLocale` is checked when it's created).

```js
import {
  Mint,
  MoneyError,
  CurrencyMismatchError,
  CAD,
  USD,
} from '@bloombug/money';

const { Money } = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });

let error;
try {
  Money('1').add(Money('1', 'CAD'));
} catch (caught) {
  error = caught;
}
error instanceof MoneyError; // => true
error instanceof CurrencyMismatchError; // => true
[error.left, error.right]; // => ['USD', 'CAD']
```

## React

React components and hooks live in
[@bloombug/react-money](https://github.com/macdonaldr93/bloombug-react-money).
See [React](REACT.md) for getting started, server rendering and Server
Components.

## Examples

- [Examples in this repository](https://github.com/macdonaldr93/bloombug-money/tree/main/examples)
- [Storefront](https://github.com/macdonaldr93/bloombug-examples/tree/main/storefront):
  a Shopify-style product page and cart in React, with prices from
  `@bloombug/money` through `@bloombug/react-money` and a Liquid section
  rendered by `@bloombug/liquidlite`

## Acknowledgements

**@bloombug/money** is inspired by Shopify's
[money gem](https://github.com/Shopify/money), Ruby's
[money gem](https://github.com/RubyMoney/money) and
[Dinero.js](https://github.com/dinerojs/dinero.js).
