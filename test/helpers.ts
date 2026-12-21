// Shared by the tests; not part of the package.
import type { Money } from '../src';

/**
 * The seed for property tests. fast-check prints it with a failure, and
 * FUZZ_SEED=n reruns that failure or tries other cases.
 */
export const seed = Number(process.env.FUZZ_SEED ?? 20_261_220);

/**
 * fast-check settings with the pinned seed. FUZZ_RUNS replaces `numRuns`, so
 * the weekly fuzz job can try far more cases than CI does.
 */
export function runs(numRuns: number): { seed: number; numRuns: number } {
  return { seed, numRuns: Number(process.env.FUZZ_RUNS ?? numRuns) };
}

/** The error `fn` throws; fails the test if it doesn't throw. */
export function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}

/** The amount strings of `list`, in order. */
export function amounts(list: readonly Money[]): string[] {
  return list.map((money) => money.amount);
}
