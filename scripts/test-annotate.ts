// Sanity tests for the annotation projection core (src/lib/annotate.ts).
// Run: node scripts/test-annotate.ts
import { annotatePieces, mergeRanges, projectText, splitMathSegments } from "../src/lib/annotate.ts";

let failed = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g !== w) {
    failed++;
    console.error(`✗ ${label}\n  got  ${g}\n  want ${w}`);
  } else console.log(`✓ ${label}`);
};

const text = "Bohr অনুসারে $E_n = -13.6/n^2$ eV এবং $$\\int_0^1 x\\,dx$$ এবং শেষ।";

// --- splitMathSegments ---
const segs = splitMathSegments(text);
eq("alternation plain/math/plain/math/plain", segs.map((s) => (s.math ? 1 : 0)), [0, 1, 0, 1, 0]);
eq("inline math segment kept raw", segs[1].text, "$E_n = -13.6/n^2$");
eq("display math segment kept raw", segs[3].text, "$$\\int_0^1 x\\,dx$$");
eq("plain segments join back to the original", segs.filter((s) => !s.math).map((s) => s.text).join(""), text.replace(/\$\$?[^$]*\$\$?/g, ""));

// --- projectText ---
const p = projectText(text);
eq("projection: every math segment is one char", p.length, [...text].length - segs[1].text.length - segs[3].text.length + 2);
eq("projection math chars in place", [p.indexOf("\uFFFC"), p.lastIndexOf("\uFFFC")], [segs[0].text.length, segs[0].text.length + 1 + segs[2].text.length]);
eq("plain part of projection matches raw plain", p.replace(/\uFFFC/g, ""), text.replace(/\$\$?[^$]*\$\$?/g, ""));

// --- annotatePieces ---
const word = "এবং";
const at = p.indexOf(word, p.indexOf("\uFFFC") + 1); // the one after the display math
const range = { start: at, end: at + word.length };
const pieces = annotatePieces(text, [range]);
eq("pieces = every segment, split at the range", pieces.length, 7);
const marked = pieces.filter((x) => (x as { range?: unknown }).range);
eq("exactly one styled piece", marked.length, 1);
eq("styled piece is the selected words", marked[0].text, word);
eq("math segments never split", pieces.filter((x) => x.math).map((x) => x.text), ["$E_n = -13.6/n^2$", "$$\\int_0^1 x\\,dx$$"]);
eq("pieces reassemble to the original", pieces.map((x) => x.text).join(""), text);

// range exactly on a math char highlights the whole segment
const onMath = annotatePieces(text, [{ start: segs[0].text.length, end: segs[0].text.length + 1 }]);
const styledMath = onMath.filter((x) => x.math && (x as { range?: unknown }).range);
eq("math piece styled when range covers its char", styledMath.length, 1);
eq("styled math keeps its raw source", styledMath[0].text, "$E_n = -13.6/n^2$");

// range crossing both maths covers both
const both = annotatePieces(text, [{ start: 0, end: p.length }]);
eq("full range styles both math segments", both.filter((x) => x.math && (x as { range?: unknown }).range).length, 2);

// --- mergeRanges: overlaps clip, first wins ---
const merged = mergeRanges([
  { start: 5, end: 20, id: "a" },
  { start: 10, end: 25, id: "b" },
  { start: 30, end: 35, id: "c" },
]);
eq("overlap clipped, disjoint kept", merged.map((m) => [m.start, m.end]), [
  [5, 20],
  [20, 25],
  [30, 35],
]);
eq("empty ranges dropped", mergeRanges([{ start: 5, end: 5 }]).length, 0);

// --- no math at all: offsets are identity ---
const plain = "ক) সকল ভৌত রাশি";
eq("plain projection identity", projectText(plain), plain);
eq("plain pieces unstyled + styled", annotatePieces(plain, [{ start: 0, end: 2 }]).map((x) => [x.text, !!(x as { range?: unknown }).range]), [
  ["ক)", true],
  [" সকল ভৌত রাশি", false],
]);

// --- invalid/unmatched ranges are simply not present ---
eq("range past the end yields no styled piece", annotatePieces(text, [{ start: p.length + 5, end: p.length + 9 }]).filter((x) => (x as { range?: unknown }).range).length, 0);

if (failed) {
  console.error(`\n${failed} test(s) failed`);
  process.exit(1);
}
console.log("\nAll annotate tests passed.");
