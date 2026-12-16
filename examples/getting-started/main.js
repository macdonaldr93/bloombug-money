const { CAD, USD, Mint, currencies } = require('@bloombug/money');

const { Money, exchange } = new Mint({
  currencies,
  defaultCurrency: USD,
});

exchange.addRate(USD, CAD, 1.26);
exchange.addRate(CAD, USD, 0.74);

let wallet = Money();
console.log(`My wallet has ${wallet.toLocaleString()}`);

const payment1 = Money(1000);
wallet = wallet.add(payment1);
console.log(`+ Received payment of ${payment1.toLocaleString()}`);
console.log(`My wallet has ${wallet.toLocaleString()}`);

const payment2 = Money(2000, CAD);
wallet = wallet.add(payment2);
console.log(`+ Received payment of ${payment2.toLocaleString()}`);
console.log(
  `Converting to USD: ${payment2} -> ${exchange.convert(payment2, USD)}`
);
console.log(`My wallet has ${wallet.toLocaleString()}`);

const spending = Money(1000, CAD);
console.log(`- Spending ${spending.toLocaleString()}`);
console.log(
  `Converting to USD: ${spending.toLocaleString()} -> ${exchange.convert(
    spending,
    USD
  )}`
);
wallet = wallet.subtract(spending);
console.log(`My wallet has ${wallet.toLocaleString()}`);
