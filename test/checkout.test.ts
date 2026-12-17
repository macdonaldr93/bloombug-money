import {
  BHD,
  CLF,
  InvalidAmountError,
  JPY,
  Mint,
  type Money,
  USD,
} from '../src';

const { Money: money, sum } = new Mint({
  currencies: { USD, JPY, BHD, CLF },
  defaultLocale: 'en-US',
});

interface Checkout {
  currency: string;
  lines: [price: string, quantity: number][];
  discountRate: string;
  taxRate: string;
  expected: {
    lineTotals: string[];
    subtotal: string;
    discount: string;
    tax: string;
    total: string;
    split: string[];
    allocated: string[];
    minor: bigint;
    formatted: string;
  };
}

const amounts = (list: Money[]) => list.map((m) => m.amount);

// Non-breaking space: en-US puts one between a currency code and the number.
const checkouts: Checkout[] = [
  {
    currency: 'USD',
    lines: [
      ['19.99', 3],
      ['4.50', 2],
    ],
    discountRate: '0.15',
    taxRate: '0.08875',
    expected: {
      lineTotals: ['59.97', '9.00'],
      subtotal: '68.97',
      discount: '10.35', // 10.3455
      tax: '5.20', // 58.62 × 0.08875 = 5.202525
      total: '63.82',
      split: ['21.28', '21.27', '21.27'],
      allocated: ['31.92', '19.14', '12.76'],
      minor: 6382n,
      formatted: '$63.82',
    },
  },
  {
    currency: 'JPY',
    lines: [
      ['1980', 3],
      ['550', 1],
    ],
    discountRate: '0.1',
    taxRate: '0.1',
    expected: {
      lineTotals: ['5940', '550'],
      subtotal: '6490',
      discount: '649',
      tax: '584', // 584.1
      total: '6425',
      split: ['2142', '2142', '2141'],
      allocated: ['3213', '1927', '1285'],
      minor: 6425n,
      formatted: '¥6,425',
    },
  },
  {
    currency: 'BHD',
    lines: [
      ['1.255', 2],
      ['0.875', 1],
    ],
    discountRate: '0.05',
    taxRate: '0.1',
    expected: {
      lineTotals: ['2.510', '0.875'],
      subtotal: '3.385',
      discount: '0.169', // 0.16925
      tax: '0.322', // 0.3216
      total: '3.538',
      split: ['1.180', '1.179', '1.179'],
      allocated: ['1.770', '1.061', '0.707'],
      minor: 3538n,
      formatted: 'BHD 3.538',
    },
  },
  {
    currency: 'CLF',
    lines: [
      ['1.2345', 2],
      ['0.5', 1],
    ],
    discountRate: '0.03',
    taxRate: '0.19',
    expected: {
      lineTotals: ['2.4690', '0.5000'],
      subtotal: '2.9690',
      discount: '0.0891', // 0.08907
      tax: '0.5472', // 2.8799 × 0.19 = 0.547181
      total: '3.4271',
      split: ['1.1424', '1.1424', '1.1423'],
      allocated: ['1.7136', '1.0281', '0.6854'],
      minor: 34271n,
      formatted: 'CLF 3.4271',
    },
  },
];

describe.each(checkouts)(
  '$currency checkout',
  ({ currency, lines, discountRate, taxRate, expected }) => {
    const lineTotals = lines.map(([price, quantity]) =>
      money(price, currency).multiply(quantity)
    );
    const subtotal = sum(lineTotals, currency);
    const discount = subtotal.multiply(discountRate).round();
    const tax = subtotal.subtract(discount).multiply(taxRate).round();
    const total = sum([subtotal, discount.negate(), tax]);

    it('totals each line and the subtotal exactly', () => {
      expect(amounts(lineTotals)).toEqual(expected.lineTotals);
      expect(subtotal.amount).toBe(expected.subtotal);
    });

    it('rounds the discount and the tax to the minor unit', () => {
      expect(discount.amount).toBe(expected.discount);
      expect(tax.amount).toBe(expected.tax);
    });

    it('adds up to the expected total', () => {
      expect(total.amount).toBe(expected.total);
      expect(total.currency.isoCode).toBe(currency);
    });

    it('splits the total three ways without losing a minor unit', () => {
      const shares = total.split(3);
      expect(amounts(shares)).toEqual(expected.split);
      expect(sum(shares).equals(total)).toBe(true);
    });

    it('allocates the total 50/30/20 without losing a minor unit', () => {
      const shares = total.allocate([50, 30, 20]);
      expect(amounts(shares)).toEqual(expected.allocated);
      expect(sum(shares).equals(total)).toBe(true);
    });

    it('sends integer minor units to a payment API', () => {
      expect(total.toMinor()).toBe(expected.minor);
    });

    it('formats the total for display', () => {
      expect(total.format()).toBe(expected.formatted);
    });
  }
);

describe('an unrounded checkout total', () => {
  const total = money('19.99', 'USD').multiply('1.08875');

  it('keeps every digit until rounded', () => {
    expect(total.amount).toBe('21.7641125');
    expect(total.round().amount).toBe('21.76');
  });

  it('is refused by toMinor, split and allocate until rounded', () => {
    expect(() => total.toMinor()).toThrow(InvalidAmountError);
    expect(() => total.split(2)).toThrow(InvalidAmountError);
    expect(() => total.allocate([1, 1])).toThrow(InvalidAmountError);
    expect(total.round().toMinor()).toBe(2176n);
  });
});
