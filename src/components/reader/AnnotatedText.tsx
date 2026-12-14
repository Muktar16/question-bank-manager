"use client";

import { Fragment } from "react";
import type { Annotation } from "@/db/schema";
import { annotatePieces, projectText } from "@/lib/annotate";
import { MathText } from "./MathText";

/**
 * Renders one field of a question with the reader's annotations painted in.
 *
 * Offsets live in the display projection (see src/lib/annotate.ts): a range
 * is verified against `projectText(text)` — if an admin edited the words, the
 * annotation quietly hides instead of decorating the wrong span.
 *
 * The wrapper carries data-qid/data-field/data-findex so the selection tools
 * can find where a selection landed.
 */
export function AnnotatedText({
  text,
  qid,
  field,
  index = 0,
  annotations,
  onAnnotationClick,
}: {
  text: string;
  qid: string;
  field: "stem" | "option" | "part" | "explanation";
  index?: number;
  /** the signed-in reader's annotations for this question */
  annotations: Annotation[];
  onAnnotationClick?: (a: Annotation, el: HTMLElement) => void;
}) {
  const projected = projectText(text);
  const ranges: { start: number; end: number; ann: Annotation }[] = [];
  for (const a of annotations) {
    const anchor = a.anchor;
    if (!anchor || anchor.field !== field || anchor.index !== index) continue;
    if (anchor.end > projected.length) continue;
    if (a.quote !== null && projected.slice(anchor.start, anchor.end) !== a.quote) continue;
    ranges.push({ start: anchor.start, end: anchor.end, ann: a });
  }
  const pieces = annotatePieces(text, ranges);

  const click = (ann: Annotation) => (e: React.MouseEvent<HTMLElement>) => {
    e.stopPropagation();
    onAnnotationClick?.(ann, e.currentTarget);
  };

  return (
    <span className="pre" data-qid={qid} data-field={field} data-findex={index}>
      {pieces.map((p, i) => {
        const content = p.math ? <MathText text={p.text} /> : <>{p.text}</>;
        const ann = p.range?.ann;
        if (!ann) return <Fragment key={i}>{content}</Fragment>;
        const cls = `hl k-${ann.kind}${ann.kind === "highlight" && ann.color ? ` hl-${ann.color}` : ""}`;
        return (
          <mark key={i} className={cls} data-ann={ann.id} onClick={click(ann)}>
            {content}
            {ann.kind === "note" && (
              <button type="button" className="note-mark" title="Note" onClick={click(ann)}>
                ✎
              </button>
            )}
          </mark>
        );
      })}
    </span>
  );
}
