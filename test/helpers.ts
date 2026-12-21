// Shared by the tests; not part of the package.
import type { Money } from '../src';

/**
 * The seed for property tests. fast-check prints it with a failure, and
 * FUZZ_SEED=n reruns that failure or tries other cases.
 */
const seed = Number(process.env.FUZZ_SEED ?? 20_261_220);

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

/**
 * Milliseconds for the fastest of `tries` runs of `fn`. Timing tests compare
 * these with each other, never with a fixed time.
 */
function bestTime(fn: () => unknown, tries = 3): number {
  let fastest = Infinity;
  for (let run = 0; run < tries; run++) {
    const start = performance.now();
    fn();
    fastest = Math.min(fastest, performance.now() - start);
  }
  return fastest;
}

/**
 * How many times longer `setup(10 * n)`'s work takes than `setup(n)`'s: about
 * 1 for work that doesn't depend on the size, 10 for linear work and 100 for
 * quadratic. The work repeats until the small run takes a few milliseconds,
 * and the median of five ratios is returned, since load can slow either side
 * of one.
 */
export function growth(setup: (n: number) => () => unknown, n: number): number {
  const small = setup(n);
  const large = setup(10 * n);
  let reps = 1;
  while (bestTime(repeated(small, reps), 1) < 3) reps *= 2;
  const ratios = Array.from(
    { length: 5 },
    () => bestTime(repeated(large, reps)) / bestTime(repeated(small, reps))
  );
  return ratios.sort((a, b) => a - b)[2];
}

/** `fn` run `times` times; rejections are timed too, as the tests check that they throw. */
function repeated(fn: () => unknown, times: number): () => void {
  return () => {
    for (let i = 0; i < times; i++) {
      try {
        fn();
      } catch {
        // Expected for the rejection cases.
      }
    }
  };
}
