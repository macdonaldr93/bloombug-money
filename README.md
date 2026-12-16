<img src="docs/logo.png" alt="" width="96" height="96">

# @bloombug/money

![NPM](https://img.shields.io/npm/l/@bloombug/money)
![npm bundle size (scoped)](https://img.shields.io/bundlephobia/min/@bloombug/money)

Exact, immutable money for JavaScript and TypeScript. Amounts are decimal
strings in major units, the same shape Shopify's `MoneyV2` uses, so nothing
is lost to floating point and nothing is converted behind your back.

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

Requires Node 22 or later, or any ES2022 browser. Ships ESM, CommonJS and
TypeScript types, with no runtime dependencies: `Mint` and `Money` together
are about 5.3 kB minified and brotlied.

## Docs

- [Guide and API](https://macdonaldr93.github.io/bloombug-money/#/)
- [Upgrading from v4](./docs/MIGRATING-v5.md)
- [Storing money](./docs/STORING-MONEY.md): database columns, drivers and
  server-rendered apps
- [Examples](./examples)
