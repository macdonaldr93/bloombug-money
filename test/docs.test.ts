import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Runs every ```js and ```ts block in the docs against the source. Inside a
// block, a line ending in `// => value` asserts the expression equals value,
// and `// throws Name` asserts it throws an error with that name. Every such
// line must run, so one in an untaken branch or an uncalled callback fails.
//
// A block fenced as ```js no-run (or ```ts no-run) is skipped. Use it only for
// code that needs something the tests don't have, like a database driver.

const root = resolve(__dirname, '..');
const entry = pathToFileURL(join(root, 'src/index.ts')).href;
const files = [
  'README.md',
  'docs/README.md',
  'docs/MIGRATING-v5.md',
  'docs/INTEGRATIONS.md',
];

/** Docs with no runnable samples, checked so one added later doesn't go unrun. */
const PROSE = [
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'bench/README.md',
  'docs/PERFORMANCE.md',
  'docs/REACT.md',
  'docs/_coverpage.md',
  'docs/_sidebar.md',
  'examples/README.md',
];

const BLOCK = /^```(js|ts)( no-run)?\n([\s\S]*?)^```$/gm;
/** `expression; // => value` asserts what the expression gives. */
const RESULT = /;?\s*\/\/ => /;
/** `expression; // throws Name` asserts the name of the error it throws. */
const THROWS = /;?\s*\/\/ throws (?=\w+$)/;

interface Sample {
  file: string;
  line: number;
  lang: string;
  code: string;
  /** The doc line of each assertion, which must run. */
  checks: number[];
}

function blocks(file: string): RegExpExecArray[] {
  return [...readFileSync(join(root, file), 'utf8').matchAll(BLOCK)];
}

function samples(file: string): Sample[] {
  return blocks(file)
    .filter((match) => match[2] !== ' no-run')
    .map((match) => {
      const line = match.input.slice(0, match.index).split('\n').length;
      return { file, line, lang: match[1], ...compile(match[3], line + 1) };
    });
}

/** The code before `marker` in `text`, and the rest after it. */
function split(text: string, marker: RegExp): [string, string] | undefined {
  const match = marker.exec(text);
  if (!match) return undefined;
  return [
    text.slice(0, match.index),
    text.slice(match.index + match[0].length),
  ];
}

/** Turns the sample into a module that imports the source and checks its comments. */
function compile(
  sample: string,
  firstLine: number
): { code: string; checks: number[] } {
  const checks: number[] = [];
  const body = sample
    .replaceAll(`'@bloombug/money'`, `'${entry}'`)
    .split('\n')
    .map((text, index) => {
      const line = firstLine + index;
      const throws = split(text, THROWS);
      const result = split(text, RESULT);
      if (throws) {
        checks.push(line);
        return `__throws(${line}, () => (${throws[0]}), '${throws[1]}');`;
      }
      if (result) {
        checks.push(line);
        return `__equals(${line}, (${result[0]}), (${result[1]}));`;
      }
      return text;
    })
    .join('\n');
  return { code: `${body}\n${HELPERS}`, checks };
}

/** Each sample's assertions record their line here as they run. */
const ran = new Set<number>();
Object.assign(globalThis, { __docsRan: ran });

const HELPERS = `
function __normalize(value) {
  // Intl uses no-break spaces in some locales; the docs use plain ones.
  return typeof value === 'string' ? value.replace(/[\\u00a0\\u202f]/g, ' ') : value;
}
function __equals(line, actual, expected) {
  globalThis.__docsRan.add(line);
  expect(__normalize(actual), \`line \${line}\`).toStrictEqual(__normalize(expected));
}
function __throws(line, fn, name) {
  globalThis.__docsRan.add(line);
  expect(fn, \`line \${line}\`).toThrow(expect.objectContaining({ name }));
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
      writeFileSync(path, sample.code);
      ran.clear();
      await expect(import(pathToFileURL(path).href)).resolves.toBeDefined();
      expect(sample.checks.filter((line) => !ran.has(line))).toEqual([]);
    }
  );
});

describe.each(PROSE)('%s', (file) => {
  it('has no code samples', () => {
    expect(blocks(file)).toEqual([]);
  });
});

it('lists every doc as having samples or as prose', () => {
  const docs = ['.', 'bench', 'docs', 'examples'].flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((name) => name.endsWith('.md'))
      .map((name) => (folder === '.' ? name : `${folder}/${name}`))
  );
  expect(docs.sort()).toEqual([...files, ...PROSE].sort());
});
