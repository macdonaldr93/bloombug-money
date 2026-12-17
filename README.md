<img src="docs/logo.png" alt="" width="96" height="96">

# @bloombug/money

![NPM](https://img.shields.io/npm/l/@bloombug/money)
![npm bundle size (scoped)](https://img.shields.io/bundlephobia/minzip/@bloombug/money)

Exact, immutable money for JavaScript and TypeScript, with human- and API-friendly decimals.

- **Exact decimals.** `'0.1'` plus `'0.2'` is exactly `'0.30'`, never
  `0.30000000000000004`.
- **No hidden rounding.** Amounts round only when you call `round()`, or when
  a division needs more significant digits than the Mint keeps (34 by
  default).
- **Currency-safe.** Mixing currencies throws instead of returning a wrong
  total.
- **Exact splits.** `split` and `allocate` always add back up to the
  total.
- **API- and database-ready.** Values use the same `{ amount, currencyCode }`
  shape as Shopify's `MoneyV2`.
- **Small.** No dependencies, and `Mint` and `Money` are about 6.7 kB
  minified and brotlied. Works in modern browsers and Node 22.12+.

```js
import { Mint, USD, CAD } from '@bloombug/money';

const { Money } = new Mint({ currencies: { USD, CAD }, defaultCurrency: USD });

const price = Money('19.99');
const total = price.add(Money('5.01'));
total.format(); // => '$25.00'

total.split(3).map((share) => share.amount); // => ['8.34', '8.33', '8.33']

total.toJSON(); // => { amount: '25.00', currencyCode: 'USD' }

price.add(Money('10', 'CAD')); // throws CurrencyMismatchError
```

A `Mint` holds the currencies your app uses and its defaults for locale and
rounding, and creates Money: an exact, immutable amount in one currency.
Unlike dinero.js, amounts are major-unit decimal strings that match `MoneyV2`
and SQL `NUMERIC` as they are; unlike currency.js, nothing rounds unless you
ask; and unlike big.js, every value carries its currency.

## Installation

```shell
npm install @bloombug/money
```

```shell
yarn add @bloombug/money
```

Works in any browser or runtime with native `BigInt`, ES2022 and
`Intl.NumberFormat` v3: Chrome and Edge 106+, Firefox 116+, Safari 15.4+
(iOS 15.4+) and Node 22.12+. `BigInt` can't be polyfilled, so there is no
fallback for older browsers.

Ships ESM, CommonJS and TypeScript types, with no runtime dependencies.

## Performance

Measured on an Apple M5 Pro with Node 24, against dinero.js, currency.js,
big.js and plain numbers:

- A 50-line cart (line totals, tax, total, all formatted) takes about 21 µs,
  1.8–1.9× faster than dinero.js and 2.6× faster than currency.js.
- A reusable `mint.formatter()` is within 5% of a cached `Intl.NumberFormat`.
- Parsing is 1.3× faster than dinero.js, `toMinor()` matches it, and
  `split()` is 6× faster than its `allocate`.
- `add()` is 2.4× faster than big.js and about 6× faster than dinero.js, and
  `sum()` adds 1,000 amounts in about 9 µs.
- Each `Money` value retains 128 bytes, or 152 once its `amount` has been
  read, against 230–270 for the other libraries.

currency.js is 1.4–2.1× faster at division, comparison and `toMinor()`,
because it works on floats and rounds every result. See
[Performance](./docs/PERFORMANCE.md) for every scenario, a library-by-library
comparison, and how to rerun the benchmarks.

## Docs

- [Guide and API](https://macdonaldr93.github.io/bloombug-money/#/)
- [Upgrading from v4](./docs/MIGRATING-v5.md)
- [Integrations](./docs/INTEGRATIONS.md): Stripe, Shopify, databases and
  server-rendered apps
- [Performance](./docs/PERFORMANCE.md): benchmarks against other money
  libraries
- [Examples](./examples)
