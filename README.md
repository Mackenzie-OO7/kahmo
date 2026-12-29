# Kahmo

Kahmo is a self-custodial Stellar wallet disguised as something else. You pick a skin, and your screen shows the disguise instead of a wallet.

> **Testnet only.** The private payments library has not been audited. Do not use a recovery phrase that holds real money.

## Why

Sometimes you have to open your wallet in a shop, on a bus or in a queue, and the people around you can see what you are doing. Being seen with crypto can make you a target. CertiK [verified 52 physical attacks](https://www.certik.com/blog/intel3d-wrench-h1-2026) on crypto holders in the first half of 2026, a third more than a year earlier.

Duress PINs and decoy wallets only come into play once someone knows you have a wallet. An attacker who has heard of them knows there may be more behind the one you opened.

Kahmo deals with the step before that. Anyone who looks at your screen, or has possession of your device, does not see a wallet.

Privacy is not just for transactions, it's for usage too. A zero-knowledge payment hides who you paid and how much on the ledger, but not the wallet open on your screen. With Kahmo the wallet looks like something else, and you choose which payments are public and which are private.

## Features

- **Skins.** Timber Yard and Deep Sea each have their own words, drawings and layout. Tokens become goods and contacts get made-up names. The browser tab, app icon and screen reader text change too.
- **Marketplace.** Save more skins, pick one under **My themes**, or open one you made yourself. Your own stays on your device. A skin is only words, colours and pictures, so it can't run code or reword a warning.
- **Look underneath.** Your PIN, fingerprint or face shows the real amounts and addresses for a time you choose. Then they are covered again.
- **A standard account.** A `G...` address with a 24-word recovery phrase, holding XLM, USDC, EURC or any other token with a Stellar issuer.
- **USDC to other chains.** Save someone's address on Base, Ethereum, Arbitrum, OP, Polygon, Avalanche or Arc, and pay them like anyone else. In the skin, each chain is a town. Circle's [CCTP](https://developers.circle.com/cctp) burns the USDC on Stellar and mints it there. The fee is shown first and added on top, so they get at least the amount you typed.
- **Private pocket.** Payments from it hide the receiver and the amount on the ledger, using a zero-knowledge proof made in your browser. It is built on [Stellar Private Payments](https://github.com/NethermindEth/stellar-private-payments), whose contracts check proofs with the functions added in Protocol 25 ([CAP-74](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0074.md), [CAP-75](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0075.md)).
- **Scratch cards (claimable balances).** Send money sealed in a crate or a clam. The receiver scratches it open and claims it. After 7 days you can take back one that was never claimed.
- **Savings goals.** Put USDC aside for something, with a date. You can lock it until then, or keep it open and take it out early.
- **Save as you pay.** Pick a percentage, and that much is added to each USDC payment and put aside. It goes to a goal, or to a pile that opens one day a month.

## How to run

You need Node 22.12 or newer, and Chrome or Edge.

```sh
npm ci
npm run build
npm start
```

Open <http://localhost:4173>, pick a skin and create a wallet. **Order a starter load** gives you 10,000 test XLM, and **Look underneath** shows the real details.

To try a private payment or a claimable balance, make a second wallet in a private window. Private payments need the pocket set up in both.

For the features that use USDC, press **Make room for new goods**, add USDC, then get some from [Circle's faucet](https://faucet.circle.com) (pick Stellar Testnet).

## Adding a skin

A skin is a folder with a `theme.json` and its pictures. The [theme standard](themes/README.md) says what goes in it.

1. Copy a folder in `themes` and make it your own.
2. In the app, open the last tab (**Office** in Timber Yard), then **Marketplace**, then **Open my theme**. It is checked and shown to you before you save it.
3. To share it, open a pull request that adds your folder. Once merged, it is in the marketplace the next time the app is deployed.

## Project structure

| Path                | Contents                                                               |
| ------------------- | ---------------------------------------------------------------------- |
| `packages/disguise` | Skin wording, made-up names, and the checks on skins. No wallet code.  |
| `apps/wallet`       | The wallet: keys, payments, private pocket and pages.                  |
| `themes`            | The marketplace's skins, and the standard for making one.              |
| `services/history`  | Serves the app and keeps the pool's older events for private payments. |

## Testing

```sh
npm run typecheck && npm run lint && npm test
npx playwright install chromium   # once
npm run test:e2e                  # every skin in a real browser
npm run test:testnet              # everything except private payments
npm run test:e2e:testnet          # private payments, takes a few minutes
```

## On testnet

| Transaction               | Hash                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Move 20 XLM to the pocket | [`c91bc4a0`](https://stellar.expert/explorer/testnet/tx/c91bc4a06b97725c537b7cc0d10d51da5d837709f45da774f9c4cac96d446fef) |
| Pay 5 XLM privately       | [`84f8a867`](https://stellar.expert/explorer/testnet/tx/84f8a8679920902f4c43496d2bcb7f08a269bc1ff8c91736f78c1e9c805160cd) |
| Take 3 XLM back out       | [`8fa07fc0`](https://stellar.expert/explorer/testnet/tx/8fa07fc0853f0d28113679bcce9a3249c19ef9fb0453475ec56b30fa1c8c86e9) |
| Send 1.23 USDC to Base    | [`f02bd24b`](https://stellar.expert/explorer/testnet/tx/f02bd24b354e91b83ee7cdf19e66d3571352317a04c16d260f7b89b43df4f64f) |
| It arrives on Base        | [`af5fe3b3`](https://sepolia.basescan.org/tx/0xaf5fe3b31b641bad7c17557938ca56f8281d9c6509735dcb1667cfeb8550902b)          |
| Send a scratch card       | [`72162ed7`](https://stellar.expert/explorer/testnet/tx/72162ed77eec720dc201d1b454917079676caa01f25ae2384233d79c04e3b948) |
| Claim it                  | [`720f61fc`](https://stellar.expert/explorer/testnet/tx/720f61fce8357b388d5580e51be5c88af195e7be2acebb7e771cb31def7f66c0) |
| Start a savings goal      | [`5aeffad7`](https://stellar.expert/explorer/testnet/tx/5aeffad77266cbd9e760087860aec30532cfe6da5bfa325fd0fdb35835aafe52) |
| Pay and save into it      | [`9499b511`](https://stellar.expert/explorer/testnet/tx/9499b511c01094c99e1908b219caf9b22be98e69bd16d82f437804787fd8f1d1) |
| Take the pile back out    | [`2bddd056`](https://stellar.expert/explorer/testnet/tx/2bddd0569e00d0192b365f4412d63a018728827d48a8360edff0cf6b7bd5cf98) |

Private payments use the project's [XLM pool](https://stellar.expert/explorer/testnet/contract/CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI) and [key registry](https://stellar.expert/explorer/testnet/contract/CCBS7EWK4FVHAZ6FFYDHCPCWCWQCXANQFCACVI4R5357KY6NQNWR4EXS), both deployed by Nethermind.

Savings use Loktin's [goals](https://stellar.expert/explorer/testnet/contract/CCJH2IRI7JVZ7JV7J4XLUPVIPVMLG2HB7OBDQC2F3XLPVOVBH3QQVP4Z) and [save as you pay](https://stellar.expert/explorer/testnet/contract/CCUFRRPCCE7YVKTG3FWE2RAW5ACMU7KVACTVKDM452C5QFMABAXQTTCN) contracts.

## Limits (for now)

- USDC can be sent to other chains, but not received from them. These payments are public.
- The pocket holds XLM only, and you can add 1 to 100 XLM at a time.
- Savings hold USDC only, and the amounts are public on the ledger.
