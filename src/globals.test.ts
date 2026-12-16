import { currencies } from './currencies';
import { initGlobalMint } from './globals';

describe('initGlobalMint', () => {
  afterEach(() => {
    delete (globalThis as any).Mint;
    delete (globalThis as any).Money;
  });

  it('works without options', () => {
    expect(() => initGlobalMint({ currencies })).not.toThrow();
    expect(typeof (globalThis as any).Money).toBe('function');
  });
});
