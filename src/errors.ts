export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MoneyError';
  }
}

export class CurrencyMismatchError extends MoneyError {
  constructor(
    readonly left: string,
    readonly right: string
  ) {
    super(`Cannot combine ${left} with ${right}. Convert one of them first.`);
    this.name = 'CurrencyMismatchError';
  }
}

export class MissingCurrencyError extends MoneyError {
  constructor() {
    super('No currency given and the Mint has no defaultCurrency');
    this.name = 'MissingCurrencyError';
  }
}

export class UnknownCurrencyError extends MoneyError {
  /** The code as given when it was a string, otherwise a safe description of it. */
  readonly code: string;

  constructor(code: unknown) {
    super(
      `Unknown currency ${
        typeof code === 'string' && PLAIN_CODE.test(code)
          ? `'${code}'`
          : describeInput(code)
      }`
    );
    this.name = 'UnknownCurrencyError';
    this.code = typeof code === 'string' ? code : describeInput(code);
  }
}

export class UnknownRateError extends MoneyError {
  constructor(
    readonly from: string,
    readonly to: string
  ) {
    super(`No conversion rate known for '${from}' -> '${to}'`);
    this.name = 'UnknownRateError';
  }
}

export class InvalidAmountError extends MoneyError {
  constructor(input: unknown, reason = 'is not a valid decimal amount') {
    super(`${describeInput(input)} ${reason}`);
    this.name = 'InvalidAmountError';
  }
}

export class DivisionByZeroError extends MoneyError {
  constructor() {
    super('Division by zero');
    this.name = 'DivisionByZeroError';
  }
}

export class InvalidAllocationError extends MoneyError {
  constructor(reason: string) {
    super(`Invalid allocation: ${reason}`);
    this.name = 'InvalidAllocationError';
  }
}

const PLAIN_CODE = /^[A-Za-z0-9_]{1,16}$/;
const MAX_DESCRIPTION = 64;
/** Characters JSON.stringify leaves alone that can still break or disguise a message. */
const UNSAFE = /[\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/**
 * Describes untrusted input for an error message, at most 64 characters.
 * Never runs user code (no String() on objects, functions or symbols) and
 * escapes control, line-separator and bidi characters.
 * @internal
 */
export function describeInput(input: unknown): string {
  let text: string;
  if (typeof input === 'string') {
    text = JSON.stringify(input.slice(0, MAX_DESCRIPTION)).replace(
      UNSAFE,
      (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
    );
  } else if (typeof input === 'object' && input !== null) {
    text = Array.isArray(input) ? 'array' : 'object';
  } else if (typeof input === 'function' || typeof input === 'symbol') {
    text = typeof input;
  } else {
    text = String(input);
  }
  return text.length > MAX_DESCRIPTION
    ? `${text.slice(0, MAX_DESCRIPTION - 3)}...`
    : text;
}
