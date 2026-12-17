// Smoke-tests the build through the package's own exports map: imports the
// ESM entry, requires the CommonJS entry, and runs a small scenario in each.
// Skips with a message when dist/ hasn't been built; `npm run test:dist`
// builds first.
/* eslint-disable @typescript-eslint/no-unsafe-assignment --
   JSON.parse(), import() and require() return any; the JSDoc casts type them. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

/** @typedef {typeof import('../src/index.ts')} Library */
/** @typedef {{ import: { default: string }, require: { default: string } }} Entry */

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = /** @type {{ name: string, exports: { '.': Entry } }} */ (
  JSON.parse(readFileSync(`${root}package.json`, 'utf8'))
);
const { import: esmEntry, require: cjsEntry } = pkg.exports['.'];
const missing = [esmEntry.default, cjsEntry.default].filter(
  (entry) => !existsSync(`${root}${entry}`)
);

if (missing.length > 0) {
  console.log(
    `Skipping the dist smoke test: ${missing.join(', ')} not built. Run \`npm run test:dist\`.`
  );
} else {
  // Loaded by package name, so the exports map is what resolves each entry.
  const esm = /** @type {Library} */ (await import(pkg.name));
  smoke(esm);
  console.log(`ESM build OK (${esmEntry.default})`);

  const cjs = /** @type {Library} */ (createRequire(import.meta.url)(pkg.name));
  smoke(cjs);
  console.log(`CommonJS build OK (${cjsEntry.default})`);
}

/** @param {Library} library */
function smoke({ Mint, MoneyError, CurrencyMismatchError, isMoney, JPY, USD }) {
  const { Money, fromJSON, sum } = new Mint({
    currencies: { JPY, USD },
    defaultCurrency: USD,
    defaultLocale: 'en-US',
  });
  const total = sum([Money('19.99'), Money('0.01')]);
  assert.equal(total.amount, '20.00');
  assert.equal(total.format(), '$20.00');
  assert.deepEqual(
    total.split(3).map((share) => share.amount),
    ['6.67', '6.67', '6.66']
  );
  assert.equal(total.toMinor(), 2000n);
  assert.ok(fromJSON(total.toJSON()).equals(total));
  assert.ok(isMoney(total));
  assert.throws(
    () => total.add(Money('1', 'JPY')),
    (error) =>
      error instanceof CurrencyMismatchError && error instanceof MoneyError
  );
}
