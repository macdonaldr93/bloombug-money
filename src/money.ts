import { Big, type BigDecimal } from 'bigdecimal.js';
import { type AllocationStrategy, allocateMinor } from './allocate';
import type { Currency } from './currency';
import { minorUnitBase } from './currency';
import {
  fromMinorUnits,
  guardResult,
  parseDecimal,
  type RoundingMode,
  type Scalar,
  toBigRoundingMode,
  toCanonical,
} from './decimal';
import {
  CurrencyMismatchError,
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
} from './errors';
import {
  type CurrencyFormatOptions,
  formatMoney,
  getFormatter,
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

/** Proves a constructor call came from createMoney(); never exported. */
const TOKEN: unique symbol = Symbol('createMoney');

export class Money {
  readonly amount: string;
  readonly currency: Currency;
  readonly #value: BigDecimal;
  readonly #mint: Mint;

  private constructor(
    token: typeof TOKEN,
    value: BigDecimal,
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
    this.amount = toCanonical(value, currency.exponent);
    Object.freeze(this);
  }

  /** True for Money created by this copy of the library (instanceof; a duplicate install's Money is not accepted anywhere). */
  static isMoney(value: unknown): value is Money {
    return isMoney(value);
  }

  // ── comparison
  equals(other: Money): boolean {
    return (
      other instanceof Money &&
      sameCurrency(this.currency, other.currency) &&
      this.#value.compareTo(other.#value) === 0
    );
  }
  compare(other: Money): -1 | 0 | 1 {
    this.#assertSameCurrency(other);
    return Math.sign(this.#value.compareTo(other.#value)) as -1 | 0 | 1;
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
    return this.#value.signum() === 0;
  }
  isPositive() {
    return this.#value.signum() > 0;
  }
  isNegative() {
    return this.#value.signum() < 0;
  }

  // ── arithmetic
  add(other: Money): Money {
    this.#assertSameCurrency(other);
    return this.#with(this.#value.add(other.#value));
  }
  subtract(other: Money): Money {
    this.#assertSameCurrency(other);
    return this.#with(this.#value.subtract(other.#value));
  }
  multiply(factor: Scalar): Money {
    return this.#with(this.#value.multiply(parseScalar(factor)));
  }
  divide(divisor: Scalar): Money {
    const d = parseScalar(divisor);
    if (d.signum() === 0) throw new DivisionByZeroError();
    return this.#with(
      this.#value.divideWithMathContext(d, mathContextOf(this.#mint))
    );
  }
  /** Ratio of two same-currency amounts as a plain decimal string. */
  ratio(other: Money): string {
    this.#assertSameCurrency(other);
    if (other.#value.signum() === 0) throw new DivisionByZeroError();
    return toCanonical(
      guardResult(
        this.#value.divideWithMathContext(
          other.#value,
          mathContextOf(this.#mint)
        )
      ),
      0
    );
  }
  negate(): Money {
    return this.#with(this.#value.negate());
  }
  abs(): Money {
    return this.#with(this.#value.abs());
  }

  // ── allocation
  /**
   * Splits into parts proportional to `ratios`, losing no minor units.
   * Amounts that aren't whole minor units are first rounded with the Mint's rounding mode.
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
      (minor) =>
        this.#with(fromMinorUnits(Big(minor), base, this.currency.exponent))
    );
  }
  /** Splits into `parts` equal shares, losing no minor units. */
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
    const minor = this.#value
      .multiply(this.#factor())
      .setScale(0, toBigRoundingMode(mode));
    // exact, never precision-bounded
    return this.#with(
      fromMinorUnits(
        minor,
        minorUnitBase(this.currency),
        this.currency.exponent
      )
    );
  }
  /** Integer minor units, rounded with the Mint's rounding mode (cart.js / Liquid shape). */
  toMinor(): bigint {
    return this.#value
      .multiply(this.#factor())
      .setScale(0, toBigRoundingMode(this.#mint.roundingMode))
      .toBigInt();
  }
  toJSON(): MoneyV2 {
    return { amount: this.amount, currencyCode: this.currency.isoCode };
  }
  /** Converts with an explicit rate: units of `to` per one unit of this currency. */
  convert(to: Currency | string, rate: Scalar): Money {
    const target = this.#mint.toCurrency(to);
    if (target.isoCode === this.currency.isoCode) return this;
    const r = parseScalar(rate);
    if (r.signum() <= 0) {
      throw new InvalidAmountError(rate, 'is not a positive exchange rate');
    }
    return this.#with(this.#value.multiply(r), target);
  }

  // ── formatting
  /**
   * Formats with Intl.NumberFormat from the exact decimal string (no float rounding).
   * Defaults to the Mint's defaultLocale and the currency's exponent for fraction digits.
   * Codes Intl can't format (not three letters) render as "<number> <CODE>".
   */
  format(locales?: string | string[], options?: CurrencyFormatOptions): string {
    return formatMoney(
      this.amount,
      locales ?? this.#mint.defaultLocale,
      this.currency.isoCode,
      this.currency.exponent,
      options
    );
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
  /**
   * The cached Intl.NumberFormat that format() would use, e.g. for formatToParts().
   * Throws RangeError for codes Intl can't format.
   */
  formatter(
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): Intl.NumberFormat {
    return getFormatter(
      locales ?? this.#mint.defaultLocale,
      this.currency.isoCode,
      this.currency.exponent,
      options
    );
  }

  /** Minor units per major unit: base ** exponent. */
  #factor(): BigDecimal {
    return Big(minorUnitBase(this.currency)).pow(this.currency.exponent);
  }

  #with(value: BigDecimal, currency: Currency = this.currency): Money {
    return createMoney(guardResult(value), currency, this.#mint);
  }

  #assertSameCurrency(other: Money): void {
    if (!(other instanceof Money))
      throw new TypeError('Expected a Money value');
    const [a, b] = [this.currency, other.currency];
    if (!sameCurrency(a, b)) {
      throw a.isoCode === b.isoCode
        ? new CurrencyMismatchError(describeUnits(a), describeUnits(b))
        : new CurrencyMismatchError(a.isoCode, b.isoCode);
    }
  }
}

/** True for Money created by this copy of the library (instanceof; a duplicate install's Money is not accepted anywhere). */
export function isMoney(value: unknown): value is Money {
  return value instanceof Money;
}

/**
 * Creates Money from an already-validated value. Only Mint and Money call this.
 * @internal Not exported from the package; use mint.Money(), mint.fromMinor() or mint.fromMoneyV2().
 */
export function createMoney(
  value: BigDecimal,
  currency: Currency,
  mint: Mint
): Money {
  // The constructor is private to TypeScript; the token enforces it at runtime.
  const Ctor = Money as unknown as new (
    token: typeof TOKEN,
    value: BigDecimal,
    currency: Currency,
    mint: Mint
  ) => Money;
  return new Ctor(TOKEN, value, currency, mint);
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

/** e.g. "USD (exponent 2)", or "XB5 (exponent 1, base 5)" for non-decimal minor units. */
function describeUnits(c: Currency): string {
  const base = minorUnitBase(c);
  return `${c.isoCode} (exponent ${c.exponent}${base === 10 ? '' : `, base ${base}`})`;
}

function parseScalar(value: Scalar): BigDecimal {
  if ((value as unknown) instanceof Money) {
    throw new TypeError(
      'Expected a number, not Money. Use ratio() to divide money by money.'
    );
  }
  return parseDecimal(value);
}
