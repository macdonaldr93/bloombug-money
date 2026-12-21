import { assertRoundingMode, type RoundingMode } from './decimal';
import { Lru } from './lru';

/** Intl.NumberFormat options for money; `style` and `currency` come from the Money. */
export type CurrencyFormatOptions = Omit<
  Intl.NumberFormatOptions,
  'currency' | 'style'
>;
type Locales = string | string[] | undefined;
type Style = 'currency' | 'decimal';

const MAX_CACHE = 200;
const cache = /*#__PURE__*/ new Lru<string, Intl.NumberFormat>(MAX_CACHE);
/** Canonical tags per locale string. Only tags Intl accepted get in: invalid ones throw first. */
const canonicalTagCache = /*#__PURE__*/ new Lru<string, readonly string[]>(
  MAX_CACHE
);

/** Intl accepts any well-formed code (three ASCII letters) and throws RangeError otherwise. */
const WELL_FORMED_CURRENCY = /^[A-Za-z]{3}$/;

/**
 * Returns a cached Intl.NumberFormat for the currency.
 * Throws RangeError for an invalid locale tag, invalid options, or a code Intl can't format.
 * @internal Not exported from the package.
 */
export function getFormatter(
  locales: Locales,
  currency: string,
  places: number,
  options: CurrencyFormatOptions = {}
): Intl.NumberFormat {
  return cachedFormatter(
    canonicalTags(locales),
    currency,
    places,
    options,
    'currency'
  );
}

/**
 * format() with a locale string and no options. Keyed on the raw string, so a
 * repeat call is one Map lookup. Only a formatter Intl made is stored, so an
 * invalid tag is never a hit and throws RangeError on every call.
 */
export function formatWithoutOptions(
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
      withDisplayDefaults({}, mode)
    );
  }
  // Shares the formatter cache: a valid tag has no comma and never starts with
  // "[" or "#" like cacheKey()'s keys, so no two calls can share a key.
  return memo(cache, `${locale},${currency},${places},${mode}`, () =>
    getFormatter(locale, currency, places, withDisplayDefaults({}, mode))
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
  const value = amount as Intl.StringNumericLiteral;
  const nf = displayFormatter(
    canonicalTags(locales),
    currency,
    places,
    options
  );
  return WELL_FORMED_CURRENCY.test(currency)
    ? nf.format(value)
    : `${nf.format(value)} ${currency}`;
}

/** formatMoney() as Intl parts; the fallback code is a 'currency' part after a space. */
export function formatMoneyToParts(
  amount: string,
  locales: Locales,
  currency: string,
  places: number,
  options: CurrencyFormatOptions = {}
): Intl.NumberFormatPart[] {
  const value = amount as Intl.StringNumericLiteral;
  const nf = displayFormatter(
    canonicalTags(locales),
    currency,
    places,
    options
  );
  const parts = nf.formatToParts(value);
  if (!WELL_FORMED_CURRENCY.test(currency)) {
    parts.push(
      { type: 'literal', value: ' ' },
      { type: 'currency', value: currency }
    );
  }
  return parts;
}

/**
 * Per currency code, the formatter format() last made with options, then the
 * locale, places and option names and values it was made for. A call with the
 * same names and primitive values in the same order reuses it, so an options
 * object created per call, as in a React render, skips the cache key too.
 */
const remembered = /*#__PURE__*/ new Lru<string, unknown[]>(MAX_CACHE);

/**
 * formatMoney() for a locale string and the caller's options. `opts` is
 * withDisplayDefaults(options), a fresh copy, so mutations are seen.
 */
export function formatWithOptions(
  amount: string,
  locale: string,
  currency: string,
  places: number,
  opts: CurrencyFormatOptions
): string {
  const value = amount as Intl.StringNumericLiteral;
  const record = opts as Record<string, unknown>;
  const seen = rememberedFormatter(currency, locale, places, record);
  if (seen !== undefined) return seen.format(value);
  if (!WELL_FORMED_CURRENCY.test(currency)) {
    return formatMoney(amount, locale, currency, places, opts);
  }
  const nf = cachedFormatter(
    canonicalTags(locale),
    currency,
    places,
    opts,
    'currency'
  );
  remember(currency, [nf, locale, places], record);
  return nf.format(value);
}

/** The formatter remembered for `currency`, if it was made for these exact names and values. */
function rememberedFormatter(
  currency: string,
  locale: string,
  places: number,
  record: Record<string, unknown>
): Intl.NumberFormat | undefined {
  const seen = remembered.get(currency);
  if (seen === undefined) return undefined;
  let i = 3;
  let same = seen[1] === locale && seen[2] === places;
  for (const name in record) {
    if (!same) break;
    same = seen[i] === name && seen[i + 1] === record[name];
    i += 2;
  }
  return same && i === seen.length ? (seen[0] as Intl.NumberFormat) : undefined;
}

/** Remembers `facts` and the option names and values, or forgets the currency when a value could change. */
function remember(
  currency: string,
  facts: unknown[],
  record: Record<string, unknown>
): void {
  for (const name in record) facts.push(name, record[name]);
  if (facts.every((fact, i) => i === 0 || isStable(fact))) {
    remembered.set(currency, facts);
  } else {
    remembered.delete(currency);
  }
}

/** Locales and options checked once, for formatting many amounts. */
export interface PreparedFormat {
  readonly tags: readonly string[];
  readonly options: CurrencyFormatOptions;
  /** Equal for equal tags and option values; undefined when an option isn't a primitive. */
  readonly key: string | undefined;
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
  const tags = canonicalTags(locales);
  const opts = withDisplayDefaults(options, mode);
  // XXX is ISO 4217's "no currency"; this only checks that Intl accepts the
  // options. Cached, so making formatters with the same options is cheap.
  const key = cacheKey(tags, 'XXX', 2, opts, 'currency');
  function make() {
    return createFormatter(
      tags.length > 0 ? tags : undefined,
      'XXX',
      2,
      opts,
      'currency'
    );
  }
  if (key === undefined) make();
  else memo(cache, key, make);
  return { tags, options: opts, key };
}

/** formatMoney() for one currency, with the formatter looked up once. */
export function amountFormatter(
  prepared: PreparedFormat,
  currency: string,
  places: number
): (amount: string) => string {
  const { tags, options } = prepared;
  const nf = displayFormatter(tags, currency, places, options);
  if (WELL_FORMED_CURRENCY.test(currency)) {
    return (amount) => nf.format(amount as Intl.StringNumericLiteral);
  }
  return (amount) =>
    `${nf.format(amount as Intl.StringNumericLiteral)} ${currency}`;
}

/**
 * Fills in the display defaults: the Mint's rounding mode, so displayed digits
 * are rounded the way round() would, and `signDisplay: 'negative'`, so an
 * amount that rounds to zero never shows as "-$0.00". Explicit options win;
 * an unknown `roundingMode` throws InvalidRoundingModeError.
 */
export function withDisplayDefaults(
  options: CurrencyFormatOptions | undefined,
  mode: RoundingMode
): CurrencyFormatOptions {
  const given = options?.roundingMode;
  return {
    ...options,
    roundingMode: given === undefined ? mode : assertRoundingMode(given),
    signDisplay: options?.signDisplay ?? 'negative',
  };
}

/** @internal Number of cached formatters, for tests. */
export function formatterCacheSize(): number {
  return cache.size;
}

/** @internal Number of memoised canonical locale tags, for tests. */
export function localeTagMemoSize(): number {
  return canonicalTagCache.size;
}

/**
 * Canonical tags, so Intl.Locale objects (which JSON-serialise as {}) and tag
 * casing can't collide in cache keys. Invalid tags throw RangeError, as Intl
 * does. A plain object throws TypeError: it is almost certainly options passed
 * first, which Intl would silently ignore.
 */
function canonicalTags(locales: Locales): readonly string[] {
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
    return memo(canonicalTagCache, locales, () =>
      Intl.getCanonicalLocales(locales)
    );
  }
  return locales === undefined ? [] : Intl.getCanonicalLocales(locales);
}

/** Gets or makes a value; make() runs before the set, so a throw (an invalid tag, say) caches nothing. */
function memo<T>(store: Lru<string, T>, key: string, make: () => T): T {
  let value = store.get(key);
  if (value === undefined) {
    value = make();
    store.set(key, value);
  }
  return value;
}

/** The currency-style formatter, or a decimal one for codes Intl can't format. */
function displayFormatter(
  tags: readonly string[],
  currency: string,
  places: number,
  options: CurrencyFormatOptions
): Intl.NumberFormat {
  const style = WELL_FORMED_CURRENCY.test(currency) ? 'currency' : 'decimal';
  return cachedFormatter(tags, currency, places, options, style);
}

function cachedFormatter(
  tags: readonly string[],
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  function make() {
    return createFormatter(
      tags.length > 0 ? tags : undefined,
      currency,
      places,
      options,
      style
    );
  }
  const key = cacheKey(tags, currency, places, options, style);
  return key === undefined ? make() : memo(cache, key, make);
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
 * A name past the slot cap falls back to a sorted JSON key, which starts with
 * "[" where these start with "#", so the two kinds never collide. Undefined,
 * so the formatter is not cached, when a value is not isStable().
 * @internal Exported for tests.
 */
export function cacheKey(
  tags: readonly string[],
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): string | undefined {
  const record = options as Record<string, unknown>;
  const slots: string[] = [];
  for (const name in record) {
    const slot = slotOf(name);
    if (slot === undefined)
      return jsonKey(tags, currency, places, record, style);
    const text = slotText(record[name]);
    if (text === null) return undefined;
    if (text !== undefined) slots[slot] = text;
  }
  // Canonical tags and currency codes have no commas, so ',' separates them.
  return `#${style},${currency},${places},${tags.length},${tags.join(',')},${slots.join(',')}`;
}

/** The slot for option `name`, undefined once the slots are used up. */
function slotOf(name: string): number | undefined {
  let slot = optionSlots.get(name);
  if (slot === undefined && optionSlots.size < MAX_OPTION_SLOTS) {
    slot = optionSlots.size;
    optionSlots.set(name, slot);
  }
  return slot;
}

/** A slot's text: undefined leaves the slot empty, null means the value can't be in a key. */
function slotText(value: unknown): string | undefined | null {
  switch (typeof value) {
    case 'undefined':
      return undefined;
    case 'boolean':
      return value ? 't' : 'f';
    case 'number':
      return `n${value}`;
    case 'string':
      return `s${value.length}:${value}`;
    case 'bigint':
    case 'function':
    case 'object':
    case 'symbol':
      return null;
  }
}

/** The generic key: undefined options dropped, the rest sorted by name. */
function jsonKey(
  tags: readonly string[],
  currency: string,
  places: number,
  record: Record<string, unknown>,
  style: Style
): string | undefined {
  const opts = Object.entries(record).filter(([, v]) => v !== undefined);
  if (!opts.every(([, v]) => isStable(v))) return undefined;
  opts.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify([style, tags, currency, places, opts]);
}

/**
 * True for undefined, booleans, numbers and strings, which Intl reads the
 * same way every time; an object or function is read through valueOf or
 * toString, which can answer differently while it stays the same value.
 */
function isStable(value: unknown): boolean {
  const type = typeof value;
  return (
    type === 'undefined' ||
    type === 'boolean' ||
    type === 'number' ||
    type === 'string'
  );
}

function createFormatter(
  locales: readonly string[] | undefined,
  currency: string,
  places: number,
  options: CurrencyFormatOptions,
  style: Style
): Intl.NumberFormat {
  const digits = fractionDigits(options, places);
  const merged: Intl.NumberFormatOptions =
    style === 'currency'
      ? { ...options, ...digits, style, currency }
      : { ...options, ...digits, style };
  return new Intl.NumberFormat(locales, merged);
}

/**
 * The currency's places as fraction digits, with a bound the caller gave
 * kept and the other one widened to fit it, as Intl does with its own
 * defaults. A non-number bound is left to Intl.
 */
function fractionDigits(
  options: CurrencyFormatOptions,
  places: number
): Intl.NumberFormatOptions {
  const min: unknown = options.minimumFractionDigits;
  const max: unknown = options.maximumFractionDigits;
  if (min === undefined && max === undefined) {
    return { minimumFractionDigits: places, maximumFractionDigits: places };
  }
  if (max === undefined && typeof min === 'number') {
    return { maximumFractionDigits: Math.max(min, places) };
  }
  if (min === undefined && typeof max === 'number') {
    return { minimumFractionDigits: Math.min(max, places) };
  }
  return {};
}
