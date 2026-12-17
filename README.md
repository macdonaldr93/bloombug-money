<img src="docs/logo.png" alt="" width="96" height="96">

# @bloombug/money

![NPM](https://img.shields.io/npm/l/@bloombug/money)
![npm bundle size (scoped)](https://img.shields.io/bundlephobia/min/@bloombug/money)

Exact, immutable money for JavaScript and TypeScript, with human- and API-friendly decimals.

- **Exact decimals.** `0.1 + 0.2` is exactly `0.30`, never `0.30000000000000004`.
- **No hidden rounding.** You choose when and how to round.
- **Currency-safe.** Mixing currencies throws instead of returning a wrong
  total.
- **Exact splits.** `split` and `allocate` always add back up to the
  total.
- **API- and database-ready.** Values use the same `{ amount, currencyCode }`
  shape as Shopify's `MoneyV2`.
- **Small.** No dependencies, about 5.8 kB, and works in modern browsers and
  Node 22+.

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

## Installation

```shell
npm install @bloombug/money
```

```shell
yarn add @bloombug/money
```

Works in any browser or runtime with native `BigInt`, ES2022 and
`Intl.NumberFormat` v3: Chrome and Edge 106+, Firefox 116+, Safari 15.4+
(iOS 15.4+) and Node 22+. `BigInt` can't be polyfilled, so there is no
fallback for older browsers.

Ships ESM, CommonJS and TypeScript types, with no runtime dependencies: `Mint`
and `Money` together are about 5.8 kB minified and brotlied.

## Performance

Measured on an Apple M5 Pro with Node 24, against v4.1.0, dinero.js,
currency.js, big.js and plain numbers:

- A 50-line cart (line totals, tax, total, all formatted) takes about 21 µs,
  1.8× faster than v4.
- `format()` is 2.2× faster than in v4, and a reusable `mint.formatter()` is
  3.2× faster, as fast as a cached `Intl.NumberFormat`.
- Parsing is 1.3× faster than v4 and dinero.js, `toMinor()` matches
  dinero.js, and `split()` is 6× faster than dinero.js's `allocate`.
- `add()` is 1.9× faster than in v4, and `sum()` adds 1,000 amounts in about
  9 µs.
- Each `Money` value retains 128 bytes, or 152 once its `amount` has been
  read.

Division, comparison and JSON round trips are 1.3–1.7× slower than in v4,
because v5 validates every value and keeps exact decimals. See
[Performance](./docs/PERFORMANCE.md) for every scenario, where other
libraries are faster, and how to rerun the benchmarks.

## Docs

- [Guide and API](https://macdonaldr93.github.io/bloombug-money/#/)
- [Upgrading from v4](./docs/MIGRATING-v5.md)
- [Integrations](./docs/INTEGRATIONS.md): Stripe, Shopify, databases and
  server-rendered apps
- [Performance](./docs/PERFORMANCE.md): benchmarks against v4 and other
  libraries
- [Examples](./examples)
