import { findLeaks } from './leaks.ts';
import { tidyName } from './names.ts';
import type { Goods, GoodsKey, Problems, Theme, Words } from './themes.ts';

/** Which drawing goes with a token: one of the usual ones, or a spare by number. */
export type Art = GoodsKey | number;

/** How many spare goods each look has drawings for. */
export const SPARES = 8;

/**
 * Words for spare goods number `slot`. After the first eight the same goods come round
 * again as another kind, such as oak doors, so no two numbers ever read the same.
 */
export function spareGoods(theme: Theme, slot: number): Goods {
  const goods = theme.more[slot % SPARES]!;
  const round = Math.floor(slot / SPARES);
  if (round === 0) return goods;
  const kind = theme.kinds[round - 1] ?? `lot ${round + 1}`;
  return { one: `${kind} ${goods.one}`, many: `${kind} ${goods.many}` };
}

const squash = (text: string): string =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/** Codes that are never part of an ordinary word. */
const CODES = ['xlm', 'usdc', 'eurc', 'usdt'];

/**
 * Checks a name the user typed for a token. It has to start with a letter, because it is
 * shown after a number: "20" and "000 logs" would read as twenty thousand.
 */
export function tidyGoodsName(
  input: string,
  code: string,
): { ok: true; name: string } | { ok: false; problem: 'goodsNameBad' | 'goodsNameTells' } {
  const name = tidyName(input);
  if (!name || !/^\p{L}/u.test(name)) return { ok: false, problem: 'goodsNameBad' };
  const [flat, own] = [squash(name), squash(code)];
  const words = name.split(/[^\p{L}\p{N}]+/u).map(squash);
  const tells =
    findLeaks(name).length > 0 ||
    CODES.some((known) => flat.includes(known)) ||
    words.includes(own) ||
    (own.length > 2 && flat.includes(own));
  return tells ? { ok: false, problem: 'goodsNameTells' } : { ok: true, name };
}

/** The look's sentences mention its nails or shells. This follows when the user renames them. */
export function renameFuel(theme: Theme, fuel: Goods): Theme {
  const { one, many } = theme.goods.xlm;
  const swap = (text: string): string =>
    text.replace(new RegExp(`\\b(?:${many}|${one})\\b`, 'gi'), (found) => {
      const word = found.toLowerCase() === many ? fuel.many : fuel.one;
      return found[0] === found[0]!.toUpperCase() ? word[0]!.toUpperCase() + word.slice(1) : word;
    });
  const all = <T extends object>(from: T): T =>
    Object.fromEntries(
      Object.entries(from).map(([key, value]) => [
        key,
        typeof value === 'string' ? swap(value) : all(value as object),
      ]),
    ) as T;
  return {
    ...theme,
    goods: { ...theme.goods, xlm: fuel },
    words: all<Words>(theme.words),
    problems: all<Problems>(theme.problems),
  };
}
