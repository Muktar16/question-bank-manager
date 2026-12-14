import type { AnnotationAnchor } from "@/db/schema";

/**
 * The anchoring model shared by MathText (render) and the selection tools.
 *
 * Raw question text mixes plain characters with LaTeX segments (`$…$`,
 * `$$…$$`). The **display projection** flattens every math segment to a
 * single \uFFFC character, so one coordinate system serves both sides:
 *
 * - at selection time, offsets come from the DOM, where a KaTeX span is one
 *   opaque unit;
 * - at render time, the same offsets are replayed over the raw string via
 *   `splitMathSegments`, whose segments reproduce the DOM exactly.
 */

/** One plain or math stretch of the raw text, with its projection position. */
export type MathSegment = { text: string; math: boolean; projStart: number };

/** Kept in lockstep with MathText's renderer: `$$…$$` first, then `$…$`. */
const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

/** Unicode object replacement char — stands for one rendered math segment. */
export const MATH_CHAR = "\uFFFC";

export function splitMathSegments(text: string): MathSegment[] {
  const segments: MathSegment[] = [];
  let last = 0;
  let proj = 0;
  for (const m of text.matchAll(MATH_RE)) {
    if (m.index! > last) {
      const t = text.slice(last, m.index!);
      segments.push({ text: t, math: false, projStart: proj });
      proj += t.length;
    }
    const raw = m[1] !== undefined ? `$$${m[1]}$$` : `$${m[2]}$`;
    segments.push({ text: raw, math: true, projStart: proj });
    proj += 1;
    last = m.index! + m[0].length;
  }
  if (last < text.length) {
    segments.push({ text: text.slice(last), math: false, projStart: proj });
  }
  return segments;
}

/** The display projection of raw text (see module doc). */
export function projectText(text: string): string {
  return splitMathSegments(text)
    .map((s) => (s.math ? MATH_CHAR : s.text))
    .join("");
}

/** What the projection position one-past-the-end is. */
export function projectLength(text: string): number {
  const segs = splitMathSegments(text);
  const lastSeg = segs.at(-1);
  return lastSeg ? lastSeg.projStart + (lastSeg.math ? 1 : lastSeg.text.length) : 0;
}

/* ------------------------------ render ranges ----------------------------- */

export type RenderRange = { start: number; end: number };
export type Piece<R> = { text: string; math: boolean; range?: R };

/** Sorts ranges and clips overlaps so the first one wins the shared words. */
export function mergeRanges<R extends RenderRange>(ranges: R[]): R[] {
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const out: R[] = [];
  for (const r of sorted) {
    const prev = out.at(-1);
    const start = prev ? Math.max(r.start, prev.end) : r.start;
    if (start >= r.end) continue; // fully covered by an earlier range
    out.push(start === r.start ? r : { ...r, start });
  }
  return out;
}

/**
 * Turns raw text + projected ranges into render pieces: the exact input the
 * reader renders, with each styled range as its own piece. Math segments are
 * atomic — a range covering any part of one covers all of it.
 */
export function annotatePieces<R extends RenderRange>(text: string, ranges: R[]): Piece<R>[] {
  const segs = splitMathSegments(text);
  const merged = mergeRanges(ranges.filter((r) => r.end > r.start));
  if (!merged.length) return segs.map((s) => ({ text: s.text, math: s.math }));

  const out: Piece<R>[] = [];
  for (const seg of segs) {
    const segEnd = seg.projStart + (seg.math ? 1 : seg.text.length);
    const inside = merged.filter((r) => r.start < segEnd && r.end > seg.projStart);
    if (!inside.length) {
      out.push({ text: seg.text, math: seg.math });
      continue;
    }
    if (seg.math) {
      out.push({ text: seg.text, math: true, range: inside[0] });
      continue;
    }
    let pos = seg.projStart;
    for (const r of inside) {
      const s = Math.max(r.start, pos);
      const e = Math.min(r.end, segEnd);
      if (s > pos) out.push({ text: seg.text.slice(pos - seg.projStart, s - seg.projStart), math: false });
      out.push({ text: seg.text.slice(s - seg.projStart, e - seg.projStart), math: false, range: r });
      pos = e;
    }
    if (pos < segEnd) out.push({ text: seg.text.slice(pos - seg.projStart), math: false });
  }
  return out;
}

/* ------------------------------ anchor checks ----------------------------- */

const FIELDS = ["stem", "option", "part", "explanation"] as const;
export type AnchorField = (typeof FIELDS)[number];

/** A cheap sanity check for anchors coming from the network. */
export function validAnchor(a: unknown): a is AnnotationAnchor {
  const x = a as AnnotationAnchor | null;
  return (
    !!x &&
    typeof x === "object" &&
    (FIELDS as readonly string[]).includes(x.field) &&
    Number.isInteger(x.index) &&
    x.index >= 0 &&
    x.index < 12 &&
    Number.isInteger(x.start) &&
    Number.isInteger(x.end) &&
    x.start >= 0 &&
    x.end > x.start &&
    x.end - x.start <= 3000
  );
}
