/**
 * Rule-based parser for plain text, used when no Claude API key is set.
 * It expects numbered questions ("1." / "১।") followed by labelled items
 * ((a)-(d) or (ক)-(ঘ)). Items ending in a marks number (1-4) make a CQ;
 * otherwise 3-4 short items make an MCQ.
 */
import type { ExtractedQuestion } from "./types";

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const BN_LETTERS: Record<string, string> = { ক: "a", খ: "b", গ: "c", ঘ: "d" };
const ORDER = ["a", "b", "c", "d"];

const toAsciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
const letterOf = (label: string) => BN_LETTERS[label] ?? label.toLowerCase();

const Q_START = /^\s*(?:Q(?:uestion)?\s*\.?\s*|প্রশ্ন\s*)?([0-9০-৯]{1,3})\s*[.)।:]\s+/i;
const LABEL_RE = /(?:\(([a-dA-Dক-ঘ])\)|(?:^|\n)[ \t]*([a-dA-Dক-ঘ])[.)।])[ \t]*/g;
const ANSWER_RE = /(?:^|\s)(?:Ans(?:wer)?|উত্তর|উঃ)\s*[:：.\-]?\s*\(?([a-dA-Dক-ঘ])\)?(?=\s|$|[.,;])/i;
const MARKS_RE = /[\s([]*([1-4১-৪])\s*[)\]]?\s*$/;

type Label = { letter: string; raw: string; start: number; end: number };

function splitBlocks(text: string): string[] {
  const blocks: string[] = [];
  let current: string[] | null = null;
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const m = line.match(Q_START);
    if (m) {
      if (current) blocks.push(current.join("\n"));
      current = [line.slice(m[0].length)];
    } else if (current) {
      current.push(line);
    }
  }
  if (current) blocks.push(current.join("\n"));
  return blocks.map((b) => b.trim()).filter(Boolean);
}

/** Finds the first run of labels in order a, b, c(, d). */
function findLabels(block: string): Label[] {
  let seq: Label[] = [];
  for (const m of block.matchAll(LABEL_RE)) {
    const raw = m[1] ?? m[2];
    const label: Label = { letter: letterOf(raw), raw, start: m.index!, end: m.index! + m[0].length };
    if (label.letter === ORDER[seq.length]) {
      seq.push(label);
      if (seq.length === 4) break;
    } else if (label.letter === "a" && seq.length < 3) {
      seq = [label];
    }
  }
  return seq.length >= 2 ? seq : [];
}

const tidyLines = (s: string) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .join("\n");
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

function parseBlock(block: string): ExtractedQuestion | null {
  let answerLetter: string | null = null;
  const ans = block.match(ANSWER_RE);
  if (ans) {
    answerLetter = letterOf(ans[1]);
    block = block.slice(0, ans.index) + block.slice(ans.index! + ans[0].length);
  }

  const labels = findLabels(block);
  if (labels.length < 3) return null;

  const stem = tidyLines(block.slice(0, labels[0].start));
  const items = labels.map((l, i) => ({
    raw: l.raw,
    text: block.slice(l.end, i + 1 < labels.length ? labels[i + 1].start : undefined).trim(),
  }));

  const withMarks = items.map((it) => {
    const m = it.text.match(MARKS_RE);
    const rest = m ? it.text.slice(0, m.index).trim() : it.text;
    return m && rest.length >= 8 ? { ...it, text: rest, marks: Number(toAsciiDigits(m[1])) } : { ...it, marks: null };
  });
  const markedCount = withMarks.filter((i) => i.marks !== null).length;
  const avgLen = items.reduce((n, i) => n + i.text.length, 0) / items.length;
  const looksCq = markedCount >= 3 || (avgLen > 45 && stem.length > 40);

  const base = {
    subject: null,
    topic: null,
    source: null,
    board: null,
    year: null,
    hasFigure: /\b(fig(ure)?|চিত্র|diagram)\b/i.test(stem),
    figureDescription: null,
  };

  if (looksCq) {
    if (!stem) return null;
    return {
      ...base,
      type: "cq",
      stem,
      options: [],
      answerIndex: null,
      parts: withMarks.map((i) => ({ label: i.raw, text: tidyLines(i.text), marks: i.marks, solution: null })),
    };
  }

  if (!stem) return null;
  const options = items.map((i) => oneLine(i.text));
  const answerIndex = answerLetter ? ORDER.indexOf(answerLetter) : -1;
  return {
    ...base,
    type: "mcq",
    stem,
    options,
    answerIndex: answerIndex >= 0 && answerIndex < options.length ? answerIndex : null,
    parts: [],
  };
}

export function parseWithRules(text: string): { questions: ExtractedQuestion[]; skipped: number } {
  const questions: ExtractedQuestion[] = [];
  let skipped = 0;
  for (const block of splitBlocks(text)) {
    const q = parseBlock(block);
    if (q) questions.push(q);
    else skipped++;
  }
  return { questions, skipped };
}
