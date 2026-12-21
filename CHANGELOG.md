# Changelog

All notable changes to this project are documented here. The format is based
on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project
follows [Semantic Versioning](https://semver.org/).

## [5.1.2] - 2026-12-20

### Changed

- Links point at the `rymacs` GitHub account, which `macdonaldr93` was
  renamed to.

## [5.1.1] - 2026-12-20

### Added

- SECURITY.md describes the security model: which input is untrusted, the
  size limits and bounded caches that protect against it, and what is trusted
  as host code.
- The README and the docs site link the
  [storefront example](https://github.com/rymacs/bloombug-examples/tree/main/storefront),
  a product page and cart in React built with `@bloombug/money`,
  `@bloombug/react-money` and `@bloombug/liquidlite`.
- More npm keywords, so the package is easier to find.

## [5.1.0] - 2026-12-17

### Changed

- `mint.formatter()` returns the same function for equal locales and option
  values on the same Mint, so it can be called in a React render and passed
  to memoized code. Options holding an object or a function still give a new
  function each time.

## [5.0.1] - 2026-12-17

### Changed

- `mint.formatter()` is about six times faster to create: checking its
  options reuses the formatter cache instead of building a new
  `Intl.NumberFormat` every time.
- `format()` with a new options object holding the same values, as in a React
  render, is as fast as reusing one object.
- The formatter caches keep what's in use: they drop the least recently used
  formatters instead of emptying when full, keeping at least the 200 most
  recently used and at most 400.
- Money from another copy of the library throws a `TypeError` that names the
  second copy, instead of "Expected a Money value".

## [5.0.0] - 2026-12-17

v5 rewrites the core. See [Upgrading from v4 to v5](docs/MIGRATING-v5.md) for
before-and-after examples of every change below. 4.x is no longer supported
once 5.0.0 is published.

### Breaking

- **Silent change:** amounts are always major units, so `Money(1999)` is
  $1,999.00, not $19.99, and nothing throws. Use `fromMinor()` for minor
  units, and check every `Money(...)` call that passes a number or a string
  without a decimal point (see the migration guide).
- `money.amount` is an exact decimal string in major units instead of a
  bigdecimal.js object in minor units.
- `toJSON()` returns Shopify's `MoneyV2` shape,
  `{ amount: '19.99', currencyCode: 'USD' }`, and `fromJSON()` reads it,
  requiring both fields.
- Money in different currencies can't be added, subtracted or ordered with
  `compare()`, `gt()`, `gte()`, `lt()` or `lte()`; it throws
  `CurrencyMismatchError` instead of converting through the Mint. `equals()`
  returns `false`.
- `add()`, `subtract()` and `ratio()` throw `MintMismatchError` for Money from
  Mints with a different `roundingMode`, `divisionPrecision` or
  `defaultLocale`, the settings that change arithmetic, rounding and
  formatting. v4 used the left operand's Mint whatever its settings. Mints
  that agree on these settings mix; the result keeps the left operand's
  Mint, whose currencies resolve later lookups such as `convert()`.
  `equals()` and `compare()` work across any Mints.
- `add()` and `subtract()` take Money only, not plain numbers.
- `compareTo()` is now `compare()`, which returns exactly `-1`, `0` or `1`.
- `multiply()` and `divide()` take numbers only; use `ratio()` to divide money
  by money. Money passed where an amount or factor belongs, as in
  `Money(money)`, `fromMinor(money)` or `multiply(money)`, throws `TypeError`.
- Coercing Money to a number (`a < b`, `'' + money`) throws `TypeError`.
- `toString()`, and so template literals and `String(money)`, return the exact
  amount and code, such as `'1234.50 USD'`, instead of locale-formatted text.
  Use `format()` for display.
- `amount` and `currency` are read-only getters, so `Object.keys()`, spread
  and `structuredClone` don't copy them; use `toJSON()` for plain data.
  Assigning to them throws `TypeError` in strict mode.
- Nothing rounds to minor units implicitly. `toMinor()`, `split()` and
  `allocate()` throw `InvalidAmountError` when the amount has fractions of a
  minor unit; call `round()` first. Apart from `divide()` and `ratio()` past
  `divisionPrecision`, only display formatting rounds on its own.
- `new Mint()` needs `currencies`, and there is no implicit USD default.
  `defaultPrecision` and `defaultRoundingMode` are now `divisionPrecision` and
  `roundingMode`. Rounding modes are strings named as in `Intl.NumberFormat`
  (`'halfExpand'`, `'halfEven'`, `'trunc'`, ...), and `'halfCeil'` and
  `'halfFloor'` are new. `RoundingMode` is now only the TypeScript type of
  these strings: the bigdecimal.js enum is gone, so `RoundingMode.HALF_UP`
  no longer compiles.
- `divisionPrecision` defaults to 34 significant digits instead of 16, so
  `divide()` results that don't terminate keep more digits.
- `Money()` with no amount throws instead of returning zero.
- `mint.toCurrency()` is now `mint.getCurrency()`.
- `Money` is exported as a type only: create Money through a Mint and check
  for it with `isMoney()` instead of `instanceof`.
- `Money()`, `fromMinor()` and other amount and factor arguments reject a
  whole number past `Number.MAX_SAFE_INTEGER` with `InvalidAmountError`, since
  it may already have lost units; pass larger amounts as a bigint or string.
- `fromJSON()` requires `amount` to be a string, as in `MoneyV2`; a number
  throws `InvalidAmountError`.
- `new Mint()` checks `defaultLocale`: a non-string throws `TypeError` and an
  invalid tag throws `RangeError`. The tag is stored canonical, so
  `mint.defaultLocale` may differ in case from what was passed.
- `format()` and `toLocaleString()` take `(locales, options)`; options in the
  first position throw `TypeError`.
- `MGA` and `MRU` now follow ISO 4217 (exponent 2, base 10). `ANG`, `BGN`,
  `HRK`, `SLL` and `ZWL` moved to the historical group, and `VED` is now the
  current Venezuelan bolívar digital. `XXX` moved to the non-standard group.
- Custom currencies are checked when the Mint is created, and an invalid one
  throws `InvalidCurrencyError`: `isoCode` must be 1 to 16 letters, digits or
  underscores (so `'BTC-LN'` is rejected) and equal the key it's registered
  under, `exponent` must be an integer from 0 to 18, `base` is optional
  (default 10) and must be an integer from 2 to 1,000 with only 2 and 5 as
  prime factors, and one minor unit may need at most 100 decimal places (the
  most `Intl.NumberFormat` can show). The Mint stores each definition frozen,
  copying it unless it's already a frozen plain object.
- Requires Node 22.12 or later, or a browser with native `BigInt`, ES2022 and
  `Intl.NumberFormat` v3: Chrome and Edge 106+, Firefox 116+, Safari 15.4+.
  The package ships ESM and CommonJS through `exports`; deep imports into
  `dist` aren't supported.

### Added

- `Exchange`, `StaticRateProvider` and the `RateProvider` interface for
  explicit conversion, plus `money.convert(to, rate)`. `exchange.convert()`
  checks that the Mint registers the target currency, with the same
  definition, before it asks the provider for a rate.
- `allocate()` and `split()` with `roundRobin`, `roundRobinReverse` and
  `nearest` strategies.
- `abs()`, `round()`, `ratio()`, `toMinor()`, `isPositive()`, `isNegative()`,
  `formatToParts()`, and the Mint helpers `zero()`, `sum()`, `min()` and `max()`.
  `sum()`, `min()` and `max()` take an iterable and return a new Money of the
  Mint they're called on, not one of the items. `sum([])` is zero, and
  `min([])` and `max([])` throw `RangeError`.
- `MoneyError` and specific errors: `CurrencyMismatchError`,
  `MissingCurrencyError`, `InvalidAmountError`, `InvalidCurrencyError`,
  `InvalidRoundingModeError`, `InvalidAllocationError`, `DivisionByZeroError`,
  `ResultTooLargeError` and `MintMismatchError`. A bad rounding mode, also
  in format options, throws `InvalidRoundingModeError`.
- The currency list is generated from the official ISO 4217 data, adding
  `XCG`, `SLE`, `ZWG`, `XAD` and the historical `VEF` and `MRO`. Every
  currency is a tree-shakeable named export. Codes ISO 4217 gives no minor
  unit, such as `XAU` and `XDR`, are left out.
- Formatting works from the exact decimal string, uses the Mint's rounding
  mode, and never shows negative zero.
- `mint.formatter(locales?, options?)` returns a reusable function that
  formats Money like `format()`, validating the locales and options once.
- Currency codes match case-insensitively everywhere a code is accepted
  (`Money('1', 'usd')`, `fromMinor()`, `fromJSON()`, `convert()`,
  `defaultCurrency`, `StaticRateProvider` lookups), so Stripe's lowercase
  codes work as-is. Output uses the registered spelling, and registering two
  codes that differ only in case throws `InvalidCurrencyError`.

### Changed

- `UnknownCurrencyError` and `UnknownRateError` now extend `MoneyError`, so
  one `instanceof MoneyError` check catches them with the other library
  errors. `UnknownCurrencyError`'s message now reads "Currency 'EUR' isn't
  registered with this Mint".
- No runtime dependencies: decimal arithmetic runs on native `BigInt` instead
  of bigdecimal.js. `Mint` and `Money` together are about 6.8 kB minified and
  brotlied, down from 14.3 kB.
- `require()` loads the ESM build in Node and in bundlers that read the
  `module` condition, so `require` and `import` share one copy of the library.

### Removed

- `toNumber()`, `toDecimal()`, `toFractional()`, `toMinorUnit()`, `toBigInt()`
  and `clone()`. Use `amount` and `toMinor()`; Money is immutable, so it never
  needs copying.
- `mint.exchange`, `ExchangeStore`, `InMemoryExchangeStore`, `Rate`,
  `addRate` and `refreshRates`.
- `initGlobalMint`, `MintMissingError` and `ExchangeMissingError`.
- The `Big` and `BigDecimal` re-exports from bigdecimal.js, and the
  `RoundingMode` enum (see Breaking).

### Fixed

- Conversion and display are exact for currencies whose minor unit isn't a
  power of ten.
- Large amounts no longer lose digits to floats when formatted or serialized.
- Hostile or oversized input can't hang parsing or arithmetic; results that
  grow too large throw `ResultTooLargeError`.

## [4.1.1] - 2026-12-16

### Fixed

- Conversion uses both currencies' bases and divides exactly, so converting
  to or from a currency with a non-decimal minor unit gives the right amount.
- Scalar arguments to `multiply` and `divide` are treated as plain numbers.
- Comparisons between currencies agree with `compareTo`.
- `initGlobalMint` works without options.
- `isMoney` is safe to call with `null` and primitives.
- Examples and docs no longer show operations mutating Money.

[5.1.2]: https://github.com/rymacs/bloombug-money/compare/v5.1.1...v5.1.2
[5.1.1]: https://github.com/rymacs/bloombug-money/compare/v5.1.0...v5.1.1
[5.1.0]: https://github.com/rymacs/bloombug-money/compare/v5.0.1...v5.1.0
[5.0.1]: https://github.com/rymacs/bloombug-money/compare/v5.0.0...v5.0.1
[5.0.0]: https://github.com/rymacs/bloombug-money/compare/v4.1.1...v5.0.0
[4.1.1]: https://github.com/rymacs/bloombug-money/compare/v4.1.0...v4.1.1
