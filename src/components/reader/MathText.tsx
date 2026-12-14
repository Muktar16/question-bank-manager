import katex from "katex";
import "katex/dist/katex.min.css";

/**
 * Renders question text with typeset maths. Authors write LaTeX between
 * dollar signs — `$x^2 + 1$` inline, `$$\int_0^1 x\,dx$$` on its own line —
 * and everything else (Bangla or English) stays plain text. Works in server
 * and client components: KaTeX output is a string, no interactivity needed.
 */

type Segment = { tex: string; display: boolean } | { text: string };

function splitMath(text: string): Segment[] {
  const segments: Segment[] = [];
  // $$…$$ first, then $…$; both may span the whole string.
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > last) segments.push({ text: text.slice(last, m.index) });
    if (m[1] !== undefined) segments.push({ tex: m[1], display: true });
    else segments.push({ tex: m[2]!, display: false });
    last = m.index! + m[0].length;
  }
  if (last < text.length) segments.push({ text: text.slice(last) });
  return segments;
}

function Math({ tex, display }: { tex: string; display: boolean }) {
  const html = katex.renderToString(tex.trim(), {
    displayMode: display,
    throwOnError: false,
  });
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

export function MathText({ text }: { text: string }) {
  const segments = splitMath(text);
  if (!segments.some((s) => "tex" in s)) return <>{text}</>;
  return (
    <>
      {segments.map((s, i) =>
        "tex" in s ? <Math key={i} tex={s.tex} display={s.display} /> : <span key={i}>{s.text}</span>,
      )}
    </>
  );
}
