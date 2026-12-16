import '@bloombug/jest-money';
import type { Money } from '../money';
import type { Money as MoneyV4 } from '../money/index';

declare module 'vitest' {
  interface Assertion {
    toEqualMoney(expected: Money | MoneyV4): void;
  }
}
