// The app module the guide recommends for TypeScript: one name for the
// factory and the type.
import { CAD, Mint, type Money as MoneyType, USD } from '@bloombug/money';

const mint = new Mint({ currencies: { CAD, USD }, defaultCurrency: USD });

export const { Money, fromMinor, fromJSON } = mint;
export type Money = MoneyType;
