// Shared by the tests; not part of the package.
import type { Money } from '../src';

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
