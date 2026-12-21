import fc from 'fast-check';
import { runs } from '../test/helpers';
import { BHD, BYR, CAD, CLF, IQD, JPY, KWD, USD } from './currencies';
import type { Currency } from './currency';
import {
  cacheKey,
  type CurrencyFormatOptions,
  formatWithoutOptions,
  formatMoney,
  formatterCacheSize,
  getFormatter,
  localeTagMemoSize,
  withDisplayDefaults,
} from './format';
import type { RoundingMode } from './decimal';
import { InvalidRoundingModeError } from './errors';
import { Mint } from './mint';

const POPS: Currency = { isoCode: 'POPS', exponent: 2 };
const mint = new Mint({
  currencies: { USD, CAD, JPY, BHD, KWD, CLF, BYR, POPS },
  defaultCurrency: USD,
});
const { Money } = mint;

/** The text formatToParts() parts spell. */
function text(parts: Intl.NumberFormatPart[]) {
  return parts.map((part) => part.value).join('');
}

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
    expect(Money('1.5', 'BHD').format()).toBe('BHD\u00a01.500');
    expect(Money('1234.5', 'KWD').format()).toBe('KWD\u00a01,234.500');
    expect(Money('1234.5', 'CLF').format()).toBe('CLF\u00a01,234.5000');
  });

  it('rounds three- and four-place currencies for display at their own places', () => {
    expect(Money('1.2345', 'KWD').format()).toBe('KWD\u00a01.235');
    expect(Money('0.00005', 'CLF').format()).toBe('CLF\u00a00.0001');
  });

  it('rejects a comma-joined tag after the same tags as an array', () => {
    expect(Money('1', 'USD').format(['en-US', 'de-DE'])).toBe('$1.00');
    expect(() => Money('1', 'USD').format(['en-US,de-DE'])).toThrow(RangeError);
  });

  it('formats three- and four-place currencies in other locales', () => {
    expect(Money('1234.5', 'KWD').format('de-DE')).toBe('1.234,500\u00a0KWD');
    expect(Money('1234.5', 'CLF').format('de-DE')).toBe('1.234,5000\u00a0CLF');
  });

  it('wraps negatives in parentheses with the accounting sign', () => {
    const accounting = { currencySign: 'accounting' } as const;
    expect(Money('-1.5', 'USD').format('en-US', accounting)).toBe('($1.50)');
    expect(Money('1.5', 'USD').format('en-US', accounting)).toBe('$1.50');
    expect(Money('-1.5', 'KWD').format('en-US', accounting)).toBe(
      '(KWD\u00a01.500)'
    );
    expect(Money('-1.2345', 'CLF').format('en-US', accounting)).toBe(
      '(CLF\u00a01.2345)'
    );
    expect(Money('-0.001', 'USD').format('en-US', accounting)).toBe('$0.00');
    expect(
      Money('-1.5', 'USD')
        .formatToParts('en-US', accounting)
        .map((part) => part.type)
    ).toEqual([
      'literal',
      'currency',
      'integer',
      'decimal',
      'fraction',
      'literal',
    ]);
  });

  it('accepts maximumFractionDigits alone', () => {
    expect(
      Money('19.99', 'USD').format('en-US', { maximumFractionDigits: 0 })
    ).toBe('$20');
  });

  it('uses both fraction-digit bounds as given', () => {
    const m = Money('1.5', 'USD');
    expect(
      m.format('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 3 })
    ).toBe('$1.5');
    expect(
      m.format('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })
    ).toBe('$2');
  });

  describe('one fraction-digit bound', () => {
    const iqd = new Mint({ currencies: { IQD }, defaultLocale: 'en-US' });
    const USD4 = { ...USD, exponent: 4 };
    const four = new Mint({ currencies: { USD: USD4 }, defaultCurrency: USD4 });

    it("keeps the currency's places as the other bound", () => {
      const m = iqd.Money('1.234', 'IQD');
      expect(m.format('en-US')).toBe('IQD\u00a01.234');
      expect(m.format('en-US', { minimumFractionDigits: 0 })).toBe(
        'IQD\u00a01.234'
      );
      expect(
        iqd.Money('1.2', 'IQD').format('en-US', { maximumFractionDigits: 3 })
      ).toBe('IQD\u00a01.200');
      expect(
        four.Money('1.2345').format('en-US', { minimumFractionDigits: 0 })
      ).toBe('$1.2345');
      expect(
        four.Money('1.2').format('en-US', { maximumFractionDigits: 2 })
      ).toBe('$1.20');
    });

    it('leaves a bound that is not a number to Intl', () => {
      const XYZ = { isoCode: 'XYZ', exponent: 4 };
      const xyz = new Mint({ currencies: { XYZ }, defaultCurrency: XYZ });
      const min = { minimumFractionDigits: '1' } as never;
      const max = { maximumFractionDigits: '3' } as never;
      // Intl reads the strings, and its own two places fill the other bound.
      expect(xyz.Money('1.2345').format('en-US', min)).toBe('XYZ\u00a01.23');
      expect(xyz.Money('1.2').format('en-US', max)).toBe('XYZ\u00a01.20');
    });

    it('treats a bound set to undefined as not given', () => {
      const m = iqd.Money('1.234', 'IQD');
      expect(
        m.format('en-GB', {
          minimumFractionDigits: 0,
          maximumFractionDigits: undefined,
        })
      ).toBe('IQD\u00a01.234');
      expect(
        m.format('en-IE', {
          minimumFractionDigits: undefined,
          maximumFractionDigits: undefined,
        })
      ).toBe('IQD\u00a01.234');
    });

    it('widens the other bound as Intl does', () => {
      expect(
        Money('1.5', 'USD').format('en-US', { minimumFractionDigits: 4 })
      ).toBe('$1.5000');
      expect(
        Money('1.555', 'USD').format('en-US', { maximumFractionDigits: 1 })
      ).toBe('$1.6');
      expect(
        Money('1', 'USD').format('en-US', { maximumFractionDigits: 0 })
      ).toBe('$1');
    });

    it('formats parts and formatter() the same way', () => {
      const m = iqd.Money('1.234', 'IQD');
      for (const options of [
        { minimumFractionDigits: 0 },
        { maximumFractionDigits: 3 },
      ]) {
        expect(text(m.formatToParts('en-US', options))).toBe(
          m.format('en-US', options)
        );
        expect(iqd.formatter('en-US', options)(m)).toBe(
          m.format('en-US', options)
        );
        expect(m.format(undefined, options)).toBe(m.format('en-US', options));
      }
    });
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

  it('formats a code given in another case with the registered spelling', () => {
    expect(Money('19.99', 'usd').format()).toBe('$19.99');
    expect(Money('1', 'pops').format()).toBe('1.00 POPS');
    const points = new Mint({
      currencies: { points: { isoCode: 'points', exponent: 0 } },
    });
    expect(points.Money('3', 'POINTS').format()).toBe('3 points');
    expect(points.formatter()(points.Money('4', 'Points'))).toBe('4 points');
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
      expect(() => m.formatToParts(options)).toThrow(new TypeError(message));
    });

    it('still accepts arrays, Intl.Locale objects and undefined', () => {
      const m = Money('1', 'USD');
      expect(m.format(['en-US'])).toBe('$1.00');
      expect(m.format(new Intl.Locale('en-US') as never)).toBe('$1.00');
      expect(m.format(undefined)).toBe('$1.00');
      expect(m.formatToParts(new Intl.Locale('en-US') as never)).toEqual(
        m.formatToParts('en-US')
      );
    });
  });
});

describe('Money#format rounding', () => {
  const MODES: RoundingMode[] = [
    'expand',
    'trunc',
    'ceil',
    'floor',
    'halfExpand',
    'halfTrunc',
    'halfCeil',
    'halfFloor',
    'halfEven',
  ];

  it("rounds with the Mint's rounding mode", () => {
    const even = new Mint({ currencies: { USD }, roundingMode: 'halfEven' });
    const m = even.Money('0.125', 'USD');
    expect(m.format()).toBe('$0.12');
    expect(m.format()).toBe(m.round().format());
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
        expect(text(m.formatToParts())).toBe(expected);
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

  describe('an unknown options.roundingMode', () => {
    const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };
    const both = new Mint({ currencies: { USD, XB5, POPS } });
    const cases = ['bankers', 'HALF_UP', 42].map(
      (roundingMode) => ({ roundingMode }) as unknown as CurrencyFormatOptions
    );

    it.each(['USD', 'XB5', 'POPS'])(
      'throws InvalidRoundingModeError for %s',
      (code) => {
        const m = both.Money('1.25', code);
        for (const options of cases) {
          expect(() => m.format('en-US', options)).toThrow(
            InvalidRoundingModeError
          );
          expect(() => m.format(undefined, options)).toThrow(
            InvalidRoundingModeError
          );
          // Again, with the options object format() last saw.
          expect(() => m.format('en-US', options)).toThrow(
            InvalidRoundingModeError
          );
          expect(() => m.toLocaleString('en-US', options)).toThrow(
            InvalidRoundingModeError
          );
          expect(() => m.formatToParts('en-US', options)).toThrow(
            InvalidRoundingModeError
          );
        }
      }
    );

    it('throws InvalidRoundingModeError from formatter()', () => {
      for (const options of cases) {
        expect(() => both.formatter('en-US', options)).toThrow(
          InvalidRoundingModeError
        );
      }
    });

    it('names the mode', () => {
      expect(() => both.Money('1', 'USD').format('en-US', cases[0])).toThrow(
        expect.objectContaining({ mode: 'bankers' })
      );
    });
  });

  it('keeps formatters for different rounding modes apart', () => {
    const up = new Mint({ currencies: { USD }, roundingMode: 'expand' });
    const down = new Mint({ currencies: { USD }, roundingMode: 'trunc' });
    expect(up.Money('0.121', 'USD').format()).toBe('$0.13');
    expect(down.Money('0.121', 'USD').format()).toBe('$0.12');
    expect(text(up.Money('0.121', 'USD').formatToParts())).toBe('$0.13');
    expect(text(down.Money('0.121', 'USD').formatToParts())).toBe('$0.12');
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
    roundingMode: 'halfExpand',
  });
  /** Just the number: drops the currency code and spacing. */
  function num(s: string) {
    return s.replace(/XFV|XB5|XBT|[^\d.,-]/g, '');
  }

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
    expect(text(m.formatToParts())).toBe(m.format());
  });

  it("rounds with the Mint's mode, or options.roundingMode", () => {
    const down = new Mint({ currencies: { XFV }, roundingMode: 'trunc' });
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
    expect(text(Money('-0.001', 'USD').formatToParts())).toBe('$0.00');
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
    expect(text(m.formatToParts('en-US', { signDisplay: 'auto' }))).toBe(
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

  it('toString is the exact amount and code, whatever the locale', () => {
    const de = new Mint({ currencies: { USD }, defaultLocale: 'de-DE' });
    expect(Money('1234.5', 'USD').toString()).toBe('1234.50 USD');
    expect(de.Money('1234.5', 'USD').toString()).toBe('1234.50 USD');
    expect(Money('29.999', 'USD').toString()).toBe('29.999 USD');
    expect(Money('-0.001', 'USD').toString()).toBe('-0.001 USD');
    expect(Money('1e25', 'USD').toString()).toBe(
      '10000000000000000000000000.00 USD'
    );
  });

  it('String() and template literals use toString', () => {
    const m = Money('19.99', 'USD');
    expect(String(m)).toBe('19.99 USD');
    // eslint-disable-next-line @typescript-eslint/restrict-template-expressions -- testing template literal coercion
    expect(`${m}`).toBe('19.99 USD');
  });

  it('reads back through the amount and code it shows', () => {
    for (const m of [Money('1234.5'), Money('1', 'POPS'), Money('-7', 'JPY')]) {
      const [amount, code] = m.toString().split(' ');
      expect(Money(amount, code).equals(m)).toBe(true);
    }
  });

  it('never throws for a registered currency', () => {
    expect(String(Money('1', 'POPS'))).toBe('1.00 POPS');
    expect(String(Money('1', 'BYR'))).toBe('1 BYR');
  });
});

describe('Money#formatToParts', () => {
  it('returns the Intl parts of format()', () => {
    const parts = Money('1234.5', 'USD').formatToParts();
    expect(parts.map((part) => part.type)).toEqual([
      'currency',
      'integer',
      'group',
      'integer',
      'decimal',
      'fraction',
    ]);
    expect(text(parts)).toBe('$1,234.50');
  });

  it('applies locales and options like format()', () => {
    const m = Money('1234.5', 'USD');
    const options = { currencyDisplay: 'code' } as const;
    expect(text(m.formatToParts('de-DE', options))).toBe(
      m.format('de-DE', options)
    );
  });

  it('ends with the code as a currency part when Intl cannot format it', () => {
    const parts = Money('-1', 'POPS').formatToParts();
    expect(parts.slice(-2)).toEqual([
      { type: 'literal', value: ' ' },
      { type: 'currency', value: 'POPS' },
    ]);
    expect(text(parts)).toBe('-1.00 POPS');
  });

  it('throws RangeError for an invalid locale tag', () => {
    expect(() => Money('1', 'USD').formatToParts('not a locale!')).toThrow(
      RangeError
    );
  });
});

describe('getFormatter cache', () => {
  it('keeps a formatter in use while one-off formatters pass the cap', () => {
    function use() {
      return getFormatter('en-US', 'USD', 2, { currencyDisplay: 'code' });
    }
    const inUse = use();
    const later: Intl.NumberFormat[] = [];
    for (let i = 0; i < 1000; i++) {
      getFormatter(`en-US-x-n${i}`, 'USD', 2);
      if (i % 50 === 0) later.push(use());
    }
    expect(later.every((formatter) => formatter === inUse)).toBe(true);
  });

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
});

describe('cacheKey', () => {
  function key(options: object) {
    return cacheKey(['en-US'], 'USD', 2, options, 'currency');
  }
  // Every Intl.NumberFormat option in ECMA-402 (2023).
  const KNOWN = [
    'localeMatcher',
    'style',
    'currency',
    'currencyDisplay',
    'currencySign',
    'unit',
    'unitDisplay',
    'minimumIntegerDigits',
    'minimumFractionDigits',
    'maximumFractionDigits',
    'minimumSignificantDigits',
    'maximumSignificantDigits',
    'roundingPriority',
    'roundingIncrement',
    'roundingMode',
    'trailingZeroDisplay',
    'notation',
    'compactDisplay',
    'useGrouping',
    'signDisplay',
    'numberingSystem',
  ];

  it('reads known options without the generic JSON key', () => {
    expect(key({ currencyDisplay: 'code' })?.startsWith('[')).toBe(false);
    expect(key(Object.fromEntries(KNOWN.map((k) => [k, 'x'])))).not.toMatch(
      /^\[/
    );
  });

  it('ignores key order and undefined values', () => {
    expect(key({ useGrouping: false, currencyDisplay: 'code' })).toBe(
      key({ currencyDisplay: 'code', useGrouping: false })
    );
    expect(key({ useGrouping: undefined, signDisplay: 'always' })).toBe(
      key({ signDisplay: 'always' })
    );
    expect(key({ useGrouping: undefined })).toBe(key({}));
  });

  it('tells values apart by type', () => {
    expect(key({ useGrouping: false })).not.toBe(key({ useGrouping: 'false' }));
    expect(key({ minimumIntegerDigits: 2 })).not.toBe(
      key({ minimumIntegerDigits: '2' })
    );
  });

  it('cannot be forged by separators inside values', () => {
    expect(key({ currencyDisplay: 'x,s1:y' })).not.toBe(
      key({ currencyDisplay: 'x', currencySign: 'y' })
    );
    expect(key({ currencyDisplay: 'x|y' })).not.toBe(
      key({ currencyDisplay: 'x', currencySign: 'y' })
    );
    expect(key({ localeMatcher: '' })).not.toBe(key({}));
  });

  it('keeps unknown options in the key', () => {
    expect(key({ futureOption: 'x' })?.startsWith('#')).toBe(true);
    expect(key({ futureOption: 'x' })).not.toBe(key({ futureOption: 'y' }));
    expect(key({ futureOption: 'x' })).not.toBe(key({}));
    expect(key({ futureOption: 'x', currencyDisplay: 'code' })).toBe(
      key({ currencyDisplay: 'code', futureOption: 'x' })
    );
  });

  it.each([{}, null, () => 1, 1n, Symbol('x')])(
    'has no key for a non-primitive value %s',
    (value) => {
      expect(key({ useGrouping: value })).toBeUndefined();
      expect(
        key({ signDisplay: 'always', useGrouping: value })
      ).toBeUndefined();
    }
  );

  it('keeps an empty slot apart from the slot after it', async () => {
    vi.resetModules();
    const fresh = await import('./format');
    function freshKey(options: object) {
      return fresh.cacheKey(['en-US'], 'USD', 2, options, 'currency');
    }
    // The first gets slot 0 and the second slot 1, both holding n3.
    expect(freshKey({ minimumFractionDigits: 3 })).not.toBe(
      freshKey({ maximumFractionDigits: 3 })
    );
  });

  it('falls back to the sorted JSON key past 64 option names', async () => {
    vi.resetModules();
    const fresh = await import('./format');
    function freshKey(options: object) {
      return fresh.cacheKey(['en-US'], 'USD', 2, options, 'currency');
    }
    for (let i = 0; i < 64; i++) {
      expect(freshKey({ [`o${i}`]: 1 })?.startsWith('#')).toBe(true);
    }
    expect(freshKey({ o0: 1 })?.startsWith('#')).toBe(true);
    expect(freshKey({ o64: 1 })?.startsWith('[')).toBe(true);
    expect(freshKey({ o64: 1, o0: 2 })).toBe(freshKey({ o0: 2, o64: 1 }));
    expect(freshKey({ o64: 1, o0: 2 })).not.toBe(freshKey({ o64: 1, o0: 3 }));
    expect(freshKey({ o64: 1, o0: {} })).toBeUndefined();
  });

  it('is equal exactly when the defined options are equal', () => {
    const value = fc.oneof(
      fc.constant(undefined),
      fc.string({
        maxLength: 6,
        unit: fc.constantFrom('a', ',', ':', '1', 's'),
      }),
      fc.integer({ min: -3, max: 30 }),
      fc.boolean()
    );
    const options = fc.dictionary(fc.constantFrom(...KNOWN), value, {
      maxKeys: 5,
    });
    function defined(o: Record<string, unknown>) {
      return JSON.stringify(
        Object.entries(o)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : 1))
      );
    }
    fc.assert(
      fc.property(options, options, (a, b) => {
        expect(key(a) === key(b)).toBe(defined(a) === defined(b));
      }),
      runs(2000)
    );
  });
});

describe('format() with a reused options object', () => {
  function plain(formatted: string) {
    return formatted.replace(/\s/g, ' ');
  }

  it('matches for a new options object with the same values on every call', () => {
    const m = Money('1234.5', 'USD');
    for (const display of ['code', 'code', 'name', 'name', 'code'] as const) {
      expect(m.format('en-US', { currencyDisplay: display })).toBe(
        display === 'code' ? 'USD\u00a01,234.50' : '1,234.50 US dollars'
      );
    }
  });

  it('makes a new formatter when anything differs from the last call', () => {
    const USD6 = { ...USD, exponent: 6 };
    const six = new Mint({ currencies: { USD: USD6 }, defaultCurrency: USD6 });
    const m = Money('1.5', 'USD');
    const code = { currencyDisplay: 'code' } as const;
    const sign = { roundingMode: 'floor', signDisplay: 'always' } as const;
    // Other places for the same code.
    expect(plain(m.format('en-US', code))).toBe('USD 1.50');
    expect(plain(six.Money('1.5').format('en-US', code))).toBe('USD 1.500000');
    // The second call's options are a prefix of the first's.
    expect(plain(m.format('en-US', { ...sign, ...code }))).toBe('+USD 1.50');
    expect(m.format('en-US', sign)).toBe('+$1.50');
    // Only the last value differs.
    expect(m.format('en-US', { ...sign, signDisplay: 'always' })).toBe(
      '+$1.50'
    );
    expect(m.format('en-US', { ...sign, signDisplay: 'never' })).toBe('$1.50');
    // Every value differs.
    expect(
      plain(Money('-1.5', 'USD').format('en-US', { ...code, ...sign }))
    ).toBe('-USD 1.50');
    expect(
      Money('-1.5', 'USD').format('en-US', {
        currencyDisplay: 'name',
        roundingMode: 'ceil',
        signDisplay: 'never',
      })
    ).toBe('1.50 US dollars');
    // The same value under another name.
    expect(m.format('en-US', { minimumFractionDigits: 3 })).toBe('$1.500');
    expect(m.format('en-US', { maximumFractionDigits: 3 })).toBe('$1.50');
  });

  it('sees changes to the same options object', () => {
    const options: CurrencyFormatOptions = { currencyDisplay: 'code' };
    const m = Money('1234.5', 'USD');
    expect(plain(m.format('de-DE', options))).toBe('1.234,50 USD');
    expect(plain(m.format('de-DE', options))).toBe('1.234,50 USD');
    options.currencyDisplay = 'symbol';
    expect(plain(m.format('de-DE', options))).toBe('1.234,50 $');
    options.useGrouping = false;
    expect(plain(m.format('de-DE', options))).toBe('1234,50 $');
    delete options.useGrouping;
    expect(plain(m.format('de-DE', options))).toBe('1.234,50 $');
    options.roundingMode = 'floor';
    options.maximumFractionDigits = 0;
    expect(plain(m.format('de-DE', options))).toBe('1.234 $');
  });

  it('matches a fresh options object for other locales and currencies', () => {
    const options: CurrencyFormatOptions = { currencyDisplay: 'code' };
    for (const [amount, code, locale] of [
      ['1234.5', 'USD', 'de-DE'],
      ['1234', 'JPY', 'de-DE'],
      ['1234.5', 'USD', 'en-US'],
      ['1.2345', 'BHD', 'en-US'],
      ['1234.5', 'USD', 'de-DE'],
      ['-0.001', 'USD', 'de-DE'],
      ['12.34', 'POPS', 'de-DE'],
    ]) {
      const m = Money(amount, code);
      expect(m.format(locale, options)).toBe(
        m.format(locale, { currencyDisplay: 'code' })
      );
    }
  });

  it('reads each option once per call', () => {
    const read = vi.fn(() => 'code' as const);
    const options = Object.defineProperty({}, 'currencyDisplay', {
      enumerable: true,
      get: read,
    }) as CurrencyFormatOptions;
    const m = Money('1', 'USD');
    m.format('de-DE', options);
    m.format('de-DE', options);
    expect(read).toHaveBeenCalledTimes(2);
    read.mockReturnValue('name' as never);
    expect(m.format('de-DE', options)).toMatch(/Dollar/);
  });

  it('throws for invalid options on every call', () => {
    const options = { currencyDisplay: 'bogus' } as never;
    expect(() => Money('1', 'USD').format('de-DE', options)).toThrow(
      RangeError
    );
    expect(() => Money('1', 'USD').format('de-DE', options)).toThrow(
      RangeError
    );
  });

  it('keeps two options objects used in turn apart', () => {
    const code: CurrencyFormatOptions = { currencyDisplay: 'code' };
    const name: CurrencyFormatOptions = { currencyDisplay: 'name' };
    const m = Money('2', 'USD');
    for (let i = 0; i < 3; i++) {
      expect(m.format('en-US', code)).toMatch(/^USD\s2\.00$/);
      expect(m.format('en-US', name)).toBe('2.00 US dollars');
    }
  });

  it('formats object-valued options the same on every call', () => {
    const options = {
      currencyDisplay: { toString: () => 'code' },
    } as unknown as CurrencyFormatOptions;
    const m = Money('2', 'USD');
    const first = m.format('en-US', options);
    expect(first).toMatch(/^USD\s2\.00$/);
    expect(m.format('en-US', options)).toBe(first);
    expect(m.format('en-US', options)).toBe(first);
  });

  it('reads an object or function value afresh on every call', () => {
    const m = Money('1.23456', 'USD');
    let digits = 1;
    function valueOf() {
      return digits;
    }
    const object = { maximumFractionDigits: { valueOf } };
    const fn = { maximumFractionDigits: Object.assign(() => 0, { valueOf }) };
    for (const options of [object, fn] as unknown as CurrencyFormatOptions[]) {
      digits = 1;
      expect(m.format('en-US', options)).toBe('$1.2');
      digits = 3;
      expect(m.format('en-US', options)).toBe('$1.235');
      digits = 1;
      expect(m.format('en-US', options)).toBe('$1.2');
      expect(
        m.format('en-US', {
          maximumFractionDigits: { valueOf: () => 4 },
        } as never)
      ).toBe('$1.2346');
    }
  });

  it('accepts null options', () => {
    expect(Money('1', 'USD').format('en-US', null as never)).toBe('$1.00');
  });
});

describe('format() fast path', () => {
  const MODES: RoundingMode[] = [
    'expand',
    'trunc',
    'ceil',
    'floor',
    'halfExpand',
    'halfTrunc',
    'halfCeil',
    'halfFloor',
    'halfEven',
  ];
  const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };
  const XQ4: Currency = { isoCode: 'XQ4', exponent: 2, base: 4 };
  const XBT: Currency = { isoCode: 'XBT', exponent: 1, base: 20 };
  const CODES = ['USD', 'JPY', 'BHD', 'POPS', 'XB5', 'XQ4', 'XBT'];
  const LOCALES = [
    undefined,
    'en-US',
    'EN-us',
    'de-DE',
    'fr-CA',
    'ja-JP',
    'ar-EG',
    'hi-IN-u-nu-deva',
    'en-x-fast',
    'en_US',
    '',
    'not a locale',
    'x',
  ];
  const AMOUNTS = [
    '0',
    '-0',
    '-0.001',
    '0.125',
    '-0.125',
    '0.135',
    '-0.135',
    '1234567.895',
    '-1',
    '12345678901234567.89',
  ];

  function outcome(fn: () => string): string {
    try {
      return fn();
    } catch (error) {
      return `${(error as Error).name}: ${(error as Error).message}`;
    }
  }

  it.each(MODES)('matches the options path exactly (%s)', (mode) => {
    const modal = new Mint({
      currencies: { USD, JPY, BHD, POPS, XB5, XQ4, XBT },
      roundingMode: mode,
    });
    for (const code of CODES) {
      for (const amount of AMOUNTS) {
        const m = modal.Money(amount, code);
        for (const locale of LOCALES) {
          const slow = outcome(() => m.format(locale, {}));
          // Twice each: the first call fills the caches, the second hits them.
          expect(outcome(() => m.format(locale))).toBe(slow);
          expect(outcome(() => m.format(locale))).toBe(slow);
          expect(outcome(() => text(m.formatToParts(locale)))).toBe(slow);
        }
      }
    }
  });

  it('matches formatMoney with the default options', () => {
    for (const mode of MODES) {
      for (const [code, places] of [
        ['USD', 2],
        ['JPY', 0],
        ['BHD', 3],
        ['POPS', 2],
      ] as const) {
        for (const amount of AMOUNTS) {
          for (const locale of ['en-US', 'de-DE', 'ja-JP']) {
            expect(
              formatWithoutOptions(amount, locale, code, places, mode)
            ).toBe(
              formatMoney(
                amount,
                locale,
                code,
                places,
                withDisplayDefaults({}, mode)
              )
            );
          }
        }
      }
    }
  });

  it.each(['en_US', '', 'not a locale', 'x', 'en-US-'])(
    'throws RangeError for %j on every call',
    (locale) => {
      const m = Money('1', 'USD');
      for (let i = 0; i < 3; i++) {
        expect(() => m.format(locale)).toThrow(RangeError);
        expect(() => m.format(locale, { useGrouping: false })).toThrow(
          RangeError
        );
        expect(() =>
          formatWithoutOptions('1', locale, 'USD', 2, 'halfExpand')
        ).toThrow(RangeError);
      }
    }
  );

  it('skips canonicalisation on repeat calls with a locale string', () => {
    const spy = vi.spyOn(Intl, 'getCanonicalLocales');
    try {
      const m = Money('1234.5', 'USD');
      const first = m.format('en-x-spy');
      const withOptions = m.format('en-x-spy', { currencyDisplay: 'code' });
      spy.mockClear();
      expect(m.format('en-x-spy')).toBe(first);
      expect(m.format('en-x-spy', { currencyDisplay: 'code' })).toBe(
        withOptions
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it('only memoises canonical tags for locale strings', () => {
    const before = localeTagMemoSize();
    const m = Money('1', 'USD');
    m.format(['en-x-arr'], {});
    m.formatToParts(new Intl.Locale('en-x-obj') as unknown as string);
    expect(localeTagMemoSize()).toBe(before);
    m.format('en-x-str', {});
    expect(localeTagMemoSize()).toBe(Math.min(before + 1, 400));
  });

  it('keeps the formatter cache and the tag memo at most 400 entries', () => {
    const m = Money('1', 'USD');
    for (let i = 0; i < 500; i++) {
      m.format(`en-US-x-f${i}`);
      m.format(`en-US-x-o${i}`, { useGrouping: false });
      expect(formatterCacheSize()).toBeLessThanOrEqual(400);
      expect(localeTagMemoSize()).toBeLessThanOrEqual(400);
    }
    expect(formatterCacheSize()).toBeGreaterThan(0);
    expect(localeTagMemoSize()).toBeGreaterThan(0);
  });
});

describe('Mint#formatter', () => {
  const XB5: Currency = { isoCode: 'XB5', exponent: 1, base: 5 };
  const XFV: Currency = { isoCode: 'XFV', exponent: 1, base: 5 };
  const MODES: RoundingMode[] = [
    'expand',
    'trunc',
    'ceil',
    'floor',
    'halfExpand',
    'halfTrunc',
    'halfCeil',
    'halfFloor',
    'halfEven',
  ];
  const LOCALES = [undefined, 'en-US', 'de-DE', ['fr-FR', 'en-US'], 'ja-JP'];
  const OPTIONS: (CurrencyFormatOptions | undefined)[] = [
    undefined,
    {},
    { currencyDisplay: 'code' },
    { currencyDisplay: 'name', signDisplay: 'always' },
    { signDisplay: 'auto' },
    { roundingMode: 'halfCeil' },
    { roundingMode: 'halfFloor', minimumFractionDigits: 0 },
    { maximumFractionDigits: 1 },
  ];
  const AMOUNTS = ['0', '1234.5', '-0.001', '-0.1', '29.999', '-12.345', '0.3'];

  it('formats exactly like money.format() across locales, options, currencies and modes', () => {
    for (const roundingMode of MODES) {
      const m = new Mint({
        currencies: { USD, JPY, BHD, POPS, XB5, XFV },
        defaultCurrency: USD,
        defaultLocale: 'en-GB',
        roundingMode,
      });
      for (const locales of LOCALES) {
        for (const options of OPTIONS) {
          const fmt = m.formatter(locales, options);
          for (const code of ['USD', 'JPY', 'BHD', 'POPS', 'XB5', 'XFV']) {
            for (const amount of AMOUNTS) {
              const money = m.Money(amount, code);
              expect(fmt(money)).toBe(money.format(locales, options));
            }
          }
        }
      }
    }
  });

  it("applies the Mint's defaults", () => {
    const fmt = mint.formatter();
    expect(fmt(Money('1234.5'))).toBe('$1,234.50');
    expect(fmt(Money('-0.001'))).toBe('$0.00');
    expect(fmt(Money('29.999'))).toBe('$30.00');
    expect(fmt(Money('1', 'POPS'))).toBe('1.00 POPS');
  });

  it('formats Money from another Mint with its own currency', () => {
    const other = new Mint({ currencies: { USD, CAD } });
    const fmt = mint.formatter('en-US');
    expect(fmt(other.Money('5', 'USD'))).toBe('$5.00');
    expect(fmt(other.Money('5', 'CAD'))).toBe('CA$5.00');
  });

  it('validates locales and options when it is created', () => {
    expect(() => mint.formatter('x y')).toThrow(RangeError);
    expect(() => mint.formatter({ currencyDisplay: 'code' } as never)).toThrow(
      TypeError
    );
    expect(() =>
      mint.formatter('en-US', { currencyDisplay: 'bogus' } as never)
    ).toThrow(RangeError);
  });

  it('throws TypeError for anything but Money', () => {
    const fmt = mint.formatter();
    expect(() => fmt('19.99' as never)).toThrow(TypeError);
    expect(() => fmt({ amount: '1', currencyCode: 'USD' } as never)).toThrow(
      TypeError
    );
    // A look-alike with a real currency, which could otherwise be formatted.
    expect(() => fmt({ currency: USD, amount: '1.00' } as never)).toThrow(
      'Expected a Money value'
    );
  });

  it('works when destructured', () => {
    const { formatter } = mint;
    expect(formatter('de-DE')(Money('1234.5'))).toBe(
      Money('1234.5').format('de-DE')
    );
    expect(formatter()(Money('1234.5'))).toBe('$1,234.50');
  });
});

describe('Mint#formatter identity', () => {
  function fresh() {
    return new Mint({ currencies: { USD, JPY }, defaultCurrency: USD });
  }

  it('returns the same function for equal locales and option values', () => {
    const m = fresh();
    expect(m.formatter()).toBe(m.formatter());
    expect(m.formatter('en-US')).toBe(m.formatter('en-US'));
    expect(m.formatter('EN-us')).toBe(m.formatter('en-US'));
    expect(m.formatter('de-DE', { currencyDisplay: 'code' })).toBe(
      m.formatter('de-DE', { currencyDisplay: 'code' })
    );
    expect(
      m.formatter('en-US', { useGrouping: false, currencyDisplay: 'code' })
    ).toBe(
      m.formatter('en-US', { currencyDisplay: 'code', useGrouping: false })
    );
    expect(m.formatter('en-US', { useGrouping: undefined })).toBe(
      m.formatter('en-US')
    );
  });

  it('returns the same function for the default locale spelled out', () => {
    const m = new Mint({
      currencies: { USD },
      defaultCurrency: USD,
      defaultLocale: 'de-DE',
    });
    expect(m.formatter()).toBe(m.formatter('de-DE'));
  });

  it('returns different functions for different settings or Mints', () => {
    const m = fresh();
    const base = m.formatter('en-US');
    expect(m.formatter('de-DE')).not.toBe(base);
    expect(m.formatter('en-US', { currencyDisplay: 'code' })).not.toBe(base);
    expect(m.formatter(['en-US', 'de-DE'])).not.toBe(base);
    expect(fresh().formatter('en-US')).not.toBe(base);
  });

  it('sees options changed after an earlier call', () => {
    const m = fresh();
    const options: CurrencyFormatOptions = { currencyDisplay: 'code' };
    const code = m.formatter('en-US', options);
    options.currencyDisplay = 'name';
    const name = m.formatter('en-US', options);
    expect(name).not.toBe(code);
    expect(code(m.Money('2'))).toMatch(/^USD\s2\.00$/);
    expect(name(m.Money('2'))).toBe('2.00 US dollars');
  });

  it('returns a new function when an option is an object or function', () => {
    const m = fresh();
    const options = {
      maximumFractionDigits: { valueOf: () => 1 },
    } as unknown as CurrencyFormatOptions;
    expect(m.formatter('en-US', options)).not.toBe(
      m.formatter('en-US', options)
    );
  });

  it('checks object-valued options when the formatter is made', () => {
    const m = fresh();
    function display(value: string) {
      return {
        currencyDisplay: { toString: () => value },
      } as unknown as CurrencyFormatOptions;
    }
    expect(() => m.formatter('en-US', display('bogus'))).toThrow(RangeError);
    expect(m.formatter('en-US', display('code'))(m.Money('1'))).toMatch(
      /^USD\s1\.00$/
    );
    expect(() => m.formatter('en-US', display('bogus'))).toThrow(RangeError);
  });

  it('keeps a function in use while one-off formatters pass the cap', () => {
    const m = fresh();
    const inUse = m.formatter('en-US');
    const later: ((money: unknown) => string)[] = [];
    for (let i = 0; i < 500; i++) {
      m.formatter(`en-US-x-f${i}`);
      if (i % 25 === 0) later.push(m.formatter('en-US') as never);
    }
    expect(later.every((format) => format === inUse)).toBe(true);
  });

  it('still throws for invalid settings on every call', () => {
    const m = fresh();
    expect(() => m.formatter('not a locale!')).toThrow(RangeError);
    expect(() => m.formatter('not a locale!')).toThrow(RangeError);
    const bad = { currencyDisplay: 'bogus' } as never;
    expect(() => m.formatter('en-US', bad)).toThrow(RangeError);
    expect(() => m.formatter('en-US', bad)).toThrow(RangeError);
  });
});
