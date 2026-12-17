# Performance

How fast `@bloombug/money` is, how much memory its values take, and how it
compares with other ways of handling money in JavaScript. The benchmarks live
in [`bench/`](https://github.com/macdonaldr93/bloombug-money/tree/main/bench)
and anyone can rerun them.

## Summary

- **Formatting keeps up with `Intl.NumberFormat`.** A reusable
  `mint.formatter()` comes within 5% of a cached `Intl.NumberFormat` on a
  plain number. `format()` matches big.js and is 1.6× faster than dinero.js
  in en-US, and 2.1× faster than dinero.js in de-DE.
- **A 50-line cart** (line totals, subtotal, tax, total, everything
  formatted) runs about 47,000 times a second, or 21 µs per cart: 1.1×
  faster than big.js, 1.9× faster than dinero.js and 2.6× faster than
  currency.js. `formatter()` makes it 1.3× faster again.
- **Parsing, `toMinor()` and `split()` beat dinero.js.** Parsing decimal
  strings is 1.3× faster than dinero.js and 2.2× faster than big.js,
  `toMinor()` matches dinero.js, and `split()` is 6× faster than dinero.js's
  `allocate`.
- **`add()` and `multiply` beat the other libraries.** `add()` is 2.4× faster
  than big.js and about 6× faster than dinero.js, and `sum()` adds 1,000
  amounts in about 9 µs, 2.2× faster than chaining `add()`. `multiply` is
  1.5× faster than big.js and about 3× faster than dinero.js.
- **currency.js is faster at a few raw operations.** It is 1.4–2.1× faster
  at `divide`, `compare` and `toMinor`, because it works on floats and
  integer cents and rounds every result. v5 validates every value and keeps
  an exact decimal. See [Trade-offs](#trade-offs).
- **Each `Money` retains 128 bytes**, or 152 once its `amount` string has
  been read, against 230–270 for dinero.js, currency.js and big.js.

Plain numbers with `Intl.NumberFormat` beat every library in almost every
scenario, often by an order of magnitude, and got 9 of 1,000 roundings wrong
in the multiply scenario.

## Method

- **Tool:** `vitest bench` 5.1.2 (tinybench 6.2.5). Each row samples for one
  second after a 200 ms warm-up. Benchmark modules load with Node's own
  `import`, not Vite's module runner, so library calls carry no extra
  wrapping.
- **What ships:** `@bloombug/money` 5 is loaded from the built
  `dist/index.js`, at commit `c34e461`.
- **Inputs:** 1,000 fixed decimal strings from `0.00` to `99999.99`, and a
  fixed 50-line cart with quantities from 1 to 5. Most scenarios process all
  1,000 values per call, so 1,000 calls/s is a million operations a second.
- **Cross-check:** before timing a scenario, every library's answer is
  compared value by value with v5's. A difference fails the run unless the
  library is marked inexact for that scenario with a reason.
- **Runs:** the full suite ran twice back to back; tables show the mean of
  the two. Every row agreed within 10% between runs, most within 5%.
- **Machine:** Apple M5 Pro, 48 GB, macOS 27.0.1, Node v24.20.0. Measured
  on 2026-12-17.

Libraries, at exact versions:

| Library           | Version | Notes                                                |
| ----------------- | ------- | ---------------------------------------------------- |
| `@bloombug/money` | 5       | this repo, from `dist/`                              |
| `dinero.js`       | 2.0.2   | number calculator and the built-in bigint one        |
| `currency.js`     | 2.0.4   |                                                      |
| `big.js`          | 7.0.1   | formatted with a cached `Intl.NumberFormat`          |
| `number` + `Intl` | —       | cached `Intl.NumberFormat`; a speed floor, not exact |

Rows are missing where a library has no such operation: dinero.js has no
`divide`, and currency.js formats with its own patterns rather than locales.

## Speed

Calls per second, higher is better. "Relative to v5" divides by the
`@bloombug/money 5` row, so 2.00× is twice as fast as v5 and 0.50× half as
fast.

### parse 1,000 decimal strings

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |  40,000 |          1.31× |
| @bloombug/money 5          |  30,500 |          1.00× |
| dinero.js 2.0.2 (number)   |  22,900 |          0.75× |
| dinero.js 2.0.2 (bigint)   |  21,200 |          0.70× |
| big.js 7.0.1               |  13,800 |          0.45× |
| currency.js 2.0.4          |   3,070 |          0.10× |

### add 1,000 amounts

| Library                    |   Calls/s | Relative to v5 |
| -------------------------- | --------: | -------------: |
| number + Intl.NumberFormat | 1,800,000 |         35.52× |
| @bloombug/money 5, `sum()` |   112,000 |          2.22× |
| @bloombug/money 5          |    50,600 |          1.00× |
| big.js 7.0.1               |    21,500 |          0.43× |
| dinero.js 2.0.2 (number)   |     8,390 |          0.17× |
| dinero.js 2.0.2 (bigint)   |     7,450 |          0.15× |
| currency.js 2.0.4          |     3,920 |          0.08× |

### multiply 1,000 amounts by 1.13, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 154,000 |         14.25× |
| @bloombug/money 5          |  10,800 |          1.00× |
| big.js 7.0.1               |   6,980 |          0.65× |
| currency.js 2.0.4          |   4,610 |          0.43× |
| dinero.js 2.0.2 (bigint)   |   3,870 |          0.36× |
| dinero.js 2.0.2 (number)   |   3,180 |          0.29× |

### divide 1,000 amounts by 3, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 123,000 |         54.33× |
| currency.js 2.0.4          |   3,970 |          1.76× |
| @bloombug/money 5          |   2,260 |          1.00× |
| big.js 7.0.1               |   1,230 |          0.54× |

### compare 1,000 pairs

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 172,000 |          2.14× |
| currency.js 2.0.4          | 168,000 |          2.09× |
| @bloombug/money 5          |  80,500 |          1.00× |
| big.js 7.0.1               |  45,700 |          0.57× |
| dinero.js 2.0.2 (number)   |   7,360 |          0.09× |
| dinero.js 2.0.2 (bigint)   |   7,290 |          0.09× |

### split 1,000 amounts three ways

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| @bloombug/money 5          |  10,600 |          1.00× |
| number + Intl.NumberFormat |   6,160 |          0.58× |
| dinero.js 2.0.2 (number)   |   1,760 |          0.17× |
| dinero.js 2.0.2 (bigint)   |   1,590 |          0.15× |
| currency.js 2.0.4          |   1,240 |          0.12× |
| big.js 7.0.1               |     445 |          0.04× |

### convert 1,000 amounts to minor units

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| currency.js 2.0.4          | 256,000 |          1.38× |
| number + Intl.NumberFormat | 228,000 |          1.23× |
| @bloombug/money 5          | 186,000 |          1.00× |
| dinero.js 2.0.2 (bigint)   | 181,000 |          0.97× |
| dinero.js 2.0.2 (number)   | 174,000 |          0.94× |
| big.js 7.0.1               |   6,310 |          0.03× |

### format 1,000 amounts, en-US

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   5,210 |          1.52× |
| @bloombug/money 5, `formatter()` |   4,990 |          1.45× |
| big.js 7.0.1                     |   3,450 |          1.01× |
| @bloombug/money 5                |   3,430 |          1.00× |
| currency.js 2.0.4                |   2,860 |          0.83× |
| dinero.js 2.0.2 (number)         |   2,170 |          0.63× |
| dinero.js 2.0.2 (bigint)         |   2,030 |          0.59× |

### format 1,000 amounts, de-DE with currencyDisplay: 'code'

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   5,080 |          1.14× |
| @bloombug/money 5, `formatter()` |   4,880 |          1.10× |
| @bloombug/money 5                |   4,440 |          1.00× |
| big.js 7.0.1                     |   3,390 |          0.76× |
| dinero.js 2.0.2 (number)         |   2,150 |          0.48× |
| dinero.js 2.0.2 (bigint)         |   2,020 |          0.45× |

### JSON round trip of 1,000 amounts

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |  20,000 |          3.78× |
| @bloombug/money 5          |   5,290 |          1.00× |
| big.js 7.0.1               |   4,740 |          0.90× |
| currency.js 2.0.4          |   4,710 |          0.89× |
| dinero.js 2.0.2 (number)   |   3,710 |          0.70× |
| dinero.js 2.0.2 (bigint)   |     594 |          0.11× |

### 50-line cart: line totals, subtotal, 13% tax, total, all formatted

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |  93,300 |          1.97× |
| @bloombug/money 5, `formatter()` |  62,200 |          1.31× |
| @bloombug/money 5                |  47,400 |          1.00× |
| big.js 7.0.1                     |  42,700 |          0.90× |
| dinero.js 2.0.2 (number)         |  25,800 |          0.54× |
| dinero.js 2.0.2 (bigint)         |  24,500 |          0.52× |
| currency.js 2.0.4                |  18,000 |          0.38× |

## Memory

Heap retained per value, from `npm run bench:memory`: 200,000 values kept
alive, measured with `process.memoryUsage().heapUsed` after forced
collections. Three runs gave identical numbers.

| Value                                       | Bytes each |
| ------------------------------------------- | ---------: |
| `@bloombug/money` 5, `Money('…')`           |        128 |
| `@bloombug/money` 5, after reading `amount` |        152 |
| `@bloombug/money` 5, result of `add()`      |        128 |
| `@bloombug/money` 5, `fromMinor()`          |        128 |
| dinero.js 2.0.2 (number)                    |        248 |
| dinero.js 2.0.2 (bigint)                    |        272 |
| currency.js 2.0.4                           |        232 |
| big.js 7.0.1                                |        240 |
| `number`                                    |         16 |
| plain `{ amount, currencyCode }` object     |         40 |
| a `Mint` with all ISO 4217 currencies       |      9,477 |

The input strings were allocated before measuring. A v5 `Money` builds its
`amount` string the first time it's read and keeps it, which adds 24 bytes
for a typical price. A cache of 100,000 prices costs about 13 MB, or 15 MB
once every amount has been read.

## Where others are faster

- **Plain numbers** are 1.2–54× faster at everything except `split`, where
  v5 is 1.7× faster than the hand-rolled version, and formatting, where
  `mint.formatter()` comes within 10% of them. They aren't exact: multiplying by 1.13 and
  rounding with `Math.round` got 9 of 1,000 values wrong, all at a half cent.
  `95950.50 × 1.13` is `108424.065`, which as a float is
  `108424.06499999999`, so it rounds to `108424.06` instead of `108424.07`.
  Adding the 1,000 amounts gives `49840995.00000001` before `toFixed(2)`
  hides it, and the cart subtotal is `13946.750000000002`. The cart's printed
  totals happened to come out right.
- **dinero.js** stores integer minor units, so its `toMinor` is a field
  read; v5 matches it there because a value already at the currency's
  scale hands back its coefficient. v5 is faster at everything else it
  has: parsing (1.3×, though the bench drops dinero.js's decimal point by
  hand rather than parsing), `add` (about 6×), `multiply` (about 3×),
  `compare` (11×), `split` (6×), formatting and the cart.
- **currency.js** is faster at `compare`, `toMinor` and `divide` because
  it works on floats and integer cents. It rounds every result to its
  precision, two decimals by default, so `19.99 × 1.13` is `22.59`, never
  `22.5887`.
- **big.js** matches v5 at en-US formatting; v5 is faster at everything
  else measured, including parsing (2.2×), `add` (2.4×), `split` (24×)
  and the cart.
  It has no currencies, no allocation (the bench hand-rolls one) and no
  formatting.

## Trade-offs

v5 spends its time on things the faster options leave to you:

- **Exact decimals.** Every amount is an exact decimal. `amount` is a string
  in the same shape APIs and databases use, built on first read and then
  cached, so JSON never carries float noise.
- **Checks on every value.** Inputs are validated, currencies must match
  before arithmetic, and `round()`, `split()` and `toMinor()` know each
  currency's minor unit. Values are immutable.
- **No hidden rounding.** Results keep full precision (division keeps 34
  significant digits) until you call `round()`, which is why multiply and
  divide include an explicit round here.

For hot loops, two habits close most of the gap:

- Use `mint.sum(list)` instead of chaining `add()`.
- Create one `mint.formatter(locales, options)` and reuse it instead of
  calling `format()` with options each time. If you do call `format()`,
  pass the same options object rather than a new literal each time: it
  then reuses its formatter and runs about twice as fast.

## Reproducing

You need Node 22.18 or later.

```shell
git clone https://github.com/macdonaldr93/bloombug-money.git
cd bloombug-money
npm ci
npm run bench          # speed, about 90 seconds
npm run bench:memory   # memory
```

Both build first. To run some scenarios only:

```shell
npx vitest bench --run --config vitest.bench.config.ts -t "cart|format"
```

The `bench` workflow runs the same two commands on GitHub Actions when started
by hand. Expect different absolute numbers on other machines; the ratios
between rows are what carry over.
