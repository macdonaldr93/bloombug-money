// Inputs shared by every library, built once so the benchmarks time only the
// money code. The amounts are deterministic, so every run sees the same data.

/** How many values the per-value scenarios process in one benchmark call. */
export const SIZE = 1000;

/** Decimal strings with two decimal places, from 0.00 to 99999.99. */
export const AMOUNTS: readonly string[] = Array.from(
  { length: SIZE },
  (_, i) => `${(i * 7919) % 100000}.${String((i * 37) % 100).padStart(2, '0')}`
);

/** Each value is compared with the value at the mirrored index. */
export function mirror(index: number) {
  return SIZE - 1 - index;
}

export interface CartLine {
  price: string;
  quantity: number;
}

/** A 50-line cart: a price in major units and a quantity from 1 to 5. */
export const CART: readonly CartLine[] = Array.from({ length: 50 }, (_, i) => ({
  price: `${(i * 37) % 200}.${String((i * 13) % 100).padStart(2, '0')}`,
  quantity: (i % 5) + 1,
}));

export const MARKUP = '1.13';
export const TAX_RATE = '0.13';
