// Retained heap per value: `npm run bench:memory`, which builds first and runs
// `node --expose-gc bench/memory.ts`. Each row keeps COUNT values alive in an
// array and divides the heap growth, measured after full collections, by
// COUNT. The input strings exist before the measurement, so a value that only
// points at its input string is not charged for it.

import Big from 'big.js';
import currency from 'currency.js';
import * as dn from 'dinero.js';
import * as db from 'dinero.js/bigint';
import { USD as USD_BIGINT } from 'dinero.js/bigint/currencies';
import * as v4 from 'money-v4';
import type * as V5 from '../src/index';

const v5 = (await import(
  new URL('../dist/index.js', import.meta.url).href
)) as typeof V5;

const collect = (() => {
  const { gc } = globalThis;
  if (gc === undefined) {
    throw new Error('Run with node --expose-gc (npm run bench:memory does)');
  }
  return gc;
})();

const COUNT = 200_000;
const amounts = Array.from(
  { length: COUNT },
  (_, i) => `${i % 100000}.${String(i % 100).padStart(2, '0')}`
);
const cents = amounts.map((amount) => amount.replace('.', ''));

function heap() {
  collect();
  collect();
  return process.memoryUsage().heapUsed;
}

/** Bytes retained per value made by `make`. */
function retained(make: (index: number) => unknown, count = COUNT) {
  const keep = new Array<unknown>(count);
  const before = heap();
  for (let i = 0; i < count; i++) keep[i] = make(i);
  const after = heap();
  // Read the array after measuring so it stays alive until here.
  if (keep.length !== count) throw new Error('unreachable');
  return Math.round((after - before) / count);
}

const mint = new v5.Mint({
  currencies: { USD: v5.USD },
  defaultCurrency: v5.USD,
});
const mint4 = new v4.Mint({
  currencies: { USD: v4.USD },
  defaultCurrency: v4.USD,
});
const one = mint.Money('1.01');

const rows: [string, number][] = [
  ['@bloombug/money 5', retained((i) => mint.Money(amounts[i]))],
  [
    '@bloombug/money 5, after reading amount',
    retained((i) => {
      const money = mint.Money(amounts[i]);
      if (money.amount !== amounts[i]) throw new Error('unexpected amount');
      return money;
    }),
  ],
  ['@bloombug/money 5, result of add()', retained(() => one.add(one))],
  ['@bloombug/money 5, fromMinor()', retained((i) => mint.fromMinor(i))],
  ['@bloombug/money 4.1.0', retained((i) => mint4.Money(amounts[i], 'USD'))],
  [
    'dinero.js 2.0.2 (number)',
    retained((i) => dn.dinero({ amount: Number(cents[i]), currency: dn.USD })),
  ],
  [
    'dinero.js 2.0.2 (bigint)',
    retained((i) =>
      db.dinero({ amount: BigInt(cents[i]), currency: USD_BIGINT })
    ),
  ],
  ['currency.js 2.0.4', retained((i) => currency(amounts[i]))],
  ['big.js 7.0.1', retained((i) => new Big(amounts[i]))],
  ['number', retained((i) => Number(amounts[i]))],
  [
    'plain object { amount, currencyCode }',
    retained((i) => ({ amount: amounts[i], currencyCode: 'USD' })),
  ],
  [
    'Mint with all ISO 4217 currencies',
    retained(
      () => new v5.Mint({ currencies: v5.currencies, defaultCurrency: v5.USD }),
      2000
    ),
  ],
];

console.log(`Node ${process.version}, ${COUNT.toLocaleString('en-US')} values`);
console.log();
console.log('| Value | Bytes retained each |');
console.log('| --- | ---: |');
for (const [name, bytes] of rows) console.log(`| ${name} | ${bytes} |`);
