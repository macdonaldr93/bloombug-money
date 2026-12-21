import {
  assertSameUnits,
  type Currency,
  minorUnitBase,
  validateCurrency,
} from './currency';
import {
  assertRoundingMode,
  fromMinorUnits,
  isInteger,
  type RoundingMode,
  type Scalar,
} from './decimal';
import {
  CODE_PATTERN,
  describeInput,
  InvalidAmountError,
  InvalidCurrencyError,
  MissingCurrencyError,
  UnknownCurrencyError,
} from './errors';
import { type CurrencyFormatOptions, prepareFormat } from './format';
import { Lru } from './lru';
import {
  createMoney,
  extremeMoney,
  isMoney,
  type Money,
  moneyFormatter,
  parseScalar,
  sumMoney,
} from './money';

/** Functions formatter() always keeps for reuse: the most recently used. */
const MAX_FORMATTERS = 64;

export interface MintConfig {
  /** Currencies this Mint accepts, keyed by their isoCode. At least one. */
  currencies: Record<string, Currency>;
  /** Currency for Money(), fromMinor() and zero() when none is given. */
  defaultCurrency?: Currency | string;
  /** Locale tag for format() when none is given, stored canonical. Default 'en-US'. */
  defaultLocale?: string;
  /**
   * Significant digits for divide() and ratio(): an integer from 1 to 1000,
   * else RangeError. Default 34.
   */
  divisionPrecision?: number;
  /** Mode for round(), divide(), ratio() and formatting. Default 'halfExpand'. */
  roundingMode?: RoundingMode;
}

/** Shopify's MoneyV2 shape: a decimal string in major units and an ISO code. */
export interface MoneyV2 {
  amount: string;
  currencyCode: string;
}

const MAX_PRECISION = 1000;

/** For values from JavaScript callers, which the types can't vouch for. */
function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

/**
 * The validated currencies, keyed as given, and each also in `byFoldedCode`
 * by its uppercased code. Throws InvalidCurrencyError.
 */
function register(
  currencies: MintConfig['currencies'],
  byFoldedCode: Map<string, Currency>
): Record<string, Currency> {
  if (!isObject(currencies) || Object.keys(currencies).length === 0) {
    throw new InvalidCurrencyError(undefined, 'needs at least one currency');
  }
  const registry: Record<string, Currency> = {};
  for (const [key, currency] of Object.entries(currencies)) {
    const valid = validateCurrency(key, currency);
    // isoCode matches CODE_PATTERN, so this uppercases ASCII letters only.
    const folded = key.toUpperCase();
    const clash = byFoldedCode.get(folded);
    if (clash) {
      throw new InvalidCurrencyError(
        key,
        `isoCode differs only in case from '${clash.isoCode}'`
      );
    }
    byFoldedCode.set(folded, valid);
    // Assignment would set the prototype for a '__proto__' key.
    Object.defineProperty(registry, key, { value: valid, enumerable: true });
  }
  return registry;
}

function assertDivisionPrecision(divisionPrecision: number): void {
  if (
    !Number.isInteger(divisionPrecision) ||
    divisionPrecision < 1 ||
    divisionPrecision > MAX_PRECISION
  ) {
    throw new RangeError(
      `Invalid Mint divisionPrecision ${describeInput(divisionPrecision)}: must be an integer between 1 and ${MAX_PRECISION}`
    );
  }
}

/**
 * Creates Money for a fixed set of currencies, with shared defaults for
 * currency, locale, division precision and rounding. A Mint is frozen after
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
  readonly divisionPrecision: number;
  readonly roundingMode: RoundingMode;

  /** Registered currencies by uppercased isoCode, for codes given in another case. */
  readonly #byFoldedCode = new Map<string, Currency>();
  /** formatter()'s functions, by their settings, so equal settings give the same function. */
  readonly #formatters = new Lru<string, (money: Money) => string>(
    MAX_FORMATTERS
  );

  constructor({
    currencies,
    defaultCurrency,
    defaultLocale = 'en-US',
    divisionPrecision = 34,
    roundingMode = 'halfExpand',
  }: MintConfig) {
    const registry = register(currencies, this.#byFoldedCode);
    assertDivisionPrecision(divisionPrecision);
    assertRoundingMode(roundingMode);
    if (typeof defaultLocale !== 'string') {
      throw new TypeError('Expected defaultLocale to be a locale tag string');
    }

    this.currencies = Object.freeze(registry);
    // Canonical, and RangeError for an invalid tag, as Intl would throw later.
    this.defaultLocale = Intl.getCanonicalLocales(defaultLocale)[0];
    this.divisionPrecision = divisionPrecision;
    this.roundingMode = roundingMode;
    if (defaultCurrency !== undefined) {
      this.defaultCurrency = this.getCurrency(defaultCurrency);
    }
    Object.freeze(this);
  }

  /**
   * Creates money from an amount in major units, e.g. Money('19.99', 'USD').
   * A whole number must be a safe integer; pass larger amounts as a string or bigint.
   */
  readonly Money = (amount: Scalar, currency?: Currency | string): Money =>
    createMoney(parseScalar(amount), this.#resolveCurrency(currency), this);

  /**
   * Creates money from an integer amount in minor units, e.g. fromMinor(1999, 'USD').
   * A number must be a safe integer; pass larger amounts as a bigint or string.
   */
  readonly fromMinor = (minor: Scalar, currency?: Currency | string): Money => {
    const resolved = this.#resolveCurrency(currency);
    if (
      typeof minor === 'number' &&
      Number.isInteger(minor) &&
      !Number.isSafeInteger(minor)
    ) {
      // Past 2^53 a number may already be off by a few units.
      throw new InvalidAmountError(
        minor,
        'is not a safe integer; pass minor units this large as a bigint or string'
      );
    }
    const value = parseScalar(minor);
    if (!isInteger(value)) {
      throw new InvalidAmountError(
        minor,
        'is not a whole number of minor units'
      );
    }
    return createMoney(
      // Exact: divisionPrecision doesn't apply.
      fromMinorUnits(value, minorUnitBase(resolved), resolved.exponent),
      resolved,
      this
    );
  };

  /**
   * Creates money from Shopify's MoneyV2 shape, which is what Money#toJSON() returns.
   * `amount` must be a decimal string: a number may already have been rounded.
   * Both fields are required: a stored or sent payload must say its currency,
   * so a missing currencyCode is a MissingCurrencyError even when the Mint has a
   * defaultCurrency (use Money(amount) for that fallback).
   */
  readonly fromJSON = (input: MoneyV2): Money => {
    if (!isObject(input)) {
      throw new InvalidAmountError(input, 'is not a MoneyV2 object');
    }
    const { amount, currencyCode } = input as {
      amount: unknown;
      currencyCode: unknown;
    };
    if (amount == null) throw new InvalidAmountError(amount);
    if (typeof amount !== 'string') {
      throw new InvalidAmountError(
        amount,
        "is not a MoneyV2 amount: amounts are decimal strings, such as '19.99'"
      );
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
    sumMoney(list, this.#listCurrency(list, currency), this);

  /**
   * The smallest Money in `list`, as a new Money of this Mint. All items must
   * share a currency, and match `currency` when given (CurrencyMismatchError).
   * An empty list has no minimum and throws RangeError.
   *
   * @example
   * min([Money('3', 'USD'), Money('1', 'USD')]).amount; // '1.00'
   */
  readonly min = (list: Iterable<Money>, currency?: Currency | string): Money =>
    extremeMoney(list, this.#listCurrency(list, currency), this, -1);

  /**
   * The largest Money in `list`; see min(). An empty list throws RangeError.
   *
   * @example
   * max([Money('3', 'USD'), Money('1', 'USD')]).amount; // '3.00'
   */
  readonly max = (list: Iterable<Money>, currency?: Currency | string): Money =>
    extremeMoney(list, this.#listCurrency(list, currency), this, 1);

  /**
   * Returns a function that formats Money like `money.format(locales, options)`,
   * for formatting many amounts. Locales and options are checked here, so a bad
   * tag (RangeError) or options in the locales position (TypeError) throw now
   * rather than on first use. Uses this Mint's defaultLocale and rounding mode,
   * also for Money from another Mint. Equal locales and option values return
   * the same function on this Mint while it's among the 64 most recently used,
   * unless an option value is an object or function.
   *
   * @example
   * const price = formatter('en-US');
   * [Money('1234.5'), Money('5')].map(price); // ['$1,234.50', '$5.00']
   * formatter('en-US') === price; // true
   */
  readonly formatter = (
    locales?: string | string[],
    options?: CurrencyFormatOptions
  ): ((money: Money) => string) => {
    const prepared = prepareFormat(
      locales ?? this.defaultLocale,
      options,
      this.roundingMode
    );
    const { key } = prepared;
    if (key === undefined) return moneyFormatter(prepared);
    let format = this.#formatters.get(key);
    if (format === undefined) {
      format = moneyFormatter(prepared);
      this.#formatters.set(key, format);
    }
    return format;
  };

  /**
   * Returns the registered currency for a code or currency object. A code
   * matches in any case ('usd' finds USD); an object must have the registered
   * isoCode exactly and match its exponent and base, else CurrencyMismatchError.
   * Throws UnknownCurrencyError when nothing matches.
   */
  readonly getCurrency = (currency: Currency | string): Currency => {
    const code =
      typeof currency === 'string'
        ? currency
        : isObject(currency)
          ? currency.isoCode
          : undefined;
    let found =
      typeof code === 'string' &&
      Object.prototype.hasOwnProperty.call(this.currencies, code)
        ? this.currencies[code]
        : undefined;
    // Only plain codes fold: toUpperCase() maps some non-ASCII letters to ASCII.
    if (!found && typeof currency === 'string' && CODE_PATTERN.test(currency)) {
      found = this.#byFoldedCode.get(currency.toUpperCase());
    }
    if (!found) throw new UnknownCurrencyError(code);
    if (typeof currency === 'object' && currency !== found) {
      assertSameUnits(found, currency);
    }
    return found;
  };

  /**
   * The registered currency for sum(), min() and max(), or undefined when
   * none is given; TypeError unless `list` is iterable and `currency` isn't
   * Money (as from min(a, b)).
   */
  #listCurrency(
    list: Iterable<Money>,
    currency: Currency | string | undefined
  ): Currency | undefined {
    const given: unknown = list; // JavaScript callers can pass anything
    if (
      typeof given !== 'object' ||
      given === null ||
      !(Symbol.iterator in given) ||
      isMoney(currency)
    ) {
      throw new TypeError(
        'sum(), min() and max() take an iterable of Money, then an optional currency'
      );
    }
    return currency == null ? undefined : this.getCurrency(currency);
  }

  #resolveCurrency(currency: Currency | string | undefined): Currency {
    if (currency == null) {
      if (!this.defaultCurrency) throw new MissingCurrencyError();
      return this.defaultCurrency;
    }
    return this.getCurrency(currency);
  }
}
