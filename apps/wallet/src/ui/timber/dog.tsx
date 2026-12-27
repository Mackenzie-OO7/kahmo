import type { Need } from '../../state/pet.ts';

export type Mood = Need['kind'] | 'asleep';

/** The dog's head, drawn around the top of its neck and looking right. */
function Head(props: {
  x: number;
  y: number;
  turn: number;
  look?: 'plain' | 'asleep' | 'alert' | 'cross';
}) {
  const { x, y, turn, look = 'plain' } = props;
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path
        className="coat"
        d="M-15 8C-18 -5 -11 -17 2 -18C11 -18.500 16 -14 19 -8L31 -4.500C35 -3 35.500 3 32 5L18 8.500C12 15 -6 18 -15 8Z"
      />
      <path
        className="pale"
        d="M31 -3C34 -2 34.500 3 31.500 4.500L18 8C15 11 10 13 5 13C10 8 17 2 31 -3Z"
      />
      <path className="line" d="M32 5L18 8.500" />
      {look === 'cross' && (
        <>
          <path className="teeth" d="M32 4L14 8L16 2.500L30 -0.500Z" />
          <path
            className="line fine"
            d="M19 2L20 6.500M23 1L24 5.500M27 0L28 4.800M16 2.500L30 -0.500"
          />
          <path className="line" d="M7 -13.500L17 -9.500M23 -5.500L26 -2.500" />
        </>
      )}
      <path
        className="dark"
        d={
          look === 'alert'
            ? 'M-9 -12C-13 -20 -13 -27 -10 -32C-3 -29 3 -22 4 -14C0 -11 -5 -10 -9 -12Z'
            : 'M-8 -14C-17 -13 -22 0 -18 11C-10 11 -3 1 0 -13C-2 -16 -5 -16 -8 -14Z'
        }
      />
      <path className="nose" d="M29 -6.500C33 -7 35.500 -5 35 -2.500C33 -1 30 -2 29 -4Z" />
      {look === 'asleep' ? (
        <path className="line" d="M9 -7C11 -5 14 -5 16 -7" />
      ) : (
        <circle className="nose" cx="12.500" cy={look === 'cross' ? -6.5 : -7} r="1.900" />
      )}
    </g>
  );
}

const Collar = ({ d }: { d: string }) => <path className="collar" d={d} />;

/** Up on its haunches. */
const Sitting = () => (
  <>
    <path className="dark" d="M30 85C18 88 9 82 7 71C14 76 22 77 32 74Z" />
    <path
      className="coat"
      d="M52 34C42 44 31 57 27 72C24 85 29 91 40 91H72C72 86 68 84.500 63 84.500L64 66C70 59 72 48 70 36Z"
    />
    <path className="dark" d="M52 34C42 44 31 57 27.500 71C38 66 49 55 57 42Z" />
    <path
      className="coat"
      d="M60 58C61 70 60 80 60 91H76C76 86 73 84.500 69 84.500C70 74 71 64 70 52Z"
    />
    <path className="line" d="M55 90C60 76 51 64 38 69" />
    <path className="line" d="M69 88V91M73 88.500V91" />
  </>
);

/** On four legs. `stiff` holds the tail straight out behind. */
const Standing = ({ stiff }: { stiff?: boolean }) => (
  <>
    <path
      className="dark"
      d={
        stiff
          ? 'M27 50C18 48 9 45 1 40C2 47 13 56 26 58Z'
          : 'M26 50C15 45 11 33 16 21C20 32 25 40 33 46Z'
      }
    />
    <path className="far" d="M34 62L30 74L33 91H41L39 75L45 64ZM70 62L71 91H79L78 62Z" />
    <path
      className="coat"
      d="M26 48C36 42 62 44 76 38C86 42 88 56 82 66C80 72 80 82 81 86C84 87 86 89 86 91H73C73 82 72 74 68 69C58 71 50 69 45 66C40 74 38 78 39 85C42 86 44 88 44 91H31C31 84 30 78 27 73C21 64 21 54 26 48Z"
    />
    <path
      className="dark"
      d="M26 48C36 42 62 44 76 38C74 50 62 56 48 56C38 56 28 56 23 57C23 53 24 50 26 48Z"
    />
    <path className="line" d="M79 88.500V91M37 88.500V91" />
  </>
);

/** The yard dog. It curls up when all is well, and each job has its own pose. */
export function Dog({ mood }: { mood: Mood }) {
  return (
    <svg className="animal dog" viewBox="0 0 140 96" aria-hidden="true" focusable="false">
      <path className="ground" d="M2 91.500H138" />
      {mood === 'asleep' && (
        <>
          <g className="breath">
            <path
              className="coat"
              d="M18 91C8 78 16 56 42 50C66 45 92 54 98 74C100 82 98 88 94 91Z"
            />
            <path
              className="dark"
              d="M16 68C22 56 32 51 42 50C62 46 82 51 92 63C74 59 40 58 16 68Z"
            />
            <path className="line" d="M34 90C28 78 36 68 50 70C60 72 64 80 62 90" />
          </g>
          <path className="coat" d="M70 91C70 85 78 83 88 83.500L118 85C122 86 122 91 118 91Z" />
          <Head x={94} y={75} turn={9} look="asleep" />
          <path className="dark" d="M20 91C8 90 6 80 12 74C15 82 26 84 50 84C58 85 60 91 52 91Z" />
        </>
      )}
      {mood === 'fees' && (
        <>
          <Sitting />
          <Collar d="M52 37C58 42 65 43 71 41" />
          <Head x={66} y={27} turn={30} />
          <path className="bowl" d="M99 79H131L127 91.500H103Z" />
          <ellipse className="hollow" cx="115" cy="79" rx="16" ry="3.600" />
        </>
      )}
      {(mood === 'payment' || mood === 'pocket') && (
        <>
          <Sitting />
          <Collar d="M50 41C56 46 65 46 71 43" />
          <Head x={64} y={30} turn={-10} look="alert" />
          <path className="post" d="M108 24H116V91.500H108Z" />
          <path className="post" d="M116 36H138V42H116ZM116 56H138V62H116ZM116 76H138V82H116Z" />
          <path className="post" d="M124 30H129V88H124Z" />
        </>
      )}
      {mood === 'names' && (
        <>
          <Standing />
          <Collar d="M74 38C78 44 84 46 89 44" />
          <Head x={88} y={30} turn={2} />
          <g transform="translate(113 32) rotate(8)">
            <path className="book" d="M-7 0H17V26H-7Z" />
            <path className="page" d="M-4 23.500H17V26H-4Z" />
            <path className="label" d="M0 6H12V12H0Z" />
          </g>
          <path className="line" d="M119 34.500L106 38" />
        </>
      )}
      {mood === 'held' && (
        <>
          <Standing stiff />
          <path
            className="dark"
            d="M40 45L43 39L46 44.500L50 38L53 44L58 37L60 43L66 36L68 41L74 34L76 39Z"
          />
          <Collar d="M77 40C80 46 84 49 90 49" />
          <Head x={85} y={43} turn={10} look="cross" />
          <path className="post" d="M129 20H136V91.500H129Z" />
          <path className="post" d="M125 34H140V40H125ZM125 72H140V78H125Z" />
        </>
      )}
    </svg>
  );
}
