import type { BigDecimal } from 'bigdecimal.js';
import type { Currency } from './currency';
import { toCanonical } from './decimal';
import { CurrencyMismatchError } from './errors';
import type { Mint } from './mint';

export class Money {
  readonly amount: string;
  readonly currency: Currency;
  readonly #value: BigDecimal;

  // The mint is kept as #mint once arithmetic needs it (B4.3).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private constructor(value: BigDecimal, currency: Currency, _mint: Mint) {
    this.#value = value;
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
