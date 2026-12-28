# Theme standard

A theme, or skin, is a folder with one `theme.json` and its pictures. It holds words, colours and pictures, and no code. The app checks the rules below when a theme is opened, saved or built, and says what to fix.

## Start

1. Copy a folder here, such as `corner-bakery`, and rename it. Or press **Get one to start from** in the app's marketplace.
2. Change `id` to the new folder name, then change the words, colours and pictures.
3. In the app, open the last tab, then **Marketplace**, then **Open my theme**. Pick `theme.json` and all its pictures together. You see a preview before anything is saved.

Your theme stays on your device. To share it, open a pull request that adds the folder. See [Sharing](#sharing).

## theme.json

| Field                   | What it holds                                                                           |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `id`                    | 3 to 32 small letters, numbers or dashes. The same as the folder name.                  |
| `title`                 | The name on the sign, the browser tab and the lock screen. Up to 24 letters.            |
| `by`                    | Who made it. Up to 40 letters.                                                          |
| `about`                 | One line for the marketplace. Up to 120 letters.                                        |
| `fonts`                 | `bakery`, `poster`, `label`, `stencil` or `chart`. All come with the app.               |
| `stock`                 | How goods are laid out: `shelves`, `rolls` or `packets`.                                |
| `corners`               | `square`, `soft` or `round`.                                                            |
| [`colours`](#colours)   | 12 colours.                                                                             |
| [`labels`](#labels)     | 18 short labels, for buttons and headings. Up to 26 letters each.                       |
| [`nouns`](#nouns)       | 10 words the app puts inside its own sentences. Up to 20 letters each.                  |
| [`actions`](#actions)   | 11 short lines for the history. Up to 32 letters each.                                  |
| [`goods`](#goods)       | 4 goods that stand for the usual tokens.                                                |
| [`more`](#goods)        | 8 spare goods for any other token.                                                      |
| [`kinds`](#goods)       | 4 single words that make more goods out of the spare ones, such as "seeded" or "large". |
| [`pictures`](#pictures) | File names of the other pictures.                                                       |

Every field is needed. An unknown field is refused, so a spelling mistake never goes unnoticed.

### Words

- Letters, numbers, spaces and `, ' . & -`. No links.
- Nothing that gives the app away. Words such as wallet, pay, bank, coin, token and balance are refused, and so are token codes, currency signs and the name Kahmo.
- **A theme can't change a sentence.** Warnings, errors and safety checks are written by the app. A theme only fills in the nouns, so no theme can talk someone out of checking an address.

### Colours

Six digits, such as `#1f4236`.

| Colour                | Used for                                        |
| --------------------- | ----------------------------------------------- |
| `page`, `ink`         | The page and its text                           |
| `card`, `cardInk`     | Slips, fields and plain buttons, and their text |
| `bar`, `barInk`       | The sign at the top and the page buttons        |
| `button`, `buttonInk` | The main button on a page                       |
| `shelf`, `shelfInk`   | Whatever the goods stand on                     |
| `line`                | Edges of fields and buttons                     |
| `warn`                | Mistakes and warnings                           |

Text needs a contrast of 4.5 to 1 with what is behind it, and `line` needs 3 to 1 with both `page` and `card`. `warn` has to be readable on both as well, so make `page` and `card` both light or both dark.

### Labels

| Label                                                 | What it does in the app                                        |
| ----------------------------------------------------- | -------------------------------------------------------------- |
| `home`, `people`, `settings`                          | Pages: home, saved contacts, settings                          |
| `backOffice`                                          | The part of the settings with the recovery phrase and PIN      |
| `stock`, `history`                                    | Headings: what you hold, and what came and went                |
| `send`, `sendTo`, `receive`                           | Send, who to send to, receive                                  |
| `fill`, `takeOut`, `payPrivately`, `receivePrivately` | Put into the private pocket, take out, pay and receive from it |
| `fee`                                                 | The network fee                                                |
| `open`, `lock`                                        | Unlock and lock the app                                        |
| `working`, `done`                                     | On its way, and arrived                                        |

### Nouns

| Noun     | Stands for                            | In the bakery  |
| -------- | ------------------------------------- | -------------- |
| `place`  | This app, or someone else's account   | `bakery`       |
| `person` | A contact                             | `customer`     |
| `number` | An address                            | `order number` |
| `code`   | The PIN or passphrase                 | `till code`    |
| `pocket` | The private pocket                    | `oven`         |
| `cover`  | What hides a private payment          | `tea towel`    |
| `room`   | Room for one kind of token            | `shelf`        |
| `parcel` | Something sent that has to be opened  | `cake box`     |
| `maker`  | Whoever issues a token                | `baker`        |
| `pet`    | The animal that says what needs doing | `cat`          |

Write them in small letters, for one of each. Try them out loud: "This _customer_ has no _shelf_ for these."

### Actions

`sent`, `received`, `opened` (the account was opened by), `filled` and `takenOut` (the private pocket), `paidPrivately`, `receivedPrivately`, `crateSent`, `crateOpened`, `crateTakenBack` (parcels) and `other`.

A name follows `sent`, `received`, `opened`, `paidPrivately`, `crateSent` and `crateOpened`, as in "Baked for Brave Mango".

### Goods

`goods` has `fuel` (what every payment uses a little of), `main`, `second` and `unknown`. Each one, and each of the 8 in `more`, looks like this:

```json
{ "one": "loaf", "many": "loaves", "picture": "loaf.svg" }
```

They are read after a number, as in "20 loaves", so use letters only. No two goods may read the same, because two tokens could then be mixed up.

### Pictures

| Picture                 | Where it shows                                                       |
| ----------------------- | -------------------------------------------------------------------- |
| `icon`                  | The browser tab. Square.                                             |
| `trim`                  | A strip that hangs from the sign and repeats, so the ends must meet. |
| `parcel`                | Something closed, with goods inside                                  |
| `petAsleep`, `petAwake` | The pet                                                              |
| `people`                | 3 to 12 pictures. Each contact gets one.                             |

- SVG is best. Up to 200 KB each, and 1.5 MB for the whole theme. PNG, WebP and JPEG also work.
- An SVG needs a `viewBox` and may only use plain shapes: `svg`, `g`, `path`, `circle`, `ellipse`, `rect`, `line`, `polyline`, `polygon`, `defs`, `linearGradient`, `radialGradient`, `stop`, `clipPath` and `title`.
- No scripts, styles, links, text, embedded images or filters. Set colours with `fill` and `stroke`. If your drawing program asks, export with presentation attributes, not CSS.
- Goods for `shelves` stand on the bottom edge of the picture. Goods for `rolls` are wide and low, about 5 to 2. Goods for `packets` are close to square.

## Sharing

1. Add your folder to `themes`.
2. Run `npm run format`, `npm test` and `npm run build`. Each theme in this folder is checked.
3. Run `npm run dev` and look at your theme on a phone width and a wide screen.
4. Open a pull request with a picture of the home page.

It goes into the marketplace for everyone once it is merged and the site is updated.

Before you send it:

- [ ] It looks like the real thing it copies. Someone glancing at the screen should not look twice.
- [ ] It does not use the name, logo or look of a real company or app.
- [ ] You drew the pictures, or their licence lets you share them under this project's [Apache 2.0 licence](../LICENSE).
