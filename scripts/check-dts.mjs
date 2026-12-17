// Fails if the built type declarations leak internals: a bigdecimal.js import
// or a name marked @internal in the source.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILES = ['dist/index.d.ts', 'dist/index.d.cts'];
const INTERNAL_NAMES = [
  'createMoney',
  'describeInput',
  'formatterCacheSize',
  'localeTagMemoSize',
  'parseScalar',
  'registeredCurrency',
  'resolveCurrency',
];

/**
 * Returns a description of each leak found in a declaration file's text.
 * @param {string} text
 * @returns {string[]}
 */
export function findLeaks(text) {
  const leaks = [];
  if (/\bbigdecimal\.js\b/.test(text)) leaks.push('references bigdecimal.js');
  if (text.includes('@internal')) leaks.push('contains an @internal comment');
  for (const name of INTERNAL_NAMES) {
    if (new RegExp(`\\b${name}\\b`).test(text)) {
      leaks.push(`exposes internal '${name}'`);
    }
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
  console.log('Type declarations expose no internals.');
}

const entry = process.argv.at(1);
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main();
}
