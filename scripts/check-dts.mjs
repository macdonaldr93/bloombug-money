// Fails if the built type declarations leak internals: a name marked
// @internal in the source. First moves the classes exported as types only
// into the `export type` list, which the declaration bundler doesn't do.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FILES = ['dist/index.d.ts', 'dist/index.d.cts'];
/** Classes the package entry exports with `export type`. */
const TYPE_ONLY_CLASSES = ['Money'];
const INTERNAL_NAMES = [
  'aggregateMoney',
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
  if (text.includes('@internal')) leaks.push('contains an @internal comment');
  for (const name of INTERNAL_NAMES) {
    if (new RegExp(`\\b${name}\\b`).test(text)) {
      leaks.push(`exposes internal '${name}'`);
    }
  }
  return leaks;
}

/**
 * Moves TYPE_ONLY_CLASSES from the final `export { ... }` list to the
 * `export type { ... }` list, so they can't be used as values.
 * @param {string} text
 * @returns {string}
 */
export function exportClassesAsTypes(text) {
  const values = /^export \{ ([^}]*) \};$/m;
  const types = /^export type \{ ([^}]*) \};$/m;
  const valueNames = values.exec(text)?.[1].split(', ') ?? [];
  const moved = TYPE_ONLY_CLASSES.filter((name) => valueNames.includes(name));
  if (moved.length === 0) return text;
  const typeNames = types.exec(text)?.[1].split(', ') ?? [];
  const kept = valueNames.filter((name) => !moved.includes(name));
  const list = [...typeNames, ...moved].sort().join(', ');
  let out = text.replace(values, `export { ${kept.join(', ')} };`);
  out = types.test(out)
    ? out.replace(types, `export type { ${list} };`)
    : `${out.trimEnd()}\nexport type { ${list} };\n`;
  return out;
}

function main() {
  let failed = false;
  for (const file of FILES) {
    const original = readFileSync(file, 'utf8');
    const text = exportClassesAsTypes(original);
    if (text !== original) writeFileSync(file, text);
    for (const leak of findLeaks(text)) {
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
