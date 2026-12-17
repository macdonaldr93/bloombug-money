import {
  BHD,
  CLF,
  CurrencyMismatchError,
  Exchange,
  InvalidAmountError,
  JPY,
  Mint,
  type Money,
  StaticRateProvider,
  USD,
} from '../src';

const { Money: money, sum } = new Mint({
  currencies: { USD, JPY, BHD, CLF },
});
const exchange = new Exchange(
  new StaticRateProvider({
    USD: { JPY: '151.20', BHD: '0.376', CLF: '0.0263' },
  })
);
const amounts = (list: Money[]) => list.map((m) => m.amount);

describe('converting a USD total and settling it', () => {
  const total = money('199.99', 'USD');

  it.each([
    ['JPY', '30238.488', '30238', ['10080', '10079', '10079']],
    ['BHD', '75.19624', '75.196', ['25.066', '25.065', '25.065']],
    ['CLF', '5.259737', '5.2597', ['1.7533', '1.7532', '1.7532']],
  ])(
    'converts to %s exactly, then rounds to its places and splits',
    (code, converted, rounded, shares) => {
      const target = exchange.convert(total, code);
      expect(target.currency.isoCode).toBe(code);
      expect(target.amount).toBe(converted);

      const settled = target.round();
      expect(settled.amount).toBe(rounded);

      const split = settled.split(3);
      expect(amounts(split)).toEqual(shares);
      expect(sum(split).equals(settled)).toBe(true);
    }
  );

  it('refuses to split or send a converted amount before it is rounded', () => {
    const bhd = exchange.convert(total, 'BHD');
    expect(() => bhd.toMinor()).toThrow(InvalidAmountError);
    expect(() => bhd.split(3)).toThrow(InvalidAmountError);
    expect(bhd.round().toMinor()).toBe(75196n);
  });
});

describe('combining amounts in two currencies', () => {
  const price = money('199.99', 'USD');
  const fee = money('2.500', 'BHD');

  it('throws CurrencyMismatchError before converting', () => {
    let error: unknown;
    try {
      price.add(fee);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(CurrencyMismatchError);
    expect(error).toMatchObject({ left: 'USD', right: 'BHD' });
    expect(() => sum([price, fee])).toThrow(CurrencyMismatchError);
    expect(() => fee.compare(price)).toThrow(CurrencyMismatchError);
  });

  it('adds up once both are in the same currency, then allocates', () => {
    const due = exchange.convert(price, 'BHD').add(fee).round();
    expect(due.amount).toBe('77.696'); // 75.19624 + 2.500

    const shares = due.allocate([3, 1]);
    expect(amounts(shares)).toEqual(['58.272', '19.424']);
    expect(sum(shares).equals(due)).toBe(true);
  });
});
