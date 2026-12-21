import {
  InvalidAmountError,
  InvalidRoundingModeError,
  ResultTooLargeError,
} from './errors';

/*
 * Exact decimal arithmetic on native bigint.
 *
 * Representation: a decimal is a pair (coefficient, scale) of a bigint and an
 * integer, with value = coefficient × 10^-scale. So 19.99 is (1999, 2), 1e3
 * is (1, -3) and 10.50 is (1050, 2). The pair is not normalised: 10.50 and
 * 10.5 are different pairs with equal values. The scale an operation
 * produces is part of its contract, matching Java's BigDecimal, because the
 * size guards look at it.
 *
 * Invariants:
 * - Values are immutable; no operation changes its inputs.
 * - There is no negative zero: bigint has only one 0n, so -0, -0.00 and
 *   0 × -1 all have coefficient 0n and sign 0.
 * - Parsed values have |scale| ≤ MAX_SCALE and at most MAX_DIGITS digits;
 *   values that callers keep (every Money, as stored) are checked against
 *   twice those limits with assertWithinLimits(), so repeated operations
 *   can't grow without bound.
 *
 * Only this module knows the representation. Everything else treats Decimal
 * as opaque and goes through the functions below.
 */

declare const opaque: unique symbol;

/** An exact decimal. Opaque outside this module. */
export interface Decimal {
  readonly [opaque]: true;
}

/** The concrete shape behind Decimal: value = coefficient × 10^-scale. */
class DecimalValue {
  declare readonly coefficient: bigint;
  declare readonly scale: number;

  constructor(coefficient: bigint, scale: number) {
    this.coefficient = coefficient;
    this.scale = scale;
  }
}

function decimal(coefficient: bigint, scale: number): Decimal {
  return new DecimalValue(coefficient, scale) as unknown as Decimal;
}

function parts(value: Decimal): DecimalValue {
  return value as unknown as DecimalValue;
}

/**
 * An amount, factor or rate: a decimal string such as '19.99' or '1e3', a
 * number (read through String(n); a whole number must be a safe integer) or
 * a bigint.
 */
export type Scalar = string | number | bigint;
/** Every RoundingMode, in Intl.NumberFormat's order. */
const ROUNDING_MODES = [
  'ceil',
  'floor',
  'expand',
  'trunc',
  'halfCeil',
  'halfFloor',
  'halfExpand',
  'halfTrunc',
  'halfEven',
] as const;

/**
 * Rounding modes, named as in Intl.NumberFormat so one value serves round()
 * and format(). `ceil` and `floor` round toward +Infinity and -Infinity,
 * `expand` and `trunc` away from and toward zero. Each `half*` mode rounds
 * to the nearest value and breaks exact ties the same way as its namesake;
 * `halfEven` breaks ties toward the even digit.
 */
export type RoundingMode = (typeof ROUNDING_MODES)[number];

/**
 * Significant digits and rounding mode for divisions that may not terminate.
 * A Mint satisfies it.
 */
export interface DecimalContext {
  readonly divisionPrecision: number;
  readonly roundingMode: RoundingMode;
}

/** Inputs longer than this are rejected before parsing. */
const MAX_INPUT_LENGTH = 1100;
/** Largest |scale| and digit count accepted, so values can't explode when printed. */
export const MAX_SCALE = 1000;
const MAX_DIGITS = 1000;

/**
 * Sign, integer digits, fraction digits and exponent. The lookahead requires
 * a digit before any exponent, so '', '.', '-' and 'e5' are rejected; the
 * exponent is capped at 9 digits so it always fits in a number.
 */
const DECIMAL = /^([+-]?)(?=\.?\d)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d{1,9}))?$/;

/** True if `mode` is one of the RoundingMode names, matched exactly. */
function isRoundingMode(mode: unknown): mode is RoundingMode {
  return (
    typeof mode === 'string' &&
    (ROUNDING_MODES as readonly string[]).includes(mode)
  );
}

/** Returns `mode` if it is a RoundingMode, else throws InvalidRoundingModeError. */
export function assertRoundingMode(mode: RoundingMode): RoundingMode {
  if (!isRoundingMode(mode)) throw new InvalidRoundingModeError(mode);
  return mode;
}

// ── powers of ten

/** Memoised 10^0…10^MEMO_LIMIT: everyday scales and shifts are small. */
const MEMO_LIMIT = 64;
const POWERS_OF_TEN: bigint[] = [1n];

/**
 * 10^n. Only small powers are memoised: caching every power up to the
 * largest shift (thousands of digits each) would hold megabytes.
 */
function pow10(n: number): bigint {
  if (n > MEMO_LIMIT) return 10n ** BigInt(n);
  for (let i = POWERS_OF_TEN.length; i <= n; i++) {
    POWERS_OF_TEN.push(POWERS_OF_TEN[i - 1] * 10n);
  }
  return POWERS_OF_TEN[n];
}

function absolute(n: bigint): bigint {
  return n < 0n ? -n : n;
}

const MAX_SAFE_BIGINT = 9007199254740991n; // Number.MAX_SAFE_INTEGER

/** Number of decimal digits in |n|; 0 has one digit. */
function digitCount(n: bigint): number {
  const magnitude = absolute(n);
  return magnitude <= MAX_SAFE_BIGINT
    ? String(Number(magnitude)).length
    : magnitude.toString().length;
}

/** 10^digits for the guards' digit limits, computed once each. */
const digitLimits = /*#__PURE__*/ new Map<number, bigint>();

/** |n| has more than `digits` digits. Compares instead of printing. */
function hasMoreDigitsThan(n: bigint, digits: number): boolean {
  let limit = digitLimits.get(digits);
  if (limit === undefined) {
    limit = pow10(digits);
    digitLimits.set(digits, limit);
  }
  return absolute(n) >= limit;
}

// ── parsing

export function parseDecimal(input: unknown): Decimal {
  if (typeof input === 'bigint') return guard(decimal(input, 0), input);
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new InvalidAmountError(input);
    // Safe integers print without an exponent, so skip the string round trip.
    if (Number.isSafeInteger(input)) {
      return guard(decimal(BigInt(input), 0), input);
    }
    // Past 2^53 a number may already be off by a few units. Every other
    // number is a fraction and reads as String(input).
    if (Number.isInteger(input)) {
      throw new InvalidAmountError(
        input,
        'is not a safe integer; pass amounts this large as a string or bigint'
      );
    }
    return parseString(String(input), input);
  }
  if (typeof input === 'string') {
    if (input.length > MAX_INPUT_LENGTH) throw new InvalidAmountError(input);
    return parseString(input, input);
  }
  throw new InvalidAmountError(input);
}

/**
 * The scale is checked before the digits become a bigint, so an exponent
 * like 1e-999999999 is rejected without expanding anything.
 */
function parseString(text: string, input: unknown): Decimal {
  if (text.length <= FAST_LENGTH) {
    const value = parseShortPlain(text);
    if (value !== undefined) return value;
  }
  const match = DECIMAL.exec(text);
  if (match === null) throw new InvalidAmountError(input);
  const [, signText, integer, fraction = '', exponent = '0'] = match;
  const scale = fraction.length - Number(exponent);
  if (Math.abs(scale) > MAX_SCALE) {
    throw new InvalidAmountError(input, 'is too large or too precise');
  }
  const magnitude = BigInt(integer + fraction);
  return guard(
    decimal(signText === '-' ? -magnitude : magnitude, scale),
    input
  );
}

/** Longest input parseShortPlain() reads: a sign, a point and 15 digits. */
const FAST_LENGTH = 17;

/**
 * Plain decimals of at most 15 digits, like '-19.99', '.5' or '5.', read
 * without the regex: the digits add up exactly in a number, and are far
 * inside the size limits. Undefined for anything else (an exponent, more
 * digits, no digits, any other character), which the regex then decides.
 */
function parseShortPlain(text: string): Decimal | undefined {
  const length = text.length;
  const first = text.charCodeAt(0);
  const negative = first === 45; /* '-' */
  let i = negative || first === 43 /* '+' */ ? 1 : 0;
  let n = 0;
  let digits = 0;
  let point = -1;
  for (; i < length; i++) {
    const c = text.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      n = n * 10 + (c - 48);
      digits++;
    } else if (c === 46 /* '.' */ && point < 0) {
      point = i;
    } else {
      return undefined;
    }
  }
  if (digits === 0 || digits > 15) return undefined;
  const magnitude = BigInt(n);
  return decimal(
    negative ? -magnitude : magnitude,
    point < 0 ? 0 : length - point - 1
  );
}

/** Parses an exchange rate, which must be a positive decimal. */
export function parseRate(input: unknown): Decimal {
  const rate = input == null ? undefined : parseDecimal(input);
  if (rate === undefined || sign(rate) <= 0) {
    throw new InvalidAmountError(input, 'is not a positive exchange rate');
  }
  return rate;
}

// ── arithmetic

/** `value`'s coefficient at a scale ≥ its own (exact). */
function coefficientAt(value: DecimalValue, scale: number): bigint {
  return value.coefficient * pow10(scale - value.scale);
}

/** Result scale is the larger of the two. */
export function add(a: Decimal, b: Decimal): Decimal {
  const x = parts(a);
  const y = parts(b);
  if (x.scale === y.scale) {
    return decimal(x.coefficient + y.coefficient, x.scale);
  }
  const scale = Math.max(x.scale, y.scale);
  return decimal(coefficientAt(x, scale) + coefficientAt(y, scale), scale);
}

/** Result scale is the larger of the two. */
export function subtract(a: Decimal, b: Decimal): Decimal {
  return add(a, negate(b));
}

/** Result scale is the sum of the two. */
export function multiply(a: Decimal, b: Decimal): Decimal {
  const x = parts(a);
  const y = parts(b);
  return decimal(x.coefficient * y.coefficient, x.scale + y.scale);
}

export function negate(a: Decimal): Decimal {
  const { coefficient, scale } = parts(a);
  return decimal(-coefficient, scale);
}

/** A new Decimal equal to `a`, so two Money values never share one. */
export function copy(a: Decimal): Decimal {
  const { coefficient, scale } = parts(a);
  return decimal(coefficient, scale);
}

export function abs(a: Decimal): Decimal {
  return sign(a) < 0 ? negate(a) : a;
}

// ── rounding

/**
 * Rounds a truncated integer quotient.
 *
 * `quotient` and `remainder` are `n / d` and `n % d` for some n and d > 0, as
 * bigint computes them: truncated toward zero, remainder with the sign of n.
 * The discarded fraction is |remainder| / d; comparing 2·|remainder| with d
 * places it below, at or above one half without any further division.
 */
function roundQuotient(
  quotient: bigint,
  remainder: bigint,
  divisor: bigint,
  mode: RoundingMode
): bigint {
  if (remainder === 0n) return quotient;
  const negative = remainder < 0n;
  const twice = absolute(remainder) * 2n;
  const half = twice < divisor ? -1 : twice > divisor ? 1 : 0;
  return awayFromZero(mode, negative, half, quotient)
    ? quotient + (negative ? -1n : 1n)
    : quotient;
}

/**
 * Whether an inexact quotient moves one unit away from zero.
 * `half` is -1, 0 or 1 as the discarded fraction is below, at or above ½.
 */
function awayFromZero(
  mode: RoundingMode,
  negative: boolean,
  half: number,
  quotient: bigint
): boolean {
  switch (mode) {
    case 'ceil':
      return !negative;
    case 'floor':
      return negative;
    case 'expand':
      return true;
    case 'trunc':
      return false;
    case 'halfCeil':
    case 'halfFloor':
    case 'halfExpand':
    case 'halfTrunc':
    case 'halfEven':
      return halfAwayFromZero(mode, negative, half, quotient);
  }
}

/** awayFromZero() for the modes that round to nearest, which differ only at a tie. */
function halfAwayFromZero(
  mode: Exclude<RoundingMode, 'ceil' | 'floor' | 'expand' | 'trunc'>,
  negative: boolean,
  half: number,
  quotient: bigint
): boolean {
  switch (mode) {
    case 'halfCeil':
      return half > 0 || (half === 0 && !negative);
    case 'halfFloor':
      return half > 0 || (half === 0 && negative);
    case 'halfExpand':
      return half >= 0;
    case 'halfTrunc':
      return half > 0;
    case 'halfEven':
      return half > 0 || (half === 0 && quotient % 2n !== 0n);
  }
}

/** round(n / d) as an integer, for d ≠ 0. */
function divideRounded(n: bigint, d: bigint, mode: RoundingMode): bigint {
  const [num, den] = d < 0n ? [-n, -d] : [n, d];
  return roundQuotient(num / den, num % den, den, mode);
}

/**
 * Numerator and denominator of `a / b × 10^scale` as integers:
 * a.c·10^-a.s / (b.c·10^-b.s) · 10^scale = a.c·10^(scale − a.s + b.s) / b.c
 */
function quotientTerms(
  a: DecimalValue,
  b: DecimalValue,
  scale: number
): [bigint, bigint] {
  const shift = scale - a.scale + b.scale;
  return shift >= 0
    ? [a.coefficient * pow10(shift), b.coefficient]
    : [a.coefficient, b.coefficient * pow10(-shift)];
}

/** Rounds to `scale` decimal places. A larger scale pads with zeros. */
export function roundToScale(
  a: Decimal,
  scale: number,
  mode: RoundingMode
): Decimal {
  assertRoundingMode(mode);
  const value = parts(a);
  if (scale === value.scale) return a;
  if (scale > value.scale) return decimal(coefficientAt(value, scale), scale);
  const divisor = pow10(value.scale - scale);
  return decimal(divideRounded(value.coefficient, divisor, mode), scale);
}

/**
 * Divides, rounding to `context.divisionPrecision` (p) significant digits.
 *
 * Picks the result scale so that one bigint division yields the quotient
 * with p or p + 1 digits: |a.c| / |b.c| lies in (10^(da−db−1), 10^(da−db+1))
 * for digit counts da and db. If it came out one digit long, that digit
 * folds into the remainder (`digit·d + r` over `10·d`) so rounding still
 * sees the exact discarded fraction.
 *
 * As in Java's BigDecimal: an inexact result has exactly p digits; an exact
 * one drops trailing zeros down to the preferred scale a.s − b.s; zero keeps
 * the preferred scale.
 */
export function divide(
  a: Decimal,
  b: Decimal,
  context: DecimalContext
): Decimal {
  const x = parts(a);
  const y = parts(b);
  const preferredScale = x.scale - y.scale;
  if (x.coefficient === 0n) return decimal(0n, preferredScale);

  const { divisionPrecision: p, roundingMode: mode } = context;
  let scale = firstScale(x, y, p);
  let [n, d] = quotientTerms(x, y, scale);
  if (d < 0n) [n, d] = [-n, -d];
  let quotient = n / d;
  let remainder = n % d;

  const limit = pow10(p);
  if (absolute(quotient) >= limit) {
    remainder = (quotient % 10n) * d + remainder;
    d *= 10n;
    quotient /= 10n;
    scale -= 1;
  }

  if (remainder === 0n) return stripZerosTo(quotient, scale, preferredScale);
  return roundedToLimit(
    roundQuotient(quotient, remainder, d, mode),
    scale,
    limit
  );
}

/** The scale at which x / y has p or p + 1 digits; see divide(). */
function firstScale(x: DecimalValue, y: DecimalValue, p: number): number {
  const digits = digitCount(x.coefficient) - digitCount(y.coefficient);
  return p + x.scale - y.scale - digits;
}

/** A rounded p-digit quotient. Rounding 99…9 up carries into an extra digit; the dropped digit is 0. */
function roundedToLimit(
  quotient: bigint,
  scale: number,
  limit: bigint
): Decimal {
  return absolute(quotient) >= limit
    ? decimal(quotient / 10n, scale - 1)
    : decimal(quotient, scale);
}

/** Drops trailing zeros from an exact value while its scale is above `minScale`. */
function stripZerosTo(
  coefficient: bigint,
  scale: number,
  minScale: number
): Decimal {
  let c = coefficient;
  let s = scale;
  while (s > minScale && c % 10n === 0n) {
    c /= 10n;
    s -= 1;
  }
  return decimal(c, s);
}

/**
 * The one representation of `value` at `places` decimals: scale exactly
 * `places`, or above it with no trailing zeros. Equal values give equal
 * pairs, so deep equality on them compares amounts. `value` itself is
 * returned when it is already in that form. Padding adds digits, so a
 * padded result is checked with assertWithinLimits().
 */
export function normaliseTo(value: Decimal, places: number): Decimal {
  const x = parts(value);
  if (x.scale === places) return value;
  if (x.scale < places) {
    return assertWithinLimits(decimal(coefficientAt(x, places), places));
  }
  if (x.coefficient % 10n !== 0n) return value;
  return stripZerosTo(x.coefficient, x.scale, places);
}

// ── comparison

/** -1, 0 or 1 as a is less than, equal to or greater than b, whatever their scales. */
export function compare(a: Decimal, b: Decimal): -1 | 0 | 1 {
  const x = parts(a);
  const y = parts(b);
  if (x.scale !== y.scale) {
    // Different signs decide without rescaling.
    const signs = sign(a) - sign(b);
    if (signs !== 0) return signs < 0 ? -1 : 1;
  }
  const scale = Math.max(x.scale, y.scale);
  const left = coefficientAt(x, scale);
  const right = coefficientAt(y, scale);
  return left < right ? -1 : left > right ? 1 : 0;
}

export function sign(a: Decimal): -1 | 0 | 1 {
  const { coefficient } = parts(a);
  return coefficient === 0n ? 0 : coefficient < 0n ? -1 : 1;
}

export function isZero(a: Decimal): boolean {
  return parts(a).coefficient === 0n;
}

/** True when `a` has no non-zero digits after the decimal point. */
export function isInteger(a: Decimal): boolean {
  const { coefficient, scale } = parts(a);
  return scale <= 0 || coefficient % pow10(scale) === 0n;
}

/**
 * The coefficients of `values` brought to the largest scale among them, so
 * they are integers in the same ratio as the values. Each distinct power of
 * ten is computed once, so many values at mixed scales don't recompute
 * thousand-digit powers.
 */
export function alignedCoefficients(values: readonly Decimal[]): bigint[] {
  const all = values.map(parts);
  let scale = -Infinity;
  for (const value of all) if (value.scale > scale) scale = value.scale;
  const powers = new Map<number, bigint>();
  return all.map(({ coefficient, scale: own }) => {
    const shift = scale - own;
    if (shift === 0 || coefficient === 0n) return coefficient;
    let power = powers.get(shift);
    if (power === undefined) {
      power = pow10(shift);
      powers.set(shift, power);
    }
    return coefficient * power;
  });
}

// ── integers

export function fromBigInt(n: bigint): Decimal {
  return decimal(n, 0);
}

/** The integer part of `a`, truncated toward zero. */
export function toBigInt(a: Decimal): bigint {
  const { coefficient, scale } = parts(a);
  return scale <= 0 ? coefficient * pow10(-scale) : coefficient / pow10(scale);
}

// ── minor units

/** `a × base^exponent`. Scale is unchanged, as when multiplying by an integer. */
function toMinorScale(a: Decimal, base: number, exponent: number): Decimal {
  return multiply(a, fromBigInt(BigInt(base) ** BigInt(exponent)));
}

/** Major → whole minor units (`a × base^exponent`), rounded with `mode`. */
export function toMinorUnits(
  a: Decimal,
  base: number,
  exponent: number,
  mode: RoundingMode
): Decimal {
  return roundToScale(toMinorScale(a, base, exponent), 0, mode);
}

/** Major → minor units (`a × base^exponent`) when that is a whole number, else undefined. */
export function minorUnitsIfExact(
  a: Decimal,
  base: number,
  exponent: number
): bigint | undefined {
  if (base === 10) {
    // Moving the point: no scaled copy, and none of the work when the value
    // already sits at the currency's scale, as Money's values usually do.
    const { coefficient, scale } = parts(a);
    const shift = scale - exponent;
    if (shift === 0) return coefficient;
    if (shift < 0) return coefficient * pow10(-shift);
    const divisor = pow10(shift);
    return coefficient % divisor === 0n ? coefficient / divisor : undefined;
  }
  const minor = toMinorScale(a, base, exponent);
  return isInteger(minor) ? toBigInt(minor) : undefined;
}

/**
 * Exact minor → major conversion: `minor / base^exponent`.
 *
 * Requires a base whose prime factors are only 2 and 5 (validated by Mint):
 * then f = base^exponent divides 10^k for some k, and minor / f is exactly
 * minor·(10^k / f) at scale + k. Trailing zeros are then dropped down to the
 * input's scale. Base 10 just moves the decimal point, never below scale 0.
 */
export function fromMinorUnits(
  minor: Decimal | bigint,
  base: number,
  exponent: number
): Decimal {
  const value = parts(typeof minor === 'bigint' ? fromBigInt(minor) : minor);
  if (base === 10) {
    const scale = value.scale + exponent;
    return scale >= 0
      ? decimal(value.coefficient, scale)
      : decimal(value.coefficient * pow10(-scale), 0);
  }
  const factor = BigInt(base) ** BigInt(exponent);
  let k = 0;
  while (pow10(k) % factor !== 0n) k++;
  return stripZerosTo(
    value.coefficient * (pow10(k) / factor),
    value.scale + k,
    value.scale
  );
}

// ── size guards

function exceeds(value: Decimal, maxScale: number, maxDigits: number): boolean {
  const { coefficient, scale } = parts(value);
  return (
    Math.abs(scale) > maxScale || hasMoreDigitsThan(coefficient, maxDigits)
  );
}

function guard(value: Decimal, input: unknown): Decimal {
  if (exceeds(value, MAX_SCALE, MAX_DIGITS)) {
    throw new InvalidAmountError(input, 'is too large or too precise');
  }
  return value;
}

/** Rejects results past twice the input limits, so repeated operations can't grow without bound. */
export function assertWithinLimits(value: Decimal): Decimal {
  if (exceeds(value, 2 * MAX_SCALE, 2 * MAX_DIGITS)) {
    throw new ResultTooLargeError();
  }
  return value;
}

// ── printing

/** Inserts a decimal point `scale` digits from the right of `digits` (scale ≥ 0). */
function withPoint(negative: boolean, digits: string, scale: number): string {
  const minus = negative ? '-' : '';
  if (scale === 0) return minus + digits;
  const padded = digits.padStart(scale + 1, '0');
  const point = padded.length - scale;
  return `${minus}${padded.slice(0, point)}.${padded.slice(point)}`;
}

/** Plain-notation string with at least `minScale` decimals and no trailing zeros beyond that. */
export function toDecimalString(value: Decimal, minScale: number): string {
  const { coefficient, scale } = parts(value);
  if (coefficient === 0n) return withPoint(false, '0', minScale);
  let digits = absolute(coefficient).toString();
  let s = scale;
  if (s <= minScale) {
    digits += '0'.repeat(minScale - s);
    s = minScale;
  } else {
    let end = digits.length;
    while (s > minScale && digits.charCodeAt(end - 1) === 48 /* '0' */) {
      end--;
      s--;
    }
    digits = digits.slice(0, end);
  }
  return withPoint(coefficient < 0n, digits, s);
}

/**
 * Plain-notation string that keeps the scale: '10.50' stays '10.50'. A
 * negative scale prints as an integer ('1e3' → '1000').
 * @internal For tests and debugging.
 */
export function toPlainString(value: Decimal): string {
  const { coefficient, scale } = parts(value);
  if (scale < 0) return (coefficient * pow10(-scale)).toString();
  return withPoint(coefficient < 0n, absolute(coefficient).toString(), scale);
}

/**
 * The coefficient and scale behind a Decimal.
 * @internal For tests.
 */
export function decimalParts(value: Decimal): {
  coefficient: bigint;
  scale: number;
} {
  const { coefficient, scale } = parts(value);
  return { coefficient, scale };
}
