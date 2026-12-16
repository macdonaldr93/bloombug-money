import { describe, expect, it } from 'vitest';
import { findLeaks } from './check-dts.mjs';

describe('findLeaks', () => {
  it('accepts declarations without internals', () => {
    expect(findLeaks('declare class Mint {\n  #private;\n}\n')).toEqual([]);
  });

  it('flags a bigdecimal.js import', () => {
    expect(findLeaks("import { MathContext } from 'bigdecimal.js';")).toEqual([
      'references bigdecimal.js',
    ]);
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
