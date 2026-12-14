import "server-only";
import { createHash } from "node:crypto";
import type { CqPart, QuestionBody, QuestionType } from "@/db/schema";

// Ignore all whitespace and case so re-wrapped text still matches the same question.
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, "");

export function contentHash(type: QuestionType, stem: string, body: QuestionBody): string {
  const parts =
    "options" in body ? body.options : body.parts.map((p) => p.text);
  return createHash("sha256").update([type, stem, ...parts].map(norm).join("␟")).digest("hex");
}

export type CleanQuestion = {
  type: QuestionType;
  stem: string;
  body: QuestionBody;
};

/** Trims and validates; returns an error message instead of throwing. */
export function cleanMcq(stem: string, options: string[], answer: number | null): CleanQuestion | string {
  stem = stem.trim();
  // Drop blank options but keep the answer pointing at the same option.
  const kept: string[] = [];
  let ans: number | null = null;
  options.forEach((o, i) => {
    const t = o.trim();
    if (!t) return;
    if (i === answer) ans = kept.length;
    kept.push(t);
  });
  if (!stem) return "Write the question.";
  if (kept.length < 2) return "An MCQ needs at least two options.";
  return { type: "mcq", stem, body: { options: kept, answer: ans } };
}

export function cleanCq(stem: string, parts: CqPart[]): CleanQuestion | string {
  stem = stem.trim();
  const kept = parts
    .map((p) => ({
      label: p.label.trim() || "?",
      text: p.text.trim(),
      marks: p.marks,
      solution: p.solution?.trim() || null,
    }))
    .filter((p) => p.text);
  if (!kept.length) return "A CQ needs at least one question part.";
  if (!stem && kept.length < 2) return "Write the stimulus (উদ্দীপক) or at least two parts.";
  return { type: "cq", stem, body: { parts: kept } };
}
