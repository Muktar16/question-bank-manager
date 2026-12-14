import katex from "katex";
import "katex/dist/katex.min.css";
import { splitMathSegments } from "@/lib/annotate";

/**
 * Renders question text with typeset maths. Authors write LaTeX between
 * dollar signs — `$x^2 + 1$` inline, `$$\int_0^1 x\,dx$$` on its own line —
 * and everything else (Bangla or English) stays plain text. Works in server
 * and client components: KaTeX output is a string, no interactivity needed.
 *
 * The segment splitter lives in src/lib/annotate.ts so the annotation tools
 * and this renderer can never disagree about where the maths sits.
 */

function Math({ tex, display }: { tex: string; display: boolean }) {
  const html = katex.renderToString(tex.trim(), {
    displayMode: display,
    throwOnError: false,
  });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MathText({ text }: { text: string }) {
  const segments = splitMathSegments(text);
  return (
    <>
      {segments.map((s, i) =>
        s.math ? (
          <Math key={i} tex={s.text} display={s.text.startsWith("$$")} />
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}
