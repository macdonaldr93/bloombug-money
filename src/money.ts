import type { BigDecimal } from 'bigdecimal.js';
import type { Currency } from './currency';
import { toCanonical } from './decimal';
import type { Mint } from './mint';

export class Money {
  readonly amount: string;
  readonly currency: Currency;

  // The mint is kept as #mint once arithmetic needs it (B4.3).
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  private constructor(value: BigDecimal, currency: Currency, _mint: Mint) {
    this.currency = currency;
    this.amount = toCanonical(value, currency.exponent);
    Object.freeze(this);
  }

  /** @internal Use mint.Money(), mint.fromMinor() or mint.fromMoneyV2(). */
  static create(value: BigDecimal, currency: Currency, mint: Mint): Money {
    return new Money(value, currency, mint);
  }
}
