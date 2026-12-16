import type { Currency } from './currency';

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
  readonly code: string;

  // Accepts a v4 Currency object until B4 removes its callers.
  constructor(currency: Currency | string) {
    const code = typeof currency === 'string' ? currency : currency.isoCode;
    super(`Unknown currency '${code}'`);
    this.code = code;
    this.name = 'UnknownCurrencyError';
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
    super(`${describe(input)} ${reason}`);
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

/** Never calls user code (no String() on objects) and escapes control characters via JSON.stringify. */
function describe(input: unknown): string {
  const text =
    typeof input === 'string'
      ? JSON.stringify(input)
      : typeof input === 'object' && input !== null
        ? Array.isArray(input)
          ? 'array'
          : 'object'
        : String(input);
  return text.length > 64 ? `${text.slice(0, 61)}...` : text;
}

// v4 errors, kept until B4 deletes their callers.
export class MintMissingError extends MoneyError {
  constructor() {
    super('You must provide a Mint context');
    this.name = 'ContextMissingError';
  }
}

export class ExchangeMissingError extends MoneyError {
  constructor() {
    super('You must provide an exchange to convert currencies');
    this.name = 'ExchangeMissingError';
  }
}
