import type { Art, Skin } from '@kahmo/disguise';
import { useSkin, useView } from './app.ts';
import { Find } from './sea/art.tsx';
import { PanelNet } from './sea/basket.tsx';
import { Clam } from './sea/clam.tsx';
import { Rack } from './timber/art.tsx';
import { SealedCrate } from './timber/crate.tsx';
import { BoardStack } from './timber/stack.tsx';

const NAMES = { xlm: 'fuel', usdc: 'main', eurc: 'second', unknown: 'unknown' } as const;

/** A theme's own picture of some goods. */
export const pictureOf = (skin: Skin, art: Art): string =>
  typeof art === 'number'
    ? skin.more[art % skin.more.length]!.picture
    : skin.goods[NAMES[art]].picture;

/** Goods, drawn the way the look that is on draws them. Only the yard shows how many. */
export function Drawing({ goods, amount = 400_000_000n }: { goods: Art; amount?: bigint }) {
  const { theme } = useView();
  const skin = useSkin();
  if (skin) return <img className="load" src={pictureOf(skin, goods)} alt="" />;
  return theme === 'timber' ? <Rack goods={goods} amount={amount} /> : <Find goods={goods} />;
}

const ROW = [1, 2, 3, 4, 5];

/** Something being put aside, as full as it is. `part` runs from 0 to 1. */
export function PutAside({ part, shut }: { part: number; shut: boolean }) {
  const { theme } = useView();
  const skin = useSkin();
  if (skin)
    return (
      <span className="row-of-goods" aria-hidden="true">
        {ROW.map((place) => (
          <img
            key={place}
            className={place <= Math.ceil(part * ROW.length) ? 'load' : 'load to-come'}
            src={pictureOf(skin, 'usdc')}
            alt=""
          />
        ))}
      </span>
    );
  return theme === 'timber' ? (
    <BoardStack part={part} shut={shut} />
  ) : (
    <PanelNet part={part} shut={shut} />
  );
}

/** Something closed, with goods inside. */
export function Parcel() {
  const { theme } = useView();
  const skin = useSkin();
  if (skin) return <img className="parcel" src={skin.pictures.parcel} alt="" />;
  return theme === 'timber' ? <SealedCrate /> : <Clam />;
}
