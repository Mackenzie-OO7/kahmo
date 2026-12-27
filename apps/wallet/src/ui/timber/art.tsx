import { SPARES, type Art } from '@kahmo/disguise';
import { pile, seeded } from '../seed.ts';

/** One sawn log seen from its end: bark, growth rings a little off centre, and a drying crack. */
function LogEnd({ x, y, r, turn }: { x: number; y: number; r: number; turn: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path
        className="bark"
        d={`M${r} 0C${r} ${r * 0.6} ${r * 0.52} ${r * 1.02} 0 ${r}C${-r * 0.62} ${r * 0.97} ${-r * 1.02} ${r * 0.5} ${-r} 0C${-r * 0.97} ${-r * 0.6} ${-r * 0.5} ${-r} 0 ${-r * 0.98}C${r * 0.58} ${-r} ${r * 1.01} ${-r * 0.55} ${r} 0Z`}
      />
      <circle className="wood" r={r * 0.86} />
      <circle className="ring" cx={r * 0.05} r={r * 0.64} />
      <circle className="ring" cx={r * 0.09} cy={r * 0.03} r={r * 0.42} />
      <circle className="ring" cx={r * 0.12} cy={r * 0.05} r={r * 0.2} />
      <path
        className="crack"
        d={`M${r * 0.14} ${r * 0.05}L${r * 0.5} ${r * 0.24}L${r * 0.78} ${r * 0.26}`}
      />
    </g>
  );
}

function Logs({ count }: { count: number }) {
  const next = seeded('logs');
  const logs = [];
  let left = count;
  for (let row = 0; left > 0; row++) {
    const inRow = Math.min(5 - row, left);
    for (let i = 0; i < inRow; i++)
      logs.push(
        <LogEnd
          key={`${row}-${i}`}
          x={20 + row * 17 + i * 34}
          y={103 - row * 29}
          r={16.4 - next(3) * 0.7}
          turn={next(360)}
        />,
      );
    left -= inRow;
  }
  return <>{logs}</>;
}

/** Boards stacked flat with thin sticks between them, ends painted by batch. */
function Planks({ count }: { count: number }) {
  const next = seeded('planks');
  return Array.from({ length: Math.min(count, 7) }, (_, i) => {
    const y = 106 - i * 14;
    const inset = next(7);
    return (
      <g key={i}>
        <path className="wood edge" d={`M${10 + inset} ${y}h${156 - next(9)}v10H${10 + inset}z`} />
        <path className="paint" d={`M${10 + inset} ${y}h13v10h-13z`} />
        <path className="ring" d={`M${32 + inset} ${y + 4}q40 ${next(3) - 1} 122 1`} />
        {i > 0 && <path className="bark" d={`M46 ${y + 10}h6v4h-6zM124 ${y + 10}h6v4h-6z`} />}
      </g>
    );
  });
}

/** An open keg with nails standing up out of it. */
function Keg({ count }: { count: number }) {
  const next = seeded('nails');
  const nails = Array.from({ length: Math.min(3 + count, 13) }, (_, i) => ({
    x: 57 + i * 5.3,
    y: 27 - next(11) - (i % 2) * 5,
    lean: (i - 6) * 1.1 + next(4) - 1.5,
  }));
  return (
    <>
      {nails.map(({ x, y, lean }, i) => (
        <path key={i} className="nail" d={`M${x} 48L${x + lean} ${y}m-2.6 0h5.2`} />
      ))}
      <path className="wood edge" d="M50 46C46 66 46 96 52 118H126C132 96 132 66 128 46Z" />
      <path className="ring" d="M66 47C63 70 63 96 67 117M88 47V118M110 47C113 70 113 96 110 117" />
      <path className="hoop" d="M48.5 62H129.5M48.5 102H129.5" />
    </>
  );
}

function Crate() {
  return (
    <>
      <path className="wood edge" d="M36 42h106v76H36z" />
      <path
        className="wood edge"
        d="M36 42h106v13H36zM36 105h106v13H36zM36 55h13v50H36zM129 55h13v50h-13z"
      />
      <path className="wood edge" d="M49 96l72-41h8v9L57 105h-8z" />
    </>
  );
}

const upTo = (count: number, most: number) =>
  Array.from({ length: Math.min(count, most) }, (_, i) => i);

/** Spare goods, in the same order as their names. Each stands on the same floor line. */
const SPARE_GOODS: readonly ((count: number) => React.ReactNode)[] = [
  // Panelled doors leaning in a row.
  (count) =>
    upTo(count, 4).map((i) => (
      <g key={i} transform={`translate(${14 + i * 34} 0)`}>
        <path className="wood edge" d="M6 20L46 14V118H6z" />
        <path
          className="ring"
          d="M13 28L23 26.500V60H13zM29 25.500L39 24V60H29zM13 70H23V109H13zM29 70H39V109H29z"
        />
        <circle className="hub" cx="42" cy="68" r="2" />
      </g>
    )),
  // Pointed fence posts, tied with a strap.
  (count) => (
    <>
      {upTo(count, 9).map((i) => (
        <path
          key={i}
          className="wood edge"
          d={`M${14 + i * 16.5} 118V${36 + (i % 3) * 3}l8-13 8 13V118z`}
        />
      ))}
      <path className="hoop" d={`M12 88H${16 + Math.min(count, 9) * 16.5}`} />
    </>
  ),
  // Shingles in overlapping courses, as they sit on a roof.
  (count) =>
    upTo(Math.ceil(count / 3), 5)
      .reverse()
      .map((row) => (
        <g key={row}>
          {upTo(row % 2 ? 6 : 7, 7).map((i) => (
            <path
              key={i}
              className="wood edge"
              d={`M${11 + (row % 2) * 11 + i * 22} ${88 - row * 17}h22v26q-11 6-22 0z`}
            />
          ))}
        </g>
      )),
  // Ladders leaning against the back wall.
  (count) =>
    upTo(count, 3).map((i) => (
      <g key={i} transform={`translate(${12 + i * 52} 0)`}>
        <path className="wood edge" d="M4 118L18 12h5L11 118zM32 118L40 12h5L39 118z" />
        <path
          className="wood edge"
          d="M20 27h20v4h-20zM18 43h21v4h-21zM16 59h22v4h-22zM14 75h22v4h-22zM12 91h23v4h-23zM10 106h24v4h-24z"
        />
      </g>
    )),
  // Window frames with four empty panes.
  (count) =>
    upTo(count, 3).map((i) => (
      <path
        key={i}
        className="wood edge"
        fillRule="evenodd"
        d={`M${10 + i * 52} ${38 + (i % 2) * 14}h48V118h-48zm6 6v${27 - (i % 2) * 5}h15v-${27 - (i % 2) * 5}zm21 0v${27 - (i % 2) * 5}h15v-${27 - (i % 2) * 5}zm-21 ${33 - (i % 2) * 5}V112h15V${77 + (i % 2) * 9}zm21 0V112h15V${77 + (i % 2) * 9}z`}
      />
    )),
  // Pallets in a stack.
  (count) =>
    upTo(count, 6).map((i) => (
      <path
        key={i}
        className="wood edge"
        d={`M22 ${101 - i * 18}h132v5H22zM26 ${106 - i * 18}h16v7H26zM80 ${106 - i * 18}h16v7H80zM134 ${106 - i * 18}h16v7h-16zM22 ${113 - i * 18}h132v4H22z`}
      />
    )),
  // Five-bar field gates.
  (count) =>
    upTo(Math.ceil(count / 4), 3).map((i) => (
      <g key={i} transform={`translate(${i * 9} ${-i * 11})`}>
        <path
          className="wood edge"
          d="M10 48h9v70h-9zM141 48h9v70h-9zM19 54h122v6H19zM19 67h122v6H19zM19 80h122v6H19zM19 93h122v6H19zM19 106h122v6H19z"
        />
        <path className="wood edge" d="M19 105L134 54h8L27 112h-8z" />
      </g>
    )),
  // Trestles, the folding legs a saw bench stands on.
  (count) =>
    upTo(count, 3).map((i) => (
      <g key={i} transform={`translate(${8 + i * 54} 0)`}>
        <path className="wood edge" d="M12 66L2 118h7L20 66zM38 66L48 118h-7L30 66z" />
        <path className="wood edge" d="M9 90h32v6H9z" />
        <path className="wood edge" d="M0 56h50v11H0z" />
      </g>
    )),
];

export function Rack({ goods, amount }: { goods: Art; amount: bigint }) {
  const count = pile(amount, 14);
  return (
    <svg className="load" viewBox="0 0 176 122" aria-hidden="true" focusable="false">
      {count > 0 && goods === 'usdc' && <Logs count={count} />}
      {count > 0 && goods === 'xlm' && <Keg count={count} />}
      {count > 0 && goods === 'eurc' && <Planks count={count} />}
      {count > 0 && goods === 'unknown' && <Crate />}
      {count > 0 && typeof goods === 'number' && SPARE_GOODS[goods % SPARES]!(count)}
    </svg>
  );
}

const FRAMES = [
  '',
  'M0-13L13 0 0 13-13 0Z',
  'M-11-11H11V11H-11Z',
  'M0-13A13 13 0 1 0 .01-13Z',
  'M-11-12H11V2Q11 11 0 14-11 11-11 2Z',
];
const SIGNS = [
  'M0-8V8M-8 0H8',
  'M-6-8V8M0-8V8M6-8V8',
  'M-7 6L0-7 7 6',
  'M-7-6L0 7 7-6M-7 0L0 13',
  'M-7-7L7 7M7-7L-7 7',
  'M6-7A8 8 0 1 0 6 7',
  'M-7 7V-7L7 7V-7',
  'M0 8V-8M-6-2L0-8 6-2',
  'M-7 0H7M-7-6H7M-7 6H7',
];

/**
 * A log brand. Loggers hammer their own mark into the end of every log, so a mill knows
 * whose it is. Each customer gets one.
 */
export function LogBrand({ address }: { address: string }) {
  const next = seeded(address);
  const [frame, sign, bar] = [FRAMES[next(FRAMES.length)], SIGNS[next(SIGNS.length)], next(3)];
  return (
    <svg className="mark" viewBox="-24 -24 48 48" aria-hidden="true" focusable="false">
      <circle className="bark" r="23" />
      <circle className="wood" r="20" />
      <circle className="ring" cx="1" r="17" />
      <g className="brand" transform={frame ? 'scale(.92)' : 'scale(1.15)'}>
        {frame && <path d={frame} />}
        <path d={sign} transform={frame ? 'scale(.72)' : ''} />
        {bar === 1 && <path d="M-9 17H9" />}
        {bar === 2 && <path d="M-9-17H9" />}
      </g>
    </svg>
  );
}

/** The flatbed that carries a docket out of the yard. */
export function Truck() {
  return (
    <svg className="truck" viewBox="0 0 150 62" aria-hidden="true" focusable="false">
      <g className="cargo">
        <LogEnd x={26} y={31} r={9} turn={20} />
        <LogEnd x={45} y={31} r={9} turn={140} />
        <LogEnd x={64} y={31} r={9} turn={250} />
        <LogEnd x={35.5} y={15} r={9} turn={75} />
        <LogEnd x={54.5} y={15} r={9} turn={310} />
      </g>
      <path className="body" d="M8 40h90v6H8zM100 14h20l14 16v16h-34z" />
      <path className="glass" d="M106 19h12l9 11h-21z" />
      <path className="iron" d="M12 8v32M82 8v32" />
      <circle className="tyre" cx="28" cy="50" r="9" />
      <circle className="tyre" cx="76" cy="50" r="9" />
      <circle className="tyre" cx="118" cy="50" r="9" />
      <path className="hub" d="M25 50h6M73 50h6M115 50h6" />
    </svg>
  );
}
