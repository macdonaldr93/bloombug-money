import * as api from '.';

describe('public API', () => {
  it('exports exactly the documented runtime values', () => {
    const names = Object.keys(api)
      .filter((name) => !/^[A-Z]{3}$/.test(name))
      .sort();

    expect(names).toEqual([
      'CurrencyMismatchError',
      'DivisionByZeroError',
      'Exchange',
      'InvalidAllocationError',
      'InvalidAmountError',
      'InvalidCurrencyError',
      'InvalidRoundingModeError',
      'Mint',
      'MintMismatchError',
      'MissingCurrencyError',
      'MoneyError',
      'ResultTooLargeError',
      'StaticRateProvider',
      'UnknownCurrencyError',
      'UnknownRateError',
      'currencies',
      'isMoney',
    ]);
  });

  it('exports every currency by its ISO code', () => {
    const codes = Object.keys(api).filter((name) => /^[A-Z]{3}$/.test(name));

    expect(codes.sort()).toEqual(Object.keys(api.currencies).sort());
  });

  it('exports isMoney as a function', () => {
    const mint = new api.Mint({ currencies: { USD: api.USD } });
    const money = mint.Money('1', 'USD');
    const lookalike = { amount: '1', currency: api.USD };

    expect(api.isMoney(money)).toBe(true);
    expect(api.isMoney(lookalike)).toBe(false);
  });

  it('exports Money as a type only', () => {
    expect(api).not.toHaveProperty('Money');
  });

  it.each([
    'describeInput',
    'createMoney',
    'create',
    'formatterCacheSize',
    'Big',
    'BigDecimal',
    'default',
  ])('does not export internal %s', (name) => {
    expect(api).not.toHaveProperty(name);
  });
});
