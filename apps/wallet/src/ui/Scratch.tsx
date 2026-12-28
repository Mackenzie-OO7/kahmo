import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { useSkin, useView } from './app.ts';
import { paintShell } from './sea/clam.tsx';
import { seeded } from './seed.ts';
import { paintPaper } from './skin/paper.ts';
import { paintLid } from './timber/crate.tsx';

const [ACROSS, DOWN] = [12, 9];
/** Enough to see what is inside. Nobody should have to rub out every corner. */
const ENOUGH = 0.45;
const BRUSH = 46;

/**
 * Something under a lid that can be scratched away with a finger or a mouse. It is only for
 * fun: the page always has a plain button that does the same. What is inside is only a picture
 * here, so the page has to say it in words once it is open.
 */
export function Scratch(props: {
  id: string;
  covered: boolean;
  onReveal: () => void;
  children: ReactNode;
}) {
  const { id, covered, onReveal, children } = props;
  const { theme } = useView();
  const skin = useSkin();
  const canvas = useRef<HTMLCanvasElement>(null);
  const cleared = useRef(new Set<number>());
  const last = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const lid = canvas.current;
    if (!covered || !lid) return;
    const paint = () => {
      const { width, height } = lid.getBoundingClientRect();
      const ctx = lid.getContext('2d');
      if (!ctx || width === 0) return;
      lid.width = width * devicePixelRatio;
      lid.height = height * devicePixelRatio;
      ctx.scale(devicePixelRatio, devicePixelRatio);
      if (skin) paintPaper(ctx, width, height, seeded(id), skin.colours);
      else (theme === 'timber' ? paintLid : paintShell)(ctx, width, height, seeded(id));
      cleared.current.clear();
    };
    const watch = new ResizeObserver(paint);
    watch.observe(lid);
    return () => watch.disconnect();
  }, [covered, id, theme, skin]);

  const rub = (event: PointerEvent<HTMLCanvasElement>) => {
    if (event.buttons === 0) return;
    const lid = event.currentTarget;
    const ctx = lid.getContext('2d');
    if (!ctx) return;
    const box = lid.getBoundingClientRect();
    const to = { x: event.clientX - box.left, y: event.clientY - box.top };
    // A scratch may also start beside the lid and slide onto it.
    const from = last.current ?? to;
    last.current = to;
    ctx.globalCompositeOperation = 'destination-out';
    // Any see-through paint left over from drawing the lid would only fade it.
    ctx.strokeStyle = '#000';
    ctx.lineWidth = BRUSH;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    // A quick rub makes few events, so the whole line between them counts.
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 8) || 1;
    for (let i = 0; i <= steps; i++) {
      const [x, y] = [
        from.x + ((to.x - from.x) * i) / steps,
        from.y + ((to.y - from.y) * i) / steps,
      ];
      for (let cell = 0; cell < ACROSS * DOWN; cell++) {
        const cx = (((cell % ACROSS) + 0.5) * box.width) / ACROSS;
        const cy = ((Math.floor(cell / ACROSS) + 0.5) * box.height) / DOWN;
        if (Math.hypot(cx - x, cy - y) < BRUSH / 2) cleared.current.add(cell);
      }
    }
    if (cleared.current.size >= ACROSS * DOWN * ENOUGH) {
      last.current = null;
      onReveal();
    }
  };
  const stop = () => void (last.current = null);

  return (
    <div className="scratch">
      <div className="inside" aria-hidden="true">
        {children}
      </div>
      {covered && (
        <canvas
          ref={canvas}
          aria-hidden="true"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            rub(event);
          }}
          onPointerMove={rub}
          onPointerUp={stop}
          onPointerCancel={stop}
        />
      )}
    </div>
  );
}
