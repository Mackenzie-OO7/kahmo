import type { Mood } from '../timber/dog.tsx';

const SHELL = 'M20 50C26 30 48 18 72 21C88 23 99 32 103 45C98 53 82 59 60 60C42 61 27 57 20 50Z';
const HEAD = 'M99 42C101 33 110 28 119 30C127 32 131 38 130 43L125 47C120 51 110 53 101 50Z';
const FRONT = 'M84 52C88 62 82 76 66 90C60 92 57 89 59 84C61 72 66 62 70 56Z';
const FAR = 'M86 27C90 18 98 9 110 6C114 6 115 9 113 12C108 22 102 28 97 33Z';
const BACK = 'M30 53C22 56 12 62 5 70C4 74 8 76 12 74C22 71 34 65 40 59Z';

/** The green turtle, swimming to the right. `resting` folds its flippers in and shuts its eye. */
function Body({ resting = false }: { resting?: boolean }) {
  const flippers = resting
    ? {
        front: 'M82 54C80 62 72 68 58 70C52 70 51 66 55 63C61 59 66 57 70 56Z',
        back: 'M28 54C20 56 13 60 9 66C10 70 14 70 18 69C26 67 35 64 40 59Z',
      }
    : { front: FRONT, back: BACK };
  return (
    <>
      {!resting && <path className="flesh dark" d={FAR} />}
      {!resting && <path className="ink" d={FAR} />}
      <path className="flesh skin" d={flippers.back} />
      <path className="ink" d={flippers.back} />
      <path className="flesh skin" d={HEAD} />
      <path className="ink" d={HEAD} />
      <path
        className="flesh belly"
        d="M24 52C40 66 84 66 102 47C98 53 82 59 60 60C42 61 30 58 24 52Z"
      />
      <path className="ink" d="M24 52C40 66 84 66 102 47" />
      <path className="flesh shell" d={SHELL} />
      <path className="ink" d={SHELL} />
      <path
        className="ink thin"
        d="M27 49C42 54 82 53 98 44M44 27L40 37L46 51M40 37L29 40M58 22L54 35L61 52M54 35L40 37M74 21.500L71 34L77 50.500M71 34L54 35M88 27L85 37L91 47.500M85 37L71 34M85 37L98 37"
      />
      <path className="flesh skin" d={flippers.front} />
      <path className="ink" d={flippers.front} />
      {!resting && (
        <path
          className="ink thin"
          d="M79 60L70 63M78 66L68 70M74 73L65 76M22 61L25 65M15 65L17 69"
        />
      )}
      <path
        className="ink thin"
        d="M130 43C126 44 122 44 119 43M106 37L108 41M104 43L108 46M111 33L113 36"
      />
      {resting ? (
        <path className="ink" d="M115 37C117 39 120 39 122 37" />
      ) : (
        <circle className="eye" cx="119" cy="37" r="2.300" />
      )}
    </>
  );
}

/** The station's turtle. It rests on the sand when all is well. */
export function Turtle({ mood }: { mood: Mood }) {
  const turn = { asleep: 0, fees: 24, payment: -18, pocket: -18, names: 0, held: 15 }[mood];
  return (
    <svg className="animal turtle" viewBox="0 0 140 96" aria-hidden="true" focusable="false">
      {(mood === 'asleep' || mood === 'fees' || mood === 'held') && (
        <path className="sand" d="M2 90C20 85 34 91 54 89S96 85 112 89 130 91 138 88" />
      )}
      {(mood === 'payment' || mood === 'pocket') && (
        <path className="sand" d="M70 6Q78 1 86 6T102 6 118 6 134 6M96 13Q102 9 108 13T120 13" />
      )}
      {mood === 'held' && (
        <>
          <path className="flesh dark" d="M108 90C104 78 108 66 120 64C133 63 139 74 136 89Z" />
          <path className="ink" d="M108 90C104 78 108 66 120 64C133 63 139 74 136 89Z" />
          <path
            className="rope"
            d="M107 78C116 82 128 81 137 76M119 64C115 73 116 82 119 90M127 65C131 73 130 82 127 90"
          />
        </>
      )}
      <g className={mood === 'asleep' ? 'breath' : undefined}>
        <g
          transform={
            mood === 'asleep'
              ? 'translate(4 22)'
              : `translate(${mood === 'held' ? 3 : 10} ${mood === 'fees' ? 16 : 9}) scale(.84) rotate(${turn} 66 46)`
          }
        >
          <Body resting={mood === 'asleep'} />
          {mood === 'names' && (
            <g transform="translate(121 45) rotate(10)">
              <path className="branch rope" d="M-4 -3L3 4" />
              <path className="flesh page" d="M-6 4H15V32H-6Z" />
              <path className="ink" d="M-6 4H15V32H-6ZM-2 4V32" />
              <path className="ink thin" d="M2 11H11M2 16H11M2 21H8" />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}
