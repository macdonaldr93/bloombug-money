import type { RoundingMode } from './decimal';

/** Intl.NumberFormat options for money; `style` and `currency` come from the Money. */
export type CurrencyFormatOptions = Omit<
  Intl.NumberFormatOptions,
  'currency' | 'style'
>;
type Locales = string | string[] | undefined;
type Style = 'currency' | 'decimal';

const MAX_CACHE = 200;
const cache = new Map<string, Intl.NumberFormat>();

/** Intl accepts any well-formed code (three ASCII letters) and throws RangeError otherwise. */
const WELL_FORMED_CURRENCY = /^[A-Za-z]{3}$/;

/**
 * Returns a cached Intl.NumberFormat for the currency.
 * Throws RangeError for an invalid locale tag, invalid options, or a code Intl can't format.
 */
export function getFormatter(
  locales: Locales,
  currency: string,
  exponent: number,
  options: CurrencyFormatOptions = {}
): Intl.NumberFormat {
  return cached(canonical(locales), currency, exponent, options, 'currency');
}

/** Formats an exact decimal string; falls back to "<number> <CODE>" when Intl can't format the code. */
export function formatMoney(
  amount: string,
  locales: Locales,
  currency: string,
  exponent: number,
  options: CurrencyFormatOptions = {}
): string {
  const locs = canonical(locales);
  const value = amount as Intl.StringNumericLiteral;
  if (WELL_FORMED_CURRENCY.test(currency)) {
    return cached(locs, currency, exponent, options, 'currency').format(value);
  }
  const plain = cached(locs, currency, exponent, options, 'decimal');
  return `${plain.format(value)} ${currency}`;
}

type IntlRoundingMode = NonNullable<Intl.NumberFormatOptions['roundingMode']>;

const INTL_ROUNDING_MODES: Record<RoundingMode, IntlRoundingMode> = {
  up: 'expand',
  down: 'trunc',
  ceiling: 'ceil',
  floor: 'floor',
  halfUp: 'halfExpand',
  halfDown: 'halfTrunc',
  halfEven: 'halfEven',
};

/**
 * Adds the Intl equivalent of `mode` to `options`, so displayed digits are
 * rounded the way round() would; an explicit `options.roundingMode` wins.
 */
export function withRoundingMode(
  options: CurrencyFormatOptions | undefined,
  mode: RoundingMode
): CurrencyFormatOptions {
  return options?.roundingMode === undefined
    ? { ...options, roundingMode: INTL_ROUNDING_MODES[mode] }
    : options;
}

/** @internal Number of cached formatters, for tests. */
export function formatterCacheSize(): number {
  return cache.size;
}

// Canonicalise so Intl.Locale objects (which JSON-serialise as {}) and tag casing can't collide.
// Invalid tags throw RangeError, as Intl does.
function canonical(locales: Locales): string[] {
  return locales === undefined ? [] : Intl.getCanonicalLocales(locales);
}

function cached(
  locs: string[],
  currency: string,
  exponent: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  // Undefined options are absent to Intl, so drop them; sort so key order doesn't matter.
  const opts = Object.entries(options)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const key = JSON.stringify([style, locs, currency, exponent, opts]);
  let formatter = cache.get(key);
  if (!formatter) {
    formatter = create(
      locs.length ? locs : undefined,
      currency,
      exponent,
      options,
      style
    );
    if (cache.size >= MAX_CACHE) cache.clear();
    cache.set(key, formatter);
  }
  return formatter;
}

function create(
  locales: string[] | undefined,
  currency: string,
  exponent: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  const digits =
    options.minimumFractionDigits === undefined &&
    options.maximumFractionDigits === undefined
      ? { minimumFractionDigits: exponent, maximumFractionDigits: exponent }
      : {};
  const merged: Intl.NumberFormatOptions =
    style === 'currency'
      ? { ...digits, ...options, style, currency }
      : { ...digits, ...options, style };
  try {
    return new Intl.NumberFormat(locales, merged);
  } catch (error) {
    // Older engines lack narrowSymbol.
    if (
      error instanceof RangeError &&
      merged.currencyDisplay === 'narrowSymbol'
    ) {
      return new Intl.NumberFormat(locales, {
        ...merged,
        currencyDisplay: 'symbol',
      });
    }
    throw error;
  }
}
