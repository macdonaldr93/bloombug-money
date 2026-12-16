import { currencies } from './currencies';
import { initGlobalMint } from './globals';

describe('initGlobalMint', () => {
  afterEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).Mint;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).Money;
  });

  it('works without options', () => {
    expect(() => initGlobalMint({ currencies })).not.toThrow();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect(typeof (globalThis as any).Money).toBe('function');
  });
});
