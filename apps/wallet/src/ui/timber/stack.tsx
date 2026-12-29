import { seeded } from '../seed.ts';

const LAYERS = 6;

/**
 * Boards laid up to season: thin sticks between the layers let the air through. The layers still
 * to come are only marked out. A stack that stays shut has a batten nailed across its front.
 */
export function BoardStack({ part, shut }: { part: number; shut: boolean }) {
  const next = seeded('stack');
  const laid = Math.ceil(part * LAYERS);
  return (
    <svg className="load stack" viewBox="0 0 176 100" aria-hidden="true" focusable="false">
      <path className="bark" d="M22 92h12v8H22zM82 92h12v8H82zM142 92h12v8h-12z" />
      {Array.from({ length: LAYERS }, (_, i) => {
        const y = 81 - i * 15;
        const [left, right] = [8 + next(5), 164 + next(5)];
        const middle = 74 + next(30);
        const board = `M${left} ${y}H${right}V${y + 11}H${left}Z`;
        if (i >= laid) return <path key={i} className="to-come" d={board} />;
        return (
          <g key={i}>
            {i > 0 && (
              <path
                className="bark"
                d={`M25 ${y + 11}h6v4h-6zM85 ${y + 11}h6v4h-6zM145 ${y + 11}h6v4h-6z`}
              />
            )}
            <path className="wood edge" d={board} />
            <path className="edge" d={`M${middle} ${y}v11`} />
            <path className="ring" d={`M${left + 6} ${y + 6}q28 ${next(3) - 1} ${middle - 30} 0`} />
          </g>
        );
      })}
      {shut && (
        <g transform="rotate(-24 88 48)">
          <path className="wood edge" d="M6 42H170V54H6Z" />
          <path className="nail-head" d="M22 48h.01M88 48h.01M154 48h.01" />
        </g>
      )}
    </svg>
  );
}
