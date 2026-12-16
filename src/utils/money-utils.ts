import { Money } from '../money/index';

export function isMoney(object: unknown): object is Money {
  return (
    typeof object === 'object' &&
    object !== null &&
    Object.prototype.hasOwnProperty.call(object, 'amount') &&
    Object.prototype.hasOwnProperty.call(object, 'currency')
  );
}
