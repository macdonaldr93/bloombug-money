import { Big, BigDecimal } from 'bigdecimal.js';
import { Currency, minorUnitBase } from '../currency';
import { Mint } from '../mint/index';
import { Money } from '../money/index';
import { Amount } from '../types';
import { InMemoryExchangeStore } from './inMemoryExchangeStore';
import { ExchangeStore } from './exchangeStore';
import { Rate } from './rate';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ExchangeOptions {}

export class Exchange {
  mint: Mint;
  store: ExchangeStore;

  constructor(
    store: ExchangeStore = new InMemoryExchangeStore(),
    mint: Mint,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    _options: ExchangeOptions = {}
  ) {
    this.mint = mint;
    this.store = store;
  }

  convert(money: Money, to: string | Currency): Money {
    to = typeof to === 'string' ? this.mint.toCurrency(to) : to;

    if (money.currency.isoCode === to.isoCode) {
      return money;
    }

    const rate = this.getRate(money.currency, to);
    const fromFactor = Big(minorUnitBase(money.currency)).pow(
      money.currency.exponent
    );
    const toFactor = Big(minorUnitBase(to)).pow(to.exponent);
    const scaled = money.amount.multiply(rate).multiply(toFactor);

    return this.mint.Money(this.divideByFactor(scaled, fromFactor), to);
  }

  private divideByFactor(amount: BigDecimal, factor: BigDecimal): BigDecimal {
    if (factor.compareTo(Big(1)) === 0) {
      return amount;
    }

    try {
      return amount.divide(factor);
    } catch (error) {
      if (error instanceof RangeError) {
        return amount.divideWithMathContext(factor, this.mint.mathContext);
      }

      throw error;
    }
  }

  refreshRates() {
    return this.store.refreshRates();
  }

  addRates(rates: Rate[]) {
    return this.store
      .addRates(rates)
      .map((r) => Big(r, undefined, this.mint.mathContext));
  }

  addRate(
    from: string | Currency,
    to: string | Currency,
    rate: Amount
  ): BigDecimal {
    from = typeof from === 'string' ? from : from.isoCode;
    to = typeof to === 'string' ? to : to.isoCode;

    return Big(
      this.store.addRate(from, to, rate.toString()),
      undefined,
      this.mint.mathContext
    );
  }

  getRate(from: string | Currency, to: string | Currency): BigDecimal {
    from = typeof from === 'string' ? from : from.isoCode;
    to = typeof to === 'string' ? to : to.isoCode;

    return Big(this.store.getRate(from, to), undefined, this.mint.mathContext);
  }
}
