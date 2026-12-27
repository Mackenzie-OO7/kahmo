const TOP = 'M8 44C12 20 30 8 50 8S88 20 92 44C78 51 64 53 50 53S22 51 8 44Z';
const BOTTOM = 'M8 44C10 60 28 75 50 75S90 60 92 44C78 51 64 53 50 53S22 51 8 44Z';

/** A clam, shut tight. */
export function Clam() {
  return (
    <svg className="parcel" viewBox="0 0 100 84" aria-hidden="true" focusable="false">
      <path className="flesh dark" d={BOTTOM} />
      <path className="ink" d={BOTTOM} />
      <path className="ink thin" d="M17 57Q50 70 83 57M27 65Q50 73 73 65" />
      <path className="flesh" d={TOP} />
      <path className="ink" d={TOP} />
      <path
        className="ink thin"
        d="M50 8V53M50 8C40 18 34 34 33 52M50 8C60 18 66 34 67 52M50 8C32 15 20 32 18 48M50 8C68 15 80 32 82 48"
      />
    </svg>
  );
}

/** The shell that gets scratched away: ribs spreading from the hinge, and lines of growth. */
export function paintShell(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  next: (below: number) => number,
): void {
  const [x, y] = [width / 2, height * 1.04];
  ctx.fillStyle = '#c48f74';
  ctx.fillRect(0, 0, width, height);
  const ribs = 13;
  for (let i = 0; i < ribs; i++) {
    const [from, to] = [i, i + 1].map((n) => Math.PI + (n * Math.PI) / ribs) as [number, number];
    ctx.fillStyle = i % 2 ? '#d9a98a' : '#bd876c';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.arc(x, y, width, from, to);
    ctx.fill();
  }
  ctx.strokeStyle = 'rgb(74 44 36 / 0.5)';
  for (let ring = 1; ring < 7; ring++) {
    ctx.lineWidth = 1 + next(3) * 0.7;
    ctx.beginPath();
    ctx.ellipse(x, y, (width * ring) / 11, (height * ring) / 6.3, 0, Math.PI, 0);
    ctx.stroke();
  }
}
