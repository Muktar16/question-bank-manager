"use server";

import { and, asc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { CqPart, QuestionType } from "@/db/schema";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidSession } from "@/lib/auth";
import { isUuid } from "@/lib/catalog";
import { matchBoard, matchYear } from "@/lib/boards";
import { cleanCq, cleanMcq, contentHash } from "@/lib/questions";
import { parseAiResponse } from "@/lib/extract/paste";
import { saveQuestions } from "@/lib/extract/process";

const { levels, subjects, topics, questions, questionFigures, uploads } = schema;

// Server Actions are public POST endpoints, so each one checks the admin
// session itself (the proxy only guards page requests).
async function requireAdmin() {
  if (!(await isValidSession((await cookies()).get(ADMIN_COOKIE)?.value))) {
    throw new Error("Not signed in as admin");
  }
}

export type NodeKind = "level" | "subject" | "topic";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const id = (fd: FormData, k: string) => {
  const v = str(fd, k);
  if (!isUuid(v)) throw new Error(`Invalid ${k}`);
  return v;
};
const optId = (fd: FormData, k: string) => (str(fd, k) ? id(fd, k) : null);

/* ------------------------------ catalogue ------------------------------ */

export async function createNode(fd: FormData): Promise<void> {
  await requireAdmin();
  const kind = str(fd, "kind") as NodeKind;
  const name = str(fd, "name");
  if (!name) return;

  if (kind === "level") {
    const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${levels.position}), 0)::int` }).from(levels);
    await db.insert(levels).values({ name, description: str(fd, "description") || null, position: n + 1 });
  } else if (kind === "subject") {
    const levelId = id(fd, "levelId");
    const [{ n }] = await db
      .select({ n: sql<number>`coalesce(max(${subjects.position}), 0)::int` })
      .from(subjects)
      .where(eq(subjects.levelId, levelId));
    await db.insert(subjects).values({ levelId, name, description: str(fd, "description") || null, position: n + 1 });
  } else if (kind === "topic") {
    const subjectId = id(fd, "subjectId");
    const parentId = optId(fd, "parentId");
    if (parentId) {
      const parent = await db.query.topics.findFirst({ where: (t, { eq }) => eq(t.id, parentId) });
      if (!parent || parent.subjectId !== subjectId) throw new Error("Parent topic is not in this subject");
    }
    const [{ n }] = await db
      .select({ n: sql<number>`coalesce(max(${topics.position}), 0)::int` })
      .from(topics)
      .where(and(eq(topics.subjectId, subjectId), parentId ? eq(topics.parentId, parentId) : isNull(topics.parentId)));
    await db.insert(topics).values({ subjectId, parentId, name, position: n + 1 });
  }
  refresh();
}

export async function renameNode(fd: FormData): Promise<void> {
  await requireAdmin();
  const kind = str(fd, "kind") as NodeKind;
  const nodeId = id(fd, "id");
  const name = str(fd, "name");
  if (!name) return;
  const table = kind === "level" ? levels : kind === "subject" ? subjects : topics;
  await db.update(table).set({ name }).where(eq(table.id, nodeId));
  refresh();
}

/** Deleting cascades down the catalogue; the questions inside move to Unsorted. */
export async function deleteNode(kind: NodeKind, nodeId: string, back?: string): Promise<void> {
  await requireAdmin();
  if (!isUuid(nodeId)) throw new Error("Invalid id");
  const table = kind === "level" ? levels : kind === "subject" ? subjects : topics;
  await db.delete(table).where(eq(table.id, nodeId));
  if (back) redirect(back);
  refresh();
}

/** Swap a row with its neighbour among rows matching `scope`. */
async function swap(
  table: typeof levels | typeof subjects | typeof topics | typeof questions,
  rowId: string,
  scope: SQL | undefined,
  dir: number,
) {
  const rows = await db
    .select({ id: table.id })
    .from(table)
    .where(scope)
    .orderBy(asc(table.position), asc(table.createdAt));
  const i = rows.findIndex((r) => r.id === rowId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  // Renumber the whole sibling list so ties from default positions can't stick.
  await db.transaction(async (tx) => {
    for (const [k, r] of rows.entries()) await tx.update(table).set({ position: k + 1 }).where(eq(table.id, r.id));
  });
}

export async function moveNode(fd: FormData): Promise<void> {
  await requireAdmin();
  const kind = str(fd, "kind") as NodeKind;
  const nodeId = id(fd, "id");
  const dir = str(fd, "dir") === "up" ? -1 : 1;

  if (kind === "level") await swap(levels, nodeId, undefined, dir);
  else if (kind === "subject") {
    const s = await db.query.subjects.findFirst({ where: (t, { eq }) => eq(t.id, nodeId) });
    if (s) await swap(subjects, nodeId, eq(subjects.levelId, s.levelId), dir);
  } else {
    const t = await db.query.topics.findFirst({ where: (x, { eq }) => eq(x.id, nodeId) });
    if (t)
      await swap(
        topics,
        nodeId,
        and(eq(topics.subjectId, t.subjectId), t.parentId ? eq(topics.parentId, t.parentId) : isNull(topics.parentId)),
        dir,
      );
  }
  refresh();
}

/* ------------------------------ questions ------------------------------ */

export type QuestionFormState = { error?: string; saved?: number };

export async function saveQuestion(_prev: QuestionFormState, fd: FormData): Promise<QuestionFormState> {
  await requireAdmin();
  const type = str(fd, "type") as QuestionType;
  const questionId = optId(fd, "id");
  const topicId = optId(fd, "topicId");
  const stem = String(fd.get("stem") ?? "");

  let clean;
  if (type === "mcq") {
    const options = fd.getAll("option").map(String);
    const a = str(fd, "answer");
    clean = cleanMcq(stem, options, a === "" ? null : Number(a));
  } else if (type === "cq") {
    const labels = fd.getAll("partLabel").map(String);
    const texts = fd.getAll("partText").map(String);
    const marks = fd.getAll("partMarks").map(String);
    const solutions = fd.getAll("partSolution").map(String);
    const parts: CqPart[] = texts.map((text, i) => {
      const m = parseInt(marks[i] ?? "", 10);
      return {
        label: labels[i] ?? "",
        text,
        marks: Number.isFinite(m) ? m : null,
        solution: solutions[i]?.trim() || null,
      };
    });
    clean = cleanCq(stem, parts);
  } else {
    return { error: "Unknown question type." };
  }
  if (typeof clean === "string") return { error: clean };

  const hash = contentHash(clean.type, clean.stem, clean.body);
  const dupe = await db.query.questions.findFirst({ where: (q, { eq }) => eq(q.contentHash, hash) });
  if (dupe && dupe.id !== questionId) {
    return { error: "This exact question is already in the bank." };
  }

  // Structured source: explicit fields win, otherwise guess from the free text.
  const sourceText = str(fd, "source") || null;
  const board = str(fd, "sourceBoard") || matchBoard(sourceText ?? "") || null;
  const yearStr = str(fd, "sourceYear");
  const year = yearStr ? Number(yearStr) : matchYear(sourceText ?? "");

  const values = {
    ...clean,
    topicId,
    source: sourceText,
    sourceBoard: board,
    sourceYear: year && year >= 1990 && year <= 2035 ? year : null,
    explanation: str(fd, "explanation") || null,
    hasFigure: !!str(fd, "figureNote"),
    figureNote: str(fd, "figureNote") || null,
    contentHash: hash,
    updatedAt: new Date(),
  };

  if (questionId) {
    await db.update(questions).set(values).where(eq(questions.id, questionId));
    await saveFigures(fd, questionId);
    redirect(str(fd, "back") || (topicId ? `/admin/topics/${topicId}` : "/admin/unsorted"));
  }

  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(max(${questions.position}), 0)::int` })
    .from(questions)
    .where(topicId ? eq(questions.topicId, topicId) : isNull(questions.topicId));
  const [row] = await db.insert(questions).values({ ...values, position: n + 1 }).returning({ id: questions.id });
  await saveFigures(fd, row.id);
  refresh();
  // The client clears the form when `saved` changes, ready for the next question.
  return { saved: Date.now() };
}

/** Max new figures per save; files above this are ignored (4.5 MB request cap on Vercel). */
const MAX_NEW_FIGURES = 4;

/**
 * Store newly uploaded figures (files named "figure") and refresh captions of
 * existing ones (fields named `fig-<id>`).
 */
async function saveFigures(fd: FormData, questionId: string): Promise<void> {
  const files = fd.getAll("figure").filter((f): f is File => f instanceof File && f.size > 0);
  const caption = str(fd, "figureCaption") || null;
  for (const [i, file] of files.entries()) {
    if (i >= MAX_NEW_FIGURES) break;
    if (!schema.FIGURE_TYPES.includes(file.type as (typeof schema.FIGURE_TYPES)[number])) continue;
    const data = Buffer.from(await file.arrayBuffer());
    const [{ n }] = await db
      .select({ n: sql<number>`coalesce(max(${questionFigures.position}), -1)::int` })
      .from(questionFigures)
      .where(eq(questionFigures.questionId, questionId));
    await db.insert(questionFigures).values({
      questionId,
      caption,
      mimeType: file.type,
      size: data.length,
      data,
      position: n + 1,
    });
  }
  // Captions of figures already on the question.
  for (const [key, value] of fd.entries()) {
    const m = key.match(/^fig-([0-9a-f-]{36})$/);
    if (!m || !isUuid(m[1])) continue;
    await db
      .update(questionFigures)
      .set({ caption: String(value).trim() || null })
      .where(and(eq(questionFigures.id, m[1]), eq(questionFigures.questionId, questionId)));
  }
}

export async function deleteFigure(figureId: string): Promise<void> {
  await requireAdmin();
  if (!isUuid(figureId)) throw new Error("Invalid id");
  await db.delete(questionFigures).where(eq(questionFigures.id, figureId));
  refresh();
}

export async function deleteQuestion(questionId: string): Promise<void> {
  await requireAdmin();
  if (!isUuid(questionId)) throw new Error("Invalid id");
  await db.delete(questions).where(eq(questions.id, questionId));
  refresh();
}

export async function moveQuestion(fd: FormData): Promise<void> {
  await requireAdmin();
  const qid = id(fd, "id");
  const q = await db.query.questions.findFirst({ where: (x, { eq }) => eq(x.id, qid) });
  if (!q) return;
  await swap(
    questions,
    qid,
    and(eq(questions.type, q.type), q.topicId ? eq(questions.topicId, q.topicId) : isNull(questions.topicId)),
    str(fd, "dir") === "up" ? -1 : 1,
  );
  refresh();
}

/** File questions (e.g. from Unsorted) under a topic, appended at the end. */
export async function assignQuestions(fd: FormData): Promise<void> {
  await requireAdmin();
  const ids = fd.getAll("ids").map(String).filter(isUuid);
  const topicId = id(fd, "topicId");
  if (!ids.length) return;
  const [{ n }] = await db
    .select({ n: sql<number>`coalesce(max(${questions.position}), 0)::int` })
    .from(questions)
    .where(eq(questions.topicId, topicId));
  await db.transaction(async (tx) => {
    for (const [k, qid] of ids.entries())
      await tx.update(questions).set({ topicId, position: n + k + 1, updatedAt: new Date() }).where(eq(questions.id, qid));
  });
  refresh();
}

/** Used by the delete confirmations to say what will be affected. */
export async function nodeImpact(kind: NodeKind, nodeId: string): Promise<{ topics: number; questions: number }> {
  await requireAdmin();
  if (!isUuid(nodeId)) return { topics: 0, questions: 0 };
  const topicScope =
    kind === "level"
      ? sql`t.subject_id in (select id from subjects where level_id = ${nodeId})`
      : kind === "subject"
        ? sql`t.subject_id = ${nodeId}`
        : sql`t.id in (with recursive d as (select id from topics where id = ${nodeId}
            union all select x.id from topics x join d on x.parent_id = d.id) select id from d)`;
  const res = await db.execute<{ topics: number; questions: number }>(sql`
    select count(distinct t.id)::int as topics, count(q.id)::int as questions
    from topics t left join questions q on q.topic_id = t.id
    where ${topicScope}`);
  return res.rows[0] ?? { topics: 0, questions: 0 };
}

/* --------------------------- pasted AI import --------------------------- */

export type PasteImportResult =
  | { ok: true; mcqAdded: number; cqAdded: number; duplicates: number; invalid: number }
  | { ok: false; error: string };

/**
 * Imports questions from a chat AI's JSON reply. The reply is parsed again
 * here, with the same reader the preview used, so the browser never decides
 * what gets saved; `pick` holds the indexes the admin left ticked.
 */
export async function importPastedQuestions(input: {
  topicId: string;
  sourceText: string;
  reply: string;
  defaultSource: string;
  pick: number[];
}): Promise<PasteImportResult> {
  await requireAdmin();
  if (!isUuid(input.topicId)) return { ok: false, error: "Invalid topic" };
  const topic = await db.query.topics.findFirst({ where: (t, { eq }) => eq(t.id, input.topicId) });
  if (!topic) return { ok: false, error: "This topic no longer exists." };

  const { questions: parsed } = parseAiResponse(input.reply);
  const pick = new Set(input.pick);
  const chosen = parsed.filter((q, i) => pick.has(i) && !q.problem);
  if (!chosen.length) return { ok: false, error: "No importable questions are selected." };

  const defaultSource = input.defaultSource.trim() || null;
  const [u] = await db
    .insert(uploads)
    .values({
      fileName: `Pasted text · ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
      mimeType: "text/plain",
      kind: "text",
      size: Buffer.byteLength(input.sourceText, "utf8"),
      textContent: input.sourceText,
      status: "processing",
      method: "manual",
      topicId: topic.id,
      defaultSource,
    })
    .returning({ id: uploads.id });

  try {
    const r = await saveQuestions(chosen, { id: u.id, topicId: topic.id, defaultSource });
    await db
      .update(uploads)
      .set({
        status: "done",
        mcqAdded: r.mcqAdded,
        cqAdded: r.cqAdded,
        duplicates: r.duplicates,
        skipped: r.invalid,
        finishedAt: new Date(),
      })
      .where(eq(uploads.id, u.id));
    refresh();
    return { ok: true, ...r };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    await db.update(uploads).set({ status: "failed", error, finishedAt: new Date() }).where(eq(uploads.id, u.id));
    return { ok: false, error };
  }
}
