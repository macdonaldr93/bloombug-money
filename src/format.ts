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
/** Canonical tags per locale string. Only tags Intl accepted get in: invalid ones throw first. */
const tags = new Map<string, readonly string[]>();

/** Intl accepts any well-formed code (three ASCII letters) and throws RangeError otherwise. */
const WELL_FORMED_CURRENCY = /^[A-Za-z]{3}$/;

/**
 * Returns a cached Intl.NumberFormat for the currency.
 * Throws RangeError for an invalid locale tag, invalid options, or a code Intl can't format.
 */
export function getFormatter(
  locales: Locales,
  currency: string,
  places: number,
  options: CurrencyFormatOptions = {}
): Intl.NumberFormat {
  return cached(canonical(locales), currency, places, options, 'currency');
}

/**
 * format() with a locale string and no options. Keyed on the raw string, so a
 * repeat call is one Map lookup; a miss goes through getFormatter, which
 * validates the tag, so an invalid tag throws RangeError on every call.
 */
export function formatDefault(
  amount: string,
  locale: string,
  currency: string,
  places: number,
  mode: RoundingMode
): string {
  if (!WELL_FORMED_CURRENCY.test(currency)) {
    return formatMoney(
      amount,
      locale,
      currency,
      places,
      withDefaults({}, mode)
    );
  }
  // Shares the formatter cache: a valid tag has no comma and never starts with
  // "[" or "#" like cacheKey()'s keys, so no two calls can share a key.
  return memo(cache, `${locale},${currency},${places},${mode}`, () =>
    getFormatter(locale, currency, places, withDefaults({}, mode))
  ).format(amount as Intl.StringNumericLiteral);
}

/** Formats an exact decimal string; falls back to "<number> <CODE>" when Intl can't format the code. */
export function formatMoney(
  amount: string,
  locales: Locales,
  currency: string,
  places: number,
  options: CurrencyFormatOptions = {}
): string {
  const locs = canonical(locales);
  const value = amount as Intl.StringNumericLiteral;
  if (WELL_FORMED_CURRENCY.test(currency)) {
    return cached(locs, currency, places, options, 'currency').format(value);
  }
  const plain = cached(locs, currency, places, options, 'decimal');
  return `${plain.format(value)} ${currency}`;
}

/** Locales and options checked once, for formatting many amounts. */
export interface PreparedFormat {
  readonly locs: readonly string[];
  readonly options: CurrencyFormatOptions;
}

/**
 * Validates `locales` and `options` now, throwing what format() would throw
 * on every call (TypeError for options in the locales position, RangeError for
 * a bad tag or option), and fills in the display defaults for `mode`.
 */
export function prepareFormat(
  locales: Locales,
  options: CurrencyFormatOptions | undefined,
  mode: RoundingMode
): PreparedFormat {
  const locs = canonical(locales);
  const opts = withDefaults(options, mode);
  // XXX is ISO 4217's "no currency"; this only checks that Intl accepts the options.
  create(locs.length > 0 ? locs : undefined, 'XXX', 2, opts, 'currency');
  return { locs, options: opts };
}

/** formatMoney() for one currency, with the formatter looked up once. */
export function amountFormatter(
  prepared: PreparedFormat,
  currency: string,
  places: number
): (amount: string) => string {
  const { locs, options } = prepared;
  if (WELL_FORMED_CURRENCY.test(currency)) {
    const nf = cached(locs, currency, places, options, 'currency');
    return (amount) => nf.format(amount as Intl.StringNumericLiteral);
  }
  const plain = cached(locs, currency, places, options, 'decimal');
  return (amount) =>
    `${plain.format(amount as Intl.StringNumericLiteral)} ${currency}`;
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
 * Fills in the display defaults: the Intl equivalent of `mode`, so displayed
 * digits are rounded the way round() would, and `signDisplay: 'negative'`, so
 * an amount that rounds to zero never shows as "-$0.00". Explicit options win.
 */
export function withDefaults(
  options: CurrencyFormatOptions | undefined,
  mode: RoundingMode
): CurrencyFormatOptions {
  return {
    ...options,
    roundingMode: options?.roundingMode ?? INTL_ROUNDING_MODES[mode],
    signDisplay: options?.signDisplay ?? 'negative',
  };
}

/**
 * The round() mode matching an Intl roundingMode, for pre-rounding amounts
 * whose minor unit Intl can't express. halfCeil and halfFloor depend on the
 * sign. Undefined for anything Intl itself would reject.
 */
export function fromIntlRoundingMode(
  mode: CurrencyFormatOptions['roundingMode'],
  negative: boolean
): RoundingMode | undefined {
  if (mode === 'halfCeil') return negative ? 'halfDown' : 'halfUp';
  if (mode === 'halfFloor') return negative ? 'halfUp' : 'halfDown';
  return (Object.keys(INTL_ROUNDING_MODES) as RoundingMode[]).find(
    (m) => INTL_ROUNDING_MODES[m] === mode
  );
}

/** @internal Number of cached formatters, for tests. */
export function formatterCacheSize(): number {
  return cache.size;
}

/** @internal Number of memoised canonical locale tags, for tests. */
export function localeTagMemoSize(): number {
  return tags.size;
}

/**
 * Canonical tags, so Intl.Locale objects (which JSON-serialise as {}) and tag
 * casing can't collide in cache keys. Invalid tags throw RangeError, as Intl
 * does. A plain object throws TypeError: it is almost certainly options passed
 * first, which Intl would silently ignore.
 */
function canonical(locales: Locales): readonly string[] {
  // Checked as unknown: JavaScript callers can pass anything here.
  const value: unknown = locales;
  if (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    !(value instanceof Intl.Locale)
  ) {
    throw new TypeError(
      'format() takes (locales, options); pass options as the second argument'
    );
  }
  if (typeof locales === 'string') {
    return memo(tags, locales, () => Intl.getCanonicalLocales(locales));
  }
  return locales === undefined ? [] : Intl.getCanonicalLocales(locales);
}

/** Gets or makes a value; a full map is emptied first, so it never holds more than MAX_CACHE. */
function memo<T>(map: Map<string, T>, key: string, make: () => T): T {
  let value = map.get(key);
  if (value === undefined) {
    // make() runs before the set, so a throw (an invalid tag, say) caches nothing.
    value = make();
    if (map.size >= MAX_CACHE) map.clear();
    map.set(key, value);
  }
  return value;
}

function cached(
  locs: readonly string[],
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  return memo(cache, cacheKey(locs, currency, places, options, style), () =>
    create(locs.length > 0 ? locs : undefined, currency, places, options, style)
  );
}

/**
 * A fixed slot for each option name, given the first time the name is seen.
 * Capped, so option names from untrusted input can't grow it without bound;
 * Intl.NumberFormat has 21 options.
 */
const optionSlots = new Map<string, number>();
const MAX_OPTION_SLOTS = 64;

/**
 * The formatter cache key. Each option name has its own slot, so key order
 * never matters and nothing is sorted. A slot is empty (undefined, which Intl
 * treats as absent), `t`/`f` (boolean), `n<number>` or `s<length>:<string>`;
 * slots are joined with commas. The length prefix means a comma inside a
 * string can't end its slot early, so no two option sets share a key.
 * Non-primitive values, or a name past the slot cap, fall back to a sorted
 * JSON key, which starts with "[" where these start with "#", so the two kinds
 * never collide.
 * @internal Exported for tests.
 */
export function cacheKey(
  locs: readonly string[],
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): string {
  const record = options as Record<string, unknown>;
  const slots: string[] = [];
  for (const name in record) {
    const value = record[name];
    let slot = optionSlots.get(name);
    if (slot === undefined) {
      if (optionSlots.size >= MAX_OPTION_SLOTS) {
        return jsonKey(locs, currency, places, record, style);
      }
      slot = optionSlots.size;
      optionSlots.set(name, slot);
    }
    switch (typeof value) {
      case 'undefined':
        continue;
      case 'boolean':
        slots[slot] = value ? 't' : 'f';
        break;
      case 'number':
        slots[slot] = `n${value}`;
        break;
      case 'string':
        slots[slot] = `s${value.length}:${value}`;
        break;
      case 'bigint':
      case 'function':
      case 'object':
      case 'symbol':
        return jsonKey(locs, currency, places, record, style);
    }
  }
  // Canonical tags and currency codes have no commas, so ',' separates them.
  return `#${style},${currency},${places},${locs.length},${locs.join(',')},${slots.join(',')}`;
}

/** The generic key: undefined options dropped, the rest sorted by name. */
function jsonKey(
  locs: readonly string[],
  currency: string,
  places: number,
  record: Record<string, unknown>,
  style: Style
): string {
  const opts = Object.entries(record)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([style, locs, currency, places, opts]);
}

function create(
  locales: readonly string[] | undefined,
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  const digits =
    options.minimumFractionDigits === undefined &&
    options.maximumFractionDigits === undefined
      ? { minimumFractionDigits: places, maximumFractionDigits: places }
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
