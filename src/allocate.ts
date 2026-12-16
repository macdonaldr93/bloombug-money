import { type Decimal, decimalParts } from './decimal';
import { describeInput, InvalidAllocationError } from './errors';

export type AllocationStrategy = 'roundRobin' | 'roundRobinReverse' | 'nearest';

/** Digits kept when computing exact shares; only the integer part and remainder order matter. */
const SHARE_UNIT = 10n ** 40n;

/**
 * Splits an integer number of minor units by relative weights without losing or inventing units.
 * Each share is floored; leftover units go one at a time to non-zero-weight parts in strategy order.
 *
 * Works on integers: every weight is brought to the largest weight scale, with
 * each distinct power of ten computed once, so many weights at mixed scales
 * don't recompute thousand-digit powers. Share i is then total·c_i / Σc,
 * floored at 40 decimal places, exactly as the decimal division would be.
 */
export function allocateMinor(
  total: bigint,
  weights: Decimal[],
  strategy: AllocationStrategy = 'roundRobin'
): bigint[] {
  if (weights.length === 0) throw new InvalidAllocationError('no ratios given');
  const parts = weights.map(decimalParts);
  let scale = parts[0].scale;
  for (const part of parts) {
    if (part.coefficient < 0n) {
      throw new InvalidAllocationError('ratios must not be negative');
    }
    if (part.scale > scale) scale = part.scale;
  }
  const powers = new Map<number, bigint>();
  const coefficients = parts.map(({ coefficient, scale: own }) => {
    const shift = scale - own;
    if (shift === 0 || coefficient === 0n) return coefficient;
    let power = powers.get(shift);
    if (power === undefined) {
      power = 10n ** BigInt(shift);
      powers.set(shift, power);
    }
    return coefficient * power;
  });
  const sum = coefficients.reduce((a, b) => a + b, 0n);
  if (sum === 0n) {
    throw new InvalidAllocationError('ratios must not all be zero');
  }

  const negative = total < 0n;
  const absTotal = negative ? -total : total;
  const scaledTotal = absTotal * SHARE_UNIT;

  const shares: bigint[] = [];
  const remainders: bigint[] = [];
  for (const c of coefficients) {
    const exact = (scaledTotal * c) / sum;
    shares.push(exact / SHARE_UNIT);
    remainders.push(exact % SHARE_UNIT);
  }

  let leftover = absTotal - shares.reduce((a, b) => a + b, 0n);
  const eligible = coefficients
    .map((_, i) => i)
    .filter((i) => coefficients[i] > 0n);

  for (const i of distributionOrder(eligible, remainders, strategy)) {
    if (leftover === 0n) break;
    shares[i] += 1n;
    leftover -= 1n;
  }
  return negative ? shares.map((s) => -s) : shares;
}

function distributionOrder(
  eligible: number[],
  remainders: bigint[],
  strategy: AllocationStrategy
): number[] {
  switch (strategy) {
    case 'roundRobin':
      return eligible;
    case 'roundRobinReverse':
      return [...eligible].reverse();
    case 'nearest':
      return [...eligible].sort((a, b) => {
        const [x, y] = [remainders[a], remainders[b]];
        return x === y ? a - b : x < y ? 1 : -1;
      });
    default:
      return invalidStrategy(strategy);
  }
}

function invalidStrategy(strategy: never): never {
  throw new InvalidAllocationError(
    `unknown strategy ${describeInput(strategy)}`
  );
}
