import { type AllocationStrategy, allocateMinor, splitMinor } from './allocate';
import {
  assertSameCurrency,
  type Currency,
  decimalPlaces,
  minorUnitBase,
  sameCurrency,
} from './currency';
import {
  add,
  assertWithinLimits,
  compare,
  copy,
  type Decimal,
  divide,
  fromMinorUnits,
  isZero,
  minorUnitsIfExact,
  multiply,
  negate,
  normaliseTo,
  parseDecimal,
  parseRate,
  type RoundingMode,
  type Scalar,
  sign,
  subtract,
  toDecimalString,
  toMinorUnits,
} from './decimal';
import {
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
  MintMismatchError,
} from './errors';
import {
  amountFormatter,
  type CurrencyFormatOptions,
  formatWithoutOptions,
  formatWithOptions,
  formatMoney,
  formatMoneyToParts,
  prepareFormat,
  withDisplayDefaults,
} from './format';
import { Lru } from './lru';
import type { Mint, MoneyV2 } from './mint';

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

/**
 * Keys a Money's exact value, normalised to its currency's decimal places so
 * equal amounts hold equal values. An enumerable own property, so deep
 * equality (toEqual, assert.deepStrictEqual) compares amounts. Never exported.
 */
const VALUE: unique symbol = Symbol('value');

/** Keys a Money's currency, an enumerable own property for the same reason as VALUE. Never exported. */
const CURRENCY: unique symbol = Symbol('currency');

/** Resolves a currency through a Money's Mint from module code; never exported. */
const RESOLVE: unique symbol = Symbol('resolve');

/** Keys Money's brand check; never exported. */
const IS_MONEY: unique symbol = Symbol('isMoney');

/** Proves a constructor call came from createMoney(); never exported. */
const CREATE_TOKEN: unique symbol = Symbol('createMoney');

/** Node's util.inspect hook, read through the global registry so nothing imports node:util. */
const INSPECT = Symbol.for('nodejs.util.inspect.custom');
/** Shared by every copy of the library, so a copy can recognise another's Money. */
const MONEY_MARK = /*#__PURE__*/ Symbol.for('@bloombug/money.Money');

/** The subset of util.inspect that Node passes to an inspect hook. */
type Inspect = (value: unknown, options?: object) => string;

/**
 * An immutable, exact amount in one currency. Create it through a Mint;
 * arithmetic returns Money without changing this one, and no two share
 * internal state. Not frozen, for speed. Exported as a type only; use isMoney() to test a value at
 * runtime.
 */
export class Money {
  /** @internal The exact value, normalised by normaliseTo(). */
  declare readonly [VALUE]: Decimal;
  /** @internal */
  declare readonly [CURRENCY]: Currency;
  readonly #mint: Mint;
  /** The amount string, built on first read. */
  #amount: string | undefined;

  private constructor(
    token: typeof CREATE_TOKEN,
    value: Decimal,
    currency: Currency,
    mint: Mint
  ) {
    if (token !== CREATE_TOKEN) {
      throw new TypeError(
        'Money cannot be constructed directly. Use mint.Money(), mint.fromMinor() or mint.fromJSON().'
      );
    }
    this.#mint = mint;
    this[VALUE] = normaliseTo(value, decimalPlaces(currency));
    this[CURRENCY] = currency;
  }

  /** Exact decimal string with at least the currency's decimal places, e.g. '19.90'. */
  get amount(): string {
    return (this.#amount ??= toDecimalString(
      this[VALUE],
      decimalPlaces(this[CURRENCY])
    ));
  }

  get currency(): Currency {
    return this[CURRENCY];
  }

  // ── comparison
  /**
   * True when `other` is Money with the same currency and amount, so
   * Money('10') equals Money('10.00'). Never throws: anything else, including
   * another currency, is false.
   */
  equals(other: Money): boolean {
    return (
      isMoney(other) &&
      sameCurrency(this.currency, other.currency) &&
      compare(this[VALUE], other[VALUE]) === 0
    );
  }

  /** Exactly -1, 0 or 1 (never -0), so it works with `===` and as a sort comparator. */
  compare(other: Money): -1 | 0 | 1 {
    this.#assertSameCurrency(other);
    return compare(this[VALUE], other[VALUE]);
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
    return isZero(this[VALUE]);
  }

  isPositive() {
    return sign(this[VALUE]) > 0;
  }

  isNegative() {
    return sign(this[VALUE]) < 0;
  }

  // ── arithmetic
  /**
   * The exact sum. `other` must be Money in the same currency
   * (CurrencyMismatchError), from a Mint with the same settings
   * (MintMismatchError).
   */
  add(other: Money): Money {
    this.#assertCombinable(other);
    return this.#withValue(add(this[VALUE], other[VALUE]));
  }

  /** The exact difference; same rules as add(). */
  subtract(other: Money): Money {
    this.#assertCombinable(other);
    return this.#withValue(subtract(this[VALUE], other[VALUE]));
  }

  /** The exact product with a number, string or bigint; never rounds. */
  multiply(factor: Scalar): Money {
    return this.#withValue(multiply(this[VALUE], parseScalar(factor)));
  }

  /**
   * The quotient by a number, string or bigint, kept to the Mint's
   * divisionPrecision significant digits and rounded past that with its
   * roundingMode. DivisionByZeroError for zero.
   */
  divide(divisor: Scalar): Money {
    const d = parseScalar(divisor);
    if (isZero(d)) throw new DivisionByZeroError();
    return this.#withValue(divide(this[VALUE], d, this.#mint));
  }

  /**
   * Ratio of two same-currency amounts as a plain decimal string, rounded
   * like divide(). Same rules as add(); DivisionByZeroError when `other` is
   * zero.
   */
  ratio(other: Money): string {
    this.#assertCombinable(other);
    if (isZero(other[VALUE])) throw new DivisionByZeroError();
    return toDecimalString(
      assertWithinLimits(divide(this[VALUE], other[VALUE], this.#mint)),
      0
    );
  }

  negate(): Money {
    return this.#withValue(negate(this[VALUE]));
  }

  /** The absolute value; a non-negative amount returns this Money. */
  abs(): Money {
    return sign(this[VALUE]) < 0 ? this.#withValue(negate(this[VALUE])) : this;
  }

  // ── allocation
  /**
   * Splits into parts proportional to `ratios`, losing no minor units.
   * Throws InvalidAmountError for amounts that aren't whole minor units: round() first.
   */
  allocate(ratios: readonly Scalar[], options: AllocateOptions = {}): Money[] {
    if (!Array.isArray(ratios)) {
      throw new InvalidAllocationError('ratios must be an array');
    }
    if (ratios.length > MAX_PARTS) {
      throw new InvalidAllocationError(`at most ${MAX_PARTS} ratios`);
    }
    const weights = ratios.map(parseScalar);
    const base = minorUnitBase(this.currency);
    return allocateMinor(this.toMinor(), weights, options.strategy).map(
      (minor) =>
        this.#withValue(fromMinorUnits(minor, base, this.currency.exponent))
    );
  }

  /** Splits into `parts` equal shares, losing no minor units. Same rules as allocate(). */
  split(parts: number, options: AllocateOptions = {}): Money[] {
    if (!Number.isInteger(parts) || parts < 1 || parts > MAX_PARTS) {
      throw new InvalidAllocationError(
        `parts must be an integer between 1 and ${MAX_PARTS}`
      );
    }
    const currency = this[CURRENCY];
    const base = minorUnitBase(currency);
    return splitMinor(this.toMinor(), parts, options.strategy).map((minor) =>
      this.#withValue(fromMinorUnits(minor, base, currency.exponent))
    );
  }

  // ── rounding, minor units, serialisation, conversion
  /** Rounds to the currency's minor unit (base-aware). */
  round(mode: RoundingMode = this.#mint.roundingMode): Money {
    const { exponent } = this.currency;
    const base = minorUnitBase(this.currency);
    const minor = toMinorUnits(this[VALUE], base, exponent, mode);
    return this.#withValue(fromMinorUnits(minor, base, exponent));
  }

  /**
   * Integer minor units (cart.js / Liquid shape). Throws InvalidAmountError when the
   * amount has fractions of a minor unit: call round() first so the rounding is visible.
   */
  toMinor(): bigint {
    const currency = this[CURRENCY];
    const minor = minorUnitsIfExact(
      this[VALUE],
      minorUnitBase(currency),
      currency.exponent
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

  /**
   * Converts with an explicit rate: units of `to` per one unit of this
   * currency. Converting to this Money's own currency returns it unchanged
   * and ignores the rate, which must still be a valid rate.
   */
  convert(to: Currency | string, rate: Scalar): Money {
    const target = this.#mint.getCurrency(to);
    const r = parseRate(rejectMoney(rate));
    if (target.isoCode === this.currency.isoCode) return this;
    return this.#withValue(multiply(this[VALUE], r), target);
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
      return formatWithoutOptions(this.amount, locale, code, places, mode);
    }
    const opts = withDisplayDefaults(options, mode);
    const given: unknown = options; // JavaScript callers can pass anything
    if (
      decimal &&
      typeof locale === 'string' &&
      typeof given === 'object' &&
      given !== null
    ) {
      return formatWithOptions(this.amount, locale, code, places, opts);
    }
    return formatMoney(
      amountForDisplay(this, decimal, opts.roundingMode),
      locale,
      code,
      places,
      opts
    );
  }

  /**
   * format() as Intl.NumberFormat parts, with the same defaults and rounding.
   * Joining the parts' values gives format()'s output; for codes Intl can't
   * format, the code is a final 'currency' part after a space literal.
   * Throws as format() does.
   *
   * @example
   * Money('19.99', 'USD').formatToParts('en-US').map((p) => p.type);
   * // ['currency', 'integer', 'decimal', 'fraction']
   */
  formatToParts(
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): Intl.NumberFormatPart[] {
    const mode = this.#mint.roundingMode;
    const opts = withDisplayDefaults(options, mode);
    const decimal = minorUnitBase(this.currency) === 10;
    return formatMoneyToParts(
      amountForDisplay(this, decimal, opts.roundingMode),
      locales ?? this.#mint.defaultLocale,
      this.currency.isoCode,
      decimalPlaces(this.currency),
      opts
    );
  }

  /** Same as format(). */
  toLocaleString(
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): string {
    return this.format(locales, options);
  }

  /**
   * The exact amount and currency code, e.g. '1234.50 USD', for logs and
   * keys: the same in every locale, never rounded. Use format() for display.
   */
  toString(): string {
    return `${this.amount} ${this.currency.isoCode}`;
  }

  /**
   * Always throws, so `<`, `>` and `==` against a number or string throw.
   * `==` between two Money values compares identity; use equals().
   */
  valueOf(): never {
    throw new TypeError(NOT_A_NUMBER);
  }

  /** Template literals and String() get toString(); numeric and default coercion throw like valueOf(). */
  [Symbol.toPrimitive](hint: 'string' | 'number' | 'default'): string {
    if (hint === 'string') return this.toString();
    throw new TypeError(NOT_A_NUMBER);
  }

  /** @internal Marks Money for notMoney(), in this copy and any other. */
  [MONEY_MARK](): boolean {
    return true;
  }

  /** Shows `Money { amount: '19.99', currencyCode: 'USD' }` in console.log() and util.inspect(). */
  [INSPECT](depth: number, options: object, inspect?: Inspect): string {
    if (depth < 0) return '[Money]';
    const fields = { amount: this.amount, currencyCode: this.currency.isoCode };
    return inspect === undefined
      ? `Money { amount: '${fields.amount}', currencyCode: '${fields.currencyCode}' }`
      : `Money ${inspect(fields, options)}`;
  }

  /**
   * @internal True only for objects this constructor initialised: only code
   * in this class body can test for #mint. Read once into isMoney().
   */
  static readonly [IS_MONEY] = (value: unknown): value is Money =>
    typeof value === 'object' && value !== null && #mint in value;

  /** @internal This Money's Mint's currency for `to`, for registeredCurrency(). */
  [RESOLVE](to: Currency | string): Currency {
    return this.#mint.getCurrency(to);
  }

  #withValue(value: Decimal, currency: Currency = this.currency): Money {
    return createMoney(assertWithinLimits(value), currency, this.#mint);
  }

  #assertSameCurrency(other: Money): void {
    if (!isMoney(other)) throw notMoney(other);
    assertSameCurrency(this.currency, other.currency);
  }

  /** As #assertSameCurrency(), and the Mints must agree on every setting that changes a result. */
  #assertCombinable(other: Money): void {
    this.#assertSameCurrency(other);
    if (other.#mint !== this.#mint) assertSameSettings(this.#mint, other.#mint);
  }
}

/**
 * Throws MintMismatchError when `left` and `right` differ in a setting that
 * changes what Money's methods return; the others only affect creating Money
 * and resolving codes.
 */
function assertSameSettings(left: Mint, right: Mint): void {
  const setting =
    left.roundingMode !== right.roundingMode
      ? 'roundingMode'
      : left.divisionPrecision !== right.divisionPrecision
        ? 'divisionPrecision'
        : left.defaultLocale !== right.defaultLocale
          ? 'defaultLocale'
          : undefined;
  if (setting !== undefined) {
    throw new MintMismatchError(setting, left[setting], right[setting]);
  }
}

/**
 * Adds every Money in `list` into one Money of `mint`. Items must share a
 * currency (and match `currency` when given); an empty list is
 * `mint.zero(currency)`.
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
    target = checkItem(item, target, mint);
    const value = item[VALUE];
    total = total === undefined ? value : assertWithinLimits(add(total, value));
  }
  if (total === undefined || target === undefined) return mint.zero(currency);
  // A single item's value would otherwise be shared with the result.
  return createMoney(copy(total), target, mint);
}

/**
 * The smallest (`sign` -1) or largest (`sign` 1) Money in `list`, as one
 * Money of `mint`, with the same rules as sumMoney() except that an empty
 * list throws RangeError.
 * @internal Not exported from the package; use mint.min() or mint.max().
 */
export function extremeMoney(
  list: Iterable<Money>,
  currency: Currency | undefined,
  mint: Mint,
  sign: -1 | 1
): Money {
  let target = currency;
  let best: Decimal | undefined;
  for (const item of list) {
    target = checkItem(item, target, mint);
    const value = item[VALUE];
    if (best === undefined || compare(value, best) === sign) best = value;
  }
  if (best === undefined || target === undefined) {
    throw new RangeError(
      `${sign < 0 ? 'min' : 'max'}() needs at least one Money`
    );
  }
  return createMoney(copy(best), target, mint);
}

/**
 * Throws unless `item` is Money in `target`; returns `target`, or the
 * Mint's currency for `item` when there is no target yet.
 */
function checkItem(
  item: unknown,
  target: Currency | undefined,
  mint: Mint
): Currency {
  if (!isMoney(item)) throw notMoney(item);
  const currency = target ?? mint.getCurrency(item.currency);
  assertSameCurrency(currency, item.currency);
  return currency;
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
  if (!isMoney(money)) throw notMoney(money);
  return money[RESOLVE](to);
}

/** Currencies a reusable formatter always keeps resolved: the most recently used. */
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
  const displayMode = prepared.options.roundingMode;
  const byCurrency = new Lru<
    Currency,
    { format: (amount: string) => string; decimal: boolean }
  >(MAX_FORMATTER_CURRENCIES);
  return (money) => {
    if (!isMoney(money)) throw notMoney(money);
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
      byCurrency.set(currency, entry);
    }
    return entry.format(amountForDisplay(money, entry.decimal, displayMode));
  };
}

/**
 * The amount to display: `money.amount` when its minor unit is a power of
 * ten (`decimal`), else rounded to a whole minor unit, which Intl can't
 * express, with the display's rounding mode.
 */
function amountForDisplay(
  money: Money,
  decimal: boolean,
  mode: CurrencyFormatOptions['roundingMode']
): string {
  return decimal ? money.amount : money.round(mode).amount;
}

/** The TypeError for a value that isn't Money, naming a second copy of the library when it is the cause. */
function notMoney(value: unknown): TypeError {
  return new TypeError(
    typeof value === 'object' &&
      value !== null &&
      MONEY_MARK in value &&
      !(value instanceof Money)
      ? 'Expected Money from this copy of @bloombug/money, got Money from another copy; install one copy, or pass toJSON() between them'
      : 'Expected a Money value'
  );
}

/**
 * True for Money created by this copy of the library. It is a brand check,
 * so neither an object that only inherits from Money nor Money from a
 * duplicate install of the package is accepted here or anywhere else.
 */
// Bound once so calls reach the check directly; marked pure so bundlers can
// still drop Money when nothing uses it.
export const isMoney: (value: unknown) => value is Money =
  /* @__PURE__ */ (() => Money[IS_MONEY])();

/**
 * Creates Money from an already-validated value. Only Mint and Money call this.
 * @internal Not exported from the package; use mint.Money(), mint.fromMinor() or mint.fromJSON().
 */
export function createMoney(
  value: Decimal,
  currency: Currency,
  mint: Mint
): Money {
  // The constructor is private to TypeScript; the token enforces it at runtime.
  const Ctor = Money as unknown as new (
    token: typeof CREATE_TOKEN,
    value: Decimal,
    currency: Currency,
    mint: Mint
  ) => Money;
  return new Ctor(CREATE_TOKEN, value, currency, mint);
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
  if (isMoney(value)) {
    throw new TypeError(
      'Expected a number, string or bigint, not Money. To divide money by money, use ratio().'
    );
  }
  return value;
}
