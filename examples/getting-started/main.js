import {
  CAD,
  Exchange,
  Mint,
  StaticRateProvider,
  USD,
  currencies,
} from '@bloombug/money';

const { Money, fromMinor, sum, zero } = new Mint({
  currencies,
  defaultCurrency: USD,
});

const exchange = new Exchange(
  new StaticRateProvider({
    USD: { CAD: '1.3542' },
    CAD: { USD: '0.7384' },
  })
);

let wallet = zero();
console.log(`My wallet has ${wallet.format()}`);

const payment1 = Money('1000');
wallet = wallet.add(payment1);
console.log(`+ Received ${payment1.format()}`);
console.log(`My wallet has ${wallet.format()}`);

// Money in another currency has to be converted before it can be added.
const payment2 = Money('2000', CAD);
const payment2InUSD = exchange.convert(payment2, USD).round();
wallet = wallet.add(payment2InUSD);
console.log(`+ Received ${payment2.format()} (${payment2InUSD.format()})`);
console.log(`My wallet has ${wallet.format()}`);

const spending = Money('1000', CAD);
const spendingInUSD = exchange.convert(spending, USD).round();
wallet = wallet.subtract(spendingInUSD);
console.log(`- Spent ${spending.format()} (${spendingInUSD.format()})`);
console.log(`My wallet has ${wallet.format()}`);

// Amounts in cents, like a cart.js line item, come in through fromMinor.
const groceries = [fromMinor(1299), fromMinor(450), fromMinor(2025)];
const bill = sum(groceries);
console.log(`- Groceries came to ${bill.format()}`);
wallet = wallet.subtract(bill);
console.log(`My wallet has ${wallet.format()}`);

// Split the rest three ways without losing a cent.
const shares = wallet.split(3);
console.log(
  `Split three ways: ${shares.map((share) => share.format()).join(', ')}`
);

if (wallet.gt(Money('1000'))) {
  console.log('Still over $1,000.');
}

console.log(`As JSON: ${JSON.stringify(wallet)}`);
