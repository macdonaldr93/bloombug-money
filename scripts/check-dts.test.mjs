import { describe, expect, it } from 'vitest';
import { findLeaks } from './check-dts.mjs';

describe('findLeaks', () => {
  it('accepts declarations without internals', () => {
    expect(
      findLeaks(
        'declare class Mint {\n  #private;\n}\nexport { Mint };\nexport type { Money };\n'
      )
    ).toEqual([]);
  });

  it('flags @internal comments and internal names', () => {
    expect(
      findLeaks('/** @internal */\ndeclare function createMoney(): void;')
    ).toEqual([
      'contains an @internal comment',
      "exposes internal 'createMoney'",
    ]);
  });

  it('flags a type-only class in the value export list', () => {
    expect(findLeaks('export {\n  Mint,\n  Money\n};\n')).toEqual([
      "exports type-only 'Money' as a value",
    ]);
  });
});
