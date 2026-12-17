/** A currency: its ISO code and minor unit. */
export interface Currency {
  /** ISO 4217 alphabetic code, e.g. 'USD'. */
  readonly isoCode: string;
  /** Number of minor-unit digits, e.g. 2 for USD, 0 for JPY. */
  readonly exponent: number;
  /** Radix of the minor unit. Defaults to 10. */
  readonly base?: number;
}

export function minorUnitBase(currency: Currency): number {
  return currency.base ?? 10;
}

const places = /*#__PURE__*/ new WeakMap<Currency, number>();

/**
 * Decimal places needed to write one minor unit exactly. `base ** exponent`
 * must factor as 2^a·5^b (Mint checks this); the answer is max(a, b), so it
 * equals the exponent for base 10 and base 5 but is 4 for base 4, exponent 2.
 */
export function decimalPlaces(currency: Currency): number {
  let result = places.get(currency);
  if (result === undefined) {
    let base = minorUnitBase(currency);
    let twos = 0;
    let fives = 0;
    for (; base % 2 === 0; base /= 2) twos++;
    for (; base % 5 === 0; base /= 5) fives++;
    result = Math.max(twos, fives) * currency.exponent;
    places.set(currency, result);
  }
  return result;
}
