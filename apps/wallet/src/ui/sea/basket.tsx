const POCKETS = 8;

/**
 * A panel net, the flat basket pearl farms hang from a line: a frame with one pocket for each
 * oyster. Empty pockets show only their mesh. One that stays shut is lashed at the top.
 */
export function PanelNet({ part, shut }: { part: number; shut: boolean }) {
  const held = Math.ceil(part * POCKETS);
  return (
    <svg className="find net" viewBox="0 0 150 104" aria-hidden="true" focusable="false">
      <path className="branch rope" d="M2 6Q75 14 148 6M30 9V22M120 9V22" />
      <path className="ink frame" d="M12 22H138V98H12Z" />
      {Array.from({ length: POCKETS }, (_, i) => {
        const [x, y] = [29 + (i % 4) * 31, 43 + Math.floor(i / 4) * 36];
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path
              className="mesh"
              d="M-13-14L13 14M-13 0L0 14M0-14L13 0M13-14L-13 14M0-14L-13 0M13 0L0 14"
            />
            {i < held && (
              <g transform={`rotate(${((i * 47) % 40) - 20})`}>
                <path
                  className="flesh"
                  d="M0 13C-14 10-15-6-8-11-3-15 6-14 10-9 15-3 12 11 0 13Z"
                />
                <path className="ink" d="M0 13C-14 10-15-6-8-11-3-15 6-14 10-9 15-3 12 11 0 13Z" />
                <path className="ink thin" d="M-1 9C-9 6-10-3-6-7M1 9C9 6 9-2 6-7" />
              </g>
            )}
          </g>
        );
      })}
      {shut && <path className="branch rope" d="M66 14L84 30M84 14L66 30M62 22H88" />}
    </svg>
  );
}
