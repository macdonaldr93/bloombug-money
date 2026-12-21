import { Lru } from './lru';

describe('Lru', () => {
  it('returns what was set, and undefined for a missing key', () => {
    const lru = new Lru<string, number>(2);
    lru.set('a', 1);
    expect(lru.get('a')).toBe(1);
    expect(lru.get('b')).toBeUndefined();
  });

  it('keeps the max most recently used entries and at most twice max', () => {
    const lru = new Lru<number, number>(3);
    for (let i = 0; i < 100; i++) {
      lru.set(i, i);
      expect(lru.size).toBeLessThanOrEqual(6);
      for (let back = 0; back < 3 && back <= i; back++) {
        expect(lru.get(i - back)).toBe(i - back);
      }
    }
  });

  it('keeps an entry that is used while others pass through', () => {
    const lru = new Lru<string, number>(2);
    lru.set('hot', 0);
    for (let i = 0; i < 50; i++) {
      lru.set(`cold${i}`, i);
      expect(lru.get('hot')).toBe(0);
    }
  });

  it('drops entries not used since the last swap', () => {
    const lru = new Lru<string, number>(2);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.set('c', 3);
    lru.set('d', 4);
    lru.set('e', 5);
    expect(lru.get('a')).toBeUndefined();
    expect(lru.get('b')).toBeUndefined();
    expect(lru.get('d')).toBe(4);
  });

  it('replaces a value without growing, in either generation', () => {
    const lru = new Lru<string, number>(2);
    lru.set('a', 1);
    lru.set('a', 2);
    expect(lru.size).toBe(1);
    expect(lru.get('a')).toBe(2);
    lru.set('b', 3);
    lru.set('c', 4);
    lru.set('a', 5);
    expect(lru.get('a')).toBe(5);
    expect(lru.size).toBe(3);
  });

  it('deletes from either generation', () => {
    const lru = new Lru<string, number>(1);
    lru.set('a', 1);
    lru.set('b', 2);
    lru.delete('a');
    lru.delete('b');
    expect(lru.size).toBe(0);
  });
});
