# Benchmarks

Speed and memory benchmarks for `@bloombug/money`, next to the previous major
version and a few other ways of handling money in JavaScript. Results and
notes are in [docs/PERFORMANCE.md](../docs/PERFORMANCE.md).

These don't run in CI. The `bench` workflow can be started by hand from the
Actions tab.

## Running

You need Node 22.18 or later, which runs the TypeScript files directly.

```shell
npm ci
npm run bench         # speed: builds, then runs vitest bench
npm run bench:memory  # memory: builds, then runs bench/memory.ts with --expose-gc
```

Both build first and load the library from `dist/index.js`, so they measure
the code that ships, not `src/`.

To run some scenarios only, pass a name filter:

```shell
npx vitest bench --run --config vitest.bench.config.ts -t "cart|format"
```

## What's measured

`money.bench.ts` times each scenario in `libraries.ts` for every library with
[vitest bench](https://vitest.dev/guide/benchmarking) (tinybench underneath):
one second of samples after a short warm-up. `hz` in the output is calls per
second; most scenarios do 1,000 operations per call, so 10,000 hz is ten
million operations per second.

| Scenario        | One call does                                           |
| --------------- | ------------------------------------------------------- |
| parse           | 1,000 values from decimal strings                       |
| add             | 999 chained additions, and `sum()` over the same list   |
| multiply        | 1,000 multiplications by 1.13, rounded to cents         |
| divide          | 1,000 divisions by 3, rounded to cents                  |
| compare         | 1,000 comparisons                                       |
| split           | 1,000 splits into three parts                           |
| toMinor         | 1,000 conversions to integer minor units                |
| format, en-US   | 1,000 `format()` calls with the default locale          |
| format, de-DE   | 1,000 calls with a locale and `currencyDisplay: 'code'` |
| JSON round trip | stringify 1,000 values, parse them and revive them      |
| 50-line cart    | line totals, subtotal, 13% tax, total, all formatted    |

The libraries:

- `@bloombug/money` 5, from `dist/`, plus rows for `mint.sum()` and
  `mint.formatter()`.
- `@bloombug/money` 4.1.0, installed under the alias `money-v4`. It uses the
  `bigdecimal.js` already in this repo's `node_modules`.
- `dinero.js` 2.0.2 with its number calculator and with its bigint one.
- `currency.js` 2.0.4.
- `big.js` 7.0.1, with `Intl.NumberFormat` for formatting.
- plain `number` with `Intl.NumberFormat`: a floor for speed, not a correct
  way to handle money.

Libraries without an operation get no row: v4 has no split, dinero.js has no
divide, and currency.js formats with its own patterns rather than locales.

### Cross-check

Before timing a scenario, every library runs it once and its answer is
compared with `@bloombug/money` 5's, value by value. A difference fails the
run. A library that is known to give a different answer is listed in its
`inexact` field with the reason; the run then prints its first wrong value and
fails if the library starts agreeing, so the list stays accurate.

### Memory

`memory.ts` keeps 200,000 values of each kind alive and reports heap growth
per value, measured with `process.memoryUsage().heapUsed` after two forced
collections. The input strings are allocated before measuring, so a value
that only references its input isn't charged for the string.

## Caveats

- Numbers depend on the machine, the Node version and what else is running.
  Compare rows from the same run, not across machines.
- Microbenchmarks run hot, monomorphic code. Real applications mix types and
  currencies, and will see smaller differences.
- The libraries model money differently. dinero.js takes integer minor units,
  so its rows parse by dropping the decimal point, which only works because
  every input has exactly two decimal places. currency.js rounds every result
  to two places. Where a library needs extra code to give the same answer, the
  code is in `libraries.ts`.
- Heap figures are V8's and change between Node versions.
