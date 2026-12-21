import {
  CODE_PATTERN,
  CurrencyMismatchError,
  InvalidCurrencyError,
  describeUnitsDifference,
} from './errors';

/** A currency: its code and minor unit. */
export interface Currency {
  /**
   * The code, e.g. 'USD': an ISO 4217 code for the built-in currencies, or
   * 1-16 letters, digits or underscores for a custom one, such as 'POINTS'.
   */
  readonly isoCode: string;
  /**
   * One major unit is `base ** exponent` minor units, e.g. 2 for USD and 0
   * for JPY. With the default base of 10, the number of decimal places.
   */
  readonly exponent: number;
  /** Radix of the minor unit. Defaults to 10. */
  readonly base?: number;
}

export function minorUnitBase(currency: Currency): number {
  return currency.base ?? 10;
}

const places = /*#__PURE__*/ new WeakMap<Currency, number>();

/**
 * Decimal places needed to write one minor unit exactly. `base ** exponent`
 * must factor as 2^a·5^b (Mint checks this); the answer is max(a, b), so it
 * equals the exponent for base 10 and base 5 but is 4 for base 4, exponent 2.
 */
export function decimalPlaces(currency: Currency): number {
  let result = places.get(currency);
  if (result === undefined) {
    let base = minorUnitBase(currency);
    let twos = 0;
    let fives = 0;
    for (; base % 2 === 0; base /= 2) twos++;
    for (; base % 5 === 0; base /= 5) fives++;
    result = Math.max(twos, fives) * currency.exponent;
    places.set(currency, result);
  }
  return result;
}

/** True when 1/base terminates in decimal, so minor-unit division is always exact. */
export function isTerminatingDecimalBase(base: number): boolean {
  let b = base;
  while (b % 2 === 0) b /= 2;
  while (b % 5 === 0) b /= 5;
  return b === 1;
}

const CURRENCY_KEYS = new Set(['isoCode', 'exponent', 'base']);

/** Intl.NumberFormat's limit on fraction digits, so every currency can be formatted. */
const MAX_DECIMAL_PLACES = 100;

/**
 * Validates a currency registered under `key` and returns a frozen copy,
 * reading each field once. A currency that is already frozen and holds only
 * plain data fields (like the exported constants) is returned as-is, so
 * `money.currency === USD` holds. Throws InvalidCurrencyError, also when
 * one minor unit needs more than 100 decimal places, Intl's limit.
 */
export function validateCurrency(key: string, c: Currency): Currency {
  // Checked as unknown: JavaScript callers can pass anything here.
  const value: unknown = c;
  if (typeof value !== 'object' || value === null) {
    throw new InvalidCurrencyError(key, 'must be an object');
  }
  const { isoCode, exponent, base } = c;
  assertFields(key, isoCode, exponent, base);
  const valid = isFrozenPlainCurrency(c)
    ? c
    : Object.freeze(
        base === undefined ? { isoCode, exponent } : { isoCode, exponent, base }
      );
  const needed = decimalPlaces(valid);
  if (needed > MAX_DECIMAL_PLACES) {
    throw new InvalidCurrencyError(
      key,
      `base and exponent need ${needed} decimal places; at most ${MAX_DECIMAL_PLACES}`
    );
  }
  return valid;
}

/** Checks each field as read once, in the order the messages name them. */
function assertFields(
  key: string,
  isoCode: string,
  exponent: number,
  base: number | undefined
): void {
  if (typeof isoCode !== 'string' || !CODE_PATTERN.test(isoCode)) {
    throw new InvalidCurrencyError(
      key,
      'isoCode must be 1-16 letters, digits or underscores'
    );
  }
  if (isoCode !== key) {
    throw new InvalidCurrencyError(key, 'isoCode must equal its key');
  }
  if (!Number.isInteger(exponent) || exponent < 0 || exponent > 18) {
    throw new InvalidCurrencyError(
      key,
      'exponent must be an integer between 0 and 18'
    );
  }
  if (base !== undefined && !isValidBase(base)) {
    throw new InvalidCurrencyError(
      key,
      'base must be an integer between 2 and 1000 whose minor units are finite decimals'
    );
  }
}

/** An integer from 2 to 1000 whose minor units are finite decimals. */
function isValidBase(base: number): boolean {
  return (
    Number.isInteger(base) &&
    base >= 2 &&
    base <= 1000 &&
    isTerminatingDecimalBase(base)
  );
}

/** True if `c` is a frozen plain object whose own properties are all known data fields. */
function isFrozenPlainCurrency(c: Currency): boolean {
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

/** Same code, exponent and minor-unit base: Mints can register different definitions under one code. */
export function sameCurrency(a: Currency, b: Currency): boolean {
  return (
    a === b ||
    (a.isoCode === b.isoCode &&
      a.exponent === b.exponent &&
      minorUnitBase(a) === minorUnitBase(b))
  );
}

/** Throws CurrencyMismatchError unless `a` and `b` are the same currency. */
export function assertSameCurrency(a: Currency, b: Currency): void {
  if (a === b) return;
  if (a.isoCode !== b.isoCode) {
    throw new CurrencyMismatchError(a.isoCode, b.isoCode);
  }
  assertSameUnits(a, b);
}

/**
 * Throws CurrencyMismatchError unless `given` has `registered`'s exponent and
 * base. Reads each field of `given`, which may be caller input, only once.
 */
export function assertSameUnits(registered: Currency, given: Currency): void {
  const { exponent, base = 10 } = given;
  const registeredBase = minorUnitBase(registered);
  if (exponent === registered.exponent && base === registeredBase) return;
  throw new CurrencyMismatchError(
    registered.isoCode,
    registered.isoCode,
    describeUnitsDifference(
      { exponent: registered.exponent, base: registeredBase },
      { exponent, base }
    )
  );
}
