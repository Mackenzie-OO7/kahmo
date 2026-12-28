import { useSkin, useView } from './app.ts';
import { Creature } from './sea/art.tsx';
import { seeded } from './seed.ts';
import { LogBrand } from './timber/art.tsx';

/** A person's own picture: a log brand in the yard, a creature in the sea. */
export function Mark({ address }: { address: string }) {
  const { theme } = useView();
  const skin = useSkin();
  if (skin) {
    const { people } = skin.pictures;
    return <img className="mark" src={people[seeded(address)(people.length)]} alt="" />;
  }
  return theme === 'timber' ? <LogBrand address={address} /> : <Creature address={address} />;
}
