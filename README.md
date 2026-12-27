# Kahmo

A Stellar wallet that does not look like one.

People open their wallet in shops, on buses and in banking halls, and anyone beside them can read the balance. Kahmo is a normal Stellar wallet that wears a disguise. Your USDC are logs in a timber yard, or pearls on the sea bed. The people you pay are customers, or creatures, with made-up names. When you need the real details, you unlock them for a few seconds with your PIN, fingerprint or face.

It also has a private pocket. Payments from the pocket hide who was paid and how much, on the ledger itself, using zero-knowledge proofs.

**Who it is for:** anyone who opens a wallet where other people can see the screen. Think of a trader paying a supplier from a market stall, or someone checking their savings on a bus. Other wallets can hide a balance behind dots, but it is still clearly a "wallet".

**This is a testnet project.** The private payment library it uses has not been audited. Do not use it with real money.

## What it does

- Opens a normal Stellar account (`G...`) from a 24 word recovery phrase, or restores one.
- Sends and receives XLM, USDC, EURC and any other Stellar token you add by its code and issuer.
- Shows who made a token and whether they can freeze it or take it back, and warns when a code copies one it knows. Your own names for tokens work in both looks.
- Two disguises, Timber Yard and Deep Sea, each with its own words, drawings and layout. The disguise covers the page, the browser tab and what a screen reader says.
- "Look underneath" shows the real amounts, tokens and addresses for a time you choose.
- The first payment to anyone needs you to check their real address, so a disguise can never hide a swapped one.
- Saves someone from your history in one tap. Your first payment to them still needs their real address checked.
- Backs up your names to a locked file that only a wallet with the same recovery phrase can open. In Chrome and Edge the file keeps itself up to date.
- Sends money as a scratch card: a sealed crate, or a closed clam. The receiver scratches it to see what is inside, then claims it with their PIN. There is a plain button for anyone who can't scratch.
- A private pocket with its own key: fill it, pay from it privately, receive into it, or take money back out.
```sh
npm ci
npm run build
npm start
```

Open <http://localhost:4173> in Chrome or Edge. The first start takes about 10 seconds while the server collects the pool's public events. `http://localhost:4173/health` says `"ready":true` when it is done.

### Try it alone, in two minutes

1. Choose **Timber Yard** and make a new wallet. Write the words down, they are asked for again.
2. Press **Order a starter load**. That is 10,000 test XLM, shown as nails.
3. Press **Look underneath** and enter your PIN. The same page now shows the real amounts and addresses, then covers itself again.
4. In the **Office**, switch to Deep Sea.

### Send a scratch card and a private payment

This needs a second wallet, so open the same address in a private window and make one there. Call them A and B.

1. In **B**, open **The van** and press **Get the van ready**. It takes about a minute. Do the same in **A**.
2. In **B**, go to the **Yard**, press **Take a delivery**, then **Look underneath**. Copy both addresses. The normal one is for step 3 and the private one is for step 5.
3. In **A**, open **Customers** and save both. Name the normal one `Bee` and the private one `Bee van`, so you can tell them apart. Then press **Write a docket** in the Yard, choose Bee, tick **Seal it in a crate** and send 5 nails. The first time, the wallet asks you to look underneath and check the address.
4. In **B**, a crate is waiting at the gate, folded under a warning because B has not saved A. Open it and scratch the lid.
5. In **A**, open **The van**, load it with 20, then press **Send the van out** and send 5 to Bee van. The proof takes about 20 to 45 seconds on a laptop.
6. In **B**, open **The van** and press **Check the racks again**. The 5 nails are there. Look up the payment on an explorer and neither B nor the amount can be found.

### The practice customer

This is a test account that only receives. Its address is in `apps/wallet/public/practice.json`, so you can compare it on your first payment. While the address there is `null`, as it is now, the button is hidden. To set one up, make a wallet in Kahmo, set up its pocket, and copy the private address from its receive page into that file. Then build again.

Proofs are made on your own device. On an 8 core laptop a private payment has taken between 21 and 43 seconds from pressing the button to arriving. On a slow connection moving money took just over a minute.

### Put it online

The site and the history service are one program, so it needs a host that runs Node or a container, not a static one. `Dockerfile` builds it. It listens on port 8080 and keeps its events in `/data`, which can be emptied at any time because the events are collected again. HTTPS is required for fingerprints and for the proofs.

### Scratch cards

A scratch card is a Stellar [claimable balance](https://developers.stellar.org/docs/build/guides/transactions/claimable-balances). The receiver can claim it at any time, and the sender can take it back after 7 days. Until then it holds 1 XLM of the sender's, which comes back when it is opened. It can carry a token the receiver has not added yet, but they have to add it before they can claim it.

Anyone can send one to anyone, so cards from people you have not saved stay folded away behind a warning.

## Contracts on testnet

These were deployed by the [Stellar Private Payments](https://github.com/NethermindEth/stellar-private-payments) project.

| Contract            | Address                                                    |
| ------------------- | ---------------------------------------------------------- |
| XLM privacy pool    | `CCVQ542UHTVJ7IMRH4A4X5IPPY5FTOHONQLFXBKRAOTSQBIIBW7RR3ZI` |
| Public key registry | `CCBS7EWK4FVHAZ6FFYDHCPCWCWQCXANQFCACVI4R5357KY6NQNWR4EXS` |
| Membership list     | `CC26UWXBC4R4BY6ZYVR4AEMO7B3GFFNACTP4INEFBYY6VBLHC6C5Z2IB` |
| XLM token contract  | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |

### Transactions you can check

These were made by the wallet in its own testnet tests, with wallets made for the test.

| What                                                                     | Transaction                                                                                                               |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Filling the pocket with 20 XLM. Your account and the amount are public   | [`c91bc4a0`](https://stellar.expert/explorer/testnet/tx/c91bc4a06b97725c537b7cc0d10d51da5d837709f45da774f9c4cac96d446fef) |
| A private payment of 5 XLM. Neither the receiver nor the amount is there | [`84f8a867`](https://stellar.expert/explorer/testnet/tx/84f8a8679920902f4c43496d2bcb7f08a269bc1ff8c91736f78c1e9c805160cd) |
| Taking 3 XLM back out                                                    | [`8fa07fc0`](https://stellar.expert/explorer/testnet/tx/8fa07fc0853f0d28113679bcce9a3249c19ef9fb0453475ec56b30fa1c8c86e9) |
| A scratch card sent, with a token the receiver had not added             | [`72162ed7`](https://stellar.expert/explorer/testnet/tx/72162ed77eec720dc201d1b454917079676caa01f25ae2384233d79c04e3b948) |
| The same scratch card opened                                             | [`720f61fc`](https://stellar.expert/explorer/testnet/tx/720f61fce8357b388d5580e51be5c88af195e7be2acebb7e771cb31def7f66c0) |

## What is hidden, and what is not

|                        | On your screen | On the public ledger                                        |
| ---------------------- | -------------- | ----------------------------------------------------------- |
| Normal payment         | Disguised      | Everything can be seen                                      |
| Scratch card           | Disguised      | Everything can be seen, before it is opened too             |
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
npm run test:testnet                            # payments, tokens and scratch cards on testnet
npm run test:e2e:testnet                        # the private pocket on testnet, takes a few minutes
```

The browser tests need Chromium once: `npx playwright install chromium`.

## Known limits

- The spare copy of your names can't update itself in Firefox and Safari, because they don't let a page write to a saved file. There the pet asks again after five new names.
- Tokens that exist only as a contract, with no issuer account, can't be added.
- XLM only in the private pocket. The pool takes 1 to 100 XLM at a time and keeps 0.1 XLM of each movement.
- The library stops any proof after 30 seconds, so slow phones may not manage private payments.
- Hiding on the ledger is not hiding from servers. The Stellar server the app talks to can see that one device asks about both your main account and your pocket. A VPN helps.
- Restoring from the phrase brings back the made-up names. Names you typed or picked come back only from a names file, which you save and load in the settings. The list of past private payments is not in it and does not come back. A made-up token name can change if you hold different tokens by then.
