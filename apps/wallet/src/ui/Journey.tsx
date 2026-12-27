import { useView } from './app.ts';
import { Find } from './sea/art.tsx';
import { Truck } from './timber/art.tsx';

const DATE = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

/** What sending looks like: a truck leaving the yard, or something sinking to the bottom. */
export function Journey({ state }: { state: 'going' | 'arrived' | 'stopped' }) {
  const timber = useView().theme === 'timber';
  return (
    <div className={`journey ${state}`} aria-hidden="true">
      {timber ? <Truck /> : <Find goods="xlm" />}
      {timber && state === 'arrived' && <span className="stamp">{DATE.format(new Date())}</span>}
    </div>
  );
}
