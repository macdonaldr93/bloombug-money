import {
  LIBRARIES,
  SCENARIOS,
  type Operation,
  type ScenarioId,
} from './libraries.ts';

// Each scenario first checks that every library gives the reference answer,
// then times them side by side. A library that disagrees fails the run unless
// it is listed as inexact for that scenario, in which case the first wrong
// value is printed. Missing rows mean the library has no such operation.

const RUN = { time: 1000, warmupTime: 200 };

interface Row {
  name: string;
  operation: Operation;
  inexact?: string | undefined;
}

function rows(id: ScenarioId): Row[] {
  return LIBRARIES.flatMap((library) => {
    const main = library.scenarios[id];
    const inexact = library.inexact?.[id];
    const variants = Object.entries(library.variants?.[id] ?? {}).map(
      ([label, operation]) => ({
        name: `${library.name} ${label}`,
        operation,
        inexact,
      })
    );
    return [
      ...(main ? [{ name: library.name, operation: main, inexact }] : []),
      ...variants,
    ];
  });
}

for (const id of Object.keys(SCENARIOS) as ScenarioId[]) {
  test(SCENARIOS[id], { timeout: 600_000 }, async ({ bench, expect }) => {
    const expected = rows(id)[0].operation.check();
    const registrations = rows(id).map(({ name, operation, inexact }) => {
      const actual = operation.check();
      if (inexact === undefined) {
        expect(actual, `${name} disagrees with the reference`).toEqual(
          expected
        );
      } else {
        const at = actual.findIndex((value, i) => value !== expected[i]);
        expect(at, `${name} is listed as inexact but agrees`).not.toBe(-1);
        console.log(
          `${name}: ${inexact}. First difference at #${at}: got ${actual[at]}, expected ${expected[at]}`
        );
      }
      return bench(name, operation.run);
    });
    await bench.compare(...registrations, RUN);
  });
}
