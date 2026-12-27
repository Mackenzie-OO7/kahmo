import { useView } from './app.ts';
import { Creature } from './sea/art.tsx';
import { LogBrand } from './timber/art.tsx';

/** A person's own picture: a log brand in the yard, a creature in the sea. */
export function Mark({ address }: { address: string }) {
  return useView().theme === 'timber' ? (
    <LogBrand address={address} />
  ) : (
    <Creature address={address} />
  );
}
