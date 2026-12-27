# Kahmo

A Stellar wallet that does not look like one.

People open their wallet in shops, on buses and in banking halls, and anyone beside them can read the balance. Kahmo is a normal Stellar wallet that wears a disguise. Your USDC are logs in a timber yard, or pearls on the sea bed. The people you pay are customers, or creatures, with made-up names. When you need the real details, you unlock them for a few seconds with your PIN, fingerprint or face.

It also has a private pocket. Payments from the pocket hide who was paid and how much, on the ledger itself, using zero-knowledge proofs.

**This is a testnet project.** The private payment library it uses has not been audited. Do not use it with real money.

## What it does

- Opens a normal Stellar account (`G...`) from a 24 word recovery phrase, or restores one.
- Sends and receives XLM, USDC, EURC and any other Stellar token you add by its code and issuer.
- Shows who made a token and whether they can freeze it or take it back, and warns when a code copies one it knows. Your own names for tokens work in both looks.
- Two disguises, Timber Yard and Deep Sea, each with its own words, drawings and layout. The disguise covers the page, the browser tab and what a screen reader says.
- "Look underneath" shows the real amounts, tokens and addresses for a time you choose.
- The first payment to anyone needs you to check their real address, so a disguise can never hide a swapped one.
- Saves someone from your history in one tap. Your first payment to them still needs their real address checked.
- Backs up your names to a locked file that only a wallet with the same recovery phrase can open.
- A private pocket with its own key: fill it, pay from it privately, receive into it, or take money back out.

## Run it

You need Node 22.12 or newer.

```sh
npm ci
npm run build
npm start
```

Open <http://localhost:4173>. The first start takes a few seconds while the server collects the pool's public events. `http://localhost:4173/health` says `"ready":true` when it is done.

Then:

1. Choose a look and make a new wallet. Write the words down, they are asked for again.
2. Press the button that gets starter nails (or shells). That is 10,000 test XLM.
3. Open **The van** (or **The net**) and set it up. This lists the pocket in the public key registry.
4. Fill it with up to 100, then pay someone privately. They must have set up their own pocket, and they give you the private address from their receive page. To try it alone, add the practice customer from the **Customers** page.

### The practice customer

This is a test account that only receives. Its address is in `apps/wallet/public/practice.json`, so you can compare it on your first payment. While the address there is `null`, the button is hidden. To set one up, make a wallet in Kahmo, set up its pocket, and copy the private address from its receive page into that file. Then build again.

Proofs are made on your own device. On an 8 core laptop a private payment takes about 20 to 40 seconds. On a slow connection moving money took just over a minute.

### Put it online

The site and the history service are one program, so it needs a host that runs Node or a container, not a static one. `Dockerfile` builds it. It listens on port 8080 and keeps its events in `/data`, which can be emptied at any time because the events are collected again. HTTPS is required for fingerprints and for the proofs.

## The two 2026 upgrades it uses

| Upgrade                                                                                                                                                                                | What the pocket uses it for                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Protocol 25: [CAP-74](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0074.md) and [CAP-75](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0075.md) | The pool checks each Groth16 proof with the BN254 host functions, and keeps its notes in Merkle trees hashed with Poseidon2. |
| Protocol 26: [CAP-78](https://github.com/stellar/stellar-protocol/blob/master/core/cap-0078.md)                                                                                        | The pool's contracts keep their stored data alive with the new limited lifetime extension.                                   |

## Contracts on testnet

These were deployed by the [Stellar Private Payments](https://github.com/NethermindEth/stellar-private-payments) project. Kahmo uses them as they are.

| Contract            | Address                                                    |
| ------------------- | ---------------------------------------------------------- |
| XLM privacy pool    | `CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI` |
| Public key registry | `CCBS7EWK4FVHAZ6FFYDHCPCWCWQCXANQFCACVI4R5357KY6NQNWR4EXS` |
| Membership list     | `CC26UWXBC4R4BY6ZYVR4AEMO7B3GFFNACTP4INEFBYY6VBLHC6C5Z2IB` |
| XLM token contract  | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

## What is hidden, and what is not

|                        | On your screen | On the public ledger                                        |
| ---------------------- | -------------- | ----------------------------------------------------------- |
| Normal payment         | Disguised      | Everything can be seen                                      |
| Filling the pocket     | Disguised      | Your account and the amount can be seen                     |
| Paying from the pocket | Disguised      | That the pocket paid can be seen. Who and how much can't    |
| Taking money out       | Disguised      | Your account and the amount can be seen. Which pocket can't |

Filling the pocket with 37.21 and then taking 37.21 out a minute later lets anyone guess. Use round amounts and wait a while.

A disguise fools a glance. It does not fool someone who makes you unlock the app.

## How it is built

| Folder              | What is in it                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/disguise` | Codenames, the wording of both looks, and the check that finds real details in disguised text. Works in any wallet.                   |
| `apps/wallet`       | The wallet. `keys` holds the locked vault, `stellar` payments, `pocket` private payments, `state` what is remembered, `ui` the pages. |
| `services/history`  | Serves the site, and keeps the pool's older public events, because Stellar's own servers only keep about a week.                      |

Some choices worth knowing:

- The recovery phrase and pocket key are locked with a key made from your PIN with Argon2id, and never leave the device.
- Every transaction the private payment library asks to have signed is read first. If it is not exactly what you asked for, it is not signed.
- A payment that lost its connection is looked up before anything is sent again, so it is never paid twice.
- Codenames come from a secret on your device, so nobody can work out an address from a name.

## Tests

```sh
npm run typecheck && npm run lint && npm test   # logic
npm run test:e2e                                # both looks in a real browser: leaks, accessibility, payments
npm run test:testnet                            # normal payments on testnet
npm run test:e2e:testnet                        # the private pocket on testnet, takes a few minutes
```

The browser tests need Chromium once: `npx playwright install chromium`.

## Known limits

- Tokens that exist only as a contract, with no issuer account, can't be added.
- XLM only in the private pocket. The pool takes 1 to 100 XLM at a time and keeps 0.1 XLM of each movement.
- The library stops any proof after 30 seconds, so slow phones may not manage private payments.
- The pocket's first fee money comes from the testnet faucet. Mainnet would need another way that does not link the pocket to you.
- Hiding on the ledger is not hiding from servers. The Stellar server the app talks to can see that one device asks about both your main account and your pocket. A VPN helps.
- Restoring from the phrase brings back the made-up names. Names you typed or picked come back only from a names file, which you save and load in the settings. The list of past private payments is not in it and does not come back. A made-up token name can change if you hold different tokens by then.

## License

Apache-2.0. The private payment library in `apps/wallet/public/spp` is Apache-2.0 with parts under LGPL-3.0; its licence files are kept beside it. Fonts are under the SIL Open Font License.
