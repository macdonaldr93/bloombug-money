import assert from 'node:assert/strict';

import { BHD, CAD, CLF, JPY, USD } from './currencies';
import type { Currency } from './currency';
import { parseDecimal, type RoundingMode } from './decimal';
import {
  CurrencyMismatchError,
  DivisionByZeroError,
  InvalidAllocationError,
  InvalidAmountError,
  MintMismatchError,
  MoneyError,
  ResultTooLargeError,
  UnknownCurrencyError,
} from './errors';
import { Mint, type MintConfig, type MoneyV2 } from './mint';
import { isMoney, Money as MoneyClass } from './money';
import { amounts, thrown } from '../test/helpers';

const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };

const mint = new Mint({
  currencies: { USD, CAD, JPY, BHD, CLF, XB5 },
  defaultCurrency: USD,
});
const { Money } = mint;

describe('Money', () => {
  describe('amount', () => {
    it.each<[string | number | bigint, string, string]>([
      ['19.99', 'USD', '19.99'],
      ['10', 'USD', '10.00'],
      [19.99, 'USD', '19.99'],
      ['1e3', 'JPY', '1000'],
      ['-0', 'USD', '0.00'],
      [10n, 'USD', '10.00'],
      ['29.999', 'USD', '29.999'],
    ])('Money(%s, %s) is %s', (input, code, expected) => {
      expect(Money(input, code).amount).toBe(expected);
    });

    it('requires an amount', () => {
      expect(() => (Money as (a?: unknown) => unknown)()).toThrow(
        InvalidAmountError
      );
      expect(() => Money(undefined as never, 'USD')).toThrow(
        InvalidAmountError
      );
      expect(() => Money(null as never, 'USD')).toThrow(InvalidAmountError);
    });

    it('says that the amount is required', () => {
      expect(() => Money(undefined as never, 'USD')).toThrow(
        new InvalidAmountError(undefined)
      );
      expect(() => Money(undefined as never, 'USD')).toThrow(
        /^amount is required$/
      );
      expect(() => Money(null as never, 'USD')).toThrow(/^amount is required$/);
    });
  });

  describe('immutability', () => {
    it('has no setters or writable properties', () => {
      const m = Money('1');
      for (const key of ['amount', 'currency'] as const) {
        const own = Object.getOwnPropertyDescriptor(m, key);
        const inherited = Object.getOwnPropertyDescriptor(
          MoneyClass.prototype,
          key
        );
        expect(own).toBeUndefined();
        expect(inherited).toHaveProperty('set', undefined);
      }
    });

    it.each(['amount', 'currency'])('throws on assigning %s', (key) => {
      const m = Money('1');
      expect(() => {
        (m as unknown as Record<string, unknown>)[key] = '2';
      }).toThrow(TypeError);
      expect(m.amount).toBe('1.00');
      expect(m.currency).toBe(USD);
    });

    it('keeps amount and currency out of Object.keys() and spread', () => {
      const m = Money('1');
      expect(Object.keys(m)).toEqual([]);
      // eslint-disable-next-line @typescript-eslint/no-misused-spread -- testing what spread copies
      expect(Object.keys({ ...m })).toEqual([]);
      expect(m.toJSON()).toEqual({ amount: '1.00', currencyCode: 'USD' });
    });
  });

  describe('equals', () => {
    it('is true for the same amount and currency', () => {
      expect(Money('1').equals(Money('1.00'))).toBe(true);
    });

    it('is false for a different amount', () => {
      expect(Money('1').equals(Money('2'))).toBe(false);
    });

    it('is false for a different currency without throwing', () => {
      expect(Money('1', 'USD').equals(Money('1', 'CAD'))).toBe(false);
    });

    it('is false for things that are not Money', () => {
      expect(Money('1').equals(Object.create(null) as MoneyClass)).toBe(false);
    });
  });

  describe('same code from different Mints', () => {
    const other = new Mint({
      currencies: { USD: { isoCode: 'USD', exponent: 6 }, XB5 },
    });
    const base10 = new Mint({
      currencies: { XB5: { isoCode: 'XB5', exponent: 1 } },
    });
    const twin = new Mint({ currencies: { USD } });

    it('treats a different exponent as a mismatch', () => {
      const a = Money('1', 'USD');
      const b = other.Money('1', 'USD');

      expect(a.equals(b)).toBe(false);
      expect(() => a.add(b)).toThrow(CurrencyMismatchError);
      expect(() => a.subtract(b)).toThrow(CurrencyMismatchError);
      expect(() => a.compare(b)).toThrow(CurrencyMismatchError);
      expect(() => a.ratio(b)).toThrow(CurrencyMismatchError);
      expect(thrown(() => a.add(b))).toMatchObject({
        left: 'USD',
        right: 'USD',
        detail: 'exponent 2 vs 6',
        message: 'Cannot combine two definitions of USD (exponent 2 vs 6).',
      });
    });

    it('treats a different minor-unit base as a mismatch', () => {
      const a = Money('1', 'XB5');
      const b = base10.Money('1', 'XB5');

      expect(a.equals(b)).toBe(false);
      expect(() => a.add(b)).toThrow(CurrencyMismatchError);
      expect(thrown(() => a.add(b))).toMatchObject({
        left: 'XB5',
        right: 'XB5',
        detail: 'base 5 vs 10',
      });
    });

    it('works for identical definitions', () => {
      const a = Money('1', 'USD');
      const b = twin.Money('1', 'USD');

      expect(a.equals(b)).toBe(true);
      expect(a.add(b).amount).toBe('2.00');
      expect(Money('1', 'XB5').equals(other.Money('1', 'XB5'))).toBe(true);
    });
  });

  describe('Money from differently configured Mints', () => {
    const local = new Mint({
      currencies: { USD },
      defaultLocale: 'de-DE',
      roundingMode: 'floor',
      divisionPrecision: 5,
    });
    const twin = new Mint({ currencies: { USD, CAD }, defaultCurrency: CAD });
    const a = Money('1.005', 'USD');
    const b = local.Money('1', 'USD');

    it.each<[string, (x: MoneyClass, y: MoneyClass) => unknown]>([
      ['add', (x, y) => x.add(y)],
      ['subtract', (x, y) => x.subtract(y)],
      ['ratio', (x, y) => x.ratio(y)],
    ])('%s throws MintMismatchError in either order', (_, combine) => {
      expect(() => combine(a, b)).toThrow(MintMismatchError);
      expect(() => combine(b, a)).toThrow(MintMismatchError);
    });

    it.each<[string, Partial<MintConfig>, string | number, string | number]>([
      ['roundingMode', { roundingMode: 'floor' }, 'halfExpand', 'floor'],
      ['divisionPrecision', { divisionPrecision: 5 }, 34, 5],
      ['defaultLocale', { defaultLocale: 'de-DE' }, 'en-US', 'de-DE'],
    ])('names a different %s', (setting, config, left, right) => {
      const other = new Mint({ currencies: { USD }, ...config });
      const error = thrown(() => Money('1').add(other.Money('1', 'USD')));

      expect(error).toBeInstanceOf(MintMismatchError);
      expect(error).toBeInstanceOf(MoneyError);
      expect(error).toMatchObject({
        name: 'MintMismatchError',
        setting,
        left,
        right,
        message: `Cannot combine Money from Mints with different ${setting} (${JSON.stringify(left)} vs ${JSON.stringify(right)}).`,
      });
    });

    it('checks the currency first', () => {
      expect(() => Money('1', 'CAD').add(b)).toThrow(CurrencyMismatchError);
    });

    it('mixes Mints with the same settings in either order', () => {
      const x = Money('1.005', 'USD');
      const y = twin.Money('1', 'USD');

      expect(x.add(y)).toEqual(y.add(x));
      expect(x.add(y).format()).toBe(y.add(x).format());
      expect(x.add(y).round().amount).toBe('2.01');
      expect(y.add(x).round().amount).toBe('2.01');
      expect(x.subtract(y).amount).toBe('0.005');
      expect(y.subtract(x).amount).toBe('-0.005');
      expect(x.ratio(y)).toBe('1.005');
      expect(y.ratio(x)).toBe('0.995024875621890547263681592039801');
    });

    it("keeps the left operand's Mint, whose currencies resolve later lookups", () => {
      const x = Money('1', 'USD');
      const y = twin.Money('1', 'USD');

      expect(x.add(y)).toEqual(y.add(x));
      expect(x.add(y).convert('JPY', '150').amount).toBe('300');
      expect(() => y.add(x).convert('JPY', '150')).toThrow(
        UnknownCurrencyError
      );
    });

    it('still compares and tests equality', () => {
      expect(a.equals(b)).toBe(false);
      expect(b.equals(local.Money('1', 'USD'))).toBe(true);
      expect(Money('1', 'USD').equals(b)).toBe(true);
      expect(a.compare(b)).toBe(1);
      expect(b.compare(a)).toBe(-1);
      expect(a.gt(b)).toBe(true);
      expect(b.lte(a)).toBe(true);
    });
  });

  describe('comparison', () => {
    const one = Money('1.00');
    const two = Money('2.00');

    it.each<[string, MoneyClass, MoneyClass, -1 | 0 | 1]>([
      ['1 vs 2', one, two, -1],
      ['2 vs 1', two, one, 1],
      ['1 vs 1', one, Money('1'), 0],
    ])('compare %s', (_, a, b, expected) => {
      expect(a.compare(b)).toBe(expected);
      expect(a.gt(b)).toBe(expected > 0);
      expect(a.gte(b)).toBe(expected >= 0);
      expect(a.lt(b)).toBe(expected < 0);
      expect(a.lte(b)).toBe(expected <= 0);
    });

    it.each<[string, string]>([
      ['-1', '-1.00'],
      ['-1.50', '-1.5'],
      ['-100', '-1e2'],
    ])('returns exactly 0, not -0, for equal negatives %s and %s', (a, b) => {
      expect(Object.is(Money(a).compare(Money(b)), 0)).toBe(true);
      expect(Object.is(Money(b).compare(Money(a)), 0)).toBe(true);
    });

    it.each(['compare', 'gt', 'gte', 'lt', 'lte'] as const)(
      '%s throws across currencies',
      (method) => {
        expect(() => Money('1', 'USD')[method](Money('1', 'CAD'))).toThrow(
          CurrencyMismatchError
        );
      }
    );

    it('compares money from two mints with the same currency', () => {
      const other = new Mint({ currencies: { USD } });
      expect(Money('1', 'USD').compare(other.Money('2', 'USD'))).toBe(-1);
      expect(Money('1', 'USD').equals(other.Money('1', 'USD'))).toBe(true);
    });
  });

  describe('sign', () => {
    it.each<[string, boolean, boolean, boolean]>([
      ['0', true, false, false],
      ['-0', true, false, false],
      ['0.01', false, true, false],
      ['-0.01', false, false, true],
    ])('%s', (input, zero, positive, negative) => {
      const m = Money(input);
      expect(m.isZero()).toBe(zero);
      expect(m.isPositive()).toBe(positive);
      expect(m.isNegative()).toBe(negative);
    });
  });

  describe('isMoney', () => {
    it('accepts Money', () => {
      expect(isMoney(Money('1'))).toBe(true);
    });

    it('rejects null and look-alikes', () => {
      expect(isMoney(null)).toBe(false);
      expect(isMoney({ amount: '1', currency: USD })).toBe(false);
    });

    it('names a second copy of the library in the error', () => {
      // What Money from another copy looks like to this one: the shared mark, another class.
      const other = Object.defineProperty(
        {},
        Symbol.for('@bloombug/money.Money'),
        { value: true }
      );
      expect(isMoney(other)).toBe(false);
      expect(() => Money('1').add(other as never)).toThrow(
        /Money from another copy/
      );
      expect(() => Money('1').add({} as never)).toThrow(
        'Expected a Money value'
      );
    });

    it.each([5, 'USD', null, undefined])(
      'rejects %s with the usual message',
      (value) => {
        expect(() => Money('1').add(value as never)).toThrow(
          new TypeError('Expected a Money value')
        );
      }
    );

    it('carries the mark that another copy of the library looks for', () => {
      const marked = Money('1') as unknown as Record<symbol, () => boolean>;
      expect(marked[Symbol.for('@bloombug/money.Money')]()).toBe(true);
    });

    describe('objects that only inherit from Money', () => {
      const real = Money('1');
      const forged = Object.defineProperties(
        Object.create(MoneyClass.prototype),
        Object.getOwnPropertyDescriptors(real)
      ) as MoneyClass;

      it('rejects them in isMoney', () => {
        expect(isMoney(Object.create(real))).toBe(false);
        expect(isMoney(forged)).toBe(false);
      });

      it('rejects them in operations', () => {
        expect(real.equals(forged)).toBe(false);
        expect(() => real.add(forged)).toThrow('Expected a Money value');
        expect(() => real.compare(forged)).toThrow(TypeError);
        expect(() => mint.sum([forged])).toThrow(TypeError);
        expect(() => mint.min([forged])).toThrow(TypeError);
        expect(() => mint.max([forged])).toThrow(TypeError);
        expect(() => mint.formatter()(forged)).toThrow(TypeError);
      });
    });

    it('is instanceof Money for every way of making money', () => {
      const made = [
        Money('1'),
        mint.fromMinor(100, 'USD'),
        mint.fromJSON({ amount: '1', currencyCode: 'USD' }),
        Money('1').add(Money('2')),
        Money('1').convert('CAD', '1.35'),
        ...Money('1').split(2),
      ];
      for (const money of made) {
        expect(money).toBeInstanceOf(MoneyClass);
        expect(isMoney(money)).toBe(true);
      }
    });
  });

  describe('non-decimal minor units', () => {
    const XQ4: Currency = { isoCode: 'XQ4', exponent: 2, base: 4 };
    const XBT: Currency = { isoCode: 'XBT', exponent: 1, base: 20 };
    const odd = new Mint({ currencies: { XQ4, XBT, XB5, USD } });

    it('shows every digit of a base-4 minor unit', () => {
      const m = odd.fromMinor(1, 'XQ4');
      expect(m.amount).toBe('0.0625');
      expect(m.format()).toBe('0.0625 XQ4');
      expect(odd.Money(1, 'XQ4').amount).toBe('1.0000');
      expect(odd.Money(1, 'XQ4').format()).toBe('1.0000 XQ4');
    });

    it('shows every digit of a base-20 minor unit', () => {
      const m = odd.fromMinor(1, 'XBT');
      expect(m.amount).toBe('0.05');
      expect(m.format()).toMatch(/^XBT\s0\.05$/);
      expect(
        m.formatToParts().find((part) => part.type === 'fraction')?.value
      ).toBe('05');
    });

    it('leaves base 10 and base 5 unchanged', () => {
      expect(odd.fromMinor(3, 'XB5').amount).toBe('0.6');
      expect(odd.Money(1, 'XB5').amount).toBe('1.0');
      expect(odd.fromMinor(1, 'USD').format()).toBe('$0.01');
    });
  });

  describe('construction', () => {
    it('cannot be constructed directly', () => {
      const Ctor = MoneyClass as unknown as new (...args: unknown[]) => unknown;
      const [value, currency] = [parseDecimal('1'), USD];

      expect(() => new Ctor(value, currency, mint)).toThrow(
        new TypeError(
          'Money cannot be constructed directly. Use mint.Money(), mint.fromMinor() or mint.fromJSON().'
        )
      );
      expect(() => new Ctor(undefined, value, currency, mint)).toThrow(
        TypeError
      );
    });

    it('has no public factory', () => {
      expect(MoneyClass).not.toHaveProperty('create');
    });
  });
  describe('arithmetic', () => {
    it('adds without changing its inputs', () => {
      const a = Money('4', 'CAD');
      const b = Money('4', 'CAD');
      expect(a.add(b).amount).toBe('8.00');
      expect(a.amount).toBe('4.00');
      expect(b.amount).toBe('4.00');
    });

    it('subtracts', () => {
      expect(Money('10', 'CAD').subtract(Money('2.50', 'CAD')).amount).toBe(
        '7.50'
      );
    });

    it.each(['add', 'subtract'] as const)(
      '%s throws across currencies',
      (method) => {
        expect(() => Money('1', 'USD')[method](Money('1', 'CAD'))).toThrow(
          CurrencyMismatchError
        );
      }
    );

    it.each<[string | number | bigint, string]>([
      ['2.5', '25.00'],
      [2.5, '25.00'],
      [2n, '20.00'],
    ])('multiplies 10 by %s', (factor, expected) => {
      expect(Money('10', 'CAD').multiply(factor).amount).toBe(expected);
    });

    it('multiplies exactly without rounding', () => {
      expect(Money('19.99', 'CAD').multiply('1.3542').amount).toBe('27.070458');
    });

    it('divides to 34 significant digits', () => {
      expect(Money('100', 'USD').divide(3).amount).toBe(
        '33.33333333333333333333333333333333'
      );
    });

    it('divides by a fraction', () => {
      expect(Money('100', 'USD').divide('0.5').amount).toBe('200.00');
    });

    it('throws when dividing by zero', () => {
      expect(() => Money('100', 'USD').divide(0)).toThrow(DivisionByZeroError);
    });

    it.each(['multiply', 'divide'] as const)(
      '%s rejects Money as the scalar',
      (method) => {
        expect(() => Money('1')[method](Money('2') as never)).toThrow(
          new TypeError(
            'Expected a number, string or bigint, not Money. To divide money by money, use ratio().'
          )
        );
      }
    );

    it('negates and takes the absolute value', () => {
      expect(Money('5', 'USD').negate().amount).toBe('-5.00');
      expect(Money('-5', 'USD').negate().amount).toBe('5.00');
      expect(Money('-5', 'USD').abs().amount).toBe('5.00');
      expect(Money('5', 'USD').abs().amount).toBe('5.00');
    });

    it('returns the same Money from abs() for a non-negative amount', () => {
      for (const amount of ['0', '5']) {
        const m = Money(amount, 'USD');
        expect(m.abs()).toBe(m);
      }
    });

    it("uses the Mint's divisionPrecision", () => {
      const small = new Mint({ currencies: { USD }, divisionPrecision: 5 });
      const a = small.Money('100', 'USD');
      expect(a.divide(3).amount).toBe('33.333');
      expect(a.add(small.Money('3', 'USD')).divide(3).amount).toBe('34.333');
    });
  });

  describe('ratio', () => {
    it('divides money by money as a plain decimal string', () => {
      expect(Money('50', 'USD').ratio(Money('200', 'USD'))).toBe('0.25');
    });

    it('throws when the divisor is zero', () => {
      expect(() => Money('50', 'USD').ratio(Money('0', 'USD'))).toThrow(
        DivisionByZeroError
      );
    });

    it('throws across currencies', () => {
      expect(() => Money('50', 'USD').ratio(Money('1', 'CAD'))).toThrow(
        CurrencyMismatchError
      );
    });

    it("uses the Mint's divisionPrecision", () => {
      const small = new Mint({ currencies: { USD }, divisionPrecision: 5 });
      expect(small.Money('1', 'USD').ratio(small.Money('3', 'USD'))).toBe(
        '0.33333'
      );
    });

    it('keeps the integer digits when rounding carries to a power of ten', () => {
      const short = new Mint({ currencies: { USD }, divisionPrecision: 3 });
      expect(short.Money('9.999', 'USD').ratio(short.Money('1', 'USD'))).toBe(
        '10'
      );
      expect(short.Money('19.999', 'USD').ratio(short.Money('2', 'USD'))).toBe(
        '10'
      );
    });
  });
  describe('round', () => {
    const huge = '123456789012345678901234567890123456.785';

    it('never truncates large values', () => {
      expect(Money(huge, 'USD').round().amount).toBe(
        '123456789012345678901234567890123456.79'
      );
    });

    it('never truncates large values on a low-precision Mint', () => {
      const small = new Mint({ currencies: { USD }, divisionPrecision: 5 });
      expect(small.Money(huge, 'USD').round().amount).toBe(
        '123456789012345678901234567890123456.79'
      );
    });

    it.each<[string, string, string | undefined, string]>([
      ['10.005', 'USD', undefined, '10.01'],
      ['10.005', 'USD', 'halfEven', '10.00'],
      ['-10.005', 'USD', 'halfExpand', '-10.01'],
      ['1.5', 'JPY', undefined, '2'],
      ['1.0005', 'BHD', undefined, '1.001'],
      ['0.3', 'XB5', undefined, '0.4'],
      ['0.1', 'XB5', undefined, '0.2'],
    ])('rounds %s %s (%s) to %s', (input, code, mode, expected) => {
      const m = Money(input, code);
      const rounded =
        mode === undefined ? m.round() : m.round(mode as RoundingMode);
      expect(rounded.amount).toBe(expected);
    });
  });

  describe('round with negative amounts', () => {
    type Row = [string, string, Record<RoundingMode, string>];
    function row(
      input: string,
      code: string,
      [expand, trunc, ceil, floor, halfExpand, halfTrunc, halfEven]: string[]
    ): Row {
      return [
        input,
        code,
        {
          expand,
          trunc,
          ceil,
          floor,
          halfExpand,
          halfTrunc,
          // Every input is negative: ties go towards zero or away from it.
          halfCeil: halfTrunc,
          halfFloor: halfExpand,
          halfEven,
        },
      ];
    }
    // prettier-ignore
    const rows: Row[] = [
      //                    expand   trunc    ceil     floor    halfExpand halfTrunc halfEven
      row('-1.005', 'USD', ['-1.01', '-1.00', '-1.00', '-1.01', '-1.01', '-1.00', '-1.00']),
      row('-1.015', 'USD', ['-1.02', '-1.01', '-1.01', '-1.02', '-1.02', '-1.01', '-1.02']),
      row('-1.001', 'USD', ['-1.01', '-1.00', '-1.00', '-1.01', '-1.00', '-1.00', '-1.00']),
      row('-1.009', 'USD', ['-1.01', '-1.00', '-1.00', '-1.01', '-1.01', '-1.01', '-1.01']),
      row('-0.001', 'USD', ['-0.01', '0.00', '0.00', '-0.01', '0.00', '0.00', '0.00']),
      row('-2.5', 'JPY', ['-3', '-2', '-2', '-3', '-3', '-2', '-2']),
      row('-0.3', 'XB5', ['-0.4', '-0.2', '-0.2', '-0.4', '-0.4', '-0.2', '-0.4']),
      row('-0.5', 'XB5', ['-0.6', '-0.4', '-0.4', '-0.6', '-0.6', '-0.4', '-0.4']),
      row('-0.1', 'XB5', ['-0.2', '0.0', '0.0', '-0.2', '-0.2', '0.0', '0.0']),
    ];
    const MODES = Object.keys(rows[0][2]) as RoundingMode[];

    describe.each(rows)('%s %s', (input, code, expected) => {
      it.each(MODES)('rounds %s', (mode) => {
        const rounded = Money(input, code).round(mode);
        expect(rounded.amount).toBe(expected[mode]);
        expect(rounded.amount.startsWith('-0') && rounded.isZero()).toBe(false);
        expect(rounded.isNegative()).toBe(expected[mode].startsWith('-'));
      });

      it.each(MODES)('round().toMinor() uses the Mint mode %s', (mode) => {
        const modal = new Mint({
          currencies: { USD, JPY, XB5 },
          roundingMode: mode,
        });
        const m = modal.Money(input, code);
        expect(
          modal.fromMinor(m.round().toMinor(), code).equals(m.round(mode))
        ).toBe(true);
      });
    });

    it('never produces negative zero', () => {
      const zero = Money('-0.001', 'USD').round('trunc');
      expect(zero.amount).toBe('0.00');
      expect(zero.toMinor()).toBe(0n);
      expect(Object.is(Number(zero.toMinor()), -0)).toBe(false);
      expect(zero.format()).toBe('$0.00');
      expect(Money('-0', 'XB5').amount).toBe('0.0');
    });
  });

  describe('toMinor', () => {
    it.each<[string, string, bigint]>([
      ['19.99', 'USD', 1999n],
      ['19.990000', 'USD', 1999n],
      ['1999', 'JPY', 1999n],
      ['0.4', 'XB5', 2n],
      ['12.3456', 'CLF', 123456n],
      ['-19.99', 'USD', -1999n],
      ['0', 'USD', 0n],
      ['-0', 'USD', 0n],
      ['.5', 'USD', 50n],
      ['5.', 'USD', 500n],
      ['1e3', 'USD', 100000n],
      ['-1e3', 'JPY', -1000n],
      ['1.5e1', 'JPY', 15n],
      ['-0.0001', 'CLF', -1n],
      [`${'9'.repeat(998)}.99`, 'USD', BigInt('9'.repeat(1000))],
    ])('%s %s is %s', (input, code, expected) => {
      expect(Money(input, code).toMinor()).toBe(expected);
    });

    it.each<[string, string]>([
      ['19.995', 'USD'],
      ['-0.001', 'USD'],
      ['1999.5', 'JPY'],
      ['0.3', 'XB5'],
      ['12.34567', 'CLF'],
      ['1.2345', 'BHD'],
    ])(
      'throws for %s %s, which is not a whole number of minor units',
      (input, code) => {
        const error = thrown(() => Money(input, code).toMinor());
        expect(error).toBeInstanceOf(InvalidAmountError);
        expect(error).toBeInstanceOf(MoneyError);
        expect((error as Error).message).toBe(
          `"${Money(input, code).amount} ${code}" has fractions of a minor unit; call round() first`
        );
      }
    );

    it('converts once rounded explicitly', () => {
      expect(Money('19.995', 'USD').round().toMinor()).toBe(2000n);
      expect(Money('19.995', 'USD').round('halfEven').toMinor()).toBe(2000n);
      expect(Money('19.985', 'USD').round('halfEven').toMinor()).toBe(1998n);
      expect(Money('0.3', 'XB5').round().toMinor()).toBe(2n);
    });

    it('round-trips through fromMinor for whole minor values', () => {
      for (const m of [Money('19.99'), Money('-0.01'), Money('1999', 'JPY')]) {
        expect(mint.fromMinor(m.toMinor(), m.currency).equals(m)).toBe(true);
      }
    });
  });

  describe('toJSON', () => {
    it('returns the MoneyV2 shape', () => {
      expect(JSON.stringify(Money('19.99', 'USD'))).toBe(
        '{"amount":"19.99","currencyCode":"USD"}'
      );
    });

    it('round-trips through fromJSON', () => {
      const m = Money('19.99', 'USD');
      expect(mint.fromJSON(m.toJSON()).equals(m)).toBe(true);
    });

    it.each<[string, string, string, bigint]>([
      ['12.3456', 'CLF', '12.3456', 123456n],
      ['-0.0001', 'CLF', '-0.0001', -1n],
      ['1', 'CLF', '1.0000', 10000n],
      ['1.234', 'BHD', '1.234', 1234n],
      ['-1999', 'JPY', '-1999', -1999n],
      ['0.6', 'XB5', '0.6', 3n],
      ['-1.4', 'XB5', '-1.4', -7n],
    ])('round-trips %s %s', (input, code, amount, minor) => {
      const m = Money(input, code);
      expect(m.amount).toBe(amount);
      expect(m.toJSON()).toEqual({ amount, currencyCode: code });
      expect(mint.fromJSON(m.toJSON()).equals(m)).toBe(true);
      expect(m.toMinor()).toBe(minor);
      expect(mint.fromMinor(minor, code).equals(m)).toBe(true);
      const parts = m.split(3);
      expect(parts.reduce((a, b) => a.add(b), Money(0, code)).equals(m)).toBe(
        true
      );
    });

    it('keeps large values exact', () => {
      const m = Money('90071992547409.93', 'USD');
      const parsed = JSON.parse(JSON.stringify(m)) as MoneyV2;
      expect(parsed.amount).toBe('90071992547409.93');
      expect(mint.fromJSON(parsed).equals(m)).toBe(true);
    });
  });

  describe('primitive coercion', () => {
    const NOT_A_NUMBER =
      'Money cannot be converted to a primitive number; use compare(), gt(), lt() or equals()';
    const m = Money('19.99', 'USD');
    const loose = m as unknown as number;

    it.each<[string, () => unknown]>([
      ['>', () => loose > 5],
      ['<', () => loose < 5],
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-conversion -- testing numeric coercion
      ['unary +', () => +loose],
      ['== 5', () => (loose as unknown) == 5],
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-conversion, prefer-template -- testing string concatenation
      ["'' +", () => '' + (m as unknown as string)],
      ['valueOf()', () => m.valueOf()],
      ['Number()', () => Number(m)],
    ])('throws TypeError for %s', (_, coerce) => {
      expect(coerce).toThrow(new TypeError(NOT_A_NUMBER));
    });

    it('converts to a string through template literals and String()', () => {
      // eslint-disable-next-line @typescript-eslint/restrict-template-expressions -- testing template literal coercion
      expect(`${m}`).toBe('19.99 USD');
      expect(String(m)).toBe('19.99 USD');
      expect(m.toString()).toBe('19.99 USD');
    });

    it('still serialises, inspects and compares in tests', async () => {
      const { inspect } = await import('node:util');
      expect(JSON.stringify(m)).toBe('{"amount":"19.99","currencyCode":"USD"}');
      expect(inspect(m)).toBe("Money { amount: '19.99', currencyCode: 'USD' }");
      expect(inspect({ total: m })).toBe(
        "{ total: Money { amount: '19.99', currencyCode: 'USD' } }"
      );
      expect(inspect({ a: { b: { c: m } } }, { depth: 1 })).toBe(
        '{ a: { b: [Object] } }'
      );
      expect(inspect([[m]], { depth: 0 })).toBe('[ [Array] ]');
      expect(inspect([m], { depth: 0 })).toBe('[ [Money] ]');
      expect(m).toBe(m);
      expect(m).toEqual(Money('19.99', 'USD'));
      expect(m).not.toEqual(Money('20', 'USD'));
      expect([m]).toContain(m);
    });

    it('is told apart by deep equality, because the value is an own property', () => {
      const ten = Money('10', 'USD');
      expect(ten).toEqual(Money('10', 'USD'));
      expect(ten).toStrictEqual(Money('10.00', 'USD'));
      expect(ten).not.toEqual(Money('20', 'USD'));
      expect(ten).not.toEqual(Money('10', 'CAD'));
      assert.deepStrictEqual(ten, Money('10', 'USD'));
      assert.notDeepStrictEqual(ten, Money('20', 'USD'));
      expect(() => {
        assert.deepStrictEqual(ten, Money('20', 'USD'));
      }).toThrow();
    });
  });

  describe('deep equality', () => {
    it.each<[string, () => MoneyClass, () => MoneyClass]>([
      [
        'a product and the same amount',
        () => Money('10').multiply('1.5'),
        () => Money('15'),
      ],
      ['different scales', () => Money('1.0'), () => Money('1.00')],
      [
        'extra places and the same amount',
        () => Money('2.500'),
        () => Money('2.5'),
      ],
      [
        'a sum and the same amount',
        () => Money('0.1').add(Money('0.2')),
        () => Money('0.3'),
      ],
      [
        'an exponent and the same amount',
        () => Money('1e3', 'JPY'),
        () => Money('1000', 'JPY'),
      ],
      ['negated zero and zero', () => Money('0').negate(), () => Money('0')],
    ])('treats %s as equal', (_, left, right) => {
      expect(left()).toEqual(right());
      expect(left()).toStrictEqual(right());
      assert.deepStrictEqual(left(), right());
    });

    it.each<[string, () => MoneyClass, () => MoneyClass]>([
      ['different amounts', () => Money('10'), () => Money('20')],
      ['fractions of a cent', () => Money('29.999'), () => Money('30')],
      [
        'different currencies',
        () => Money('10', 'USD'),
        () => Money('10', 'CAD'),
      ],
    ])('tells apart %s', (_, left, right) => {
      expect(left()).not.toEqual(right());
      expect(left()).not.toStrictEqual(right());
      assert.notDeepStrictEqual(left(), right());
      assert.notDeepEqual(left(), right());
    });

    it('treats the same amount from Mints with the same currency as equal, like equals()', () => {
      const twin = new Mint({ currencies: { USD } });
      expect(twin.Money('10', 'USD')).toEqual(Money('10', 'USD'));
      assert.deepStrictEqual(twin.Money('10', 'USD'), Money('10', 'USD'));
    });

    it('tells apart two definitions of the same code', () => {
      const other = new Mint({
        currencies: { USD: { isoCode: 'USD', exponent: 6 } },
      });
      expect(other.Money('10', 'USD')).not.toEqual(Money('10', 'USD'));
    });

    it('does not depend on whether amount has been read', () => {
      const read = Money('10');
      expect(read.amount).toBe('10.00');
      expect(read).toStrictEqual(Money('10'));
      assert.deepStrictEqual(read, Money('10'));
    });
  });

  describe('convert', () => {
    it('multiplies by an explicit rate exactly', () => {
      const cad = Money('19.99', 'USD').convert('CAD', '1.3542');
      expect(cad.amount).toBe('27.070458');
      expect(cad.currency).toBe(CAD);
    });

    it('returns the same instance for the same currency', () => {
      const m = Money('19.99', 'USD');
      expect(m.convert('USD', '2')).toBe(m);
      expect(m.convert(USD, '2')).toBe(m);
    });

    it.each([0, '-1'])('rejects rate %s', (rate) => {
      expect(() => Money('1', 'USD').convert('CAD', rate)).toThrow(
        InvalidAmountError
      );
    });

    it.each([0, '-1', 'abc'])(
      'rejects rate %s even for the same currency',
      (rate) => {
        expect(() => Money('1', 'USD').convert('USD', rate)).toThrow(
          InvalidAmountError
        );
      }
    );

    it('calls a missing rate a rate, not an amount', () => {
      expect(() =>
        Money('1', 'USD').convert('CAD', undefined as never)
      ).toThrow('undefined is not a positive exchange rate');
    });

    it('rejects an unknown target currency', () => {
      expect(() => Money('1', 'USD').convert('XYZ', '1')).toThrow(
        UnknownCurrencyError
      );
    });
  });

  describe('allocate and split', () => {
    it('splits evenly, leftover cents first', () => {
      expect(amounts(Money('100', 'USD').split(3))).toEqual([
        '33.34',
        '33.33',
        '33.33',
      ]);
    });

    it('passes the strategy through', () => {
      expect(
        amounts(Money('100', 'USD').split(3, { strategy: 'roundRobinReverse' }))
      ).toEqual(['33.33', '33.33', '33.34']);
      expect(
        amounts(
          Money('1', 'USD').allocate(['0.333', '0.333', '0.334'], {
            strategy: 'nearest',
          })
        )
      ).toEqual(['0.33', '0.33', '0.34']);
    });

    it('allocates by ratio', () => {
      expect(amounts(Money('10', 'USD').allocate([2, 1, 1]))).toEqual([
        '5.00',
        '2.50',
        '2.50',
      ]);
    });

    it('accepts string and bigint ratios', () => {
      expect(amounts(Money('10', 'USD').allocate(['1.5', 1n]))).toEqual([
        '6.00',
        '4.00',
      ]);
    });

    it('keeps the currency', () => {
      for (const part of Money('10', 'CAD').split(2)) {
        expect(part.currency).toBe(CAD);
      }
    });

    it.each(['100', '0.01', '-10', '12345678901234567.89'])(
      'parts of %s add back to the original',
      (input) => {
        const m = Money(input, 'USD');
        const total = m.split(7).reduce((a, b) => a.add(b));
        expect(total.equals(m)).toBe(true);
      }
    );

    it('throws for amounts that are not whole minor units', () => {
      for (const fn of [
        () => Money('10.005', 'USD').split(3),
        () => Money('10.005', 'USD').allocate([1, 2]),
        () => Money('0.3', 'XB5').split(2),
      ]) {
        const error = thrown(fn);
        expect(error).toBeInstanceOf(InvalidAmountError);
        expect((error as Error).message).toMatch(
          /has fractions of a minor unit; call round\(\) first$/
        );
      }
    });

    it('splits once rounded explicitly', () => {
      expect(amounts(Money('10.005', 'USD').round().split(3))).toEqual([
        '3.34',
        '3.34',
        '3.33',
      ]);
      expect(
        amounts(Money('10.005', 'USD').round('halfEven').split(3))
      ).toEqual(['3.34', '3.33', '3.33']);
    });

    it('splits currencies without minor units', () => {
      expect(amounts(Money('100', 'JPY').split(3))).toEqual(['34', '33', '33']);
    });

    it('splits non-decimal currencies exactly', () => {
      expect(amounts(Money('1', 'XB5').split(3))).toEqual([
        '0.4',
        '0.4',
        '0.2',
      ]);
    });

    it('is exact on a low-precision Mint', () => {
      const small = new Mint({ currencies: { USD }, divisionPrecision: 5 });
      expect(amounts(small.Money('12345.67', 'USD').split(2))).toEqual([
        '6172.84',
        '6172.83',
      ]);
    });

    it.each([0, 1.5, -1, 1e9, NaN])('split(%s) throws', (parts) => {
      expect(() => Money('1', 'USD').split(parts)).toThrow(
        InvalidAllocationError
      );
    });

    it('allows exactly 100000 parts or ratios', () => {
      expect(Money('1000', 'USD').split(100_000)).toHaveLength(100_000);
      expect(
        Money('1000', 'USD').allocate(new Array<number>(100_000).fill(1))
      ).toHaveLength(100_000);
    });

    it('rejects more than 100000 ratios', () => {
      expect(() =>
        Money('1', 'USD').allocate(new Array<number>(100_001).fill(1))
      ).toThrow(InvalidAllocationError);
    });

    it('gives the reason for a rejected allocate() or split()', () => {
      const m = Money('1', 'USD');
      expect(() => m.allocate('x' as never)).toThrow(
        'Invalid allocation: ratios must be an array'
      );
      expect(() => m.allocate(new Array<number>(100_001).fill(1))).toThrow(
        'Invalid allocation: at most 100000 ratios'
      );
      expect(() => m.split(0)).toThrow(
        'Invalid allocation: parts must be an integer between 1 and 100000'
      );
    });

    it('rejects a non-array', () => {
      expect(() => Money('1', 'USD').allocate('1' as never)).toThrow(
        InvalidAllocationError
      );
    });

    it.each<[string, (string | number)[]]>([
      ['no', []],
      ['negative', [-1, 2]],
      ['all-zero', [0, 0]],
    ])('rejects %s ratios', (_, ratios) => {
      expect(() => Money('1', 'USD').allocate(ratios)).toThrow(
        InvalidAllocationError
      );
    });

    it('rejects an unknown strategy', () => {
      expect(() =>
        Money('1', 'USD').split(2, { strategy: 'bogus' as never })
      ).toThrow(InvalidAllocationError);
    });

    it('checks the amount before the strategy, as allocate() does', () => {
      const options = { strategy: 'bogus' as never };
      for (const split of [
        () => Money('10.005', 'USD').split(3, options),
        () => Money('10.005', 'USD').allocate([1, 1, 1], options),
      ]) {
        expect(split).toThrow(InvalidAmountError);
      }
    });

    it.each<[string, string, number, string[]]>([
      ['-100', 'USD', 3, ['-33.34', '-33.33', '-33.33']],
      ['0.0005', 'CLF', 2, ['0.0003', '0.0002']],
      ['-1', 'JPY', 2, ['-1', '0']],
      ['1.4', 'XB5', 2, ['0.8', '0.6']],
      ['19.99', 'USD', 1, ['19.99']],
    ])(
      'splits %s %s into %d like allocate()',
      (input, code, parts, expected) => {
        const m = Money(input, code);
        expect(amounts(m.split(parts))).toEqual(expected);
        expect(m.split(parts)).toEqual(
          m.allocate(Array<number>(parts).fill(1))
        );
      }
    );

    it('rejects invalid and Money ratios', () => {
      expect(() => Money('1', 'USD').allocate(['abc'])).toThrow(
        InvalidAmountError
      );
      expect(() =>
        Money('1', 'USD').allocate([Money('1', 'USD') as never])
      ).toThrow(TypeError);
    });
  });

  // The step counts are the real assertions; the timeouts only stop a
  // regression from hanging the suite, so they leave room for a loaded machine.
  describe('result size bounds', () => {
    function stepsUntilThrow(step: (m: MoneyClass) => MoneyClass): number {
      let m = Money('1', 'USD');
      let steps = 0;
      expect(() => {
        for (let i = 0; i < 1000; i++) {
          m = step(m);
          steps++;
        }
      }).toThrow(ResultTooLargeError);
      return steps;
    }

    it('stops repeated multiply by a huge factor', { timeout: 5000 }, () => {
      expect(stepsUntilThrow((m) => m.multiply('1e999'))).toBe(1);
    });

    it('stops repeated multiply by a tiny factor', { timeout: 5000 }, () => {
      expect(stepsUntilThrow((m) => m.multiply('1e-999'))).toBe(2);
    });

    it('stops repeated divide by a tiny divisor', { timeout: 5000 }, () => {
      expect(stepsUntilThrow((m) => m.divide('1e-999'))).toBe(1);
    });

    it('bounds ratio results', { timeout: 5000 }, () => {
      const huge = Money('1e999', 'USD').multiply('1e990');
      const tiny = Money('1e-999', 'USD').multiply('1e-999');
      expect(() => huge.ratio(tiny)).toThrow(ResultTooLargeError);
      expect(() => huge.ratio(tiny)).toThrow(MoneyError);
    });

    it('checks the value as stored, padded to the currency places', () => {
      const big = Money('1', 'USD').multiply('1e999');
      expect(() => big.multiply('1e999')).toThrow(ResultTooLargeError);
      expect(() => Money(`${'9'.repeat(1000)}e1000`, 'USD')).toThrow(
        ResultTooLargeError
      );
    });

    it('lets every stored value be negated and rounded', () => {
      for (const amount of ['1e999', '-1e-999', `${'9'.repeat(1000)}e997`]) {
        const m = Money(amount, 'USD');
        for (const step of [
          (x: MoneyClass) => x.multiply('1e999'),
          (x: MoneyClass) => x.multiply('1e-999'),
          (x: MoneyClass) => x.divide('1e-999'),
        ]) {
          let stored: MoneyClass;
          try {
            stored = step(m);
          } catch {
            continue;
          }
          expect(() => stored.negate().round().multiply(1)).not.toThrow();
        }
      }
    });

    it('still allows the largest and most precise inputs', () => {
      expect(Money('1e999', 'USD').amount).toHaveLength(1003);
      const sum = Money('1e999', 'USD').add(Money('1e-999', 'USD'));
      expect(sum.amount).toHaveLength(2000);
    });
  });

  it('never uses exponent notation', () => {
    expect(Money('1e25', 'USD').amount).toBe('10000000000000000000000000.00');
  });
});
