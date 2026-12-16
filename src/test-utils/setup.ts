import '@bloombug/jest-money';
import type { Money } from '../money';

declare module 'vitest' {
  interface Assertion {
    toEqualMoney(expected: Money): void;
  }
}
