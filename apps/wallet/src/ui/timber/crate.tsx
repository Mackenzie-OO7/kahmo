/** A closed crate, roped and sealed. */
export function SealedCrate() {
  return (
    <svg className="parcel" viewBox="0 0 100 84" aria-hidden="true" focusable="false">
      <path className="wood edge" d="M8 14H92V78H8Z" />
      <path className="wood edge" d="M8 14H92V25H8ZM8 67H92V78H8ZM8 25H19V67H8ZM81 25H92V67H81Z" />
      <path
        className="ring"
        d="M19 39H81M19 53H81M27 32Q44 30 60 33M33 46Q52 48 70 45M26 60Q40 58 52 61"
      />
      <path className="cord" d="M50 12V80M6 46H94" />
      <path
        className="paint"
        d="M50 35C57 34 62 39 61 46 62 53 56 58 49 57 42 58 38 52 39 46 38 39 43 34 50 35Z"
      />
      <path className="press" d="M50 53V40M45 45L50 40L55 45" />
    </svg>
  );
}

const BOARDS = ['#c99a5b', '#c08f50', '#d0a366', '#bd8b4c'];

/** The lid that gets scratched away: four boards, nailed at both ends, with "this way up". */
export function paintLid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  next: (below: number) => number,
): void {
  const board = height / BOARDS.length;
  // Without this, thin gaps between the boards would let the inside show through.
  ctx.fillStyle = '#5b4027';
  ctx.fillRect(0, 0, width, height);
  BOARDS.forEach((color, i) => {
    const top = i * board;
    ctx.fillStyle = color;
    ctx.fillRect(0, top, width, board);
    ctx.strokeStyle = 'rgb(110 76 40 / 0.55)';
    ctx.lineWidth = 1.2;
    for (let line = 0; line < 4; line++) {
      const y = top + ((line + 0.7) * board) / 4.6;
      ctx.beginPath();
      ctx.moveTo(0, y + next(5));
      ctx.bezierCurveTo(width * 0.3, y - next(6), width * 0.6, y + next(8), width, y + next(4));
      ctx.stroke();
    }
    ctx.fillStyle = '#5b4027';
    ctx.fillRect(0, top + board - 2, width, 2);
    ctx.fillStyle = '#4d5654';
    for (const x of [13, width - 13])
      for (const y of [top + board * 0.3, top + board * 0.7]) {
        ctx.beginPath();
        ctx.arc(x, y, 2.8, 0, 7);
        ctx.fill();
      }
  });
  ctx.fillStyle = '#7c2d1e';
  const size = height * 0.2;
  for (const x of [width / 2 - size * 0.8, width / 2 + size * 0.8]) {
    const y = height / 2;
    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.55, y - size * 0.2);
    ctx.lineTo(x + size * 0.2, y - size * 0.2);
    ctx.lineTo(x + size * 0.2, y + size * 0.6);
    ctx.lineTo(x - size * 0.2, y + size * 0.6);
    ctx.lineTo(x - size * 0.2, y - size * 0.2);
    ctx.lineTo(x - size * 0.55, y - size * 0.2);
    ctx.fill();
  }
  ctx.fillRect(width / 2 - size * 1.5, height / 2 + size * 0.85, size * 3, 4);
}
