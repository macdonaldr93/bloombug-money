# Security policy

## Supported versions

| Version | Supported |
| ------- | --------- |
| 5.x     | Yes       |
| 4.x     | No        |
| < 4     | No        |

Support for 4.x ended when 5.0.0 was published. See the
[migration guide](docs/MIGRATING-v5.md) for upgrading.

## Security model

Amounts, currency codes, MoneyV2 objects, rates, ratios and locales are
treated as untrusted; the code that sets up a Mint is not.

- **Input is never run.** Amounts are read only as strings, numbers and
  bigints. Anything else is rejected without calling its `toString()` or
  `valueOf()`. Error messages describe the input in at most 64 characters,
  without running any of its code.
- **Sizes are capped.** An amount, factor or rate string is at most 1,100
  characters, with at most 1,000 digits and 1,000 decimal places; results may
  have twice that. `divisionPrecision` is from 1 to 1,000, and `split()` and
  `allocate()` take at most 100,000 parts. See
  [Limits](docs/README.md#limits).
- **Caches are bounded.** The `Intl.NumberFormat` cache holds 200
  formatters, each Mint keeps 64 `formatter()` functions, and at most 64
  option names get their own slot in a cache key. Untrusted options can't
  grow them without bound.
- **Keys are data.** A currency or rate keyed `__proto__` is stored as an
  ordinary entry, never as a prototype.
- **Currencies are checked once.** A Mint validates each currency
  definition, reading every field once, and keeps a frozen copy, so a getter
  can't return one value to the check and another later.
- **Host code is trusted.** Currency definitions, rate providers, and the
  getters or Proxies of objects you pass in run as ordinary JavaScript, and
  their errors reach you unchanged.

A way for input alone to get around any of these is a vulnerability.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub's
[private vulnerability reporting](https://github.com/macdonaldr93/bloombug-money/security/advisories/new),
not in a public issue. Include the version, a description of the problem and,
if you can, a small example that reproduces it. You'll get a reply when the
report has been looked at, and credit in the advisory if you'd like it.
