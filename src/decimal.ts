import {
  Big,
  type BigDecimal,
  MathContext,
  RoundingMode as BigRoundingMode,
} from 'bigdecimal.js';
import {
  InvalidAmountError,
  InvalidRoundingModeError,
  ResultTooLargeError,
} from './errors';

/**
 * An exact decimal. The only module that touches bigdecimal.js is this one;
 * everything else goes through the functions below.
 */
export type Decimal = BigDecimal;
/** Precision and rounding mode for divisions that may not terminate. */
export type DecimalContext = MathContext;

export type Scalar = string | number | bigint;
export type RoundingMode =
  'up' | 'down' | 'ceiling' | 'floor' | 'halfUp' | 'halfDown' | 'halfEven';

// Enum member names, not values: reading `BigRoundingMode.UP` at module level
// is a property access on an import, which bundlers keep (and with it all of
// bigdecimal.js) even when nothing uses this module.
const ROUNDING_MODES: Record<RoundingMode, keyof typeof BigRoundingMode> = {
  up: 'UP',
  down: 'DOWN',
  ceiling: 'CEILING',
  floor: 'FLOOR',
  halfUp: 'HALF_UP',
  halfDown: 'HALF_DOWN',
  halfEven: 'HALF_EVEN',
};

/** Inputs longer than this are rejected before parsing. */
export const MAX_INPUT_LENGTH = 1100;
/** Largest |scale| and digit count accepted, so values can't explode when printed. */
export const MAX_SCALE = 1000;
export const MAX_DIGITS = 1000;

const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d{1,9})?$/;

export function toBigRoundingMode(mode: RoundingMode): BigRoundingMode {
  if (
    typeof mode !== 'string' ||
    !Object.prototype.hasOwnProperty.call(ROUNDING_MODES, mode)
  ) {
    throw new InvalidRoundingModeError(mode);
  }
  return BigRoundingMode[ROUNDING_MODES[mode]];
}

export function mathContext(
  precision: number,
  mode: RoundingMode
): DecimalContext {
  return new MathContext(precision, toBigRoundingMode(mode));
}

export function parseDecimal(input: unknown): Decimal {
  if (typeof input === 'bigint') return guard(safeBig(input, input), input);
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) throw new InvalidAmountError(input);
    return guard(safeBig(String(input), input), input);
  }
  if (typeof input === 'string') {
    if (input.length > MAX_INPUT_LENGTH || !DECIMAL.test(input)) {
      throw new InvalidAmountError(input);
    }
    return guard(safeBig(input, input), input);
  }
  throw new InvalidAmountError(input);
}

/** Parses an exchange rate, which must be a positive decimal. */
export function parseRate(input: unknown): Decimal {
  const rate = input == null ? undefined : parseDecimal(input);
  if (rate === undefined || rate.signum() <= 0) {
    throw new InvalidAmountError(input, 'is not a positive exchange rate');
  }
  return rate;
}

/** Big() throws plain Errors (e.g. "Exponent overflow"); normalise them. */
function safeBig(value: string | bigint, input: unknown): Decimal {
  try {
    return Big(value);
  } catch {
    throw new InvalidAmountError(input);
  }
}

// ── arithmetic

export function add(a: Decimal, b: Decimal): Decimal {
  return a.add(b);
}
export function sub(a: Decimal, b: Decimal): Decimal {
  return a.subtract(b);
}
export function mul(a: Decimal, b: Decimal): Decimal {
  return a.multiply(b);
}
/** Divides, rounding to the context's precision. */
export function div(a: Decimal, b: Decimal, context: DecimalContext): Decimal {
  return a.divideWithMathContext(b, context);
}
/** Divides, rounding to `scale` decimal places. */
export function divToScale(
  a: Decimal,
  b: Decimal,
  scale: number,
  mode: RoundingMode
): Decimal {
  return a.divide(b, scale, toBigRoundingMode(mode));
}
export function negate(a: Decimal): Decimal {
  return a.negate();
}
export function abs(a: Decimal): Decimal {
  return a.abs();
}

// ── comparison

/** Exactly -1, 0 or 1. compareTo() can return -0 for equal negatives of different scale. */
export function cmp(a: Decimal, b: Decimal): -1 | 0 | 1 {
  const order = Math.sign(a.compareTo(b));
  return (order === 0 ? 0 : order) as -1 | 0 | 1;
}
export function sign(a: Decimal): -1 | 0 | 1 {
  return Math.sign(a.signum()) as -1 | 0 | 1;
}
export function isZero(a: Decimal): boolean {
  return a.signum() === 0;
}
/** True when `a` has no non-zero digits after the decimal point. */
export function isInteger(a: Decimal): boolean {
  return a.stripTrailingZeros().scale() <= 0;
}

// ── rounding and integers

/** Rounds to `scale` decimal places. */
export function roundToScale(
  a: Decimal,
  scale: number,
  mode: RoundingMode
): Decimal {
  return a.setScale(scale, toBigRoundingMode(mode));
}
export function fromBigInt(n: bigint): Decimal {
  return Big(n);
}
/** The integer part of `a`, which must already be a whole number. */
export function toBigInt(a: Decimal): bigint {
  return a.toBigInt();
}

// ── minor units

/** Major → whole minor units (`a × base^exponent`), rounded with `mode`. */
export function toMinorUnits(
  a: Decimal,
  base: number,
  exponent: number,
  mode: RoundingMode
): Decimal {
  return roundToScale(a.multiply(Big(base).pow(exponent)), 0, mode);
}
/** Major → minor units (`a × base^exponent`) when that is a whole number, else undefined. */
export function exactMinorUnits(
  a: Decimal,
  base: number,
  exponent: number
): bigint | undefined {
  const minor = a.multiply(Big(base).pow(exponent));
  return isInteger(minor)
    ? roundToScale(minor, 0, 'down').toBigInt()
    : undefined;
}

/** Exact minor → major conversion. Requires a base whose prime factors are only 2 and 5 (validated by Mint). */
export function fromMinorUnits(
  minor: Decimal | bigint,
  base: number,
  exponent: number
): Decimal {
  const value = typeof minor === 'bigint' ? Big(minor) : minor;
  return base === 10
    ? value.movePointLeft(exponent)
    : value.divide(Big(base).pow(exponent));
}

/** True when 1/base terminates in decimal, so minor-unit division is always exact. */
export function isDecimalFriendlyBase(base: number): boolean {
  let b = base;
  while (b % 2 === 0) b /= 2;
  while (b % 5 === 0) b /= 5;
  return b === 1;
}

function guard(value: Decimal, input: unknown): Decimal {
  if (Math.abs(value.scale()) > MAX_SCALE || value.precision() > MAX_DIGITS) {
    throw new InvalidAmountError(input, 'is too large or too precise');
  }
  return value;
}

/** Bounds computed results at twice the input limits, so repeated operations can't grow without limit. */
export function guardResult(value: Decimal): Decimal {
  if (
    Math.abs(value.scale()) > 2 * MAX_SCALE ||
    value.precision() > 2 * MAX_DIGITS
  ) {
    throw new ResultTooLargeError();
  }
  return value;
}

/** Plain-notation string with at least `minScale` decimals and no trailing zeros beyond that. */
export function toCanonical(value: Decimal, minScale: number): string {
  const stripped = value.signum() === 0 ? Big(0) : value.stripTrailingZeros();
  return stripped
    .setScale(Math.max(stripped.scale(), minScale))
    .toPlainString();
}
