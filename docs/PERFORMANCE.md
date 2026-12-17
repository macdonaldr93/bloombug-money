# Performance

How fast `@bloombug/money` is, how much memory its values take, and how it
compares with v4 and with other ways of handling money in JavaScript. The
benchmarks live in [`bench/`](https://github.com/macdonaldr93/bloombug-money/tree/main/bench)
and anyone can rerun them.

## Summary

- **Formatting is the big win over v4.** `format()` is 2.2× faster than in
  4.1.0, and a reusable `mint.formatter()` is 3.2× faster, as fast as
  calling a cached `Intl.NumberFormat` on a plain number.
- **A 50-line cart** (line totals, subtotal, tax, total, everything
  formatted) runs about 41,000 times a second, 1.6× faster than v4, or 2.0×
  with `formatter()`. That's about 24 µs per cart.
- **`add()` is 1.9× faster than v4**, and `sum()` adds 1,000 amounts in
  under 10 µs, 2.2× faster than chaining `add()`.
- **Some raw operations are still slower than v4.** Parsing, `divide`,
  `compare` and JSON round trips take 1.3–1.7× as long as in 4.1.0, and
  `multiply` is 6% slower. Every v5 value is validated and keeps an exact
  decimal, while v4 kept a `BigDecimal` in minor units with fewer checks and
  converted to floats for output. See [Trade-offs](#trade-offs).
- **Each `Money` retains 128 bytes**, or 152 once its `amount` string has
  been read, against 113 for v4 and 230–270 for dinero.js, currency.js and
  big.js.

Plain numbers with `Intl.NumberFormat` beat every library in almost every
scenario, often by an order of magnitude, and got 9 of 1,000 roundings wrong in the multiply scenario.

## Method

- **Tool:** `vitest bench` 5.1.2 (tinybench 6.2.5). Each row samples for one
  second after a 200 ms warm-up. Benchmark modules load with Node's own
  `import`, not Vite's module runner, so library calls carry no extra
  wrapping.
- **What ships:** `@bloombug/money` 5 is loaded from the built
  `dist/index.js`, at commit `34678cc`.
- **Inputs:** 1,000 fixed decimal strings from `0.00` to `99999.99`, and a
  fixed 50-line cart with quantities from 1 to 5. Most scenarios process all
  1,000 values per call, so 1,000 calls/s is a million operations a second.
- **Cross-check:** before timing a scenario, every library's answer is
  compared value by value with v5's. A difference fails the run unless the
  library is marked inexact for that scenario with a reason.
- **Runs:** the full suite ran twice back to back; tables show the mean of
  the two. Every row agreed within 10% between runs, most within 5%.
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
| number + Intl.NumberFormat |  36,700 |          2.70× |
| @bloombug/money 4.1.0      |  22,900 |          1.68× |
| dinero.js 2.0.2 (number)   |  22,800 |          1.67× |
| dinero.js 2.0.2 (bigint)   |  21,000 |          1.54× |
| big.js 7.0.1               |  13,600 |          1.00× |
| @bloombug/money 5          |  13,600 |          1.00× |
| currency.js 2.0.4          |   3,030 |          0.22× |

### add 1,000 amounts

| Library                    |   Calls/s | Relative to v5 |
| -------------------------- | --------: | -------------: |
| number + Intl.NumberFormat | 1,740,000 |         35.10× |
| @bloombug/money 5, `sum()` |   108,000 |          2.19× |
| @bloombug/money 5          |    49,600 |          1.00× |
| @bloombug/money 4.1.0      |    26,500 |          0.53× |
| big.js 7.0.1               |    21,600 |          0.44× |
| dinero.js 2.0.2 (number)   |     8,390 |          0.17× |
| dinero.js 2.0.2 (bigint)   |     7,420 |          0.15× |
| currency.js 2.0.4          |     3,950 |          0.08× |

### multiply 1,000 amounts by 1.13, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 152,000 |         20.96× |
| @bloombug/money 4.1.0      |   7,710 |          1.06× |
| @bloombug/money 5          |   7,250 |          1.00× |
| big.js 7.0.1               |   7,020 |          0.97× |
| currency.js 2.0.4          |   4,550 |          0.63× |
| dinero.js 2.0.2 (bigint)   |   3,860 |          0.53× |
| dinero.js 2.0.2 (number)   |   3,180 |          0.44× |

### divide 1,000 amounts by 3, round to cents

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 124,000 |         55.00× |
| currency.js 2.0.4          |   3,980 |          1.76× |
| @bloombug/money 4.1.0      |   3,750 |          1.66× |
| @bloombug/money 5          |   2,260 |          1.00× |
| big.js 7.0.1               |   1,240 |          0.55× |

### compare 1,000 pairs

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat | 174,000 |          2.05× |
| currency.js 2.0.4          | 166,000 |          1.96× |
| @bloombug/money 4.1.0      | 109,000 |          1.29× |
| @bloombug/money 5          |  84,700 |          1.00× |
| big.js 7.0.1               |  45,900 |          0.54× |
| dinero.js 2.0.2 (number)   |   7,460 |          0.09× |
| dinero.js 2.0.2 (bigint)   |   7,220 |          0.09× |

### split 1,000 amounts three ways

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |   5,890 |          4.19× |
| dinero.js 2.0.2 (number)   |   1,720 |          1.22× |
| dinero.js 2.0.2 (bigint)   |   1,590 |          1.13× |
| @bloombug/money 5          |   1,400 |          1.00× |
| currency.js 2.0.4          |   1,240 |          0.88× |
| big.js 7.0.1               |     443 |          0.32× |

### convert 1,000 amounts to minor units

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| currency.js 2.0.4          | 258,000 |          8.53× |
| number + Intl.NumberFormat | 230,000 |          7.58× |
| dinero.js 2.0.2 (number)   | 181,000 |          5.96× |
| dinero.js 2.0.2 (bigint)   | 175,000 |          5.77× |
| @bloombug/money 5          |  30,300 |          1.00× |
| @bloombug/money 4.1.0      |  23,200 |          0.77× |
| big.js 7.0.1               |   6,210 |          0.21× |

### format 1,000 amounts, en-US

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   5,010 |          1.47× |
| @bloombug/money 5, `formatter()` |   5,010 |          1.47× |
| big.js 7.0.1                     |   3,430 |          1.01× |
| @bloombug/money 5                |   3,410 |          1.00× |
| currency.js 2.0.4                |   2,840 |          0.83× |
| dinero.js 2.0.2 (number)         |   2,170 |          0.64× |
| dinero.js 2.0.2 (bigint)         |   2,000 |          0.59× |
| @bloombug/money 4.1.0            |   1,560 |          0.46× |

### format 1,000 amounts, de-DE with currencyDisplay: 'code'

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |   4,880 |          2.43× |
| @bloombug/money 5, `formatter()` |   4,850 |          2.41× |
| big.js 7.0.1                     |   3,350 |          1.67× |
| dinero.js 2.0.2 (number)         |   2,150 |          1.07× |
| @bloombug/money 5                |   2,010 |          1.00× |
| dinero.js 2.0.2 (bigint)         |   1,970 |          0.98× |
| @bloombug/money 4.1.0            |   1,400 |          0.70× |

### JSON round trip of 1,000 amounts

| Library                    | Calls/s | Relative to v5 |
| -------------------------- | ------: | -------------: |
| number + Intl.NumberFormat |  19,700 |          4.58× |
| @bloombug/money 4.1.0      |   6,980 |          1.62× |
| big.js 7.0.1               |   4,720 |          1.10× |
| currency.js 2.0.4          |   4,660 |          1.08× |
| @bloombug/money 5          |   4,310 |          1.00× |
| dinero.js 2.0.2 (number)   |   3,580 |          0.83× |
| dinero.js 2.0.2 (bigint)   |     580 |          0.13× |

### 50-line cart: line totals, subtotal, 13% tax, total, all formatted

| Library                          | Calls/s | Relative to v5 |
| -------------------------------- | ------: | -------------: |
| number + Intl.NumberFormat       |  92,200 |          2.23× |
| @bloombug/money 5, `formatter()` |  53,700 |          1.30× |
| big.js 7.0.1                     |  42,300 |          1.02× |
| @bloombug/money 5                |  41,300 |          1.00× |
| @bloombug/money 4.1.0            |  26,600 |          0.64× |
| dinero.js 2.0.2 (number)         |  25,700 |          0.62× |
| dinero.js 2.0.2 (bigint)         |  24,500 |          0.59× |
| currency.js 2.0.4                |  17,600 |          0.43× |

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
| `@bloombug/money` 4.1.0                     |        113 |
| dinero.js 2.0.2 (number)                    |        248 |
| dinero.js 2.0.2 (bigint)                    |        272 |
| currency.js 2.0.4                           |        232 |
| big.js 7.0.1                                |        240 |
| `number`                                    |         16 |
| plain `{ amount, currencyCode }` object     |         40 |
| a `Mint` with all ISO 4217 currencies       |     13,184 |

The input strings were allocated before measuring. A v5 `Money` builds its
`amount` string the first time it's read and keeps it, which adds 24 bytes
for a typical price. A cache of 100,000 prices costs about 13 MB, or 15 MB
once every amount has been read.

## Where others are faster

- **Plain numbers** are 2–55× faster at everything except formatting, where
  `mint.formatter()` matches them. They aren't exact: multiplying by 1.13 and
  rounding with `Math.round` got 9 of 1,000 values wrong, all at a half cent.
  `95950.50 × 1.13` is `108424.065`, which as a float is
  `108424.06499999999`, so it rounds to `108424.06` instead of `108424.07`.
  Adding the 1,000 amounts gives `49840995.00000001` before `toFixed(2)`
  hides it, and the cart subtotal is `13946.750000000002`. The cart's printed
  totals happened to come out right.
- **v4** is faster at parsing, `divide`, comparison and JSON, and slightly
  faster at `multiply`; v5 is faster at `add`, `toMinor` and formatting. v4
  kept amounts as `BigDecimal` minor units with fewer checks, and its API was easy
  to misuse: `Money('100')` was $1.00 because strings without a decimal point
  were read as cents, `multiply('1.13')` multiplied by 113, and `toJSON()`
  returned a minor-unit number. The v4 rows here use
  the arguments that give the right answer.
- **dinero.js** is faster at parsing and `toMinor`, because it stores integer
  minor units and doesn't parse decimal strings at all (the bench drops the
  decimal point by hand). Its `allocate` beats v5's `split` by 1.1–1.2×. v5 is
  faster at `add` (about 6×), `multiply` (about 2×), `compare` (11×),
  formatting and the cart.
- **currency.js** is faster at `compare`, `toMinor` and `divide` because it works on floats and integer cents. It rounds every result to its
  precision, two decimals by default, so `19.99 × 1.13` is `22.59`, never
  `22.5887`.
- **big.js** matches v5 at parsing, `multiply`, en-US formatting and the
  cart, and is faster at JSON round trips and than `format()` with options;
  v5 is faster at `add` (2.3×), `divide`, `compare` and `split`.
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
