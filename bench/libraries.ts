import Big from 'big.js';
import currency from 'currency.js';
import * as dn from 'dinero.js';
import * as db from 'dinero.js/bigint';
import { USD as USD_BIGINT } from 'dinero.js/bigint/currencies';
import type * as V5 from '../src/index';
import {
  AMOUNTS,
  CART,
  MARKUP,
  mirror,
  SIZE,
  TAX_RATE,
  type CartLine,
} from './data.ts';

// The current version is loaded from the build, so the numbers describe what
// ships. Run `npm run build` first (`npm run bench` does).
const v5 = (await import(
  new URL('../dist/index.js', import.meta.url).href
)) as typeof V5;

export const SCENARIOS = {
  parse: 'parse 1,000 decimal strings',
  add: 'add 1,000 amounts',
  multiply: 'multiply 1,000 amounts by 1.13, round to cents',
  divide: 'divide 1,000 amounts by 3, round to cents',
  compare: 'compare 1,000 pairs',
  split: 'split 1,000 amounts three ways',
  toMinor: 'convert 1,000 amounts to minor units',
  format: 'format 1,000 amounts, en-US',
  formatLocale: "format 1,000 amounts, de-DE with currencyDisplay: 'code'",
  json: 'JSON round trip of 1,000 amounts',
  cart: '50-line cart: line totals, subtotal, 13% tax, total, all formatted',
} as const;

export type ScenarioId = keyof typeof SCENARIOS;

export interface Operation {
  /** The timed work. */
  run: () => unknown;
  /** Runs the work once and describes the answer, for the cross-check. */
  check: () => string[];
}

export interface Library {
  name: string;
  scenarios: Partial<Record<ScenarioId, Operation>>;
  /** Extra rows for this library, keyed by scenario and then by label. */
  variants?: Partial<Record<ScenarioId, Record<string, Operation>>>;
  /** Scenarios where the library gives a different answer, and why. */
  inexact?: Partial<Record<ScenarioId, string>>;
}

/** Keeps results reachable so the engine can't drop the work. */
let sink: unknown;
export function lastResult() {
  return sink;
}

function op<T>(run: () => T, describe: (result: T) => string[]): Operation {
  return {
    run: () => {
      sink = run();
    },
    check: () => describe(run()),
  };
}

/** Maps `inputs` into one reused array, so every library pays the same for it. */
function each<T, R>(
  inputs: readonly T[],
  fn: (value: T, index: number) => R
): () => R[] {
  const out = new Array<R>(inputs.length);
  return () => {
    for (let i = 0; i < inputs.length; i++) out[i] = fn(inputs[i], i);
    return out;
  };
}

function strings(list: readonly unknown[]) {
  return list.map(String);
}

// Intl formatters for the libraries that leave formatting to the caller. They
// are created once, as a careful caller would.
const enUS = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});
const deCode = new Intl.NumberFormat('de-DE', {
  style: 'currency',
  currency: 'USD',
  currencyDisplay: 'code',
});
type Numeric = `${number}`;

function current(): Library {
  const mint = new v5.Mint({
    currencies: { USD: v5.USD },
    defaultCurrency: v5.USD,
  });
  const { Money, sum, fromJSON, formatter } = mint;
  const values = AMOUNTS.map((amount) => Money(amount));
  function amounts(list: readonly V5.Money[]) {
    return list.map((m) => m.amount);
  }
  function one(m: V5.Money) {
    return [m.amount];
  }
  const de = { currencyDisplay: 'code' } as const;
  function cart(format: (m: V5.Money) => string) {
    return () => {
      const lines = CART.map((line) =>
        Money(line.price).multiply(line.quantity)
      );
      const subtotal = sum(lines);
      const tax = subtotal.multiply(TAX_RATE).round();
      return [...lines, subtotal, tax, subtotal.add(tax)].map(format);
    };
  }
  return {
    name: '@bloombug/money 5',
    scenarios: {
      parse: op(
        each(AMOUNTS, (amount) => Money(amount)),
        amounts
      ),
      add: op(() => {
        let total = values[0];
        for (let i = 1; i < SIZE; i++) total = total.add(values[i]);
        return total;
      }, one),
      multiply: op(
        each(values, (m) => m.multiply(MARKUP).round()),
        amounts
      ),
      divide: op(
        each(values, (m) => m.divide(3).round()),
        amounts
      ),
      compare: op(
        each(values, (m, i) => m.compare(values[mirror(i)])),
        strings
      ),
      split: op(
        each(values, (m) => m.split(3)),
        (list) => list.map((parts) => amounts(parts).join(' '))
      ),
      toMinor: op(
        each(values, (m) => m.toMinor()),
        strings
      ),
      format: op(
        each(values, (m) => m.format()),
        (list) => list
      ),
      formatLocale: op(
        each(values, (m) => m.format('de-DE', de)),
        (list) => list
      ),
      json: op(
        () =>
          (JSON.parse(JSON.stringify(values)) as V5.MoneyV2[]).map(fromJSON),
        amounts
      ),
      cart: op(
        cart((m) => m.format()),
        (list) => list
      ),
    },
    variants: {
      add: { 'sum()': op(() => sum(values), one) },
      format: {
        'formatter()': op(each(values, formatter()), (list) => list),
      },
      formatLocale: {
        'formatter()': op(each(values, formatter('de-DE', de)), (l) => l),
      },
      cart: { 'formatter()': op(cart(formatter()), (list) => list) },
    },
  };
}

// dinero.js takes integer minor units. Every input has two decimal places, so
// dropping the point gives cents; real code would need a proper parser.
function toCents(amount: string) {
  return amount.replace('.', '');
}

function dineroNumber(): Library {
  type D = dn.Dinero<number>;
  function usd(amount: string) {
    return dn.dinero({ amount: Number(toCents(amount)), currency: dn.USD });
  }
  function decimal(d: D) {
    return dn.toDecimal(d);
  }
  function decimals(list: readonly D[]) {
    return list.map(decimal);
  }
  function format(nf: Intl.NumberFormat) {
    return (d: D) =>
      dn.toDecimal(d, ({ value }) => nf.format(value as Numeric));
  }
  const markup = { amount: 113, scale: 2 };
  const taxRate = { amount: 13, scale: 2 };
  const values = AMOUNTS.map(usd);
  return {
    name: 'dinero.js 2.0.2 (number)',
    scenarios: {
      parse: op(each(AMOUNTS, usd), decimals),
      add: op(
        () => {
          let total = values[0];
          for (let i = 1; i < SIZE; i++) total = dn.add(total, values[i]);
          return total;
        },
        (d) => [decimal(d)]
      ),
      multiply: op(
        each(values, (d) =>
          dn.transformScale(dn.multiply(d, markup), 2, dn.halfUp)
        ),
        decimals
      ),
      compare: op(
        each(values, (d, i) => dn.compare(d, values[mirror(i)])),
        strings
      ),
      split: op(
        each(values, (d) => dn.allocate(d, [1, 1, 1])),
        (list) => list.map((parts) => decimals(parts).join(' '))
      ),
      toMinor: op(
        each(values, (d) => dn.toSnapshot(d).amount),
        strings
      ),
      format: op(each(values, format(enUS)), (list) => list),
      formatLocale: op(each(values, format(deCode)), (list) => list),
      json: op(
        () =>
          (
            JSON.parse(JSON.stringify(values)) as dn.DineroSnapshot<number>[]
          ).map((snapshot) => dn.dinero(snapshot)),
        decimals
      ),
      cart: op(
        () => {
          const lines = CART.map((line: CartLine) =>
            dn.multiply(usd(line.price), line.quantity)
          );
          const subtotal = lines.reduce((total, line) => dn.add(total, line));
          const tax = dn.transformScale(
            dn.multiply(subtotal, taxRate),
            2,
            dn.halfUp
          );
          return [...lines, subtotal, tax, dn.add(subtotal, tax)].map(
            format(enUS)
          );
        },
        (list) => list
      ),
    },
  };
}

function dineroBigint(): Library {
  type D = db.Dinero<bigint>;
  function usd(amount: string) {
    return db.dinero({ amount: BigInt(toCents(amount)), currency: USD_BIGINT });
  }
  function decimal(d: D) {
    return db.toDecimal(d);
  }
  function decimals(list: readonly D[]) {
    return list.map(decimal);
  }
  function format(nf: Intl.NumberFormat) {
    return (d: D) =>
      db.toDecimal(d, ({ value }) => nf.format(value as Numeric));
  }
  const markup = { amount: 113n, scale: 2n };
  const taxRate = { amount: 13n, scale: 2n };
  const values = AMOUNTS.map(usd);
  // JSON has no bigint, so the snapshot's bigints travel as strings.
  const bigintFields = new Set(['amount', 'scale', 'base', 'exponent']);
  function replacer(_key: string, value: unknown) {
    return typeof value === 'bigint' ? value.toString() : value;
  }
  function reviver(key: string, value: unknown) {
    return typeof value === 'string' && bigintFields.has(key)
      ? BigInt(value)
      : value;
  }
  return {
    name: 'dinero.js 2.0.2 (bigint)',
    scenarios: {
      parse: op(each(AMOUNTS, usd), decimals),
      add: op(
        () => {
          let total = values[0];
          for (let i = 1; i < SIZE; i++) total = db.add(total, values[i]);
          return total;
        },
        (d) => [decimal(d)]
      ),
      multiply: op(
        each(values, (d) =>
          db.transformScale(db.multiply(d, markup), 2n, db.halfUp)
        ),
        decimals
      ),
      compare: op(
        each(values, (d, i) => db.compare(d, values[mirror(i)])),
        strings
      ),
      split: op(
        each(values, (d) => db.allocate(d, [1n, 1n, 1n])),
        (list) => list.map((parts) => decimals(parts).join(' '))
      ),
      toMinor: op(
        each(values, (d) => db.toSnapshot(d).amount),
        strings
      ),
      format: op(each(values, format(enUS)), (list) => list),
      formatLocale: op(each(values, format(deCode)), (list) => list),
      json: op(
        () =>
          (
            JSON.parse(
              JSON.stringify(values, replacer),
              reviver
            ) as db.DineroSnapshot<bigint>[]
          ).map((snapshot) => db.dinero(snapshot)),
        decimals
      ),
      cart: op(
        () => {
          const lines = CART.map((line) =>
            db.multiply(usd(line.price), BigInt(line.quantity))
          );
          const subtotal = lines.reduce((total, line) => db.add(total, line));
          const tax = db.transformScale(
            db.multiply(subtotal, taxRate),
            2n,
            db.halfUp
          );
          return [...lines, subtotal, tax, db.add(subtotal, tax)].map(
            format(enUS)
          );
        },
        (list) => list
      ),
    },
  };
}

function currencyJs(): Library {
  const values = AMOUNTS.map((amount) => currency(amount));
  function decimals(list: readonly currency[]) {
    return list.map(String);
  }
  return {
    name: 'currency.js 2.0.4',
    scenarios: {
      parse: op(
        each(AMOUNTS, (amount) => currency(amount)),
        decimals
      ),
      add: op(
        () => {
          let total = values[0];
          for (let i = 1; i < SIZE; i++) total = total.add(values[i]);
          return total;
        },
        (c) => [String(c)]
      ),
      // currency.js rounds every result to two decimal places.
      multiply: op(
        each(values, (c) => c.multiply(MARKUP)),
        decimals
      ),
      divide: op(
        each(values, (c) => c.divide(3)),
        decimals
      ),
      compare: op(
        each(values, (c, i) =>
          Math.sign(c.intValue - values[mirror(i)].intValue)
        ),
        strings
      ),
      split: op(
        each(values, (c) => c.distribute(3)),
        (list) => list.map((parts) => decimals(parts).join(' '))
      ),
      toMinor: op(
        each(values, (c) => c.intValue),
        strings
      ),
      format: op(
        each(values, (c) => c.format()),
        (list) => list
      ),
      json: op(
        () =>
          (JSON.parse(JSON.stringify(values)) as number[]).map((value) =>
            currency(value)
          ),
        decimals
      ),
      cart: op(
        () => {
          const lines = CART.map((line) =>
            currency(line.price).multiply(line.quantity)
          );
          const subtotal = lines.reduce((total, line) => total.add(line));
          const tax = subtotal.multiply(TAX_RATE);
          return [...lines, subtotal, tax, subtotal.add(tax)].map((c) =>
            c.format()
          );
        },
        (list) => list
      ),
    },
  };
}

function bigJs(): Library {
  function cents(b: Big) {
    return b.round(2, Big.roundHalfUp);
  }
  function decimals(list: readonly Big[]) {
    return list.map((b) => b.toFixed(2));
  }
  function format(nf: Intl.NumberFormat) {
    return (b: Big) => nf.format(b.toFixed(2) as Numeric);
  }
  // big.js has no allocation, so this is the usual largest-first split.
  function split(b: Big, parts: number) {
    const minor = b.times(100);
    const base = minor.div(parts).round(0, Big.roundDown);
    const rest = minor.minus(base.times(parts)).toNumber();
    return Array.from({ length: parts }, (_, i) =>
      (i < rest ? base.plus(1) : base).div(100)
    );
  }
  const values = AMOUNTS.map((amount) => new Big(amount));
  return {
    name: 'big.js 7.0.1',
    scenarios: {
      parse: op(
        each(AMOUNTS, (amount) => new Big(amount)),
        decimals
      ),
      add: op(
        () => {
          let total = values[0];
          for (let i = 1; i < SIZE; i++) total = total.plus(values[i]);
          return total;
        },
        (b) => [b.toFixed(2)]
      ),
      multiply: op(
        each(values, (b) => cents(b.times(MARKUP))),
        decimals
      ),
      divide: op(
        each(values, (b) => cents(b.div(3))),
        decimals
      ),
      compare: op(
        each(values, (b, i) => b.cmp(values[mirror(i)])),
        strings
      ),
      split: op(
        each(values, (b) => split(b, 3)),
        (list) => list.map((parts) => decimals(parts).join(' '))
      ),
      toMinor: op(
        each(values, (b) => b.times(100).toNumber()),
        strings
      ),
      format: op(each(values, format(enUS)), (list) => list),
      formatLocale: op(each(values, format(deCode)), (list) => list),
      json: op(
        () =>
          (JSON.parse(JSON.stringify(values)) as string[]).map(
            (value) => new Big(value)
          ),
        decimals
      ),
      cart: op(
        () => {
          const lines = CART.map((line) =>
            new Big(line.price).times(line.quantity)
          );
          const subtotal = lines.reduce((total, line) => total.plus(line));
          const tax = cents(subtotal.times(TAX_RATE));
          return [...lines, subtotal, tax, subtotal.plus(tax)].map(
            format(enUS)
          );
        },
        (list) => list
      ),
    },
  };
}

function plainNumber(): Library {
  function cents(x: number) {
    return Math.round(x * 100) / 100;
  }
  function decimals(list: readonly number[]) {
    return list.map((x) => x.toFixed(2));
  }
  function split(x: number, parts: number) {
    const minor = Math.round(x * 100);
    const base = Math.floor(minor / parts);
    const rest = minor - base * parts;
    return Array.from(
      { length: parts },
      (_, i) => (i < rest ? base + 1 : base) / 100
    );
  }
  const values = AMOUNTS.map(Number);
  const markup = Number(MARKUP);
  const taxRate = Number(TAX_RATE);
  return {
    name: 'number + Intl.NumberFormat',
    inexact: {
      multiply:
        'binary floats land just under some half cents, so Math.round rounds them down',
    },
    scenarios: {
      parse: op(each(AMOUNTS, Number), decimals),
      add: op(
        () => {
          let total = values[0];
          for (let i = 1; i < SIZE; i++) total += values[i];
          return total;
        },
        (x) => [x.toFixed(2)]
      ),
      multiply: op(
        each(values, (x) => cents(x * markup)),
        decimals
      ),
      divide: op(
        each(values, (x) => cents(x / 3)),
        decimals
      ),
      compare: op(
        each(values, (x, i) => Math.sign(x - values[mirror(i)])),
        strings
      ),
      split: op(
        each(values, (x) => split(x, 3)),
        (list) => list.map((parts) => decimals(parts).join(' '))
      ),
      toMinor: op(
        each(values, (x) => Math.round(x * 100)),
        strings
      ),
      format: op(
        each(values, (x) => enUS.format(x)),
        (list) => list
      ),
      formatLocale: op(
        each(values, (x) => deCode.format(x)),
        (list) => list
      ),
      json: op(() => JSON.parse(JSON.stringify(values)) as number[], decimals),
      cart: op(
        () => {
          const lines = CART.map((line) => Number(line.price) * line.quantity);
          const subtotal = lines.reduce((total, line) => total + line);
          const tax = cents(subtotal * taxRate);
          return [...lines, subtotal, tax, subtotal + tax].map((x) =>
            enUS.format(x)
          );
        },
        (list) => list
      ),
    },
  };
}

/** The first library is the reference answer for the cross-check. */
export const LIBRARIES: readonly Library[] = [
  current(),
  dineroNumber(),
  dineroBigint(),
  currencyJs(),
  bigJs(),
  plainNumber(),
];
