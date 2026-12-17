# Upgrading from v4 to v5

v5 is a rewrite of the core. The ideas are the same (a Mint creates Money,
Money is immutable), but a few v4 behaviours were easy to get wrong and are
gone:

- `Money(100)` meant 100 cents, but `Money('1.00')` meant one dollar.
- Money in different currencies was silently converted through the Mint's
  exchange when you added or compared it.
- Amounts were exposed as bigdecimal.js objects in minor units, and
  `toJSON()` used floats.

In v5, amounts are always major units, stored exactly and exposed as decimal
strings. Mixing currencies throws. Conversion is something you ask for.

> **One change is silent.** `Money(1999)` was $19.99 in v4 and is $1,999.00
> in v5, and nothing throws. Before upgrading, check every `Money(...)` call
> that passes a number or a string without a decimal point; see
> [Amounts are major units](#amounts-are-major-units).

## Quick reference

| v4                                            | v5                                                                                      |
| --------------------------------------------- | --------------------------------------------------------------------------------------- |
| `new Mint()`                                  | `new Mint({ currencies: { USD }, defaultCurrency: USD })`                               |
| `defaultPrecision`, `defaultRoundingMode`     | `divisionPrecision`, `roundingMode` (a string such as `'halfExpand'`)                   |
| `Money()` (zero)                              | `zero()` or `Money(0)`                                                                  |
| `Money(1999)` (minor units)                   | `fromMinor(1999)` or `Money('19.99')`. **Silent:** `Money(1999)` is now $1,999.00       |
| `Money('19.99')`                              | `Money('19.99')` (unchanged)                                                            |
| `money.amount` (BigDecimal, minor units)      | `money.amount` (string, major units)                                                    |
| `toNumber()`, `toDecimal()`, `toFractional()` | `money.amount`                                                                          |
| `toMinorUnit()`, `toBigInt()`                 | `round().toMinor()` (a `bigint`; `toMinor()` never rounds)                              |
| `clone()`                                     | Not needed: Money is immutable                                                          |
| `compareTo(other)`                            | `compare(other)`, which returns `-1`, `0` or `1`                                        |
| `a < b`, `a == b`, `a + 0`                    | `a.lt(b)`, `a.equals(b)`; arithmetic methods                                            |
| `'Total: ' + money`, `` `${money}` ``         | `` `Total: ${money.format()}` ``; `toString()` is now `'19.99 USD'`                     |
| `toJSON()` → `{ amount: 1999, currency }`     | `toJSON()` → `{ amount: '19.99', currencyCode: 'USD' }`                                 |
| `a.add(moneyInOtherCurrency)`                 | Throws `CurrencyMismatchError`; convert first                                           |
| `a.multiply(money)`, `a.divide(money)`        | `a.ratio(money)` for money ÷ money; `multiply`/`divide` take numbers                    |
| `mint.exchange.addRate(USD, CAD, 1.26)`       | `new Exchange(new StaticRateProvider({ USD: { CAD: '1.26' } }))`                        |
| `mint.exchange.convert(money, CAD)`           | `exchange.convert(money, CAD)` or `money.convert(CAD, '1.26')`                          |
| `format({ currencyDisplay: 'code' })`         | `format(undefined, { currencyDisplay: 'code' })`                                        |
| `new Money(...)`, `x instanceof Money`        | Create through a Mint (`Money()`, `fromMinor()`, `fromJSON()`); check with `isMoney(x)` |
| `mint.toCurrency(code)`                       | `mint.getCurrency(code)`                                                                |
| `initGlobalMint(config)`                      | Removed: create a Mint and import it where you need it                                  |
| `Big`, `BigDecimal` re-exports                | Removed                                                                                 |
| `RoundingMode.HALF_UP`                        | `'halfExpand'`; `RoundingMode` is now a type only                                       |

## Creating a Mint

`currencies` is now required, and there's no implicit USD default. Leaving the
currency out of `Money()` uses `defaultCurrency`, and throws
`MissingCurrencyError` if you didn't set one.

```js
import { Mint, currencies } from '@bloombug/money';

// v4: new Mint()
const { Money } = new Mint({ currencies, defaultCurrency: 'USD' });

Money('5').format(); // => '$5.00'
```

`defaultPrecision` and `defaultRoundingMode` are now `divisionPrecision` and
`roundingMode`. The rounding mode is a string named as in
`Intl.NumberFormat`'s `roundingMode` instead of a bigdecimal.js enum:

| v4 `RoundingMode` | v5 `roundingMode`        |
| ----------------- | ------------------------ |
| `HALF_UP`         | `'halfExpand'` (default) |
| `HALF_DOWN`       | `'halfTrunc'`            |
| `HALF_EVEN`       | `'halfEven'`             |
| `UP`              | `'expand'`               |
| `DOWN`            | `'trunc'`                |
| `CEILING`         | `'ceil'`                 |
| `FLOOR`           | `'floor'`                |

`RoundingMode` is still exported, but only as the TypeScript type of these
strings, so `RoundingMode.HALF_EVEN` no longer compiles; write `'halfEven'`.
`'halfCeil'` and `'halfFloor'` are new. `divisionPrecision` only affects
`divide()` and `ratio()`, and now defaults to 34 significant digits instead
of 16. Everything else is exact.

```js
import { Mint, USD } from '@bloombug/money';

// v4: new Mint({ defaultPrecision: 16, defaultRoundingMode: RoundingMode.HALF_EVEN })
const mint = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
  roundingMode: 'halfEven',
});

mint.Money('0.125').round().amount; // => '0.12'
```

`defaultLocale` is checked when the Mint is created: a non-string throws
`TypeError` and an invalid tag throws `RangeError`. It's stored in canonical
form, so `mint.defaultLocale` may differ in case from what you passed.

```js
import { Mint, USD } from '@bloombug/money';

new Mint({ currencies: { USD }, defaultLocale: 'en-gb' }).defaultLocale; // => 'en-GB'
new Mint({ currencies: { USD }, defaultLocale: 'not a locale' }); // throws RangeError
```

`initGlobalMint` is gone. Export a Mint's methods from a module of your own
and import them where you need them; see [TypeScript](README.md#typescript)
for the pattern, which also exports the `Money` type.

## Amounts are major units

In v4, numbers and strings without a decimal point were minor units, and
strings with one were major units. In v5 the amount is always in major units,
and an amount is required.

```js
import { Mint, USD } from '@bloombug/money';

const { Money, fromMinor, zero } = new Mint({
  currencies: { USD },
  defaultCurrency: USD,
});

// v4: Money(1999) was $19.99
Money(1999).format(); // => '$1,999.00'
fromMinor(1999).format(); // => '$19.99'

// v4: Money() was $0.00
zero().format(); // => '$0.00'
Money(); // throws InvalidAmountError
```

If your amounts come from cart.js, Liquid or a database column in cents, use
`fromMinor`. If they come from the Shopify Admin or Storefront API, use
`fromJSON`.

This change doesn't throw, so tests that only check for errors won't find it.
Before upgrading, audit every `Money(...)` call:

1. Search for calls whose amount is a number or a string with no decimal
   point, such as `Money(1999)`, `Money(cents)` or `Money('1999')`.
2. v4 read these as minor units. Switch each one to `fromMinor(...)`, or pass
   a major-unit string such as `Money('19.99')`.

## Reading amounts

`money.amount` is now a decimal string in major units, padded to the
currency's minor unit and never rounded. It replaces `toNumber()`,
`toDecimal()` and `toFractional()`. For integer minor units, `toMinor()`
replaces `toMinorUnit()` and `toBigInt()` and returns a `bigint`.

v4 rounded for you when it converted to minor units. v5 doesn't: `toMinor()`,
`split()` and `allocate()` throw `InvalidAmountError` if the amount has
fractions of a minor unit, such as `29.999` USD. Call `round()` first, with a
mode if you need one, so every rounding is visible in your code. Apart from
`divide()` and `ratio()` past `divisionPrecision`, formatting is the one place
v5 rounds on its own, and it never changes the value.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const money = Money('29.999');

money.amount; // => '29.999'
money.round().amount; // => '30.00'
money.toMinor(); // throws InvalidAmountError
money.round().toMinor(); // => 3000n
money.round('trunc').toMinor(); // => 2999n
Number(money.amount); // => 29.999
```

`clone()` is gone because Money is immutable and can be shared freely.

`amount` and `currency` are read-only getters, not own properties, so
`Object.keys()`, spread (`{ ...money }`) and `structuredClone` don't copy
them. Use `toJSON()` when you need plain data.

## Comparison and coercion

`compareTo()` is now `compare()`. Ordering money in different currencies with
`compare()`, `gt()`, `gte()`, `lt()` or `lte()` throws `CurrencyMismatchError`
instead of converting; `equals()` returns `false`.

v4 Money coerced to its formatted string, so `a < b` compared text and
`a - b` gave `NaN` without complaint. In v5, coercing Money to a number throws
a `TypeError`, so these fail loudly. Replace them with methods:

| v4                  | v5                     |
| ------------------- | ---------------------- |
| `a < b`, `a > b`    | `a.lt(b)`, `a.gt(b)`   |
| `a <= b`, `a >= b`  | `a.lte(b)`, `a.gte(b)` |
| `a == b`, `a === b` | `a.equals(b)`          |
| `a - b` in a sort   | `a.compare(b)`         |
| `'' + money`        | `money.format()`       |

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const prices = [Money('5'), Money('1.50'), Money('3')];

prices.sort((a, b) => a.compare(b)).map((m) => m.amount); // => ['1.50', '3.00', '5.00']
`Cheapest: ${prices[0].format()}`; // => 'Cheapest: $1.50'
`Cheapest: ${prices[0]}`; // => 'Cheapest: 1.50 USD'
prices[0] < prices[1]; // throws TypeError
'Cheapest: ' + prices[0]; // throws TypeError
```

v4's `toString()` returned `format()` in the Mint's default locale, such as
`'$1.50'`. In v5 it returns the exact amount and code, `'1.50 USD'`, the same
in every locale and never rounded. Template literals and `String(money)` call
`toString()`, so call `format()` wherever text is shown to people. The `+`
operator throws, because it asks for a number first.

## Arithmetic

`add` and `subtract` only accept Money in the same currency, and no longer
accept plain numbers. Mixing currencies throws `CurrencyMismatchError`, where
v4 converted through the Mint's exchange.

`multiply` and `divide` only take a number, string or bigint. To divide money
by money (to get a percentage, say), use `ratio()`, which returns a string.

```js
import { Mint, CAD, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });

Money('30').ratio(Money('120')); // => '0.25'
Money('30').multiply('1.5').amount; // => '45.00'
Money('30').add(Money('10', 'CAD')); // throws CurrencyMismatchError
Money('30').divide(Money('2')); // throws TypeError
```

Money from two Mints used the left operand's Mint in v4, so `a.add(b)` and
`b.add(a)` could round, divide and format differently. In v5, `add`,
`subtract` and `ratio` throw `MintMismatchError` when the Mints differ in
`roundingMode`, `divisionPrecision` or `defaultLocale`. Mints with the same
settings mix as before, and the result still keeps the left operand's Mint
and its currencies. `equals()` and `compare()` work across any Mints.

New in v5: `abs()`, `round()`, `isPositive()`, `isNegative()`, `allocate()`,
`split()` and the Mint helpers `zero()`, `sum()`, `min()` and `max()`.
`min()` and `max()` take an iterable and return a new Money of the Mint they're
called on, not one of the items; an empty list throws `RangeError`.

## Exchange rates

The Mint no longer has an `exchange`. Build an `Exchange` from a
`RateProvider` and pass money to it, or call `money.convert(to, rate)` with a
rate you already have. `ExchangeStore`, `InMemoryExchangeStore`, `Rate`,
`addRate` and `refreshRates` are gone.

```js
import { Exchange, Mint, StaticRateProvider, CAD, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });

// v4: mint.exchange.addRate(USD, CAD, 1.26)
const exchange = new Exchange(
  new StaticRateProvider({ USD: { CAD: '1.26' }, CAD: { USD: '0.79' } })
);

// v4: mint.exchange.convert(Money(1000), CAD)
exchange.convert(Money('10'), CAD).amount; // => '12.60'
Money('10').convert(CAD, '1.26').amount; // => '12.60'
```

Rates in a `StaticRateProvider` are positive decimal strings or finite numbers
(read with `String(rate)`, like `Money` amounts). A missing rate throws
`UnknownRateError`. Conversion is synchronous; if your rates come from an API,
fetch them first and build a new `StaticRateProvider` from the result each
time you refresh, or write your own `RateProvider` over your cache. See
[Live rates](README.md#live-rates).

## Formatting

`format()` and `toLocaleString()` now take `(locales?, options?)` only. v4 also
accepted options as the first argument; in v5, pass `undefined` for the
locale. An options object in the first position throws a `TypeError`.

```js
import { Mint, USD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });

// v4: Money(1000).format({ currencyDisplay: 'code' })
Money('10').format(undefined, { currencyDisplay: 'code' }); // => 'USD 10.00'
Money('10').format({ currencyDisplay: 'code' }); // throws TypeError
```

Formatting is now done from the exact decimal string, so large amounts keep
every digit. Display rounds with the Mint's rounding mode, never shows
`-$0.00`, and rounds currencies with a non-decimal `base` to a whole minor
unit first. v5 adds `formatToParts(locales?, options?)`, which returns
`format()`'s output as `Intl.NumberFormat` parts, and `mint.formatter()`, which
builds a reusable function for formatting many amounts.

## JSON

`toJSON()` now returns Shopify's `MoneyV2` shape, with the amount as a decimal
string in major units and the code under `currencyCode`. Read it back with
`fromJSON`, which needs a `currencyCode` and throws
`MissingCurrencyError` without one, whatever the Mint's default currency.

```js
import { Mint, USD } from '@bloombug/money';

const mint = new Mint({ currencies: { USD }, defaultCurrency: USD });

// v4: { amount: 1999, currency: 'USD' }
mint.Money('19.99').toJSON(); // => { amount: '19.99', currencyCode: 'USD' }
mint.fromJSON({ amount: '19.99', currencyCode: 'USD' }).format(); // => '$19.99'
```

`fromJSON` only reads `MoneyV2`: its `amount` must be a string, and a number
throws `InvalidAmountError`. So v4 JSON, whose `amount` was a number in v4
minor units, can't go through it. Read stored v4 JSON with
`mint.fromMinor(json.amount, json.currency)`, except in two cases:

- `MGA` and `MRU` had minor units of one fifth in v4 and have hundredths in
  v5, so pass the amount to `Money` and divide it by 5.
- After a `divide`, v4 could store a fraction of a minor unit, which
  `fromMinor` rejects. Pass the amount to `Money` and divide it by the minor
  units in one major unit (100 for `USD`) to keep every digit; add `round()`
  for whole minor units.

```js
import { MGA, Mint, USD } from '@bloombug/money';

const mint = new Mint({ currencies: { MGA, USD } });

// v4: { amount: 1999, currency: 'USD' }
mint.fromMinor(1999, 'USD').amount; // => '19.99'

// v4: { amount: 7, currency: 'MGA' } was 7 fifths
mint.Money(7, 'MGA').divide(5).amount; // => '1.40'

// v4: { amount: 3.3333333333333335, currency: 'USD' }
mint.fromMinor(3.3333333333333335, 'USD'); // throws InvalidAmountError
mint.Money(3.3333333333333335, 'USD').divide(100).amount; // => '0.033333333333333335'
mint.Money(3.3333333333333335, 'USD').divide(100).round().amount; // => '0.03'
```

A whole number past `Number.MAX_SAFE_INTEGER` (2^53 - 1) may already have lost
units by the time it reaches the library, so `Money()`, `fromMinor()` and the
other methods that take a number reject it with `InvalidAmountError`. Store
and send large amounts as strings, and read them with
`fromMinor('9007199254740993')` or `Money('90071992547409.93')`.

## Currencies

The currency list is now generated from the official ISO 4217 data, which
changes a few entries:

- `MGA` and `MRU` follow ISO and have `exponent: 2` with base 10. v4 used
  base 5 with exponent 1.
- `ANG`, `BGN`, `HRK`, `SLL` and `ZWL` were replaced and are now historical.
  Their successors `XCG`, `SLE` and `ZWG` were added (`BGN` and `HRK` moved to
  `EUR`).
- `VED` is now the current Venezuelan bolívar digital. The bolívar fuerte it
  stood for in v4 is `VEF`, in the historical group, alongside `MRO`.
- `XAD` was added. `XXX` moved to the non-standard group.

Every currency is still a named export and part of `currencies`.

Custom currencies are checked when the Mint is created, and an invalid one
throws `InvalidCurrencyError`:

- `isoCode` must be 1 to 16 letters, digits or underscores, so a v4 code such
  as `'BTC-LN'` needs renaming, and it must equal the key it's registered
  under.
- `exponent` must be an integer from 0 to 18.
- `base` is now optional and defaults to 10. A custom base must be an integer
  from 2 to 1,000 with only 2 and 5 as prime factors.
- One minor unit may need at most 100 decimal places, the most
  `Intl.NumberFormat` can show.

The Mint copies and freezes custom currency objects.

## Errors

All library errors now extend `MoneyError`. New errors:
`CurrencyMismatchError`, `MissingCurrencyError`, `InvalidAmountError`,
`InvalidCurrencyError`, `InvalidRoundingModeError`, `InvalidAllocationError`,
`DivisionByZeroError`, `ResultTooLargeError` and `MintMismatchError`.
`UnknownCurrencyError` and `UnknownRateError` remain. `MintMissingError` and
`ExchangeMissingError` are gone. Programming mistakes, like passing a non-Money value to `add` or
coercing Money to a number, throw `TypeError`; an out-of-range Mint
`divisionPrecision` throws `RangeError`.

## Testing

`@bloombug/jest-money` was written for v4 and doesn't support v5. Assert on
`String(money)` instead, such as `'10.00 USD'`; see
[Testing](README.md#testing) for deep equality and what it compares.

## Runtimes and packaging

- Node 22.12 or later, or a browser with native `BigInt`, ES2022 and
  `Intl.NumberFormat` v3: Chrome and Edge 106+, Firefox 116+, Safari 15.4+.
  Formatting passes `roundingMode` and `signDisplay: 'negative'`, which older
  engines reject.
- The package ships ESM (`dist/index.js`), CommonJS (`dist/index.cjs`) and
  types for both, through `exports`. Deep imports into `dist` aren't
  supported.
- In Node and in bundlers such as webpack, Vite, Rollup and esbuild,
  `require()` and `import` both load the ESM build, so an app that uses both
  gets one copy of the library. Only with `require()` of ES modules turned off
  (`--no-experimental-require-module`) does `require()` load the CommonJS
  build, giving two copies whose Money and errors don't recognise each other:
  pass `toJSON()` between them, not Money.
- The same holds for any two installs of the package, as with `npm link`,
  workspaces or duplicate versions in `node_modules`: an app should have one
  copy. Money from another copy throws a `TypeError` that says so. Run
  `npm ls @bloombug/money` to find duplicates.
- bigdecimal.js is no longer a dependency or part of the API; the package has
  no runtime dependencies.
