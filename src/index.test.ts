import * as api from '.';

describe('public API', () => {
  it.each(['describeInput'])('does not export internal %s', (name) => {
    expect(api).not.toHaveProperty(name);
  });
});
