import type { Currency } from './currency';
import { parseRate } from './decimal';
import {
  CODE_PATTERN,
  describeInput,
  InvalidAmountError,
  UnknownRateError,
} from './errors';
import { type Money, registeredCurrency } from './money';

/**
 * Looks up a rate: units of `to` per one unit of `from`, as a positive decimal
 * string. Returns undefined (or null) when the pair is unknown.
 */
export interface RateProvider {
  getRate(from: string, to: string): string | null | undefined;
}

/**
 * An in-memory RateProvider built from a `{ from: { to: rate } }` table, copied
 * at construction. Every rate must be a positive decimal string or a finite
 * positive number (InvalidAmountError); numbers are stored as String(rate), so
 * getRate() always returns a string. Prefer strings for exact rates: a number
 * is only as exact as its shortest round-trip form. Codes match in any case
 * ('usd' finds 'USD'); a table with two keys that differ only in case is a
 * TypeError.
 *
 * @example
 * const rates = new StaticRateProvider({ USD: { JPY: '151.20', CAD: '1.3542' } });
 * rates.getRate('USD', 'JPY'); // '151.20'
 */
export class StaticRateProvider implements RateProvider {
  readonly #rates = new Map<string, Map<string, string>>();

  constructor(table: Record<string, Record<string, string | number>>) {
    assertPlainObject(table, 'rate table');
    const fromKeys = new Map<string, string>();
    for (const [from, targets] of Object.entries(table)) {
      assertPlainObject(targets, `rates for ${describeInput(from)}`);
      assertNoCaseClash(fromKeys, from, 'Rate table has');
      const row = new Map<string, string>();
      const toKeys = new Map<string, string>();
      for (const [to, rate] of Object.entries(targets)) {
        if (typeof rate !== 'string' && typeof rate !== 'number') {
          throw new InvalidAmountError(rate, 'is not a rate');
        }
        parseRate(rate);
        assertNoCaseClash(toKeys, to, `Rates for ${describeInput(from)} have`);
        row.set(foldCase(to), String(rate));
      }
      this.#rates.set(foldCase(from), row);
    }
    Object.freeze(this);
  }

  getRate(from: string, to: string): string | undefined {
    return this.#rates.get(foldCase(from))?.get(foldCase(to));
  }
}

/**
 * Converts Money between currencies using rates from a RateProvider.
 *
 * @example
 * const exchange = new Exchange(new StaticRateProvider({ USD: { JPY: '151.20' } }));
 * exchange.convert(Money('19.99', 'USD'), 'JPY').amount; // '3022.488'
 */
export class Exchange {
  declare readonly provider: RateProvider;

  constructor(provider: RateProvider) {
    this.provider = provider;
    Object.freeze(this);
  }

  /**
   * Converts `money` to `to`, which `money`'s Mint must register
   * (UnknownCurrencyError or CurrencyMismatchError, before any rate lookup).
   * Converting to `money`'s own currency returns it without asking the
   * provider; a missing rate throws UnknownRateError.
   */
  convert(money: Money, to: Currency | string): Money {
    const target = registeredCurrency(money, to);
    const from = money.currency.isoCode;
    if (target.isoCode === from) return money;
    const rate = this.provider.getRate(from, target.isoCode);
    if (rate == null) throw new UnknownRateError(from, target.isoCode);
    return money.convert(target, rate);
  }
}

/**
 * Uppercases a key that is a well-formed code, as Mint does. Other keys stay
 * as they are: toUpperCase() maps some non-ASCII letters to ASCII.
 */
function foldCase(key: string): string {
  return CODE_PATTERN.test(key) ? key.toUpperCase() : key;
}

/**
 * Records `key` in `seen` (folded key to key), throwing TypeError if a key
 * differing only in case is already there. Only plain codes fold, so both
 * keys in the message are short.
 */
function assertNoCaseClash(
  seen: Map<string, string>,
  key: string,
  what: string
): void {
  const folded = foldCase(key);
  const other = seen.get(folded);
  if (other !== undefined) {
    throw new TypeError(`${what} both '${other}' and '${key}'`);
  }
  seen.set(folded, key);
}

function assertPlainObject(value: unknown, what: string): void {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new TypeError(`Expected ${what} to be an object`);
  }
}
