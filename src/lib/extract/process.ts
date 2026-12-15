import "server-only";
import { eq, sql } from "drizzle-orm";
import { extractText, getDocumentProxy } from "unpdf";
import { db, schema } from "@/db";
import type { Upload } from "@/db/schema";
import { matchBoard, matchYear } from "@/lib/boards";
import { cleanCq, cleanMcq, contentHash } from "@/lib/questions";
import { aiAvailable, extractWithClaude } from "./claude";
import { openaiAvailable, extractWithOpenai } from "./openai";
import { parseWithRules } from "./rules";
import type { ExtractInput, ExtractedQuestion } from "./types";

const { uploads, questions } = schema;

/**
 * Which AI reads uploaded papers, by which key is present. OPENAI_API_KEY
 * wins; ANTHROPIC_API_KEY is the fallback; no key means the offline rule
 * parser only.
 */
function aiExtractor(): { run: (input: ExtractInput) => Promise<{ questions: ExtractedQuestion[] }>; method: string } | null {
  if (openaiAvailable()) return { run: extractWithOpenai, method: "openai" };
  if (aiAvailable()) return { run: extractWithClaude, method: "claude" };
  return null;
}

async function pdfText(data: Buffer): Promise<string> {
  const pdf = await getDocumentProxy(new Uint8Array(data));
  const { text } = await extractText(pdf);
  return text.join("\n");
}

async function extract(u: Upload): Promise<{ questions: ExtractedQuestion[]; skipped: number; method: string }> {
  const ai = aiExtractor();
  if (ai) {
    const input: ExtractInput =
      u.kind === "image"
        ? { kind: "image", mimeType: u.mimeType, data: u.data! }
        : u.kind === "pdf"
          ? { kind: "pdf", data: u.data! }
          : { kind: "text", text: u.textContent ?? "" };
    const { questions } = await ai.run(input);
    return { questions, skipped: 0, method: ai.method };
  }

  if (u.kind === "image") {
    throw new Error("Reading images needs an AI key — set OPENAI_API_KEY or ANTHROPIC_API_KEY in .env.local and restart the server.");
  }
  let text = u.textContent ?? "";
  if (u.kind === "pdf") {
    text = await pdfText(u.data!);
    if (text.replace(/\s/g, "").length < 30) {
      throw new Error("This PDF has no text layer (probably a scan). Reading it needs an AI key — set OPENAI_API_KEY or ANTHROPIC_API_KEY.");
    }
  }
  return { ...parseWithRules(text), method: "rules" };
}

export type SaveTarget = { id: string; topicId: string | null; defaultSource: string | null };

/** Cleans, de-duplicates and files extracted questions; shared by uploads and pasted AI replies. */
export async function saveQuestions(found: (ExtractedQuestion & { explanation?: string | null })[], u: SaveTarget) {
  const rows: (typeof questions.$inferInsert)[] = [];
  let invalid = 0;

  // Append after whatever is already in the topic.
  const [{ max }] = u.topicId
    ? await db
        .select({ max: sql<number>`coalesce(max(${questions.position}), 0)::int` })
        .from(questions)
        .where(eq(questions.topicId, u.topicId))
    : [{ max: 0 }];
  let pos = max;

  for (const q of found) {
    const clean =
      q.type === "mcq" && q.options.filter((o) => o.trim()).length >= 2
        ? cleanMcq(q.stem, q.options, q.answerIndex)
        : cleanCq(q.stem, q.parts);
    if (typeof clean === "string") {
      invalid++;
      continue;
    }
    // Without a target topic, keep what the document said so the admin can file it.
    const hint = u.topicId ? [] : [q.subject?.trim(), q.topic?.trim()];
    const rawSource = [q.source?.trim() || u.defaultSource].filter(Boolean).join(" · ") || null;
    const source = [...hint, rawSource].filter(Boolean).join(" · ") || null;
    // Structured source: what Claude parsed, else what hides in the free text.
    const sourceText = q.source?.trim() || u.defaultSource || "";
    rows.push({
      ...clean,
      topicId: u.topicId,
      source,
      sourceBoard: matchBoard(q.board ?? "") ?? matchBoard(sourceText) ?? null,
      sourceYear: q.year ?? matchYear(sourceText),
      explanation: q.explanation?.trim() || null,
      hasFigure: q.hasFigure,
      figureNote: q.figureDescription?.trim() || null,
      position: ++pos,
      contentHash: contentHash(clean.type, clean.stem, clean.body),
      uploadId: u.id,
    });
  }

  const added = rows.length
    ? await db
        .insert(questions)
        .values(rows)
        .onConflictDoNothing({ target: questions.contentHash })
        .returning({ type: questions.type })
    : [];
  const mcqAdded = added.filter((r) => r.type === "mcq").length;
  const cqAdded = added.length - mcqAdded;
  return { mcqAdded, cqAdded, duplicates: rows.length - added.length, invalid };
}

export async function processUpload(id: string): Promise<void> {
  const [u] = await db.select().from(uploads).where(eq(uploads.id, id));
  if (!u) return;
  try {
    const { questions, skipped, method } = await extract(u);
    const r = await saveQuestions(questions, u);
    await db
      .update(uploads)
      .set({
        status: "done",
        method,
        mcqAdded: r.mcqAdded,
        cqAdded: r.cqAdded,
        duplicates: r.duplicates,
        skipped: skipped + r.invalid,
        finishedAt: new Date(),
      })
      .where(eq(uploads.id, id));
  } catch (err) {
    console.error(`[upload ${id}]`, err);
    await db
      .update(uploads)
      .set({ status: "failed", error: err instanceof Error ? err.message : String(err), finishedAt: new Date() })
      .where(eq(uploads.id, id));
  }
}
