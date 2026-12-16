import * as historical from './historical';
import * as iso4217 from './iso-4217';
import * as nonStandard from './non-standard';

export const currencies = { ...historical, ...iso4217, ...nonStandard };

export * from './historical';
export * from './iso-4217';
export * from './non-standard';
