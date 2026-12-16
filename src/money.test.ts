import { CAD, JPY, USD } from './currencies';
import { CurrencyMismatchError, DivisionByZeroError } from './errors';
import { Mint } from './mint';
import { Money as MoneyClass } from './money';

const mint = new Mint({ currencies: { USD, CAD, JPY }, defaultCurrency: USD });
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

    it('defaults to zero in the default currency', () => {
      const m = Money();
      expect(m.amount).toBe('0.00');
      expect(m.currency).toBe(USD);
    });
  });

  describe('immutability', () => {
    it('is frozen', () => {
      expect(Object.isFrozen(Money('1'))).toBe(true);
    });

    it('throws on assignment', () => {
      const m = Money('1');
      expect(() => {
        (m as unknown as { amount: string }).amount = '2';
      }).toThrow(TypeError);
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
      expect(Money('1').equals({} as MoneyClass)).toBe(false);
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
      expect(MoneyClass.isMoney(Money('1'))).toBe(true);
    });

    it('rejects null and look-alikes', () => {
      expect(MoneyClass.isMoney(null)).toBe(false);
      expect(MoneyClass.isMoney({ amount: '1', currency: USD })).toBe(false);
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
          TypeError
        );
      }
    );

    it('negates and takes the absolute value', () => {
      expect(Money('5', 'USD').negate().amount).toBe('-5.00');
      expect(Money('-5', 'USD').negate().amount).toBe('5.00');
      expect(Money('-5', 'USD').abs().amount).toBe('5.00');
      expect(Money('5', 'USD').abs().amount).toBe('5.00');
    });

    it("uses the left operand's Mint", () => {
      const mintA = new Mint({ currencies: { USD }, precision: 5 });
      const mintB = new Mint({ currencies: { USD } });
      const a = mintA.Money('100', 'USD');
      const b = mintB.Money('3', 'USD');
      expect(a.divide(3).amount).toBe('33.333');
      expect(a.add(b).divide(3).amount).toBe('34.333');
      expect(b.add(a).divide(3).amount).toBe(
        '34.33333333333333333333333333333333'
      );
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

    it("uses the left operand's precision", () => {
      const mintA = new Mint({ currencies: { USD }, precision: 5 });
      expect(mintA.Money('1', 'USD').ratio(Money('3', 'USD'))).toBe('0.33333');
    });
  });
});
