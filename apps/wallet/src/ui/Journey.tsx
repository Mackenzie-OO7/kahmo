import { useSkin, useView } from './app.ts';
import { Parcel } from './Drawing.tsx';
import { Find } from './sea/art.tsx';
import { Truck } from './timber/art.tsx';

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** What sending looks like: a truck leaving the yard, something sinking, or a parcel going. */
export function Journey({ state }: { state: 'going' | 'arrived' | 'stopped' }) {
  const timber = useView().theme === 'timber';
  const skin = useSkin();
  return (
    <div className={`journey ${state}`} aria-hidden="true">
      {skin ? <Parcel /> : timber ? <Truck /> : <Find goods="xlm" />}
      {timber && state === 'arrived' && <span className="stamp">{DATE.format(new Date())}</span>}
    </div>
  );
}
