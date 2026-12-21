# @bloombug/money

[![npm](https://img.shields.io/npm/v/@bloombug/money)](https://www.npmjs.com/package/@bloombug/money)
[![CI](https://img.shields.io/github/actions/workflow/status/macdonaldr93/bloombug-money/main.yml?branch=main&label=CI)](https://github.com/macdonaldr93/bloombug-money/actions/workflows/main.yml)
[![Node](https://img.shields.io/node/v/@bloombug/money)](https://nodejs.org/)
[![License](https://img.shields.io/npm/l/@bloombug/money)](./LICENSE)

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
- **Small.** No dependencies, and `Mint` and `Money` are about 7 kB
  minified and brotlied. Works in modern browsers and Node 22.12+.

Create a `Mint` with the currencies your app uses, then make Money from it:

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
(iOS 15.4+) and Node 22.12+. `BigInt` can't be polyfilled, so there is no
fallback for older browsers.

Ships ESM, CommonJS and TypeScript types, with no runtime dependencies.

## Performance

A 50-line cart (line totals, tax, total, all formatted) takes about 21 µs on an
Apple M5 Pro with Node 24, 1.8–1.9× faster than dinero.js. See
[Performance](./docs/PERFORMANCE.md) for every scenario, where other libraries
are faster, and how to rerun the benchmarks.

## Docs

- [Guide and API](https://macdonaldr93.github.io/bloombug-money/#/)
- [Upgrading from v4](./docs/MIGRATING-v5.md)
- [Integrations](./docs/INTEGRATIONS.md): Stripe, Shopify, databases and
  server-rendered apps
- [Performance](./docs/PERFORMANCE.md): benchmarks against other money
  libraries
- [React](./docs/REACT.md): components and hooks from
  [@bloombug/react-money](https://github.com/macdonaldr93/bloombug-react-money)
- [Examples](./examples)
- [Storefront example](https://github.com/macdonaldr93/bloombug-examples/tree/main/storefront):
  a Shopify-style product page and cart in React, with prices from
  `@bloombug/money` through `@bloombug/react-money` and a Liquid section
  rendered by `@bloombug/liquidlite`
