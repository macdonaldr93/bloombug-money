import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Runs every ```js and ```ts block in the docs against the source. Inside a
// block, a line ending in `// => value` asserts the expression equals value,
// and `// throws Name` asserts it throws an error with that name.
//
// A block fenced as ```js no-run (or ```ts no-run) is skipped. Use it only for
// code that needs something the tests don't have, like a database driver.

const root = resolve(__dirname, '..');
const entry = pathToFileURL(join(root, 'src/index.ts')).href;
const files = [
  'README.md',
  'docs/README.md',
  'docs/MIGRATING-v5.md',
  'docs/STORING-MONEY.md',
];

const BLOCK = /^```(js|ts)( no-run)?\n([\s\S]*?)^```$/gm;
const RESULT = /^(\s*)(.+?);?\s*\/\/ => (.+)$/;
const THROWS = /^(\s*)(.+?);?\s*\/\/ throws (\w+)$/;

interface Sample {
  file: string;
  line: number;
  lang: string;
  code: string;
}

function samples(file: string): Sample[] {
  const text = readFileSync(join(root, file), 'utf8');
  return [...text.matchAll(BLOCK)]
    .filter((match) => match[2] !== ' no-run')
    .map((match) => ({
      file,
      line: text.slice(0, match.index).split('\n').length,
      lang: match[1],
      code: match[3],
    }));
}

/** Turns the sample into a module that imports the source and checks its comments. */
function compile(code: string): string {
  const body = code
    .replaceAll(`'@bloombug/money'`, `'${entry}'`)
    .split('\n')
    .map((line) => {
      const throws = THROWS.exec(line);
      if (throws) {
        const [, indent, expr, name] = throws;
        return `${indent}__throws(() => (${expr}), '${name}');`;
      }
      const result = RESULT.exec(line);
      if (result) {
        const [, indent, expr, value] = result;
        return `${indent}__equals(${expr}, ${value});`;
      }
      return line;
    })
    .join('\n');
  return `${body}\n${HELPERS}`;
}

const HELPERS = `
function __normalize(value) {
  // Intl uses no-break spaces in some locales; the docs use plain ones.
  return typeof value === 'string' ? value.replace(/[\\u00a0\\u202f]/g, ' ') : value;
}
function __equals(actual, expected) {
  expect(__normalize(actual)).toEqual(__normalize(expected));
}
function __throws(fn, name) {
  expect(fn).toThrow(expect.objectContaining({ name }));
}
`;

const dir = mkdtempSync(join(tmpdir(), 'money-docs-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe.each(files)('%s', (file) => {
  const list = samples(file);

  it('has code samples', () => {
    expect(list.length).toBeGreaterThan(0);
  });

  it.each(list.map((s) => [`line ${s.line}`, s] as const))(
    'runs the sample at %s',
    async (_, sample) => {
      const path = join(
        dir,
        `${sample.file.replace(/\W/g, '_')}-${sample.line}.${sample.lang}`
      );
      writeFileSync(path, compile(sample.code));
      await expect(import(pathToFileURL(path).href)).resolves.toBeDefined();
    }
  );
});
