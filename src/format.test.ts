import { BHD, BYR, CAD, JPY, USD } from './currencies';
import type { Currency } from './currency';
import { formatMoney, formatterCacheSize, getFormatter } from './format';
import type { RoundingMode } from './decimal';
import { Mint } from './mint';

const POPS: Currency = { isoCode: 'POPS', exponent: 2 };
const mint = new Mint({
  currencies: { USD, CAD, JPY, BHD, BYR, POPS },
  defaultCurrency: USD,
});
const { Money } = mint;

describe('Money#format', () => {
  it('formats with the Mint default locale', () => {
    expect(Money('19.99', 'USD').format()).toBe('$19.99');
  });

  it('formats with a given locale and options', () => {
    expect(
      Money('19.99', 'USD').format('fr-CA', { currencyDisplay: 'code' })
    ).toMatch(/^19,99\sUSD$/);
  });

  it('applies options when no locale is given', () => {
    expect(
      Money('19.99', 'USD').format(undefined, { currencyDisplay: 'code' })
    ).toMatch(/^USD\s19\.99$/);
  });

  it('uses defaultLocale from the Mint', () => {
    const de = new Mint({ currencies: { USD }, defaultLocale: 'de-DE' });
    expect(de.Money('1234.5', 'USD').format()).toMatch(/^1\.234,50\s\$$/);
  });

  it('formats large amounts exactly', () => {
    expect(Money('12345678901234567.89', 'USD').format()).toBe(
      '$12,345,678,901,234,567.89'
    );
  });

  it('rounds for display only', () => {
    const m = Money('29.999', 'USD');
    expect(m.format()).toBe('$30.00');
    expect(m.amount).toBe('29.999');
  });

  it('uses the currency exponent for fraction digits', () => {
    expect(Money('1999', 'JPY').format()).toBe('¥1,999');
    expect(Money('1.5', 'BHD').format()).toContain('1.500');
  });

  it('accepts maximumFractionDigits alone', () => {
    expect(
      Money('19.99', 'USD').format('en-US', { maximumFractionDigits: 0 })
    ).toBe('$20');
  });

  it('supports narrowSymbol', () => {
    expect(
      Money('19.99', 'CAD').format('en-US', { currencyDisplay: 'narrowSymbol' })
    ).toBe('$19.99');
  });

  it('formats negative amounts', () => {
    expect(Money('-1.5', 'USD').format()).toBe('-$1.50');
  });

  it('falls back to "<number> <CODE>" for codes Intl rejects', () => {
    expect(Money('1', 'POPS').format()).toBe('1.00 POPS');
    expect(Money('1234.5', 'POPS').format('de-DE')).toBe('1.234,50 POPS');
  });

  it('formats historical codes Intl does not know', () => {
    expect(Money('100', 'BYR').format()).toMatch(/^BYR\s100$/);
  });

  it('throws RangeError for an invalid locale tag', () => {
    expect(() => Money('1', 'USD').format('not a locale!')).toThrow(RangeError);
    expect(() => Money('1', 'POPS').format('not a locale!')).toThrow(
      RangeError
    );
  });

  it('does not swallow invalid options', () => {
    expect(() =>
      Money('1', 'POPS').format('en-US', { minimumFractionDigits: 101 })
    ).toThrow(RangeError);
  });

  describe('options passed in place of locales', () => {
    const message =
      'format() takes (locales, options); pass options as the second argument';
    const options = { currencyDisplay: 'code' } as never;

    it.each(['USD', 'POPS'])('throws TypeError for %s', (code) => {
      const m = Money('1', code);
      expect(() => m.format(options)).toThrow(new TypeError(message));
      expect(() => m.toLocaleString(options)).toThrow(new TypeError(message));
      expect(() => m.formatter(options)).toThrow(new TypeError(message));
    });

    it('still accepts arrays, Intl.Locale objects and undefined', () => {
      const m = Money('1', 'USD');
      expect(m.format(['en-US'])).toBe('$1.00');
      expect(m.format(new Intl.Locale('en-US') as never)).toBe('$1.00');
      expect(m.format(undefined)).toBe('$1.00');
      expect(m.formatter(new Intl.Locale('en-US') as never)).toBe(
        m.formatter('en-US')
      );
    });
  });
});

describe('Money#format rounding', () => {
  const MODES: RoundingMode[] = [
    'up',
    'down',
    'ceiling',
    'floor',
    'halfUp',
    'halfDown',
    'halfEven',
  ];

  it("rounds with the Mint's rounding mode", () => {
    const even = new Mint({ currencies: { USD }, roundingMode: 'halfEven' });
    const m = even.Money('0.125', 'USD');
    expect(m.format()).toBe('$0.12');
    expect(m.format()).toBe(m.round().format());
    expect(m.toString()).toBe('$0.12');
  });

  describe.each(MODES)('%s', (mode) => {
    const modal = new Mint({ currencies: { USD, JPY }, roundingMode: mode });

    it.each(['0.125', '-0.125', '0.135', '-0.135'])(
      'formats %s with the digits of round()',
      (amount) => {
        const m = modal.Money(amount, 'USD');
        const rounded = m.round(mode).amount;
        const expected = rounded.startsWith('-')
          ? `-$${rounded.slice(1)}`
          : `$${rounded}`;
        expect(m.format()).toBe(expected);
        expect(m.formatter().format(amount as never)).toBe(expected);
      }
    );

    it('matches round() for zero-exponent currencies too', () => {
      const m = modal.Money('-2.5', 'JPY');
      expect(m.format()).toBe(m.round().format());
    });
  });

  it('lets options.roundingMode override the Mint', () => {
    const even = new Mint({ currencies: { USD }, roundingMode: 'halfEven' });
    const m = even.Money('0.125', 'USD');
    expect(m.format('en-US', { roundingMode: 'ceil' })).toBe('$0.13');
    expect(m.format('en-US', { roundingMode: undefined })).toBe('$0.12');
  });

  it('keeps formatters for different rounding modes apart', () => {
    const up = new Mint({ currencies: { USD }, roundingMode: 'up' });
    const down = new Mint({ currencies: { USD }, roundingMode: 'down' });
    expect(up.Money('0.121', 'USD').format()).toBe('$0.13');
    expect(down.Money('0.121', 'USD').format()).toBe('$0.12');
    expect(up.Money('1', 'USD').formatter()).not.toBe(
      down.Money('1', 'USD').formatter()
    );
  });
});

describe('Money#format non-decimal minor units', () => {
  // base 5: minor unit 0.2, one decimal place; base 20: minor unit 0.05, two places
  const XFV: Currency = { isoCode: 'XFV', exponent: 1, base: 5 };
  const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };
  const XBT: Currency = { isoCode: 'XBT', exponent: 1, base: 20 };
  const nd = new Mint({
    currencies: { XFV, XB5, XBT },
    defaultLocale: 'en-US',
    roundingMode: 'halfUp',
  });
  /** Just the number: drops the currency code and spacing. */
  const num = (s: string) => s.replace(/XFV|XB5|XBT|[^\d.,-]/g, '');

  it.each<[string, string, string]>([
    // Intl would round 0.25 to 0.3, which is not a whole number of fifths
    ['0.25', 'XFV', '0.2'],
    ['0.3', 'XFV', '0.4'],
    ['-0.3', 'XFV', '-0.4'],
    ['1.1', 'XFV', '1.2'],
    // Intl would show 0.02 and 0.07; neither is a whole number of twentieths
    ['0.024', 'XBT', '0.00'],
    ['0.074', 'XBT', '0.05'],
    ['0.075', 'XBT', '0.10'],
    ['-0.074', 'XBT', '-0.05'],
  ])('formats %s %s as %s, the digits of round()', (amount, code, digits) => {
    const m = nd.Money(amount, code);
    expect(num(m.format())).toBe(digits);
    expect(m.format()).toBe(m.round().format());
    expect(m.formatter().format(m.round().amount as never)).toBe(m.format());
  });

  it("rounds with the Mint's mode, or options.roundingMode", () => {
    const down = new Mint({ currencies: { XFV }, roundingMode: 'down' });
    expect(num(down.Money('0.39', 'XFV').format())).toBe('0.2');
    expect(
      num(down.Money('0.39', 'XFV').format(undefined, { roundingMode: 'ceil' }))
    ).toBe('0.4');
    expect(
      num(
        nd.Money('-0.1', 'XFV').format(undefined, { roundingMode: 'halfCeil' })
      )
    ).toBe('0.0');
    expect(
      num(
        nd.Money('-0.1', 'XFV').format(undefined, { roundingMode: 'halfFloor' })
      )
    ).toBe('-0.2');
  });

  it('never displays a negative zero', () => {
    expect(num(nd.Money('-0.05', 'XFV').format())).toBe('0.0');
  });

  it('applies to the "<number> <CODE>" fallback', () => {
    expect(nd.Money('0.25', 'XB5').format()).toBe('0.2 XB5');
    expect(nd.Money('-0.3', 'XB5').format()).toBe('-0.4 XB5');
    expect(nd.Money('-0.05', 'XB5').format()).toBe('0.0 XB5');
  });
});

describe('Money#format negative zero', () => {
  it('never displays a negative zero', () => {
    expect(Money('-0.001', 'USD').format()).toBe('$0.00');
    expect(Money('-0.4', 'JPY').format()).toBe('¥0');
    expect(Money('-0.001', 'USD').formatter().format('-0.001')).toBe('$0.00');
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions -- testing template literal coercion
    expect(`${Money('-0.001', 'USD')}`).toBe('$0.00');
  });

  it('still displays negative amounts', () => {
    expect(Money('-1', 'USD').format()).toBe('-$1.00');
    expect(Money('-0.005', 'USD').format()).toBe('-$0.01');
  });

  it('applies to the "<number> <CODE>" fallback', () => {
    expect(Money('-0.001', 'POPS').format()).toBe('0.00 POPS');
    expect(Money('-1', 'POPS').format()).toBe('-1.00 POPS');
  });

  it('lets options.signDisplay override the default', () => {
    const m = Money('-0.001', 'USD');
    expect(m.format('en-US', { signDisplay: 'auto' })).toBe('-$0.00');
    expect(m.format('en-US', { signDisplay: 'auto' })).not.toBe(m.format());
    expect(m.formatter('en-US', { signDisplay: 'auto' }).format('-0.001')).toBe(
      '-$0.00'
    );
    expect(Money('1', 'USD').format('en-US', { signDisplay: 'always' })).toBe(
      '+$1.00'
    );
  });
});

describe('Money#toLocaleString / toString', () => {
  it('toLocaleString is format', () => {
    const m = Money('19.99', 'USD');
    expect(m.toLocaleString('fr-CA', { currencyDisplay: 'code' })).toBe(
      m.format('fr-CA', { currencyDisplay: 'code' })
    );
    expect(m.toLocaleString('fr-CA', { currencyDisplay: 'code' })).toMatch(
      /^19,99\sUSD$/
    );
    expect(m.toLocaleString()).toBe('$19.99');
  });

  it('String() and template literals use toString', () => {
    const m = Money('19.99', 'USD');
    expect(m.toString()).toBe('$19.99');
    expect(String(m)).toBe('$19.99');
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions -- testing template literal coercion
    expect(`${m}`).toBe('$19.99');
  });

  it('never throws for a registered currency', () => {
    expect(String(Money('1', 'POPS'))).toBe('1.00 POPS');
    expect(String(Money('1', 'BYR'))).toMatch(/^BYR\s1$/);
  });
});

describe('Money#formatter', () => {
  it('returns a cached Intl.NumberFormat', () => {
    const m = Money('19.99', 'USD');
    const f = m.formatter();
    expect(f).toBeInstanceOf(Intl.NumberFormat);
    expect(f).toBe(m.formatter('en-US'));
    expect(f.format(m.amount as Intl.StringNumericLiteral)).toBe('$19.99');
  });
});

describe('getFormatter cache', () => {
  it('distinguishes Intl.Locale objects', () => {
    const m = Money('1234.5', 'USD');
    const fr = m.format(new Intl.Locale('fr-FR') as never);
    const de = m.format(new Intl.Locale('de-DE') as never);
    expect(fr).not.toBe(de);
    expect(fr).toBe(m.format('fr-FR'));
    expect(de).toBe(m.format('de-DE'));
  });

  it('treats undefined options as absent', () => {
    const m = Money('12345', 'USD');
    expect(m.format('en-US', { useGrouping: undefined })).toBe('$12,345.00');
    expect(m.format('en-US', { useGrouping: false })).toBe('$12345.00');
    expect(getFormatter('en-US', 'USD', 2, { useGrouping: undefined })).toBe(
      getFormatter('en-US', 'USD', 2)
    );
  });

  it('shares formatters across equivalent locales and option order', () => {
    expect(getFormatter('EN-us', 'USD', 2)).toBe(
      getFormatter('en-US', 'USD', 2)
    );
    expect(
      getFormatter('en-US', 'USD', 2, {
        useGrouping: false,
        currencyDisplay: 'code',
      })
    ).toBe(
      getFormatter('en-US', 'USD', 2, {
        currencyDisplay: 'code',
        useGrouping: false,
      })
    );
  });

  it('is capped at 200 entries', () => {
    for (let i = 0; i < 250; i++) {
      formatMoney('1', `en-US-x-t${i}`, 'USD', 2);
      expect(formatterCacheSize()).toBeLessThanOrEqual(200);
    }
    expect(formatterCacheSize()).toBeGreaterThan(0);
  });
});
