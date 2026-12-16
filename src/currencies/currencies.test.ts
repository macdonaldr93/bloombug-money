import type { Currency } from '../currency';
import { currencies } from '.';
import historical, * as historicalModule from './historical';
import iso4217, * as iso4217Module from './iso-4217';
import nonStandard, * as nonStandardModule from './non-standard';

const groups: Record<string, Readonly<Record<string, Currency>>> = {
  historical,
  iso4217,
  nonStandard,
};

describe('currencies', () => {
  it.each([
    ['historical', historical, historicalModule],
    ['iso4217', iso4217, iso4217Module],
    ['nonStandard', nonStandard, nonStandardModule],
  ])('groups every %s export in its frozen default', (_, group, module) => {
    const named = Object.fromEntries(
      Object.entries(module).filter(([name]) => name !== 'default')
    );

    expect(group).toStrictEqual(named);
    expect(Object.isFrozen(group)).toBe(true);
  });

  it('combines every group into a frozen currencies object', () => {
    expect(currencies).toStrictEqual({
      ...historical,
      ...iso4217,
      ...nonStandard,
    });
    expect(Object.isFrozen(currencies)).toBe(true);
  });

  it('exports each code from only one group', () => {
    const names = Object.keys(groups);

    for (const [i, a] of names.entries()) {
      for (const b of names.slice(i + 1)) {
        const shared = Object.keys(groups[a]).filter(
          (code) => code in groups[b]
        );
        expect(shared, `${a} and ${b}`).toEqual([]);
      }
    }
  });

  it('keys every currency by its ISO code', () => {
    for (const [key, currency] of Object.entries(currencies)) {
      expect(currency.isoCode).toBe(key);
      expect(currency.isoCode).toMatch(/^[A-Z]{3}$/);
      expect(Number.isInteger(currency.exponent)).toBe(true);
      expect(currency.exponent).toBeGreaterThanOrEqual(0);
      expect(currency.exponent).toBeLessThanOrEqual(4);
    }
  });

  it.each([
    ['USD', 2],
    ['JPY', 0],
    ['BHD', 3],
    ['KWD', 3],
    ['CLF', 4],
    ['UYW', 4],
    ['MGA', 2],
    ['MRU', 2],
    ['XCG', 2],
    ['SLE', 2],
    ['ZWG', 2],
  ])('gives %s an exponent of %i', (code, exponent) => {
    expect(iso4217).toHaveProperty(code);
    expect((iso4217 as Record<string, Currency>)[code].exponent).toBe(exponent);
  });

  it('freezes every exported currency', () => {
    for (const currency of Object.values(currencies)) {
      expect(Object.isFrozen(currency)).toBe(true);
    }
  });

  it('uses base 10 for every ISO currency', () => {
    for (const currency of Object.values(currencies)) {
      expect(currency.base ?? 10).toBe(10);
    }
  });

  it.each(['ANG', 'HRK', 'SLL', 'ZWL'])(
    'keeps withdrawn %s in historical only',
    (code) => {
      expect(historical).toHaveProperty(code);
      expect(iso4217).not.toHaveProperty(code);
    }
  );
});
