import { type AllocationStrategy, allocateMinor } from './allocate';
import type { Currency } from './currency';
import { decimalPlaces, minorUnitBase } from './currency';
import {
  abs,
  add,
  cmp,
  type Decimal,
  div,
  exactMinorUnits,
  fromMinorUnits,
  guardResult,
  isZero,
  mul,
  negate,
  parseDecimal,
  parseRate,
  type RoundingMode,
  type Scalar,
  sign,
  sub,
  toCanonical,
  toMinorUnits,
} from './decimal';
import {
  CurrencyMismatchError,
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
  unitsDetail,
} from './errors';
import {
  amountFormatter,
  type CurrencyFormatOptions,
  formatDefault,
  formatMoney,
  fromIntlRoundingMode,
  getFormatter,
  prepareFormat,
  withDefaults,
} from './format';
import { type Mint, mathContextOf, type MoneyV2 } from './mint';

export type { AllocationStrategy } from './allocate';
export type { CurrencyFormatOptions } from './format';

/** Upper bound on the number of parts, so a single call can't allocate unbounded memory. */
const MAX_PARTS = 100_000;

export interface AllocateOptions {
  /** Who receives leftover minor units. Defaults to `'roundRobin'` (first to last). */
  strategy?: AllocationStrategy;
}

const NOT_A_NUMBER =
  'Money cannot be converted to a primitive number; use compare(), gt(), lt() or equals()';

/** Reads a Money's exact value from module code outside the class; never exported. */
const VALUE: unique symbol = Symbol('value');

/** Resolves a currency through a Money's Mint from module code; never exported. */
const RESOLVE: unique symbol = Symbol('resolve');

/** Proves a constructor call came from createMoney(); never exported. */
const TOKEN: unique symbol = Symbol('createMoney');

/** Node's util.inspect hook, read through the global registry so nothing imports node:util. */
const INSPECT = Symbol.for('nodejs.util.inspect.custom');

/** The subset of util.inspect that Node passes to an inspect hook. */
type Inspect = (value: unknown, options?: object) => string;

/**
 * An immutable, exact amount in one currency. Create it through a Mint;
 * every operation returns new Money.
 */
export class Money {
  /** Exact decimal string with at least the currency's decimal places, e.g. '19.90'. */
  readonly amount: string;
  readonly currency: Currency;
  readonly #value: Decimal;
  readonly #mint: Mint;

  private constructor(
    token: typeof TOKEN,
    value: Decimal,
    currency: Currency,
    mint: Mint
  ) {
    if (token !== TOKEN) {
      throw new TypeError(
        'Money cannot be constructed directly. Use mint.Money(), mint.fromMinor() or mint.fromMoneyV2().'
      );
    }
    this.#value = value;
    this.#mint = mint;
    this.currency = currency;
    this.amount = toCanonical(value, decimalPlaces(currency));
    Object.freeze(this);
  }

  /** Same as the exported isMoney(). */
  static isMoney(value: unknown): value is Money {
    return isMoney(value);
  }

  // ── comparison
  equals(other: Money): boolean {
    return (
      other instanceof Money &&
      sameCurrency(this.currency, other.currency) &&
      cmp(this.#value, other.#value) === 0
    );
  }
  /** Exactly -1, 0 or 1 (never -0), so it works with `===` and as a sort comparator. */
  compare(other: Money): -1 | 0 | 1 {
    this.#assertSameCurrency(other);
    return cmp(this.#value, other.#value);
  }
  gt(other: Money) {
    return this.compare(other) > 0;
  }
  gte(other: Money) {
    return this.compare(other) >= 0;
  }
  lt(other: Money) {
    return this.compare(other) < 0;
  }
  lte(other: Money) {
    return this.compare(other) <= 0;
  }
  isZero() {
    return isZero(this.#value);
  }
  isPositive() {
    return sign(this.#value) > 0;
  }
  isNegative() {
    return sign(this.#value) < 0;
  }

  // ── arithmetic
  add(other: Money): Money {
    this.#assertSameCurrency(other);
    return this.#with(add(this.#value, other.#value));
  }
  subtract(other: Money): Money {
    this.#assertSameCurrency(other);
    return this.#with(sub(this.#value, other.#value));
  }
  multiply(factor: Scalar): Money {
    return this.#with(mul(this.#value, parseScalar(factor)));
  }
  divide(divisor: Scalar): Money {
    const d = parseScalar(divisor);
    if (isZero(d)) throw new DivisionByZeroError();
    return this.#with(div(this.#value, d, mathContextOf(this.#mint)));
  }
  /** Ratio of two same-currency amounts as a plain decimal string. */
  ratio(other: Money): string {
    this.#assertSameCurrency(other);
    if (isZero(other.#value)) throw new DivisionByZeroError();
    return toCanonical(
      guardResult(div(this.#value, other.#value, mathContextOf(this.#mint))),
      0
    );
  }
  negate(): Money {
    return this.#with(negate(this.#value));
  }
  abs(): Money {
    return this.#with(abs(this.#value));
  }

  // ── allocation
  /**
   * Splits into parts proportional to `ratios`, losing no minor units.
   * Throws InvalidAmountError for amounts that aren't whole minor units: round() first.
   */
  allocate(ratios: Scalar[], options: AllocateOptions = {}): Money[] {
    if (!Array.isArray(ratios)) {
      throw new InvalidAllocationError('ratios must be an array');
    }
    if (ratios.length > MAX_PARTS) {
      throw new InvalidAllocationError(`at most ${MAX_PARTS} ratios`);
    }
    const weights = ratios.map(parseScalar);
    const base = minorUnitBase(this.currency);
    return allocateMinor(this.toMinor(), weights, options.strategy).map(
      (minor) => this.#with(fromMinorUnits(minor, base, this.currency.exponent))
    );
  }
  /** Splits into `parts` equal shares, losing no minor units. Same rules as allocate(). */
  split(parts: number, options: AllocateOptions = {}): Money[] {
    if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) {
      throw new InvalidAllocationError(
        `parts must be an integer between 1 and ${MAX_PARTS}`
      );
    }
    return this.allocate(
      Array.from({ length: parts }, () => 1),
      options
    );
  }

  // ── rounding, minor units, serialisation, conversion
  /** Rounds to the currency's minor unit (base-aware). */
  round(mode: RoundingMode = this.#mint.roundingMode): Money {
    const { exponent } = this.currency;
    const base = minorUnitBase(this.currency);
    const minor = toMinorUnits(this.#value, base, exponent, mode);
    return this.#with(fromMinorUnits(minor, base, exponent));
  }
  /**
   * Integer minor units (cart.js / Liquid shape). Throws InvalidAmountError when the
   * amount has fractions of a minor unit: call round() first so the rounding is visible.
   */
  toMinor(): bigint {
    const minor = exactMinorUnits(
      this.#value,
      minorUnitBase(this.currency),
      this.currency.exponent
    );
    if (minor === undefined) {
      throw new InvalidAmountError(
        `${this.amount} ${this.currency.isoCode}`,
        'has fractions of a minor unit; call round() first'
      );
    }
    return minor;
  }
  /** The MoneyV2 shape, `{ amount, currencyCode }`; read it back with mint.fromJSON(). */
  toJSON(): MoneyV2 {
    return { amount: this.amount, currencyCode: this.currency.isoCode };
  }
  /** Converts with an explicit rate: units of `to` per one unit of this currency. */
  convert(to: Currency | string, rate: Scalar): Money {
    const target = this.#mint.toCurrency(to);
    const r = parseRate(rejectMoney(rate));
    if (target.isoCode === this.currency.isoCode) return this;
    return this.#with(mul(this.#value, r), target);
  }

  // ── formatting
  /**
   * Formats the exact decimal string with Intl.NumberFormat, with no float rounding.
   * Defaults to the Mint's defaultLocale and rounding mode and the currency's
   * decimal places; `options` override them. Currencies whose minor unit isn't a
   * power of ten (base 5, say) are rounded to a whole minor unit first, so the
   * output equals round().format(). Codes Intl can't format (not three letters)
   * render as "<number> <CODE>". Options passed as the first argument throw TypeError.
   */
  format(locales?: string | string[], options?: CurrencyFormatOptions): string {
    const locale = locales ?? this.#mint.defaultLocale;
    const mode = this.#mint.roundingMode;
    const decimal = minorUnitBase(this.currency) === 10;
    const code = this.currency.isoCode;
    const places = decimalPlaces(this.currency);
    if (options === undefined && decimal && typeof locale === 'string') {
      return formatDefault(this.amount, locale, code, places, mode);
    }
    const opts = withDefaults(options, mode);
    const amount = decimal
      ? this.amount
      : this.round(
          fromIntlRoundingMode(opts.roundingMode, this.isNegative()) ?? mode
        ).amount;
    return formatMoney(amount, locale, code, places, opts);
  }
  /** Same as format(). */
  toLocaleString(
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): string {
    return this.format(locales, options);
  }
  /** format() with the Mint's defaultLocale, so String(money) and template literals read well. */
  toString(): string {
    return this.format();
  }
  /** Always throws: compare with compare(), gt(), lt() or equals() instead of `<`, `>` or `==`. */
  valueOf(): never {
    throw new TypeError(NOT_A_NUMBER);
  }
  /** Template literals and String() get toString(); numeric and default coercion throw like valueOf(). */
  [Symbol.toPrimitive](hint: 'string' | 'number' | 'default'): string {
    if (hint === 'string') return this.toString();
    throw new TypeError(NOT_A_NUMBER);
  }
  /**
   * The cached Intl.NumberFormat that format() would use, e.g. for formatToParts().
   * For currencies whose minor unit isn't a power of ten, pass it round().amount
   * to get format()'s output; format() does that rounding before calling it.
   * Throws RangeError for codes Intl can't format.
   */
  formatter(
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): Intl.NumberFormat {
    return getFormatter(
      locales ?? this.#mint.defaultLocale,
      this.currency.isoCode,
      decimalPlaces(this.currency),
      withDefaults(options, this.#mint.roundingMode)
    );
  }

  /** Shows `Money { amount: '19.99', currencyCode: 'USD' }` in console.log() and util.inspect(). */
  [INSPECT](depth: number, options: object, inspect?: Inspect): string {
    if (depth < 0) return '[Money]';
    const fields = { amount: this.amount, currencyCode: this.currency.isoCode };
    return inspect === undefined
      ? `Money { amount: '${fields.amount}', currencyCode: '${fields.currencyCode}' }`
      : `Money ${inspect(fields, options)}`;
  }

  /** @internal The exact value, for sumMoney(). */
  [VALUE](): Decimal {
    return this.#value;
  }

  /** @internal This Money's Mint's currency for `to`, for registeredCurrency(). */
  [RESOLVE](to: Currency | string): Currency {
    return this.#mint.toCurrency(to);
  }

  #with(value: Decimal, currency: Currency = this.currency): Money {
    return createMoney(guardResult(value), currency, this.#mint);
  }

  #assertSameCurrency(other: Money): void {
    if (!(other instanceof Money))
      throw new TypeError('Expected a Money value');
    assertSameCurrency(this.currency, other.currency);
  }
}

/**
 * Adds `list` exactly into one Money of `mint`. Items must share a currency
 * (and match `currency` when given); an empty list is `mint.zero(currency)`.
 * @internal Not exported from the package; use mint.sum().
 */
export function sumMoney(
  list: Iterable<Money>,
  currency: Currency | undefined,
  mint: Mint
): Money {
  let target = currency;
  let total: Decimal | undefined;
  for (const item of list) {
    if (!(item instanceof Money)) throw new TypeError('Expected a Money value');
    target ??= mint.toCurrency(item.currency);
    assertSameCurrency(target, item.currency);
    total = guardResult(
      total === undefined ? item[VALUE]() : add(total, item[VALUE]())
    );
  }
  if (total === undefined || target === undefined) return mint.zero(currency);
  return createMoney(total, target, mint);
}

/**
 * The currency `money`'s Mint registered for `to`: UnknownCurrencyError if
 * there is none, CurrencyMismatchError if `to` is another definition of it.
 * @internal Not exported from the package.
 */
export function registeredCurrency(
  money: Money,
  to: Currency | string
): Currency {
  if (!(money instanceof Money)) throw new TypeError('Expected a Money value');
  return money[RESOLVE](to);
}

/** Most currencies a reusable formatter keeps resolved at once. */
const MAX_FORMATTER_CURRENCIES = 64;

/**
 * A function that formats Money like money.format(locales, options), with
 * the locales and options validated once and `mint`'s defaults applied.
 * @internal Not exported from the package; use mint.formatter().
 */
export function moneyFormatter(
  mint: Mint,
  locales: string | string[] | undefined,
  options: CurrencyFormatOptions | undefined
): (money: Money) => string {
  const mode = mint.roundingMode;
  const prepared = prepareFormat(locales ?? mint.defaultLocale, options, mode);
  const intlMode = prepared.options.roundingMode;
  const byCurrency = new Map<
    Currency,
    { format: (amount: string) => string; decimal: boolean }
  >();
  return (money) => {
    if (!(money instanceof Money))
      throw new TypeError('Expected a Money value');
    const { currency } = money;
    let entry = byCurrency.get(currency);
    if (entry === undefined) {
      entry = {
        format: amountFormatter(
          prepared,
          currency.isoCode,
          decimalPlaces(currency)
        ),
        decimal: minorUnitBase(currency) === 10,
      };
      if (byCurrency.size >= MAX_FORMATTER_CURRENCIES) byCurrency.clear();
      byCurrency.set(currency, entry);
    }
    // Same pre-rounding as format() for minor units Intl can't express.
    return entry.format(
      entry.decimal
        ? money.amount
        : money.round(
            fromIntlRoundingMode(intlMode, money.isNegative()) ?? mode
          ).amount
    );
  };
}

/** Returns the first smallest (`sign` -1) or largest (`sign` 1) Money in `list`. */
export function pickMoney(list: Money[], sign: -1 | 1): Money {
  if (list.length === 0) {
    throw new TypeError('Expected at least one Money value');
  }
  let best = list[0];
  for (const item of list) {
    if (!(item instanceof Money)) throw new TypeError('Expected a Money value');
    if (item.compare(best) === sign) best = item;
  }
  return best;
}

/**
 * True for Money created by this copy of the library. It is an instanceof
 * check, so Money from a duplicate install of the package is not accepted
 * here or anywhere else.
 */
export function isMoney(value: unknown): value is Money {
  return value instanceof Money;
}

/**
 * Creates Money from an already-validated value. Only Mint and Money call this.
 * @internal Not exported from the package; use mint.Money(), mint.fromMinor() or mint.fromMoneyV2().
 */
export function createMoney(
  value: Decimal,
  currency: Currency,
  mint: Mint
): Money {
  // The constructor is private to TypeScript; the token enforces it at runtime.
  const Ctor = Money as unknown as new (
    token: typeof TOKEN,
    value: Decimal,
    currency: Currency,
    mint: Mint
  ) => Money;
  return new Ctor(TOKEN, value, currency, mint);
}

function assertSameCurrency(a: Currency, b: Currency): void {
  if (!sameCurrency(a, b)) {
    throw new CurrencyMismatchError(
      a.isoCode,
      b.isoCode,
      a.isoCode === b.isoCode ? unitsDetail(units(a), units(b)) : undefined
    );
  }
}

/** Same code, exponent and minor-unit base: Mints can register different definitions under one code. */
function sameCurrency(a: Currency, b: Currency): boolean {
  return (
    a === b ||
    (a.isoCode === b.isoCode &&
      a.exponent === b.exponent &&
      minorUnitBase(a) === minorUnitBase(b))
  );
}

function units(c: Currency) {
  return { exponent: c.exponent, base: minorUnitBase(c) };
}

/**
 * Parses an amount or factor. Money throws TypeError: passing it where a
 * number belongs is a programming mistake, not unreadable input.
 * @internal Not exported from the package.
 */
export function parseScalar(value: Scalar): Decimal {
  return parseDecimal(rejectMoney(value));
}

function rejectMoney(value: Scalar): Scalar {
  if (typeof value === 'object' && (value as unknown) instanceof Money) {
    throw new TypeError(
      'Expected a number, string or bigint, not Money. To divide money by money, use ratio().'
    );
  }
  return value;
}
