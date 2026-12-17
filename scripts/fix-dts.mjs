// Rewrites the built type declarations so classes the package entry exports
// with `export type` can't be used as values. The declaration bundler lists
// every class in the value `export { ... }`, even one re-exported as a type,
// so `instanceof Money` would type-check and fail at runtime. `npm run build`
// runs this after tsup and before check-dts.mjs, which fails if it didn't work.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FILES = ['dist/index.d.ts', 'dist/index.d.cts'];
/** Classes the package entry exports with `export type`. */
export const TYPE_ONLY_CLASSES = ['Money'];

/** A top-level `export { ... };` or `export type { ... };`, on one or more lines. */
const VALUES = /^export \{([^}]*)\};?[ \t]*$/m;
const TYPES = /^export type \{([^}]*)\};?[ \t]*$/m;

/**
 * The names in the first export list `pattern` matches, or [] if none.
 * @param {string} text
 * @param {RegExp} pattern
 * @returns {string[]}
 */
function names(text, pattern) {
  const list = pattern.exec(text)?.[1] ?? '';
  return list
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/**
 * The names in the value `export { ... }` list.
 * @param {string} text
 * @returns {string[]}
 */
export function valueExports(text) {
  return names(text, VALUES);
}

/**
 * Moves TYPE_ONLY_CLASSES from the value `export { ... }` list to the
 * `export type { ... }` list, adding that list if there is none.
 * @param {string} text
 * @returns {string}
 */
export function exportClassesAsTypes(text) {
  const values = valueExports(text);
  const moved = TYPE_ONLY_CLASSES.filter((name) => values.includes(name));
  if (moved.length === 0) return text;
  const kept = values.filter((name) => !moved.includes(name));
  const types = [...names(text, TYPES), ...moved].sort().join(', ');
  // Function replacements, so `$` in a name is never read as a pattern.
  let out = text.replace(VALUES, () => `export { ${kept.join(', ')} };`);
  out = TYPES.test(out)
    ? out.replace(TYPES, () => `export type { ${types} };`)
    : `${out.trimEnd()}\nexport type { ${types} };\n`;
  return out;
}

function main() {
  for (const file of FILES) {
    const original = readFileSync(file, 'utf8');
    const text = exportClassesAsTypes(original);
    if (text !== original) writeFileSync(file, text);
  }
}

const entry = process.argv.at(1);
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  main();
}
