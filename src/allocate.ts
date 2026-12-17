import { alignedCoefficients, type Decimal } from './decimal';
import { describeInput, InvalidAllocationError } from './errors';

export type AllocationStrategy = 'roundRobin' | 'roundRobinReverse' | 'nearest';

/** Digits kept when computing exact shares; only the integer part and remainder order matter. */
const SHARE_SCALE = 10n ** 40n;

/**
 * Splits an integer number of minor units by relative weights without losing or inventing units.
 * Each share is floored; leftover units go one at a time to non-zero-weight parts in strategy order.
 *
 * Works on integers: with the weights as aligned coefficients c, share i is
 * total·c_i / Σc, floored at 40 decimal places, exactly as the decimal
 * division would be.
 */
export function allocateMinor(
  total: bigint,
  weights: Decimal[],
  strategy: AllocationStrategy = 'roundRobin'
): bigint[] {
  if (weights.length === 0) throw new InvalidAllocationError('no ratios given');
  const coefficients = alignedCoefficients(weights);
  if (coefficients.some((c) => c < 0n)) {
    throw new InvalidAllocationError('ratios must not be negative');
  }
  const sum = coefficients.reduce((a, b) => a + b, 0n);
  if (sum === 0n) {
    throw new InvalidAllocationError('ratios must not all be zero');
  }

  const negative = total < 0n;
  const absTotal = negative ? -total : total;
  // Only 'nearest' reads the remainders. Flooring the share at 40 places
  // and then to an integer is the same as flooring it once.
  const nearest = strategy === 'nearest';
  const scaledTotal = absTotal * SHARE_SCALE;

  const shares: bigint[] = [];
  const remainders: bigint[] = [];
  for (const c of coefficients) {
    if (nearest) {
      const exact = (scaledTotal * c) / sum;
      shares.push(exact / SHARE_SCALE);
      remainders.push(exact % SHARE_SCALE);
    } else {
      shares.push((absTotal * c) / sum);
    }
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

/**
 * allocateMinor() with `parts` equal weights, without the weights. Every
 * share has the same remainder, so 'nearest' breaks the tie by index and
 * matches 'roundRobin': the first `total % parts` shares get one more unit.
 */
export function splitMinor(
  total: bigint,
  parts: number,
  strategy: AllocationStrategy = 'roundRobin'
): bigint[] {
  distributionOrder([], [], strategy); // throws for an unknown strategy
  const negative = total < 0n;
  const absTotal = negative ? -total : total;
  const count = BigInt(parts);
  const share = negative ? -(absTotal / count) : absTotal / count;
  const bigger = negative ? share - 1n : share + 1n;
  const leftover = Number(absTotal % count);
  const first = strategy === 'roundRobinReverse' ? parts - leftover : 0;
  const shares = new Array<bigint>(parts);
  for (let i = 0; i < parts; i++) {
    shares[i] = i >= first && i < first + leftover ? bigger : share;
  }
  return shares;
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
