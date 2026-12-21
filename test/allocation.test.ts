import { type AllocationStrategy, BHD, CLF, Mint, type Money } from '../src';
import { amounts } from './helpers';

const { Money: money, sum } = new Mint({ currencies: { BHD, CLF } });

type Shares = Record<AllocationStrategy, string[]>;

interface Case {
  name: string;
  total: [amount: string, currency: string];
  run: (total: Money, strategy: AllocationStrategy) => Money[];
  expected: Shares;
}

function split3(total: Money, strategy: AllocationStrategy) {
  return total.split(3, { strategy });
}
function by(ratios: number[]) {
  return (total: Money, strategy: AllocationStrategy) =>
    total.allocate(ratios, { strategy });
}

const cases: Case[] = [
  {
    name: 'splits 10 BHD three ways',
    total: ['10', 'BHD'],
    run: split3,
    expected: {
      roundRobin: ['3.334', '3.333', '3.333'],
      roundRobinReverse: ['3.333', '3.333', '3.334'],
      nearest: ['3.334', '3.333', '3.333'],
    },
  },
  {
    // Exact shares 0.142857…, 0.571428… and 0.285714…: two fils left over.
    name: 'allocates 1 BHD by 1:4:2',
    total: ['1', 'BHD'],
    run: by([1, 4, 2]),
    expected: {
      roundRobin: ['0.143', '0.572', '0.285'],
      roundRobinReverse: ['0.142', '0.572', '0.286'],
      nearest: ['0.143', '0.571', '0.286'],
    },
  },
  {
    name: 'allocates -1 BHD by 1:4:2',
    total: ['-1', 'BHD'],
    run: by([1, 4, 2]),
    expected: {
      roundRobin: ['-0.143', '-0.572', '-0.285'],
      roundRobinReverse: ['-0.142', '-0.572', '-0.286'],
      nearest: ['-0.143', '-0.571', '-0.286'],
    },
  },
  {
    name: 'gives nothing to a zero ratio',
    total: ['0.001', 'BHD'],
    run: by([0, 1, 1]),
    expected: {
      roundRobin: ['0.000', '0.001', '0.000'],
      roundRobinReverse: ['0.000', '0.000', '0.001'],
      nearest: ['0.000', '0.001', '0.000'],
    },
  },
  {
    name: 'splits 1 CLF three ways',
    total: ['1', 'CLF'],
    run: split3,
    expected: {
      roundRobin: ['0.3334', '0.3333', '0.3333'],
      roundRobinReverse: ['0.3333', '0.3333', '0.3334'],
      nearest: ['0.3334', '0.3333', '0.3333'],
    },
  },
  {
    // Exact shares 0.2857142…, 0.1428571… and 0.5714285…: one unit left over.
    name: 'allocates 1 CLF by 2:1:4',
    total: ['1', 'CLF'],
    run: by([2, 1, 4]),
    expected: {
      roundRobin: ['0.2858', '0.1428', '0.5714'],
      roundRobinReverse: ['0.2857', '0.1428', '0.5715'],
      nearest: ['0.2857', '0.1429', '0.5714'],
    },
  },
];

const strategies: AllocationStrategy[] = [
  'roundRobin',
  'roundRobinReverse',
  'nearest',
];

describe.each(cases)(
  '$name',
  ({ total: [amount, currency], run, expected }) => {
    const total = money(amount, currency);

    it.each(strategies)('with %s', (strategy) => {
      const shares = run(total, strategy);
      expect(amounts(shares)).toEqual(expected[strategy]);
      expect(shares.every((share) => share.currency === total.currency)).toBe(
        true
      );
      expect(sum(shares).equals(total)).toBe(true);
    });
  }
);
