import {
  Big,
  type BigDecimal,
  MathContext,
  RoundingMode as BigRoundingMode,
} from 'bigdecimal.js';
import { describeInput, InvalidAmountError, MoneyError } from './errors';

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
    throw new MoneyError(
      `Unknown rounding mode ${typeof mode === 'string' ? describeInput(mode) : typeof mode}`
    );
  }
  return BigRoundingMode[ROUNDING_MODES[mode]];
}

export function mathContext(
  precision: number,
  mode: RoundingMode
): MathContext {
  return new MathContext(precision, toBigRoundingMode(mode));
}

export function parseDecimal(input: unknown): BigDecimal {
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

/** Big() throws plain Errors (e.g. "Exponent overflow"); normalise them. */
function safeBig(value: string | bigint, input: unknown): BigDecimal {
  try {
    return Big(value);
  } catch {
    throw new InvalidAmountError(input);
  }
}

/** Exact minor → major conversion. Requires a base whose prime factors are only 2 and 5 (validated by Mint). */
export function fromMinorUnits(
  minor: BigDecimal,
  base: number,
  exponent: number
): BigDecimal {
  return base === 10
    ? minor.movePointLeft(exponent)
    : minor.divide(Big(base).pow(exponent));
}

/** True when 1/base terminates in decimal, so minor-unit division is always exact. */
export function isDecimalFriendlyBase(base: number): boolean {
  let b = base;
  while (b % 2 === 0) b /= 2;
  while (b % 5 === 0) b /= 5;
  return b === 1;
}

function guard(value: BigDecimal, input: unknown): BigDecimal {
  if (Math.abs(value.scale()) > MAX_SCALE || value.precision() > MAX_DIGITS) {
    throw new InvalidAmountError(input, 'is too large or too precise');
  }
  return value;
}

/** Bounds computed results at twice the input limits, so repeated operations can't grow without limit. */
export function guardResult(value: BigDecimal): BigDecimal {
  if (
    Math.abs(value.scale()) > 2 * MAX_SCALE ||
    value.precision() > 2 * MAX_DIGITS
  ) {
    throw new MoneyError('Result is too large or too precise');
  }
  return value;
}

/** Plain-notation string with at least `minScale` decimals and no trailing zeros beyond that. */
export function toCanonical(value: BigDecimal, minScale: number): string {
  const stripped = value.signum() === 0 ? Big(0) : value.stripTrailingZeros();
  return stripped
    .setScale(Math.max(stripped.scale(), minScale))
    .toPlainString();
}
