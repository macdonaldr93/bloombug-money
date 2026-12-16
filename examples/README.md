# Examples

- [Getting started](./getting-started): a wallet that takes payments in two
  currencies, converts with fixed rates, adds up a bill in cents and splits
  what's left.

To run one against this checkout instead of the published package, build the
library first:

```shell
yarn install && yarn build
cd examples/getting-started
npm install --no-save ../..
npm start
```
