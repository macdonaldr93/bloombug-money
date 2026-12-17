import type { Currency } from './currency';
import { minorUnitBase } from './currency';
import {
  type DecimalContext,
  fromMinorUnits,
  isDecimalFriendlyBase,
  isInteger,
  mathContext,
  parseDecimal,
  type RoundingMode,
  type Scalar,
  checkRoundingMode,
} from './decimal';
import {
  CurrencyMismatchError,
  describeInput,
  InvalidAmountError,
  InvalidCurrencyError,
  MissingCurrencyError,
  UnknownCurrencyError,
  unitsDetail,
} from './errors';
import type { CurrencyFormatOptions } from './format';
import {
  createMoney,
  type Money,
  moneyFormatter,
  pickMoney,
  sumMoney,
} from './money';

export interface MintConfig {
  /** Currencies this Mint accepts, keyed by ISO code. At least one. */
  currencies: Record<string, Currency>;
  /** Currency for Money(), fromMinor() and zero() when none is given. */
  defaultCurrency?: Currency | string;
  /** Locale tag for format() when none is given, stored canonical. Default 'en-US'. */
  defaultLocale?: string;
  /** Significant digits used by divide() and ratio(). Default 34. */
  precision?: number;
  /** Mode for round(), divide(), ratio() and formatting. Default 'halfUp'. */
  roundingMode?: RoundingMode;
}

/** Shopify's MoneyV2 shape: a decimal string in major units and an ISO code. */
export interface MoneyV2 {
  amount: string;
  currencyCode: string;
}

const MAX_PRECISION = 1000;

// A WeakMap rather than a #private field read through a static block: a static
// block is a side effect, so bundlers would keep Mint in every import.
const mathContexts = /*#__PURE__*/ new WeakMap<Mint, DecimalContext>();

/**
 * The precision and rounding mode used by divide() and ratio().
 * @internal Not exported from the package.
 */
export function mathContextOf(mint: Mint): DecimalContext {
  const context = mathContexts.get(mint);
  if (context === undefined) throw new TypeError('Expected a Mint');
  return context;
}

/** For values from JavaScript callers, which the types can't vouch for. */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/**
 * Creates Money for a fixed set of currencies, with shared defaults for
 * currency, locale, precision and rounding. A Mint is frozen after
 * construction and is not meant to be subclassed: its methods are
 * instance arrow functions so they still work when destructured.
 *
 * @example
 * const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
 * Money('19.99').format(); // '$19.99'
 */
export class Mint {
  readonly currencies: Readonly<Record<string, Currency>>;
  readonly defaultCurrency?: Currency;
  readonly defaultLocale: string;
  readonly precision: number;
  readonly roundingMode: RoundingMode;

  constructor({
    currencies,
    defaultCurrency,
    defaultLocale = 'en-US',
    precision = 34,
    roundingMode = 'halfUp',
  }: MintConfig) {
    if (!isObject(currencies) || Object.keys(currencies).length === 0) {
      throw new InvalidCurrencyError(undefined, 'needs at least one currency');
    }
    const registry: Record<string, Currency> = {};
    for (const [key, currency] of Object.entries(currencies)) {
      registry[key] = copyCurrency(key, currency);
    }
    if (
      !Number.isInteger(precision) ||
      precision < 1 ||
      precision > MAX_PRECISION
    ) {
      throw new RangeError(
        `Invalid Mint precision ${describeInput(precision)}: must be an integer between 1 and ${MAX_PRECISION}`
      );
    }
    checkRoundingMode(roundingMode);
    if (typeof defaultLocale !== 'string') {
      throw new TypeError('Expected defaultLocale to be a locale tag string');
    }

    this.currencies = Object.freeze(registry);
    // Canonical, and RangeError for an invalid tag, as Intl would throw later.
    this.defaultLocale = Intl.getCanonicalLocales(defaultLocale)[0];
    this.precision = precision;
    this.roundingMode = roundingMode;
    mathContexts.set(this, mathContext(precision, roundingMode));
    if (defaultCurrency !== undefined) {
      this.defaultCurrency = this.toCurrency(defaultCurrency);
    }
    Object.freeze(this);
  }

  /** Creates money from an amount in major units, e.g. Money('19.99', 'USD'). */
  readonly Money = (amount: Scalar, currency?: Currency | string): Money =>
    createMoney(parseDecimal(amount), this.resolve(currency), this);

  /**
   * Creates money from an integer amount in minor units, e.g. fromMinor(1999, 'USD').
   * A number must be a safe integer; pass larger amounts as a bigint or string.
   */
  readonly fromMinor = (minor: Scalar, currency?: Currency | string): Money => {
    const resolved = this.resolve(currency);
    const value = parseDecimal(minor);
    if (!isInteger(value)) {
      throw new InvalidAmountError(
        minor,
        'is not a whole number of minor units'
      );
    }
    if (typeof minor === 'number' && !Number.isSafeInteger(minor)) {
      // Past 2^53 a number may already be off by a few units.
      throw new InvalidAmountError(
        minor,
        'is not a safe integer; pass minor units this large as a bigint or string'
      );
    }
    return createMoney(
      // Exact: the precision setting doesn't apply.
      fromMinorUnits(value, minorUnitBase(resolved), resolved.exponent),
      resolved,
      this
    );
  };

  /**
   * Creates money from Shopify's MoneyV2 shape, which is also what Money#toJSON() returns.
   * Both fields are required: a stored or sent payload must say its currency,
   * so a missing currencyCode is a MissingCurrencyError even when the Mint has a
   * defaultCurrency (use Money(amount) for that fallback).
   */
  readonly fromMoneyV2 = (input: MoneyV2): Money => {
    if (!isObject(input)) {
      throw new InvalidAmountError(input, 'is not a MoneyV2 object');
    }
    const { amount, currencyCode } = input as {
      amount: unknown;
      currencyCode: unknown;
    };
    if (amount == null) throw new InvalidAmountError(amount);
    if (typeof amount !== 'string' && typeof amount !== 'number') {
      throw new InvalidAmountError(amount, 'is not a MoneyV2 amount');
    }
    if (currencyCode === undefined) {
      const hint = Object.hasOwn(input, 'currency_code')
        ? '; did you mean currencyCode instead of currency_code?'
        : '';
      throw new MissingCurrencyError(
        `MoneyV2 object has no currencyCode${hint}`
      );
    }
    if (typeof currencyCode !== 'string') {
      throw new InvalidAmountError(input, 'is not a MoneyV2 object');
    }
    return this.Money(amount, currencyCode);
  };

  /** Same as fromMoneyV2(); the inverse of Money#toJSON(). */
  readonly fromJSON = this.fromMoneyV2;

  /**
   * Zero in `currency`, or the Mint's defaultCurrency (MissingCurrencyError if there is none).
   *
   * @example
   * zero('USD').format(); // '$0.00'
   */
  readonly zero = (currency?: Currency | string): Money =>
    this.Money(0, currency);

  /**
   * Adds every Money in `list` exactly. All items must share a currency, and
   * match `currency` when given (CurrencyMismatchError); an empty list is
   * zero(currency). The result belongs to this Mint, which must register the
   * same definition of the currency.
   *
   * @example
   * sum([Money('1.50', 'USD'), Money('2.25', 'USD')]).amount; // '3.75'
   * sum([], 'USD').amount; // '0.00'
   */
  readonly sum = (list: Iterable<Money>, currency?: Currency | string): Money =>
    sumMoney(
      list,
      currency == null ? undefined : this.toCurrency(currency),
      this
    );

  /**
   * The smallest of one or more same-currency Money values: the original
   * instance, the first one on ties.
   *
   * @example
   * min(Money('3', 'USD'), Money('1', 'USD')).amount; // '1.00'
   */
  readonly min = (...list: Money[]): Money => pickMoney(list, -1);

  /**
   * The largest of one or more same-currency Money values: the original
   * instance, the first one on ties.
   *
   * @example
   * max(Money('3', 'USD'), Money('1', 'USD')).amount; // '3.00'
   */
  readonly max = (...list: Money[]): Money => pickMoney(list, 1);

  /**
   * Returns a function that formats Money like `money.format(locales, options)`,
   * for formatting many amounts. Locales and options are checked here, so a bad
   * tag (RangeError) or options in the locales position (TypeError) throw now
   * rather than on first use. Uses this Mint's defaultLocale and rounding mode,
   * also for Money from another Mint.
   *
   * @example
   * const price = formatter('en-US');
   * [Money('1234.5'), Money('5')].map(price); // ['$1,234.50', '$5.00']
   */
  readonly formatter = (
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): ((money: Money) => string) => moneyFormatter(this, locales, options);

  /**
   * Returns the registered currency for a code or currency object. An object
   * must match the registered exponent and base, else CurrencyMismatchError.
   */
  readonly toCurrency = (currency: Currency | string): Currency => {
    const code =
      typeof currency === 'string'
        ? currency
        : isObject(currency)
          ? currency.isoCode
          : undefined;
    const found =
      typeof code === 'string' &&
      Object.prototype.hasOwnProperty.call(this.currencies, code)
        ? this.currencies[code]
        : undefined;
    if (!found) throw new UnknownCurrencyError(code);
    if (typeof currency === 'object' && currency !== found) {
      assertSameUnits(found, currency);
    }
    return found;
  };

  private resolve(currency: Currency | string | undefined): Currency {
    if (currency == null) {
      if (!this.defaultCurrency) throw new MissingCurrencyError();
      return this.defaultCurrency;
    }
    return this.toCurrency(currency);
  }
}

const CURRENCY_KEYS = new Set(['isoCode', 'exponent', 'base']);

/**
 * Reads each field once, validates the values read, and returns a frozen copy.
 * A currency that is already frozen and holds only plain data fields (like the
 * exported constants) is returned as-is, so `money.currency === USD` holds.
 */
function copyCurrency(key: string, c: Currency): Currency {
  if (!isObject(c)) invalid(key, 'must be an object');
  const { isoCode, exponent, base } = c;
  if (typeof isoCode !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(isoCode)) {
    invalid(key, 'isoCode must be 1-16 letters, digits or underscores');
  }
  if (isoCode !== key) invalid(key, 'isoCode must equal its key');
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 18) {
    invalid(key, 'exponent must be an integer between 0 and 18');
  }
  if (
    base !== undefined &&
    !(
      Number.isInteger(base) &&
      base >= 2 &&
      base <= 1000 &&
      isDecimalFriendlyBase(base)
    )
  ) {
    invalid(
      key,
      'base must be an integer between 2 and 1000 whose minor units are finite decimals'
    );
  }
  if (isFrozenData(c)) return c;
  return Object.freeze(
    base === undefined ? { isoCode, exponent } : { isoCode, exponent, base }
  );
}

/** True if `c` is a frozen plain object whose own properties are all known data fields. */
function isFrozenData(c: Currency): boolean {
  if (!Object.isFrozen(c)) return false;
  // A custom prototype could supply a missing `base` through a getter.
  const proto: unknown = Object.getPrototypeOf(c);
  if (proto !== Object.prototype && proto !== null) return false;
  const descriptors = Object.getOwnPropertyDescriptors(c);
  return Reflect.ownKeys(descriptors).every(
    (name) =>
      typeof name === 'string' &&
      CURRENCY_KEYS.has(name) &&
      'value' in descriptors[name]
  );
}

/**
 * Throws unless `given` has the registered currency's exponent and base.
 * Reads each field of `given` once and never stringifies non-numbers.
 */
function assertSameUnits(registered: Currency, given: Currency): void {
  const { exponent, base = 10 } = given;
  const registeredBase = minorUnitBase(registered);
  if (exponent === registered.exponent && base === registeredBase) return;
  throw new CurrencyMismatchError(
    registered.isoCode,
    registered.isoCode,
    unitsDetail(
      { exponent: registered.exponent, base: registeredBase },
      { exponent, base }
    )
  );
}

function invalid(key: string, reason: string): never {
  throw new InvalidCurrencyError(key, reason);
}
