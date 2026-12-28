import type { Skin } from '@kahmo/disguise';

/** Wrapping paper in the theme's own colour, creased where it was folded, with a string round it. */
export function paintPaper(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  next: (below: number) => number,
  colours: Skin['colours'],
): void {
  ctx.fillStyle = colours.button;
  ctx.fillRect(0, 0, width, height);
  // Paper is never one flat colour, so each fold catches the light a little differently.
  let left = 0;
  for (let i = 0; left < width; i++) {
    const wide = width * (0.12 + next(12) / 100);
    const lean = next(24) - 12;
    ctx.fillStyle = i % 2 ? 'rgb(0 0 0 / 0.09)' : 'rgb(255 255 255 / 0.08)';
    ctx.beginPath();
    ctx.moveTo(left, 0);
    ctx.lineTo(left + wide, 0);
    ctx.lineTo(left + wide + lean, height);
    ctx.lineTo(left + lean, height);
    ctx.fill();
    left += wide;
  }
  ctx.strokeStyle = colours.buttonInk;
  ctx.lineWidth = 3;
  const [x, y] = [width * 0.5, height * 0.46];
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, height);
  ctx.moveTo(0, y);
  ctx.lineTo(width, y);
  // The bow.
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x - 66, y - 46, x - 70, y + 20, x, y);
  ctx.bezierCurveTo(x + 66, y - 46, x + 70, y + 20, x, y);
  ctx.bezierCurveTo(x - 12, y + 20, x - 30, y + 28, x - 34, y + 46);
  ctx.moveTo(x, y);
  ctx.bezierCurveTo(x + 14, y + 18, x + 24, y + 32, x + 38, y + 40);
  ctx.stroke();
}
