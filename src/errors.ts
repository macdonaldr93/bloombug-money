/**
 * Base class for every error this library throws about values and
 * currencies. A bad rounding mode, wherever it's given, throws
 * InvalidRoundingModeError. Other programming mistakes throw native errors,
 * as Intl does:
 * - TypeError: a non-Money operand (or Money where a number or currency is
 *   expected), a list for sum(), min() or max() that isn't iterable,
 *   constructing Money directly, coercing Money to a number, a rate table
 *   that isn't an object or has two codes differing only in case, a Mint
 *   defaultLocale that isn't a string, or format() options passed in place
 *   of locales.
 * - RangeError: a Mint divisionPrecision that isn't an integer from 1 to
 *   1000, min() or max() of an empty list, or a locale tag or format option
 *   Intl rejects.
 */
export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

/**
 * Two currencies can't be combined. `left` and `right` are their codes; when
 * they are equal, the two values use different definitions of that code and
 * `detail` says how they differ, e.g. 'exponent 2 vs 6'.
 */
export class CurrencyMismatchError extends MoneyError {
  declare readonly left: string;
  declare readonly right: string;
  declare readonly detail?: string | undefined;

  constructor(left: string, right: string, detail?: string) {
    super(
      left === right
        ? `Cannot combine two definitions of ${left}${detail !== undefined && detail !== '' ? ` (${detail})` : ''}.`
        : `Cannot combine ${left} with ${right}. Convert one of them first.`
    );
    this.left = left;
    this.right = right;
    // Assigned even when undefined, so every instance has the same own keys.
    this.detail = detail;
    this.name = 'CurrencyMismatchError';
  }
}

/**
 * A currency definition is invalid, or the Mint has no currencies. `code`
 * is the registry key involved: as given if it is a plain code (1-16
 * letters, digits or underscores), else quoted and truncated as in the
 * message; '' when the Mint has no currencies.
 */
export class InvalidCurrencyError extends MoneyError {
  declare readonly reason: string;
  declare readonly code: string;

  constructor(code: unknown, reason: string) {
    const plain = typeof code === 'string' && CODE_PATTERN.test(code);
    super(
      code === undefined
        ? `Invalid Mint config: ${reason}`
        : `Invalid currency definition for ${plain ? `'${code}'` : describeInput(code)}: ${reason}`
    );
    this.reason = reason;
    this.name = 'InvalidCurrencyError';
    this.code = code === undefined ? '' : plain ? code : describeInput(code);
  }
}

/**
 * A rounding mode, given to a Mint, round() or format options, isn't one of
 * RoundingMode. `mode` is the value as given if it is a plain code, else
 * quoted and truncated as in the message.
 */
export class InvalidRoundingModeError extends MoneyError {
  readonly mode: string;

  constructor(mode: unknown) {
    const text = typeof mode === 'string' ? describeInput(mode) : typeof mode;
    super(`Unknown rounding mode ${text}`);
    this.name = 'InvalidRoundingModeError';
    this.mode =
      typeof mode === 'string' && CODE_PATTERN.test(mode) ? mode : text;
  }
}

/**
 * Two Money values from Mints that differ in a setting that changes
 * arithmetic, rounding or formatting were added, subtracted or divided.
 * Mints that agree on these settings mix; the result keeps the left
 * operand's Mint, whose currencies resolve later lookups. `setting` is the
 * first that differs; `left` and `right` are its values.
 */
export class MintMismatchError extends MoneyError {
  declare readonly setting:
    'roundingMode' | 'divisionPrecision' | 'defaultLocale';

  declare readonly left: string | number;
  declare readonly right: string | number;

  constructor(
    setting: 'roundingMode' | 'divisionPrecision' | 'defaultLocale',
    left: string | number,
    right: string | number
  ) {
    super(
      `Cannot combine Money from Mints with different ${setting} (${describeInput(left)} vs ${describeInput(right)}).`
    );
    this.setting = setting;
    this.left = left;
    this.right = right;
    this.name = 'MintMismatchError';
  }
}

/** A computed result exceeds the size or precision limits. */
export class ResultTooLargeError extends MoneyError {
  constructor() {
    super('Result is too large or too precise');
    this.name = 'ResultTooLargeError';
  }
}

/** No currency was given where one is needed: no defaultCurrency to fall back on, or a MoneyV2 object without a currencyCode. */
export class MissingCurrencyError extends MoneyError {
  constructor(
    message = 'No currency given and the Mint has no defaultCurrency'
  ) {
    super(message);
    this.name = 'MissingCurrencyError';
  }
}

/** A currency code isn't registered with the Mint. */
export class UnknownCurrencyError extends MoneyError {
  /** The code as given if it is a plain code, else quoted and truncated as in the message. */
  readonly code: string;

  constructor(code: unknown) {
    const plain = typeof code === 'string' && CODE_PATTERN.test(code);
    super(
      `Currency ${plain ? `'${code}'` : describeInput(code)} isn't registered with this Mint`
    );
    this.name = 'UnknownCurrencyError';
    this.code = plain ? code : describeInput(code);
  }
}

/** The RateProvider has no rate for the pair. */
export class UnknownRateError extends MoneyError {
  declare readonly from: string;
  declare readonly to: string;

  constructor(from: string, to: string) {
    super(`No conversion rate known for '${from}' -> '${to}'`);
    this.from = from;
    this.to = to;
    this.name = 'UnknownRateError';
  }
}

/**
 * An amount, rate or MoneyV2 object can't be read, or toMinor(), split() or
 * allocate() met an amount with fractions of a minor unit (call round()
 * first). A missing amount (undefined or null, with no more specific reason)
 * reads 'amount is required'.
 */
export class InvalidAmountError extends MoneyError {
  constructor(input: unknown, reason?: string) {
    super(
      reason !== undefined
        ? `${describeInput(input)} ${reason}`
        : input == null
          ? 'amount is required'
          : `${describeInput(input)} is not a valid decimal amount`
    );
    this.name = 'InvalidAmountError';
  }
}

/** divide() by zero, or ratio() against a zero amount. */
export class DivisionByZeroError extends MoneyError {
  constructor() {
    super('Division by zero');
    this.name = 'DivisionByZeroError';
  }
}

/** allocate() or split() got unusable ratios, parts or strategy. */
export class InvalidAllocationError extends MoneyError {
  constructor(reason: string) {
    super(`Invalid allocation: ${reason}`);
    this.name = 'InvalidAllocationError';
  }
}

/** Currency codes and registry keys: 1-16 letters, digits or underscores. */
export const CODE_PATTERN = /^[A-Za-z0-9_]{1,16}$/;
const MAX_DESCRIPTION = 64;
/** 10^40: larger bigints are described without being printed. */
const MAX_SHOWN_BIGINT =
  10_000_000_000_000_000_000_000_000_000_000_000_000_000n;
/** Characters JSON.stringify leaves alone that can still break or disguise a message. */
const UNSAFE = /[\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * Describes how two minor-unit definitions differ, e.g.
 * 'exponent 2 vs 6, base 10 vs 5'; values are described safely.
 * @internal
 */
export function describeUnitsDifference(
  left: { exponent: unknown; base: unknown },
  right: { exponent: unknown; base: unknown }
): string {
  const parts: string[] = [];
  for (const field of ['exponent', 'base'] as const) {
    if (left[field] !== right[field]) {
      parts.push(
        `${field} ${describeInput(left[field])} vs ${describeInput(right[field])}`
      );
    }
  }
  return parts.join(', ');
}

/**
 * Describes untrusted input for an error message, at most 64 characters.
 * Never runs user code (no String() on objects, functions or symbols) and
 * escapes control, line-separator and bidi characters.
 * @internal
 */
export function describeInput(input: unknown): string {
  let text: string;
  if (typeof input === 'string') {
    text = JSON.stringify(input.slice(0, MAX_DESCRIPTION)).replace(
      UNSAFE,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
    );
  } else if (typeof input === 'object' && input !== null) {
    text = Array.isArray(input) ? 'array' : 'object';
  } else if (typeof input === 'function' || typeof input === 'symbol') {
    text = typeof input;
  } else if (typeof input === 'bigint') {
    // Printing a million-digit bigint takes far longer than comparing it.
    text =
      input > MAX_SHOWN_BIGINT || input < -MAX_SHOWN_BIGINT
        ? 'bigint (too large to show)'
        : `${String(input)}n`;
  } else {
    text = String(input);
  }
  return text.length > MAX_DESCRIPTION
    ? `${text.slice(0, MAX_DESCRIPTION - 3)}...`
    : text;
}
