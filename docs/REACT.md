# React

[@bloombug/react-money](https://github.com/macdonaldr93/bloombug-react-money)
puts a Mint where your components can reach it and renders Money as text. It
works with React 18.3 or 19, in the browser, on the server and in Server
Components. This page covers the basics; the
[full guide](https://github.com/macdonaldr93/bloombug-react-money/blob/main/docs/README.md)
has every option, framework setup and error. The
[storefront example](https://github.com/macdonaldr93/bloombug-examples/tree/main/storefront)
shows it in a full app: a product page and cart with a Mint per market.

The samples on this page need React and @bloombug/react-money, so they're
marked `no-run` here; they run as part of that package's test suite.

```shell
npm install @bloombug/react-money @bloombug/money
```

## Getting started

Create the Mint once, outside your components, and put a `MintProvider` at
the root of your app:

```tsx no-run
import { Mint, CAD, USD } from '@bloombug/money';
import { MintProvider, MoneyText, useMint } from '@bloombug/react-money';
import { renderToString } from 'react-dom/server';

const mint = new Mint({
  currencies: { CAD, USD },
  defaultCurrency: CAD,
  defaultLocale: 'en-CA',
});

function Total() {
  const { Money } = useMint();
  const total = Money('19.99').add(Money('5.01'));
  return <MoneyText money={total} className="total" />;
}

const app = (
  <MintProvider mint={mint}>
    <Total />
  </MintProvider>
);

renderToString(app); // => '<span class="total">$25.00</span>'
```

## What's in it

- `MintProvider` makes a Mint available to the components below it. Pass the
  same Mint on every render: a new one re-renders everything that reads it.
- `useMint()` returns that Mint. Its methods are bound, so destructure
  `Money`, `fromJSON` and the rest.
- `useMoneyFormatter(locales?, options?)` returns the Mint's
  [`formatter()`](README.md#formatting-many-amounts), the same function for
  equal settings, for lists and tables.
- `MoneyText` renders `money.format(locales, options)` in a `<span>` and
  passes every other prop to it. It reads no context.

## Server rendering

`format()` never reads the runtime's locale, so the server and the browser
format alike when they build the Mint with the same `defaultLocale`. Choose
the locale on the server, from the `Accept-Language` header or the user's
settings, and send it to the browser with the page; don't read
`navigator.language` while rendering. See
[Server-rendered apps](INTEGRATIONS.md#server-rendered-apps).

## Server Components

`MoneyText` needs no provider, so Server Components can render it. The
provider and hooks are marked `'use client'`. A Mint and Money can't be
passed from a Server Component to a Client Component, so render
`MintProvider` from a client component of your own that creates the Mint,
and pass Money across as `money.toJSON()`.

## One copy of @bloombug/money

`MintProvider` and `MoneyText` throw `TypeError` for a Mint or Money from a
second copy of @bloombug/money, which `npm link`, workspaces and pnpm can
install. Run `npm ls @bloombug/money` to find the copies and `npm dedupe` to
merge them.
