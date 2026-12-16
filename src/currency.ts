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
