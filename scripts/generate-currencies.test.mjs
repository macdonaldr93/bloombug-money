import { describe, expect, it } from 'vitest';
import {
  assertNothingDropped,
  exportedCodes,
  parseList,
  renderModule,
} from './generate-currencies.mjs';

/**
 * @param {string} name
 * @param {string} code
 * @param {string} units
 */
const entry = (name, code, units) =>
  `<CcyNtry><CtryNm>X</CtryNm><CcyNm>${name}</CcyNm><Ccy>${code}</Ccy><CcyNbr>1</CcyNbr><CcyMnrUnts>${units}</CcyMnrUnts></CcyNtry>`;
/** @param {string[]} entries */
const list = (...entries) =>
  `<?xml version="1.0"?><ISO_4217 Pblshd="2026-01-01"><CcyTbl>${entries.join('')}</CcyTbl></ISO_4217>`;
/** @param {string} xml */
const parse = (xml) => parseList(xml, { minCurrencies: 0 });

describe('parseList', () => {
  it('reads the publication date and sorts by code', () => {
    const { published, currencies } = parse(
      list(entry('Yen', 'JPY', '0'), entry('Dollar', 'AUD', '2'))
    );

    expect(published).toBe('2026-01-01');
    expect(currencies.map((c) => c.code)).toEqual(['AUD', 'JPY']);
  });

  it('skips codes without minor units and entries without a currency', () => {
    const noCurrency =
      '<CcyNtry><CtryNm>ANTARCTICA</CtryNm><CcyNm>No universal currency</CcyNm></CcyNtry>';
    const { currencies } = parse(
      list(entry('Gold', 'XAU', 'N.A.'), noCurrency, entry('Euro', 'EUR', '2'))
    );

    expect(currencies.map((c) => c.code)).toEqual(['EUR']);
  });

  it('keeps one entry per code', () => {
    const { currencies } = parse(
      list(entry('Euro', 'EUR', '2'), entry('Euro', 'EUR', '2'))
    );

    expect(currencies).toHaveLength(1);
  });

  it('decodes entities and strips unsafe characters from names', () => {
    const { currencies } = parse(
      list(entry('Bolívar &amp; Co */ &lt;x&gt;', 'VES', '2'))
    );

    expect(currencies[0].name).toBe('Bolívar  Co  x');
  });

  it('rejects a malformed code', () => {
    expect(() => parse(list(entry('Bad', "X'; ", '2')))).toThrow(
      'Unexpected currency code'
    );
  });

  it('rejects malformed minor units', () => {
    expect(() => parse(list(entry('Bad', 'USD', '10')))).toThrow(
      'Unexpected minor units for USD'
    );
  });

  it('rejects a code that reappears with different minor units', () => {
    expect(() =>
      parse(list(entry('Euro', 'EUR', '2'), entry('Euro', 'EUR', '3')))
    ).toThrow('Conflicting minor units for EUR');
  });

  it('does not echo raw network text in errors', () => {
    expect(() => parse(list(entry('Bad', 'X\n::error::pwned', '2')))).toThrow(
      /^Unexpected currency code: "X\\n::error::pwned"$/
    );
    expect(() => parse(list(entry('Bad', 'USD', '1\n::error::pwned')))).toThrow(
      /^Unexpected minor units for USD: "1\\n::error::pwned"$/
    );
  });

  it('rejects an entry whose currency code cannot be parsed', () => {
    const attr =
      '<CcyNtry><CcyNm>Euro</CcyNm><Ccy x="1">EUR</Ccy><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>';
    const cdata =
      '<CcyNtry><CcyNm>Euro</CcyNm><Ccy><![CDATA[EUR]]></Ccy><CcyMnrUnts>2</CcyMnrUnts></CcyNtry>';

    expect(() => parse(list(attr))).toThrow(
      'Unparseable currency code in entry'
    );
    expect(() => parse(list(cdata))).toThrow(
      'Unparseable currency code in entry'
    );
  });

  it('rejects an unterminated entry', () => {
    expect(() =>
      parse(list(entry('Euro', 'EUR', '2'), '<CcyNtry><Ccy>USD</Ccy>'))
    ).toThrow('Malformed ISO 4217 list: unterminated entry');
  });

  // These inputs took 50 s and over two minutes with the old backtracking
  // regexes, and a few milliseconds now. The timeout catches a regression
  // without failing on a loaded machine, so there's no wall-clock assertion.
  it('fails fast on many unterminated entries', { timeout: 5000 }, () => {
    expect(() => parse(list('<CcyNtry>'.repeat(222000)))).toThrow(
      'unterminated entry'
    );
  });

  it('parses a pathological name quickly', { timeout: 5000 }, () => {
    const hostile = `<CcyNtry><Ccy>EUR</Ccy><CcyMnrUnts>2</CcyMnrUnts>${'<CcyNm'.repeat(330000)}</CcyNtry>`;
    const { currencies } = parse(list(hostile));

    expect(currencies).toEqual([{ code: 'EUR', exponent: 2, name: '' }]);
  });

  it('refuses a suspiciously short list by default', () => {
    expect(() => parseList(list(entry('Euro', 'EUR', '2')))).toThrow(
      'Only 1 currencies parsed'
    );
  });
});

describe('renderModule', () => {
  it('renders one typed export per currency', () => {
    const output = renderModule('2026-01-01', [
      { code: 'EUR', exponent: 2, name: 'Euro' },
    ]);

    expect(output).toContain('list published 2026-01-01');
    expect(output).toContain(
      "/** Euro */\nexport const EUR: Currency = /*#__PURE__*/ Object.freeze({\n  isoCode: 'EUR',\n  exponent: 2,\n});"
    );
  });

  it('renders a pure default export grouping every currency', () => {
    const output = renderModule('2026-01-01', [
      { code: 'EUR', exponent: 2, name: 'Euro' },
      { code: 'USD', exponent: 2, name: 'US Dollar' },
    ]);

    expect(output).toContain(
      'export default /*#__PURE__*/ Object.freeze({\n  EUR,\n  USD,\n});'
    );
  });
});

describe('assertNothingDropped', () => {
  /** @param {string[]} codes */
  const module = (...codes) =>
    renderModule(
      '2026-01-01',
      codes.map((code) => ({ code, exponent: 2, name: code }))
    );
  /** @param {string[]} codes */
  const currencies = (...codes) =>
    codes.map((code) => ({ code, exponent: 2, name: code }));

  it('reads the exported codes of a currency module', () => {
    expect(exportedCodes(module('EUR', 'USD'))).toEqual(['EUR', 'USD']);
  });

  it('allows adding codes and dropping ones already in historical.ts', () => {
    expect(() => {
      assertNothingDropped(
        module('ANG', 'USD'),
        module('ANG'),
        currencies('USD', 'XCG')
      );
    }).not.toThrow();
  });

  it('refuses to drop an exported code that is not in historical.ts', () => {
    expect(() => {
      assertNothingDropped(
        module('HRK', 'SLL', 'USD'),
        module('ANG'),
        currencies('USD')
      );
    }).toThrow(
      'HRK, SLL are no longer in the ISO 4217 list. Move them to src/currencies/historical.ts first'
    );
  });
});
