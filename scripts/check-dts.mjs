// Checks the built type declarations and changes nothing: fails if they leak
// internals (a name marked @internal in the source) or still export a
// type-only class as a value, which means fix-dts.mjs didn't apply.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { FILES, TYPE_ONLY_CLASSES, valueExports } from './fix-dts.mjs';

const INTERNAL_NAMES = [
  'createMoney',
  'describeInput',
  'extremeMoney',
  'formatterCacheSize',
  'getFormatter',
  'localeTagMemoSize',
  'parseScalar',
  'registeredCurrency',
  'resolveCurrency',
  'sumMoney',
];

/**
 * Returns a description of each problem found in a declaration file's text.
 * @param {string} text
 * @returns {string[]}
 */
export function findLeaks(text) {
  const leaks = [];
  if (text.includes('@internal')) leaks.push('contains an @internal comment');
  for (const name of INTERNAL_NAMES) {
    if (new RegExp(`\\b${name}\\b`).test(text)) {
      leaks.push(`exposes internal '${name}'`);
    }
  }
  const values = valueExports(text);
  for (const name of TYPE_ONLY_CLASSES) {
    if (values.includes(name))
      leaks.push(`exports type-only '${name}' as a value`);
  }
  return leaks;
}

function main() {
  let failed = false;
  for (const file of FILES) {
    for (const leak of findLeaks(readFileSync(file, 'utf8'))) {
      console.error(`${file} ${leak}`);
      failed = true;
    }
  }
  if (failed) process.exit(1);
  console.log('Type declarations expose no internals or type-only values.');
}

const entry = process.argv.at(1);
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main();
}
