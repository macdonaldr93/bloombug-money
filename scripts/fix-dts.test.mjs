import { describe, expect, it } from 'vitest';
import { exportClassesAsTypes, valueExports } from './fix-dts.mjs';

describe('valueExports', () => {
  it('reads a single-line or multi-line export list', () => {
    expect(valueExports('export { Mint, Money };\n')).toEqual([
      'Mint',
      'Money',
    ]);
    expect(valueExports('export {\n  Mint,\n  Money,\n};\n')).toEqual([
      'Mint',
      'Money',
    ]);
  });

  it('ignores the export type list', () => {
    expect(valueExports('export type { Money };\n')).toEqual([]);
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

  it('handles multi-line lists', () => {
    expect(
      exportClassesAsTypes(
        'export {\n  Mint,\n  Money,\n};\nexport type {\n  Currency,\n};\n'
      )
    ).toBe('export { Mint };\nexport type { Currency, Money };\n');
  });

  it('adds an export type list when there is none', () => {
    expect(exportClassesAsTypes('export { Mint, Money };\n')).toBe(
      'export { Mint };\nexport type { Money };\n'
    );
  });

  it('keeps `$` in names literal', () => {
    expect(exportClassesAsTypes('export { $&, Money };\n')).toBe(
      'export { $& };\nexport type { Money };\n'
    );
  });

  it('leaves declarations without a value export of Money alone', () => {
    const text = 'export { Mint };\nexport type { Money };\n';
    expect(exportClassesAsTypes(text)).toBe(text);
  });
});
