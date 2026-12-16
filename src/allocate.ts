import {
  add,
  cmp,
  type Decimal,
  divToScale,
  fromBigInt,
  mul,
  roundToScale,
  sign,
  sub,
  toBigInt,
} from './decimal';
import { describeInput, InvalidAllocationError } from './errors';

export type AllocationStrategy = 'roundRobin' | 'roundRobinReverse' | 'nearest';

/** Digits kept when computing exact shares; only the integer part and remainder order matter. */
const SHARE_SCALE = 40;

/**
 * Splits an integer number of minor units by relative weights without losing or inventing units.
 * Each share is floored; leftover units go one at a time to non-zero-weight parts in strategy order.
 */
export function allocateMinor(
  total: bigint,
  weights: Decimal[],
  strategy: AllocationStrategy = 'roundRobin'
): bigint[] {
  if (weights.length === 0) throw new InvalidAllocationError('no ratios given');
  if (weights.some((w) => sign(w) < 0)) {
    throw new InvalidAllocationError('ratios must not be negative');
  }
  const sum = weights.reduce(add, fromBigInt(0n));
  if (sign(sum) === 0) {
    throw new InvalidAllocationError('ratios must not all be zero');
  }

  const negative = total < 0n;
  const absTotal = negative ? -total : total;
  const bigTotal = fromBigInt(absTotal);

  const exact = weights.map((w) =>
    divToScale(mul(bigTotal, w), sum, SHARE_SCALE, 'down')
  );
  const shares = exact.map((e) => toBigInt(roundToScale(e, 0, 'down')));
  const remainders = exact.map((e, i) => sub(e, fromBigInt(shares[i])));

  let leftover = absTotal - shares.reduce((a, b) => a + b, 0n);
  const eligible = weights.map((_, i) => i).filter((i) => sign(weights[i]) > 0);

  for (const i of distributionOrder(eligible, remainders, strategy)) {
    if (leftover === 0n) break;
    shares[i] += 1n;
    leftover -= 1n;
  }
  return negative ? shares.map((s) => -s) : shares;
}

function distributionOrder(
  eligible: number[],
  remainders: Decimal[],
  strategy: AllocationStrategy
): number[] {
  switch (strategy) {
    case 'roundRobin':
      return eligible;
    case 'roundRobinReverse':
      return [...eligible].reverse();
    case 'nearest':
      return [...eligible].sort((a, b) => {
        const order = cmp(remainders[b], remainders[a]);
        return order !== 0 ? order : a - b;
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
