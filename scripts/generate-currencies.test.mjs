import { describe, expect, it } from 'vitest';
import { parseList, renderModule } from './generate-currencies.mjs';

const entry = (name, code, units) =>
  `<CcyNtry><CtryNm>X</CtryNm><CcyNm>${name}</CcyNm><Ccy>${code}</Ccy><CcyNbr>1</CcyNbr><CcyMnrUnts>${units}</CcyMnrUnts></CcyNtry>`;
const list = (...entries) =>
  `<?xml version="1.0"?><ISO_4217 Pblshd="2026-01-01"><CcyTbl>${entries.join('')}</CcyTbl></ISO_4217>`;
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
      "/** Euro */\nexport const EUR: Currency = { isoCode: 'EUR', exponent: 2 };"
    );
  });
});
