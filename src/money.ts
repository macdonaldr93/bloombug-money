import type { BigDecimal } from 'bigdecimal.js';
import type { Currency } from './currency';
import { parseDecimal, type Scalar, toCanonical } from './decimal';
import { CurrencyMismatchError, DivisionByZeroError } from './errors';
import type { Mint } from './mint';

export class Money {
  readonly amount: string;
  readonly currency: Currency;
  readonly #value: BigDecimal;
  readonly #mint: Mint;

  private constructor(value: BigDecimal, currency: Currency, mint: Mint) {
    this.#value = value;
    this.#mint = mint;
    this.currency = currency;
    this.amount = toCanonical(value, currency.exponent);
    Object.freeze(this);
  }

  /** @internal Use mint.Money(), mint.fromMinor() or mint.fromMoneyV2(). */
  static create(value: BigDecimal, currency: Currency, mint: Mint): Money {
    return new Money(value, currency, mint);
  }

  /** True for Money created by this copy of the library (instanceof; a duplicate install's Money is not accepted anywhere). */
  static isMoney(value: unknown): value is Money {
    return value instanceof Money;
  }

  // ── comparison
  equals(other: Money): boolean {
    return (
      other instanceof Money &&
      other.currency.isoCode === this.currency.isoCode &&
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
      this.#value.divideWithMathContext(d, this.#mint.mathContext)
    );
  }
  /** Ratio of two same-currency amounts as a plain decimal string. */
  ratio(other: Money): string {
    this.#assertSameCurrency(other);
    if (other.#value.signum() === 0) throw new DivisionByZeroError();
    return toCanonical(
      this.#value.divideWithMathContext(other.#value, this.#mint.mathContext),
      0
    );
  }
  negate(): Money {
    return this.#with(this.#value.negate());
  }
  abs(): Money {
    return this.#with(this.#value.abs());
  }

  #with(value: BigDecimal, currency: Currency = this.currency): Money {
    return new Money(value, currency, this.#mint);
  }

  #assertSameCurrency(other: Money): void {
    if (!(other instanceof Money))
      throw new TypeError('Expected a Money value');
    if (other.currency.isoCode !== this.currency.isoCode) {
      throw new CurrencyMismatchError(
        this.currency.isoCode,
        other.currency.isoCode
      );
    }
  }
}

function parseScalar(value: Scalar): BigDecimal {
  if ((value as unknown) instanceof Money) {
    throw new TypeError(
      'Expected a number, not Money. Use ratio() to divide money by money.'
    );
  }
  return parseDecimal(value);
}
