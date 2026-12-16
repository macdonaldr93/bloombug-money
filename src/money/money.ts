import { Big, BigDecimal } from 'bigdecimal.js';
import { Currency, minorUnitBase } from '../currency';
import { ExchangeMissingError } from '../errors';
import { Mint } from '../mint/index';
import { Amount, CurrencyFormatOptions } from '../types';
import { createIntlNumberFormatter, isLocales } from '../utils/intl-utils';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MoneyOptions {}

export class Money {
  static readonly ZERO = Big(0);

  amount: BigDecimal;
  readonly currency: Currency;

  private readonly currencyFactor: number;
  private readonly mint: Mint;

  constructor(
    amount: Amount = Money.ZERO,
    currency: Currency,
    mint: Mint,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _options: MoneyOptions = {}
  ) {
    this.mint = mint;
    this.currency = currency;
    this.currencyFactor =
      minorUnitBase(this.currency) ** this.currency.exponent;

    // When amount is a string with a period, we treat as decimal
    // 100.0 = $100.00 = ¢10000
    if (typeof amount === 'string' && amount.includes('.')) {
      this.amount = Big(amount, undefined, this.mint.mathContext).multiply(
        this.currencyFactor
      );
    } else if (amount instanceof BigDecimal) {
      // bigdecimal.js 1.7 rounds BigDecimal input to the MathContext; keep v4 exact
      this.amount = amount;
    } else {
      this.amount = Big(amount, undefined, this.mint.mathContext);
    }
  }

  isZero(): boolean {
    return this.amount.compareTo(Money.ZERO) === 0;
  }

  equals(other: Money): boolean {
    return (
      this.amount.compareTo(other.amount) === 0 &&
      this.currency.isoCode === other.currency.isoCode
    );
  }

  gt(other: Money): boolean {
    return this.compareTo(other) > 0;
  }

  gte(other: Money): boolean {
    return this.compareTo(other) >= 0;
  }

  lt(other: Money): boolean {
    return this.compareTo(other) < 0;
  }

  lte(other: Money): boolean {
    return this.compareTo(other) <= 0;
  }

  compareTo(other: Money): number {
    if (this.currency.isoCode === other.currency.isoCode) {
      return this.amount.compareTo(other.amount);
    }

    if (!this.mint.exchange) {
      throw new ExchangeMissingError();
    }

    return this.amount.compareTo(
      this.mint.exchange.convert(other, this.currency).amount
    );
  }

  add(value: Money): Money {
    if (!(value instanceof Money)) {
      value = this.mint.Money(value, this.currency);
    }

    if (this.currency.isoCode === value.currency.isoCode) {
      return this.mint.Money(
        this.amount.add(value.amount),
        this.currency.isoCode
      );
    } else {
      if (!this.mint.exchange) {
        throw new Error(
          'You must instantiate an exchange for currency exchange'
        );
      }

      return this.add(this.mint.exchange.convert(value, this.currency));
    }
  }

  subtract(value: Money): Money {
    if (!(value instanceof Money)) {
      value = this.mint.Money(value, this.currency);
    }

    if (this.currency.isoCode === value.currency.isoCode) {
      return this.mint.Money(
        this.amount.subtract(value.amount),
        this.currency.isoCode
      );
    } else {
      if (!this.mint.exchange) {
        throw new Error(
          'You must instantiate an exchange for currency exchange'
        );
      }

      return this.subtract(this.mint.exchange.convert(value, this.currency));
    }
  }

  divide(value: Amount | Money): Money {
    if (!(value instanceof Money)) {
      const factor = Big(value, undefined, this.mint.mathContext);
      return this.mint.Money(
        this.amount.divideWithMathContext(factor, this.mint.mathContext),
        this.currency.isoCode
      );
    }

    if (this.currency.isoCode === value.currency.isoCode) {
      return this.mint.Money(
        this.amount.divideWithMathContext(value.amount, this.mint.mathContext),
        this.currency.isoCode
      );
    } else {
      if (!this.mint.exchange) {
        throw new Error(
          'You must instantiate an exchange for currency exchange'
        );
      }

      return this.divide(this.mint.exchange.convert(value, this.currency));
    }
  }

  multiply(value: Amount | Money): Money {
    if (!(value instanceof Money)) {
      const factor = Big(value, undefined, this.mint.mathContext);
      return this.mint.Money(
        this.amount.multiply(factor),
        this.currency.isoCode
      );
    }

    if (this.currency.isoCode === value.currency.isoCode) {
      return this.mint.Money(
        this.amount.multiply(value.amount),
        this.currency.isoCode
      );
    } else {
      if (!this.mint.exchange) {
        throw new ExchangeMissingError();
      }

      return this.multiply(this.mint.exchange.convert(value, this.currency));
    }
  }

  negate() {
    return this.mint.Money(this.amount.negate(), this.currency.isoCode);
  }

  clone() {
    return this.mint.Money(this.amount, this.currency);
  }

  formatter(locales: string | string[]): Intl.NumberFormat;
  formatter(options?: CurrencyFormatOptions): Intl.NumberFormat;
  formatter(
    locales: string | string[],
    options?: CurrencyFormatOptions
  ): Intl.NumberFormat;
  formatter(
    localesOrOptions?: string | string[] | CurrencyFormatOptions,
    options?: CurrencyFormatOptions
  ) {
    if (
      typeof localesOrOptions === 'undefined' &&
      typeof options === 'undefined'
    ) {
      return createIntlNumberFormatter(
        this.mint.defaultLocale,
        this.currency.isoCode
      );
    }

    if (isLocales(localesOrOptions)) {
      return createIntlNumberFormatter(
        localesOrOptions,
        this.currency.isoCode,
        options
      );
    }

    return createIntlNumberFormatter(
      this.mint.defaultLocale,
      this.currency.isoCode,
      localesOrOptions
    );
  }

  format(locales: string | string[]): string;
  format(options?: CurrencyFormatOptions): string;
  format(locales: string | string[], options?: CurrencyFormatOptions): string;
  format(
    localesOrOptions?: string | string[] | CurrencyFormatOptions,
    options?: CurrencyFormatOptions
  ) {
    const value = this.toNumber();

    if (
      typeof localesOrOptions === 'undefined' &&
      typeof options === 'undefined'
    ) {
      return this.formatter().format(value);
    }

    if (isLocales(localesOrOptions)) {
      return this.formatter(localesOrOptions, options).format(value);
    }

    return this.formatter(localesOrOptions).format(value);
  }

  toLocaleString(locales: string | string[]): string;
  toLocaleString(options?: CurrencyFormatOptions): string;
  toLocaleString(
    locales: string | string[],
    options?: CurrencyFormatOptions
  ): string;
  toLocaleString(
    localesOrOptions?: string | string[] | CurrencyFormatOptions,
    options?: CurrencyFormatOptions
  ) {
    if (
      typeof localesOrOptions === 'undefined' &&
      typeof options === 'undefined'
    ) {
      return this.format();
    }

    if (isLocales(localesOrOptions)) {
      return this.format(localesOrOptions, options);
    }

    return this.format(localesOrOptions);
  }

  toString() {
    return this.format(this.mint.defaultLocale);
  }

  // eslint-disable-next-line @typescript-eslint/no-wrapper-object-types
  toBigInt(): BigInt {
    return this.amount.toBigInt();
  }

  /**
   * Returns the amount with full precision. It's possible to have
   * fractions of the minor units.
   *
   * For USD, the fractional amount can return 1000.12 cents.
   */
  toFractional(): number {
    return this.amount.numberValue();
  }

  /**
   * Returns the amount rounded to the minor unit of the currency.
   *
   * For USD, cents is returned which is 1/100 of their dollar.
   * For JPY, yen is returned which is the smallest unit.
   */
  toMinorUnit(): number {
    return this.amount
      .setScale(0, this.mint.mathContext.roundingMode)
      .numberValue();
  }

  /**
   * Returns the amount as a decimal string. It's possible to have
   * fractions of the minor units.
   *
   * For USD, the decimal amount can return 100.121 dollars.
   */
  toDecimal(): string {
    const factor = minorUnitBase(this.currency) ** this.currency.exponent;
    const float = this.amount
      .divideWithMathContext(factor, this.mint.mathContext)
      .numberValue();
    const decimal = Number.isInteger(float) ? float + '.0' : float.toString();

    return decimal;
  }

  /**
   * Returns the amount as a number. It's possible to have
   * fractions of the minor units.
   *
   * For USD, the decimal amount can return 100.121 dollars.
   */
  toNumber(): number {
    const factor = minorUnitBase(this.currency) ** this.currency.exponent;

    return this.amount
      .divideWithMathContext(factor, this.mint.mathContext)
      .numberValue();
  }

  toJSON() {
    return {
      amount: this.toFractional(),
      currency: this.currency.isoCode,
    };
  }
}
