import { useEffect } from 'react';
import type { Chain } from '../abroad/chains.ts';
import { recordOf } from '../abroad/circle.ts';
import { checkTrips, isStuck } from '../abroad/send.ts';
import type { Trip as OneTrip } from '../state/book.ts';
import { useApp, useTheme, useView, type Look } from './app.ts';
import { Say } from './parts.tsx';

/** Where someone on another chain is, in the words of the look that is on. */
export const placeOf = (theme: Look, chain: Chain): string =>
  theme.id === 'real' ? chain.name : chain.place;

/** Asks every few seconds while something is on its way to another chain, and less often once it is stuck. */
export function useTrips(): void {
  const { wallet } = useApp();
  const { book } = useView();
  const going = (book?.trips ?? []).filter(({ there }) => !there);
  const every = !going.length ? 0 : going.every((trip) => isStuck(trip)) ? 60_000 : 5000;
  useEffect(() => {
    if (!every) return;
    const ask = () => void (!document.hidden && checkTrips(wallet).catch(() => undefined));
    ask();
    const timer = setInterval(ask, every);
    document.addEventListener('visibilitychange', ask);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', ask);
    };
  }, [every, wallet]);
}

/** How the newest one is getting on. */
export function Trip() {
  const { book } = useView();
  const { words } = useTheme();
  useTrips();
  const [trip] = book?.trips ?? [];
  const stuck = trip && isStuck(trip);
  return (
    <>
      <Say>
        {trip?.there ? words.abroad.there : stuck ? words.abroad.stuck : words.abroad.going}
      </Say>
      {stuck && <HowToFinish trip={trip} />}
    </>
  );
}

/** Only underneath, because the page it opens is Circle's. */
export function HowToFinish({ trip, as: Tag = 'p' }: { trip: OneTrip; as?: 'p' | 'small' }) {
  const theme = useTheme();
  if (theme.id !== 'real') return null;
  return (
    <Tag>
      Whoever you paid can finish it on their chain. They call receiveMessage on Circle&apos;s
      MessageTransmitterV2 contract with the message and attestation from{' '}
      <a href={recordOf(trip.hash)} target="_blank" rel="noreferrer">
        Circle&apos;s record of this payment
      </a>
      .
    </Tag>
  );
}
