import { describe, expect, it } from 'vitest';
import { exportClassesAsTypes, findLeaks } from './check-dts.mjs';

describe('findLeaks', () => {
  it('accepts declarations without internals', () => {
    expect(findLeaks('declare class Mint {\n  #private;\n}\n')).toEqual([]);
  });

  it('flags @internal comments and internal names', () => {
    expect(
      findLeaks('/** @internal */\ndeclare function createMoney(): void;')
    ).toEqual([
      'contains an @internal comment',
      "exposes internal 'createMoney'",
    ]);
  });
});

describe('exportClassesAsTypes', () => {
  it('moves Money to the export type list', () => {
    expect(
      exportClassesAsTypes(
        'declare class Money {}\nexport { Mint, Money, isMoney };\nexport type { Currency, RoundingMode };\n'
      )
    ).toBe(
      'declare class Money {}\nexport { Mint, isMoney };\nexport type { Currency, Money, RoundingMode };\n'
    );
  });

  it('leaves declarations without a value export of Money alone', () => {
    const text = 'export { Mint };\nexport type { Money };\n';
    expect(exportClassesAsTypes(text)).toBe(text);
  });
});
