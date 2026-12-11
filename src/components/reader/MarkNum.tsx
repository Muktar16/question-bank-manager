"use client";

import { useRef, useState, type PointerEvent } from "react";
import { setMark, type Mark } from "./marks";

type Pt = [number, number];

const r1 = (v: number) => Math.round(v * 10) / 10;

/** Smooth a finger trace with quadratic curves through midpoints. */
function toPath(pts: Pt[]): string {
  if (pts.length === 1) return `M${r1(pts[0][0])} ${r1(pts[0][1])}l.1 0`;
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    d += `Q${r1(x)} ${r1(y)} ${r1((x + nx) / 2)} ${r1((y + ny) / 2)}`;
  }
  const last = pts[pts.length - 1];
  return d + `L${r1(last[0])} ${r1(last[1])}`;
}

/** A hand-drawn-looking tick sized to the number, slightly different each time. */
function tickPath(w: number, h: number): string {
  const j = () => (Math.random() - 0.5) * 3;
  const a: Pt = [w * 0.02 + j(), h * 0.5 + j()];
  const b: Pt = [w * 0.38 + j(), h * 0.95 + j()];
  const c: Pt = [w * 1.15 + j(), h * -0.15 + j()];
  return `M${r1(a[0])} ${r1(a[1])}Q${r1(w * 0.2)} ${r1(h * 0.68)} ${r1(b[0])} ${r1(b[1])}Q${r1(w * 0.62)} ${r1(h * 0.35)} ${r1(c[0])} ${r1(c[1])}`;
}

const DRAG_MIN = 8; // px of travel before a press counts as a stroke

/**
 * The question number as a button. Swipe across it to strike it through with
 * a pen stroke (saved as "read"); tap to add a tick; tap a marked number to
 * erase. Marks persist across visits.
 */
export function MarkNum({
  id,
  n,
  mark,
  onErase,
}: {
  id: string;
  n: number;
  mark: Mark | undefined;
  onErase?: (prev: Mark) => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const trace = useRef<{ pts: Pt[]; scale: number; travel: number; pointer: number } | null>(null);
  const [live, setLive] = useState<string | null>(null);
  const [fresh, setFresh] = useState(false);

  const local = (e: PointerEvent, scale: number): Pt => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale];
  };

  const tap = () => {
    const el = ref.current!;
    if (mark) {
      setMark(id, null);
      onErase?.(mark);
    } else {
      setFresh(true);
      setMark(id, { d: tickPath(el.offsetWidth, el.offsetHeight), at: Date.now() });
    }
  };

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    // The page may be zoomed: work in the button's own unzoomed pixels.
    const scale = el.getBoundingClientRect().width / el.offsetWidth || 1;
    trace.current = { pts: [local(e, scale)], scale, travel: 0, pointer: e.pointerId };
  };

  const move = (e: PointerEvent) => {
    const t = trace.current;
    if (!t || t.pointer !== e.pointerId) return;
    const p = local(e, t.scale);
    const last = t.pts[t.pts.length - 1];
    const step = Math.hypot(p[0] - last[0], p[1] - last[1]);
    if (step < 1.5) return;
    t.pts.push(p);
    t.travel += step;
    if (t.travel >= DRAG_MIN) setLive(toPath(t.pts));
  };

  const up = (e: PointerEvent) => {
    const t = trace.current;
    if (!t || t.pointer !== e.pointerId) return;
    trace.current = null;
    setLive(null);
    if (t.travel >= DRAG_MIN) {
      setFresh(false);
      setMark(id, { d: toPath(t.pts), at: Date.now() });
    } else {
      tap();
    }
  };

  const cancel = () => {
    trace.current = null;
    setLive(null);
  };

  const d = live ?? mark?.d;

  return (
    <button
      ref={ref}
      type="button"
      className={`qnum${mark ? " marked" : ""}`}
      aria-pressed={!!mark}
      aria-label={`Question ${n}. ${mark ? "Marked as read; press to erase the mark." : "Press, or swipe across, to mark as read."}`}
      title={mark ? `Read ${new Date(mark.at).toLocaleDateString()} — tap to erase` : "Swipe across or tap to mark as read"}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      // Keyboard (Enter / Space) arrives as a click with no pointer press.
      onClick={(e) => e.detail === 0 && tap()}
    >
      {n}.
      {d && (
        <svg className="ink" aria-hidden="true">
          <path
            d={d}
            className={!live && fresh ? "draw" : undefined}
            pathLength={!live && fresh ? 1 : undefined}
            onAnimationEnd={() => setFresh(false)}
          />
        </svg>
      )}
    </button>
  );
}
