import * as z from "zod/v4";
import { LABELS_BN, LABELS_EN } from "@/components/reader/labels";
import type { ExtractedQuestion } from "./types";

/**
 * Manual AI import: the admin pastes rough question text, copies the prompt
 * built here into any chat AI, and pastes the JSON reply back. This module
 * builds the prompt and reads the reply. It runs in the browser (live
 * preview) and on the server (the import itself re-reads the same reply), so
 * it must stay free of server-only imports.
 */

/** Longest stretch of source text per prompt; chat AIs cut long replies short. */
export const CHUNK_CHARS = 9000;

/* --------------------------------- prompt -------------------------------- */

const FORMAT_EXAMPLE = `{
  "questions": [
    {
      "type": "mcq",
      "stem": "কোনটি ভরবেগের একক?",
      "options": ["$kg\\\\,m\\\\,s^{-1}$", "$kg\\\\,m\\\\,s^{-2}$", "$N\\\\,m$", "$J\\\\,s$"],
      "answer": "ক",
      "explanation": null,
      "parts": [],
      "source": null,
      "board": "Dhaka",
      "year": 2023,
      "hasFigure": false,
      "figureDescription": null
    },
    {
      "type": "cq",
      "stem": "1200 kg ভরের একটি গাড়ি $20\\\\,m\\\\,s^{-1}$ বেগে চলছে …",
      "options": [],
      "answer": null,
      "explanation": null,
      "parts": [
        { "label": "ক", "text": "ভরবেগ কাকে বলে?", "marks": 1, "solution": null },
        { "label": "খ", "text": "…", "marks": 2, "solution": null }
      ],
      "source": "Notre Dame College",
      "board": null,
      "year": null,
      "hasFigure": false,
      "figureDescription": null
    }
  ]
}`;

export function buildPrompt(opts: { text: string; context: string; part?: number; parts?: number }): string {
  const { text, context, part, parts } = opts;
  const piece = parts && parts > 1 ? ` This is part ${part} of ${parts} of a longer document; extract only what is in this part.` : "";
  return `You convert rough, badly formatted exam question text into clean structured JSON for a question bank. The questions are mostly Bangladeshi SSC/HSC board-style questions, in Bangla or English. They belong to: ${context}.${piece}

Find every question in the text between <text> and </text> and classify it as one of:
- "mcq": a multiple-choice question: a stem plus answer choices (usually four, labelled a–d or ক–ঘ). This includes multiple-completion questions (statements i, ii, iii followed by choices like "i ও ii") and situation-based MCQs where several questions share one stimulus. For a shared stimulus, repeat the stimulus at the start of each question's stem so every question stands alone.
- "cq": a creative (structured) question: a stimulus (উদ্দীপক: passage, data, equation, figure) followed by sub-questions, usually ক/খ/গ/ঘ (or a/b/c/d) worth 1, 2, 3 and 4 marks.

RULES
1. Copy the text exactly as written, in its original language. Do NOT translate, rephrase, correct, or add questions. Fix only obvious formatting damage (broken line wraps, stray page numbers, numbering).
2. Do NOT invent answers. Fill "answer" only if the text itself gives the correct option (an answer key, "Ans:", "উত্তর:", a mark). Otherwise use null. The same goes for "explanation" and each part's "solution": copy them only if the text contains them, else null.
3. "answer" is the LETTER of the correct option as a string: "ক", "খ", "গ", "ঘ" for Bangla questions or "a", "b", "c", "d" for English ones. Never a number.
4. "options": only the choice text, without its label (no "ক)", "(a)").
5. For "cq", put the stimulus in "stem" and each sub-question in "parts" with its label as printed and its marks as a number (or null if not printed). Leave "options" empty and "answer" null.
6. For "mcq", leave "parts" empty.
7. Write maths, chemistry and other formulae in LaTeX between dollar signs, e.g. $x^2 + 3x$, $\\\\frac{a}{b}$, $H_2SO_4$. Short symbols that read fine as text (√, π, °, %, →, ≤) can stay plain.
8. IMPORTANT JSON escaping: inside JSON strings every LaTeX backslash must be doubled, e.g. "$\\\\frac{1}{2}$", "$\\\\theta$". Use \\n for a line break inside a string.
9. If a question depends on a figure, diagram or graph, set "hasFigure": true and describe it in "figureDescription" (labels, values, connections) so a student could follow without the picture. Otherwise false and null.
10. "source": the school, exam or book printed with the question, else null. "board": the education board in English ("Dhaka", "Rajshahi", "Chattogram", …), else null. "year": the exam year as a number, else null.
11. Skip instructions, headers, page numbers and anything that is not a question. Use a separate answer-key table only to fill "answer".

OUTPUT
Reply with ONLY one JSON object in exactly this shape, every field present, no commentary before or after. It is fine to put it in a \`\`\`json code block.

${FORMAT_EXAMPLE}

If there are no questions, reply {"questions": []}.

<text>
${text.trim()}
</text>`;
}

/** Splits long text at blank lines (or, failing that, line breaks) into chunks of at most `max` chars. */
export function splitText(text: string, max = CHUNK_CHARS): string[] {
  const t = text.trim();
  if (t.length <= max) return t ? [t] : [];
  const out: string[] = [];
  let cur = "";
  const push = () => {
    if (cur.trim()) out.push(cur.trim());
    cur = "";
  };
  for (const block of t.split(/\n\s*\n/)) {
    const pieces = block.length > max ? block.split("\n") : [block];
    for (const p of pieces) {
      const sep = pieces.length > 1 ? "\n" : "\n\n";
      if (cur && cur.length + sep.length + p.length > max) push();
      cur = cur ? cur + sep + p : p;
    }
  }
  push();
  return out;
}

/* ------------------------------- reading reply ------------------------------ */

const nullableStr = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v) => (v == null ? null : String(v).trim() || null));
const nullableInt = z
  .union([z.number(), z.string()])
  .nullish()
  .transform((v) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : parseInt(String(v).replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d))), 10);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  });

const PastedQuestion = z.object({
  type: z.string().transform((s) => s.trim().toLowerCase()),
  stem: z.string().nullish().transform((s) => s ?? ""),
  options: z.array(z.union([z.string(), z.number()]).transform(String)).nullish().transform((a) => a ?? []),
  answer: z.union([z.string(), z.number()]).nullish(),
  explanation: nullableStr,
  parts: z
    .array(
      z.object({
        label: nullableStr,
        text: z.string().nullish().transform((s) => s ?? ""),
        marks: nullableInt,
        solution: nullableStr,
      }),
    )
    .nullish()
    .transform((a) => a ?? []),
  source: nullableStr,
  board: nullableStr,
  year: nullableInt,
  hasFigure: z.boolean().nullish().transform((b) => b ?? false),
  figureDescription: nullableStr,
});

export type ParsedQuestion = ExtractedQuestion & {
  explanation: string | null;
  /** why this one cannot be imported, if so */
  problem: string | null;
  /** fine to import, but the admin should look */
  warnings: string[];
};

export type ParseResult = { questions: ParsedQuestion[]; errors: string[] };

/** "(a) ", "b) ", "ক. ", "(খ) " left in front of an option despite the prompt */
const OPTION_LABEL = /^(?:\(\s*(?:[a-fA-F]|[ক-চ])\s*\)|(?:[a-fA-F]|[ক-চ])[).]\s)\s*/;

const normOpt = (s: string) => s.toLowerCase().replace(/\s+/g, "");

function resolveAnswer(raw: unknown, options: string[]): { index: number | null; warning: string | null } {
  if (raw == null || raw === "") return { index: null, warning: null };
  const s = String(raw).trim();
  if (!s || /^(null|none|n\/a|-)$/i.test(s)) return { index: null, warning: null };
  if (typeof raw === "number" || /^\d+$/.test(s)) {
    return { index: null, warning: `Answer "${s}" is a number, which is ambiguous — set it after import.` };
  }
  // "(খ)", "b)", "Option B", "খ. 12 m"
  const letter = s.replace(/^option\s*/i, "").replace(/^[(\[]/, "").match(/^([a-fA-F]|[ক-চ])(?:$|[)\].:\s])/);
  if (letter) {
    const l = letter[1];
    const i = LABELS_BN.includes(l) ? LABELS_BN.indexOf(l) : LABELS_EN.indexOf(l.toLowerCase());
    if (i >= 0 && i < options.length) return { index: i, warning: null };
  }
  const byText = options.findIndex((o) => normOpt(o) === normOpt(s));
  if (byText >= 0) return { index: byText, warning: null };
  return { index: null, warning: `Answer "${s}" doesn't match any option — set it after import.` };
}

function toQuestion(raw: unknown): ParsedQuestion | string {
  const r = PastedQuestion.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    return `${issue.path.join(".") || "question"}: ${issue.message}`;
  }
  const q = r.data;
  const type = q.type.startsWith("m") ? "mcq" : q.type.startsWith("c") || q.type.includes("creative") ? "cq" : null;
  if (!type) return `unknown type "${q.type}" (expected "mcq" or "cq")`;

  const warnings: string[] = [];
  let problem: string | null = null;
  const options =
    type === "mcq" ? q.options.map((o) => o.trim().replace(OPTION_LABEL, "").trim()).filter(Boolean) : [];
  let answerIndex: number | null = null;
  if (type === "mcq") {
    const a = resolveAnswer(q.answer, options);
    answerIndex = a.index;
    if (a.warning) warnings.push(a.warning);
    if (!q.stem.trim()) problem = "MCQ has no question text.";
    else if (options.length < 2) problem = "MCQ has fewer than two options.";
  }
  const parts =
    type === "cq"
      ? q.parts
          .map((p, i) => ({
            label: p.label ?? LABELS_BN[i] ?? "?",
            text: p.text.trim(),
            marks: p.marks,
            solution: p.solution,
          }))
          .filter((p) => p.text)
      : [];
  if (type === "cq") {
    if (!parts.length) problem = "CQ has no sub-questions.";
    else if (!q.stem.trim() && parts.length < 2) problem = "CQ has no stimulus and only one part.";
  }
  if (q.hasFigure && !q.figureDescription) warnings.push("Needs a figure — add the picture after import.");

  return {
    type,
    subject: null,
    topic: null,
    stem: q.stem.trim(),
    options,
    answerIndex,
    parts,
    source: q.source,
    board: q.board,
    year: q.year,
    hasFigure: q.hasFigure,
    figureDescription: q.figureDescription,
    explanation: type === "mcq" ? q.explanation : null,
    problem,
    warnings,
  };
}

/** Each top-level {…} or […] in free text (code fences and chatter around it are skipped). */
function jsonBlocks(s: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    const open = s[i];
    if (open !== "{" && open !== "[") {
      i++;
      continue;
    }
    let depth = 0;
    let inStr = false;
    let j = i;
    for (; j < s.length; j++) {
      const c = s[j];
      if (inStr) {
        if (c === "\\") j++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "{" || c === "[") depth++;
      else if (c === "}" || c === "]") {
        depth--;
        if (depth === 0) break;
      }
    }
    if (depth !== 0) {
      out.push(s.slice(i)); // unterminated: likely a reply cut short; let parsing report it
      break;
    }
    out.push(s.slice(i, j + 1));
    i = j + 1;
  }
  return out;
}

/*
 * LaTeX commands whose first letter is also a JSON escape (\b \f \n \r \t):
 * a chat AI that forgets to double the backslash in "\frac" produces valid
 * JSON with a form-feed in it, silently. Those are repaired by name.
 */
const LATEX_ESCAPE_CLASH =
  /^(?:b(?:eta|ar|inom|f|ig|igg|ox|oldsymbol|ullet|ot|egin)|f(?:rac|orall|lat|box)|n(?:u|eq|abla|otin|exists|ewline|ormalsize)|r(?:ho|ight|ightarrow|ightleftharpoons|angle|m|ceil|floor|vert|Vert)|t(?:heta|imes|ext|extbf|extit|an|anh|au|o|ilde|riangle|herefore|op|frac|imes|extrm|extsuperscript|extsubscript))(?![a-zA-Z])/;

/** Fixes the JSON slips chat AIs make: single LaTeX backslashes, raw newlines in strings, trailing commas. */
function repairJson(s: string): string {
  let out = "";
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (!inStr) {
      if (c === '"') inStr = true;
      out += c;
      continue;
    }
    if (c === '"') {
      inStr = false;
      out += c;
    } else if (c === "\n") out += "\\n";
    else if (c === "\r") continue;
    else if (c === "\t") out += "\\t";
    else if (c === "\\") {
      const next = s[i + 1] ?? "";
      if (next === "\\" || next === '"' || next === "/") {
        out += c + next;
        i++;
      } else if (next === "u" && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 2, i + 6))) {
        out += c;
      } else if ("bfnrt".includes(next) && next !== "" && !LATEX_ESCAPE_CLASH.test(s.slice(i + 1))) {
        out += c; // a real \n, \t …
      } else {
        out += "\\\\"; // a LaTeX backslash: keep it literally
      }
    } else out += c;
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

function parseBlock(block: string): unknown {
  return JSON.parse(repairJson(block));
}

/**
 * Reads one or more AI replies pasted together. Accepts {"questions": […]},
 * a bare array, or single question objects; skips prose and code fences.
 */
export function parseAiResponse(raw: string): ParseResult {
  const questions: ParsedQuestion[] = [];
  const errors: string[] = [];
  const blocks = jsonBlocks(raw);
  if (!raw.trim()) return { questions, errors };
  if (!blocks.length) return { questions, errors: ["No JSON found in the pasted reply."] };

  let item = 0;
  blocks.forEach((block, b) => {
    let value: unknown;
    try {
      value = parseBlock(block);
    } catch (e) {
      if (block.length < 40 && !block.includes('"')) return; // e.g. "[1]" in the AI's chatter
      const cut = !/[}\]]\s*$/.test(block);
      errors.push(
        cut
          ? `Reply ${b + 1} looks cut off (the AI stopped mid-answer). Ask it to continue, or split the text into smaller parts.`
          : `Reply ${b + 1} isn't valid JSON: ${e instanceof Error ? e.message : String(e)}`,
      );
      return;
    }
    const list: unknown[] = Array.isArray(value)
      ? value
      : value && typeof value === "object" && Array.isArray((value as { questions?: unknown }).questions)
        ? (value as { questions: unknown[] }).questions
        : value && typeof value === "object" && "type" in value
          ? [value]
          : [];
    if (!list.length && !(value && typeof value === "object" && "questions" in value)) {
      errors.push(`Reply ${b + 1} has no "questions" list.`);
    }
    for (const raw of list) {
      const q = toQuestion(raw);
      item++;
      if (typeof q === "string") errors.push(`Question ${item} in the reply was skipped — ${q}`);
      else questions.push(q);
    }
  });
  return { questions, errors };
}
