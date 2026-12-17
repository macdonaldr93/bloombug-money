import {
  BHD,
  CurrencyMismatchError,
  DivisionByZeroError,
  Exchange,
  InvalidAllocationError,
  InvalidAmountError,
  InvalidCurrencyError,
  InvalidRoundingModeError,
  JPY,
  Mint,
  MintMismatchError,
  MissingCurrencyError,
  MoneyError,
  ResultTooLargeError,
  type RoundingMode,
  StaticRateProvider,
  UnknownCurrencyError,
  UnknownRateError,
  USD,
} from '../src';

const { Money, fromJSON } = new Mint({
  currencies: { USD, JPY, BHD },
  defaultCurrency: USD,
});

function thrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error('expected a throw');
}

interface Case {
  error: abstract new (...args: never[]) => MoneyError;
  when: string;
  trigger: () => unknown;
  fields?: Record<string, unknown>;
}

const cases: Case[] = [
  {
    error: CurrencyMismatchError,
    when: 'adding USD to JPY',
    trigger: () => Money('1', 'USD').add(Money('1', 'JPY')),
    fields: { left: 'USD', right: 'JPY', detail: undefined },
  },
  {
    error: CurrencyMismatchError,
    when: 'adding two definitions of USD',
    trigger: () => {
      const other = new Mint({ currencies: { USD: { ...USD, exponent: 4 } } });
      return Money('1').add(other.Money('1', 'USD'));
    },
    fields: { left: 'USD', right: 'USD', detail: 'exponent 2 vs 4' },
  },
  {
    error: MintMismatchError,
    when: 'adding Money from Mints with different rounding modes',
    trigger: () => {
      const other = new Mint({ currencies: { USD }, roundingMode: 'floor' });
      return Money('1').add(other.Money('1', 'USD'));
    },
    fields: { setting: 'roundingMode', left: 'halfExpand', right: 'floor' },
  },
  {
    error: InvalidCurrencyError,
    when: 'a Mint has no currencies',
    trigger: () => new Mint({ currencies: {} }),
    fields: { code: '', reason: expect.any(String) },
  },
  {
    error: InvalidCurrencyError,
    when: 'a currency has a negative exponent',
    trigger: () =>
      new Mint({ currencies: { USD: { isoCode: 'USD', exponent: -1 } } }),
    fields: { code: 'USD', reason: expect.any(String) },
  },
  {
    error: InvalidCurrencyError,
    when: 'a currency key is not a plain code',
    trigger: () =>
      new Mint({ currencies: { 'U S': { isoCode: 'U S', exponent: 2 } } }),
    fields: { code: '"U S"', reason: expect.any(String) },
  },
  {
    error: InvalidRoundingModeError,
    when: 'round() gets an unknown mode',
    trigger: () => Money('1.005').round('bankers' as RoundingMode),
    fields: { mode: 'bankers' },
  },
  {
    error: InvalidRoundingModeError,
    when: 'a Mint gets a mode that is not a plain code',
    trigger: () =>
      new Mint({
        currencies: { USD },
        roundingMode: 'half even' as RoundingMode,
      }),
    fields: { mode: '"half even"' },
  },
  {
    error: ResultTooLargeError,
    when: 'a product has too many digits',
    trigger: () => Money('1e999').multiply('1e999').multiply('1e999'),
  },
  {
    error: MissingCurrencyError,
    when: 'no currency is given and there is no default',
    trigger: () => new Mint({ currencies: { USD } }).Money('1'),
  },
  {
    error: MissingCurrencyError,
    when: 'a MoneyV2 object has no currencyCode',
    trigger: () => fromJSON({ amount: '1' } as never),
  },
  {
    error: UnknownCurrencyError,
    when: 'the code is not registered',
    trigger: () => Money('1', 'XYZ'),
    fields: { code: 'XYZ' },
  },
  {
    error: UnknownCurrencyError,
    when: 'the code is not a plain code',
    trigger: () => Money('1', 'x y'),
    fields: { code: '"x y"' },
  },
  {
    error: UnknownRateError,
    when: 'the provider has no rate for the pair',
    trigger: () =>
      new Exchange(new StaticRateProvider({ USD: { JPY: '151' } })).convert(
        Money('1', 'jpy'),
        'usd'
      ),
    fields: { from: 'JPY', to: 'USD' },
  },
  {
    error: InvalidAmountError,
    when: 'an amount has a thousands separator',
    trigger: () => Money('1,000'),
  },
  {
    error: InvalidAmountError,
    when: 'toMinor() meets a fraction of a minor unit',
    trigger: () => Money('1.005').toMinor(),
  },
  {
    error: DivisionByZeroError,
    when: 'dividing by zero',
    trigger: () => Money('1').divide(0),
  },
  {
    error: DivisionByZeroError,
    when: 'taking the ratio to zero',
    trigger: () => Money('1').ratio(Money('0')),
  },
  {
    error: InvalidAllocationError,
    when: 'allocating by no ratios',
    trigger: () => Money('1').allocate([]),
  },
  {
    error: InvalidAllocationError,
    when: 'splitting into no parts',
    trigger: () => Money('1').split(0),
  },
  {
    error: InvalidAllocationError,
    when: 'splitting with an unknown strategy',
    trigger: () => Money('1').split(2, { strategy: 'random' as never }),
  },
];

it.each(cases)(
  'throws $error.name with its documented fields when $when',
  ({ error: ErrorClass, trigger, fields = {} }) => {
    const error = thrown(trigger);
    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toBeInstanceOf(MoneyError);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe(ErrorClass.name);
    expect(error).toMatchObject(fields);
  }
);
