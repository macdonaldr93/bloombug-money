# Performance

How fast `@bloombug/money` is, how much memory its values take, and how it
compares with v4 and with other ways of handling money in JavaScript. The
benchmarks live in [`bench/`](https://github.com/macdonaldr93/bloombug-money/tree/main/bench)
and anyone can rerun them.

## Summary

- **Formatting is the big win over v4.** `format()` is 2.2× faster than in
  4.1.0, and a reusable `mint.formatter()` is 3.1× faster, within a few
  percent of calling a cached `Intl.NumberFormat` on a plain number.
- **A 50-line cart** (line totals, subtotal, tax, total, everything
  formatted) runs about 36,000 times a second, 1.4× faster than v4, or 1.6×
  with `formatter()`. That's about 28 µs per cart.
- **`sum()` adds 1,000 amounts in under 10 µs**, 6.6× faster than chaining
  `add()` and 3.9× faster than v4's `add()` chain.
- **Raw arithmetic is slower than v4.** Parsing, `add`, `multiply`,
  `divide`, `compare` and JSON round trips take 1.3–2.7× as long as in
  4.1.0. Every v5 value is validated, frozen and carries its exact decimal
  string, while v4 kept a `BigDecimal` in minor units and converted to floats
  for output. See [Trade-offs](#trade-offs).
- **Each `Money` retains 152 bytes**, against 113 for v4 and 230–270 for
  dinero.js, currency.js and big.js.

Plain numbers with `Intl.NumberFormat` beat every library in almost every
scenario, often by an order of magnitude, and got 9 of 1,000 roundings wrong in the multiply scenario.

## Method

- **Tool:** `vitest bench` 5.1.2 (tinybench 6.2.5). Each row samples for one
  second after a 200 ms warm-up. Benchmark modules load with Node's own
  `import`, not Vite's module runner, so library calls carry no extra
  wrapping.
- **What ships:** `@bloombug/money` 5 is loaded from the built
  `dist/index.js`, at commit `78facff`.
- **Inputs:** 1,000 fixed decimal strings from `0.00` to `99999.99`, and a
  fixed 50-line cart with quantities from 1 to 5. Most scenarios process all
  1,000 values per call, so 1,000 calls/s is a million operations a second.
- **Cross-check:** before timing a scenario, every library's answer is
  compared value by value with v5's. A difference fails the run unless the
  library is marked inexact for that scenario with a reason.
- **Runs:** the full suite ran twice back to back; tables show the mean of
  the two. Every row agreed within 14% between runs, most within 7%.
- **Machine:** Apple M5 Pro, 48 GB, macOS 27.0.1, Node v24.20.0. Measured
  on 2026-12-16.

Libraries, at exact versions:

| Library           | Version | Notes                                                |
| ----------------- | ------- | ---------------------------------------------------- |
| `@bloombug/money` | 5       | this repo, from `dist/`                              |
| `@bloombug/money` | 4.1.0   | as `money-v4`, with `bigdecimal.js` 1.7.2            |
| `dinero.js`       | 2.0.2   | number calculator and the built-in bigint one        |
| `currency.js`     | 2.0.4   |                                                      |
| `big.js`          | 7.0.1   | formatted with a cached `Intl.NumberFormat`          |
| `number` + `Intl` | —       | cached `Intl.NumberFormat`; a speed floor, not exact |

v4 is measured at 4.1.0 because 4.1.1 came out on the day of measuring and
the repo only pins dependencies that have been published for a week. 4.1.1
is a bug-fix release.

Rows are missing where a library has no such operation: v4 has no `split`,
dinero.js has no `divide`, and currency.js formats with its own patterns
rather than locales.

## Speed

Calls per second, higher is better. "Relative to v5" divides by the
`@bloombug/money 5` row, so 2.00× is twice as fast as v5 and 0.50× half as
fast.

### parse 1,000 decimal strings

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |  36,900 |          4.41× |
| dinero.js 2.0.2 (number)   |  23,000 |          2.74× |
| @bloombug/money 4.1.0      |  22,900 |          2.74× |
| dinero.js 2.0.2 (bigint)   |  20,900 |          2.50× |
| big.js 7.0.1               |  13,500 |          1.61× |
| @bloombug/money 5          |   8,370 |          1.00× |
| currency.js 2.0.4          |   2,970 |          0.36× |

### add 1,000 amounts

| Library                    |   Calls/s | Relative to v5 |
| -------------------------- | --------: | -------------: |
| number + Intl.NumberFormat | 1,780,000 |        112.17× |
| @bloombug/money 5, `sum()` |   105,000 |          6.65× |
| @bloombug/money 4.1.0      |    26,900 |          1.70× |
| big.js 7.0.1               |    21,200 |          1.34× |
| @bloombug/money 5          |    15,800 |          1.00× |
| dinero.js 2.0.2 (number)   |     8,490 |          0.54× |
| dinero.js 2.0.2 (bigint)   |     7,420 |          0.47× |
| currency.js 2.0.4          |     3,850 |          0.24× |

### multiply 1,000 amounts by 1.13, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 154,000 |         36.34× |
| @bloombug/money 4.1.0      |   7,650 |          1.80× |
| big.js 7.0.1               |   6,950 |          1.64× |
| currency.js 2.0.4          |   4,520 |          1.07× |
| @bloombug/money 5          |   4,250 |          1.00× |
| dinero.js 2.0.2 (bigint)   |   3,820 |          0.90× |
| dinero.js 2.0.2 (number)   |   3,170 |          0.75× |

### divide 1,000 amounts by 3, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 124,000 |         70.65× |
| @bloombug/money 4.1.0      |   3,800 |          2.16× |
| currency.js 2.0.4          |   3,770 |          2.14× |
| @bloombug/money 5          |   1,760 |          1.00× |
| big.js 7.0.1               |   1,210 |          0.69× |

### compare 1,000 pairs

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 178,000 |          2.12× |
| currency.js 2.0.4          | 176,000 |          2.10× |
| @bloombug/money 4.1.0      | 112,000 |          1.33× |
| @bloombug/money 5          |  83,900 |          1.00× |
| big.js 7.0.1               |  45,400 |          0.54× |
| dinero.js 2.0.2 (number)   |   7,440 |          0.09× |
| dinero.js 2.0.2 (bigint)   |   7,200 |          0.09× |

### split 1,000 amounts three ways

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |   5,790 |          5.50× |
| dinero.js 2.0.2 (number)   |   1,710 |          1.62× |
| dinero.js 2.0.2 (bigint)   |   1,520 |          1.44× |
| currency.js 2.0.4          |   1,200 |          1.13× |
| @bloombug/money 5          |   1,050 |          1.00× |
| big.js 7.0.1               |     436 |          0.41× |

### convert 1,000 amounts to minor units

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| currency.js 2.0.4          | 258,000 |          8.47× |
| number + Intl.NumberFormat | 230,000 |          7.55× |
| dinero.js 2.0.2 (number)   | 176,000 |          5.77× |
| dinero.js 2.0.2 (bigint)   | 170,000 |          5.57× |
| @bloombug/money 5          |  30,400 |          1.00× |
| @bloombug/money 4.1.0      |  23,500 |          0.77× |
| big.js 7.0.1               |   6,080 |          0.20× |

### format 1,000 amounts, en-US

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   4,850 |          1.46× |
| @bloombug/money 5, `formatter()` |   4,800 |          1.44× |
| @bloombug/money 5                |   3,330 |          1.00× |
| big.js 7.0.1                     |   3,270 |          0.98× |
| currency.js 2.0.4                |   2,740 |          0.82× |
| dinero.js 2.0.2 (number)         |   2,140 |          0.64× |
| dinero.js 2.0.2 (bigint)         |   1,950 |          0.59× |
| @bloombug/money 4.1.0            |   1,540 |          0.46× |

### format 1,000 amounts, de-DE with currencyDisplay: 'code'

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   4,760 |          2.42× |
| @bloombug/money 5, `formatter()` |   4,760 |          2.42× |
| big.js 7.0.1                     |   3,240 |          1.65× |
| dinero.js 2.0.2 (number)         |   2,120 |          1.08× |
| @bloombug/money 5                |   1,970 |          1.00× |
| dinero.js 2.0.2 (bigint)         |   1,930 |          0.98× |
| @bloombug/money 4.1.0            |   1,430 |          0.73× |

### JSON round trip of 1,000 amounts

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |  19,400 |          5.53× |
| @bloombug/money 4.1.0      |   7,000 |          1.99× |
| big.js 7.0.1               |   4,580 |          1.30× |
| currency.js 2.0.4          |   4,500 |          1.28× |
| dinero.js 2.0.2 (number)   |   3,620 |          1.03× |
| @bloombug/money 5          |   3,520 |          1.00× |
| dinero.js 2.0.2 (bigint)   |     575 |          0.16× |

### 50-line cart: line totals, subtotal, 13% tax, total, all formatted

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |  91,500 |          2.53× |
| @bloombug/money 5, `formatter()` |  43,100 |          1.19× |
| big.js 7.0.1                     |  41,400 |          1.15× |
| @bloombug/money 5                |  36,100 |          1.00× |
| @bloombug/money 4.1.0            |  26,200 |          0.72× |
| dinero.js 2.0.2 (number)         |  25,500 |          0.71× |
| dinero.js 2.0.2 (bigint)         |  24,300 |          0.67× |
| currency.js 2.0.4                |  17,000 |          0.47× |

## Memory

Heap retained per value, from `npm run bench:memory`: 200,000 values kept
alive, measured with `process.memoryUsage().heapUsed` after forced
collections. Three runs gave identical numbers.

| Value                                   | Bytes each |
| --------------------------------------- | ---------: |
| `@bloombug/money` 5, `Money('…')`       |        152 |
| `@bloombug/money` 5, result of `add()`  |        152 |
| `@bloombug/money` 5, `fromMinor()`      |        152 |
| `@bloombug/money` 4.1.0                 |        113 |
| dinero.js 2.0.2 (number)                |        248 |
| dinero.js 2.0.2 (bigint)                |        272 |
| currency.js 2.0.4                       |        232 |
| big.js 7.0.1                            |        240 |
| `number`                                |         16 |
| plain `{ amount, currencyCode }` object |         40 |
| a `Mint` with all ISO 4217 currencies   |     13,235 |

The input strings were allocated before measuring. A v5 `Money` includes its
own amount string; a cache of 100,000 prices costs about 15 MB.

## Where others are faster

- **Plain numbers** are 2–110× faster at everything except formatting, where
  `mint.formatter()` is within 3%. They aren't exact: multiplying by 1.13 and
  rounding with `Math.round` got 9 of 1,000 values wrong, all at a half cent.
  `95950.50 × 1.13` is `108424.065`, which as a float is
  `108424.06499999999`, so it rounds to `108424.06` instead of `108424.07`.
  Adding the 1,000 amounts gives `49840995.00000001` before `toFixed(2)`
  hides it, and the cart subtotal is `13946.750000000002`. The cart's printed
  totals happened to come out right.
- **v4** is faster at parsing, arithmetic, comparison and JSON. It kept
  amounts as `BigDecimal` minor units with fewer checks, and its API was easy
  to misuse: `Money('100')` was $1.00 because strings without a decimal point
  were read as cents, `multiply('1.13')` multiplied by 113, and `toJSON()`
  returned a minor-unit number. The v4 rows here use
  the arguments that give the right answer.
- **dinero.js** is faster at parsing and `toMinor`, because it stores integer
  minor units and doesn't parse decimal strings at all (the bench drops the
  decimal point by hand). Its `allocate` beats v5's `split` by 1.4–1.6×. v5 is
  faster at `add` (about 2×), `multiply`, `compare` (11×), formatting and the
  cart.
- **currency.js** is faster at `compare`, `toMinor`, `divide` and `split`
  because it works on floats and integer cents. It rounds every result to its
  precision, two decimals by default, so `19.99 × 1.13` is `22.59`, never
  `22.5887`.
- **big.js** is faster at parsing, `add` and `multiply`, and slightly faster
  through the cart; v5 is faster at `divide`, `compare` and `split`.
  It has no currencies, no allocation (the bench hand-rolls one) and no
  formatting.

## Trade-offs

v5 spends its time on things the faster options leave to you:

- **Exact decimals.** Every amount is an exact decimal, held as a string in
  the same shape APIs and databases use, so reading `amount` costs nothing
  and JSON never carries float noise.
- **Checks on every value.** Inputs are validated, currencies must match
  before arithmetic, and `round()`, `split()` and `toMinor()` know each
  currency's minor unit. Values are frozen.
- **No hidden rounding.** Results keep full precision until you call
  `round()`, which is why multiply and divide include an explicit round here.

For hot loops, two habits close most of the gap:

- Use `mint.sum(list)` instead of chaining `add()`.
- Create one `mint.formatter(locales, options)` and reuse it instead of
  calling `format()` with options each time.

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
