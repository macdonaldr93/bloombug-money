# Contributing

Thanks for helping out. Bug reports and pull requests are welcome on
[GitHub](https://github.com/macdonaldr93/bloombug-money).

## Setup

You need Node 22.19 or later (24.11 or later on Node 24) and the npm that
comes with it: some dev tools need it, and the committed `.npmrc` sets
`engine-strict`, so `npm ci` fails on older versions. The published package
itself runs on Node 22.12 and later.

```sh
npm ci
```

The committed `.npmrc` turns off dependency install scripts and saves exact
versions; nothing in the toolchain needs an install script.

## Checks

```sh
npm test            # vitest, including the code samples in the docs
npm run lint        # eslint and prettier (`npm run format` fixes formatting)
npm run typecheck
npm run build
npm run size        # bundle size limits
npm run test:dist   # build, then load dist through the package exports
npm run test:types  # type tests
```

Please add a test for any bug fix or new behaviour.

Code samples fenced as `js` or `ts` in the README and `docs/` run as tests.
Fence a sample as `js no-run` only when it needs something the tests don't
have, like a database driver.

## Currencies

`src/currencies/iso-4217.ts` is generated from the official ISO 4217 list.
Don't edit it by hand; run `npm run currencies` to regenerate it, or
`npm run currencies:check` to see whether it's out of date.

## Commits

Use one-line [conventional commits](https://www.conventionalcommits.org/),
e.g. `fix(format): round non-decimal currencies before display`.
