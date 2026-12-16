// Keep this aggregate tree-shakeable. Each group's default export is a pure,
// frozen object literal; `import * as` namespaces would be built with
// top-level calls in the bundled output, and object spread counts as a side
// effect, so either would pull every currency into any import of the package.
import historical from './historical';
import iso4217 from './iso-4217';
import nonStandard from './non-standard';

/** Every built-in currency (ISO 4217, historical and non-standard), keyed by code. */
export const currencies = /*#__PURE__*/ Object.freeze(
  /*#__PURE__*/ Object.assign({}, historical, iso4217, nonStandard)
);

export * from './historical';
export * from './iso-4217';
export * from './non-standard';
