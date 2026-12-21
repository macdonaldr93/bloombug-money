// Smoke-tests the build through the package's own exports map: imports the
// ESM entry, requires the CommonJS entry, bundles the package for browsers,
// and runs a small scenario in each.
// Then checks the dual-package hazard: where Node can require() ES modules,
// require() and import must share one copy of the library; elsewhere each
// still loads its own build. When require(esm) is on, it reruns itself with
// it turned off so both paths are covered. Skips with a message when dist/
// hasn't been built; `npm run test:dist` builds first.
/* eslint-disable @typescript-eslint/no-unsafe-assignment --
   JSON.parse(), import() and require() return any; the JSDoc casts type them. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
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
  console.error(`${missing.join(', ')} not built. Run \`npm run test:dist\`.`);
  process.exitCode = 1;
} else {
  // Loaded by package name, so the exports map is what resolves each entry.
  const esm = /** @type {Library} */ (await import(pkg.name));
  smoke(esm);
  console.log(`ESM build OK (${esmEntry.default})`);

  const cjs = /** @type {Library} */ (createRequire(import.meta.url)(pkg.name));
  smoke(cjs);
  console.log('require() OK');

  smoke(await bundled());
  console.log('Bundled for browsers OK');

  if (process.features.require_module) {
    // The "module-sync" condition sends require() to the ESM build too.
    assert.ok(cjs.Mint === esm.Mint, 'require() and import loaded two copies');
    shared(esm, cjs);
    console.log('require() and import share one copy');
    execFileSync(
      process.execPath,
      ['--no-experimental-require-module', fileURLToPath(import.meta.url)],
      { stdio: 'inherit' }
    );
  } else {
    assert.ok(cjs.Mint !== esm.Mint, 'require() should load the CJS build');
    const one = new esm.Mint({ currencies: { USD: esm.USD } }).Money(
      '1',
      'USD'
    );
    const two = new cjs.Mint({ currencies: { USD: cjs.USD } }).Money(
      '1',
      'USD'
    );
    assert.throws(() => one.add(two), /Money from another copy/);
    console.log('require() falls back to the CommonJS build');
  }
}

/**
 * The package as a browser bundler resolves it, bundled and minified the way
 * an app would ship it.
 * @returns {Promise<Library>}
 */
async function bundled() {
  const result = await build({
    stdin: { contents: `export * from '${pkg.name}';`, resolveDir: root },
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    write: false,
    logLevel: 'error',
  });
  const code = Buffer.from(result.outputFiles[0].contents).toString('base64');
  const library = /** @type {Library} */ (
    await import(`data:text/javascript;base64,${code}`)
  );
  return library;
}

/**
 * Money made through one copy is accepted by the other.
 * @param {Library} a
 * @param {Library} b
 */
function shared(a, b) {
  const one = new a.Mint({ currencies: { USD: a.USD } }).Money('1', 'USD');
  const { Money } = new b.Mint({ currencies: { JPY: b.JPY, USD: b.USD } });
  const two = Money('2', 'USD');
  assert.ok(a.isMoney(two) && b.isMoney(one));
  assert.equal(one.add(two).amount, '3.00');
  assert.ok(two.subtract(one).equals(one));
  assert.throws(
    () => one.add(Money('1', 'JPY')),
    (error) => error instanceof a.MoneyError && error instanceof b.MoneyError
  );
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
