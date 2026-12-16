import { USD } from './currencies';
import * as decimal from './decimal';
import { Mint } from './mint';

// Counts canonical-string builds, to show `amount` is computed lazily and once.
vi.mock('./decimal', async (importOriginal) => {
  const actual = await importOriginal<typeof decimal>();
  return { ...actual, toCanonical: vi.fn(actual.toCanonical) };
});

const { Money } = new Mint({ currencies: { USD }, defaultCurrency: USD });
const toCanonical = vi.mocked(decimal.toCanonical);

describe('Money#amount', () => {
  beforeEach(() => {
    toCanonical.mockClear();
  });

  it('is not computed until it is read', () => {
    Money('19.99').add(Money('0.01'));
    expect(toCanonical).not.toHaveBeenCalled();
  });

  it('is computed on first read and cached after', () => {
    const m = Money('19.99').add(Money('0.01'));
    expect(m.amount).toBe('20.00');
    expect(m.amount).toBe('20.00');
    expect(toCanonical).toHaveBeenCalledOnce();
    expect(Object.isFrozen(m)).toBe(true);
  });
});
