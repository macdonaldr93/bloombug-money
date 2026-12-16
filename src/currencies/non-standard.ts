import type { Currency } from '../currency';

/** Cuban convertible peso */
export const CUC: Currency = /*#__PURE__*/ Object.freeze({
  isoCode: 'CUC',
  exponent: 2,
});
/** Jersey pound */
export const JEP: Currency = /*#__PURE__*/ Object.freeze({
  isoCode: 'JEP',
  exponent: 2,
});
/** Kiribati dollar */
export const KID: Currency = /*#__PURE__*/ Object.freeze({
  isoCode: 'KID',
  exponent: 2,
});
/** No currency */
export const XXX: Currency = /*#__PURE__*/ Object.freeze({
  isoCode: 'XXX',
  exponent: 0,
});

/** Every currency in this group, keyed by code. Not re-exported by `export *`. */
export default /*#__PURE__*/ Object.freeze({ CUC, JEP, KID, XXX });
