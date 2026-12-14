import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { topicCrumbs, topicWithDescendants } from "@/lib/catalog";

const { questions, annotations } = schema;

export type NoteLine = {
  kind: string;
  color: string | null;
  /** the selected words, or null for bookmarks */
  quote: string | null;
  body: string | null;
};

export type QuestionNotes = {
  id: string;
  n: number;
  type: "mcq" | "cq";
  stem: string;
  lines: NoteLine[];
};

export type TopicNotes = {
  title: string;
  subtitle: string;
  mcqHref: string;
  cqHref: string;
  questions: QuestionNotes[];
};

/**
 * Every highlight, underline, strike, note and bookmark the reader has on a
 * topic's questions, in book order. Shared by the notes page and the export.
 */
export async function gatherNotes(topicId: string, userId: string): Promise<TopicNotes | null> {
  const crumbs = await topicCrumbs(topicId);
  if (!crumbs) return null;
  const tree = await topicWithDescendants(topicId);

  const rows = await db
    .select({ id: questions.id, topicId: questions.topicId, type: questions.type, stem: questions.stem })
    .from(questions)
    .where(inArray(questions.topicId, tree.map((t) => t.id)))
    .orderBy(asc(questions.position), asc(questions.createdAt));
  const order = new Map(tree.map((t, i) => [t.id, i]));
  rows.sort((a, b) => order.get(a.topicId!)! - order.get(b.topicId!)!);

  const anns = rows.length
    ? await db
        .select()
        .from(annotations)
        .where(and(eq(annotations.userId, userId), inArray(annotations.questionId, rows.map((r) => r.id))))
    : [];
  const byQuestion = new Map<string, typeof anns>();
  for (const a of anns) {
    const list = byQuestion.get(a.questionId) ?? [];
    list.push(a);
    byQuestion.set(a.questionId, list);
  }

  const topic = crumbs.path.at(-1)!;
  const notes: QuestionNotes[] = [];
  rows.forEach((q, i) => {
    const mine = (byQuestion.get(q.id) ?? []).sort((a, b) => (a.anchor?.start ?? 1e9) - (b.anchor?.start ?? 1e9));
    if (!mine.length) return;
    notes.push({
      id: q.id,
      n: i + 1,
      type: q.type,
      stem: q.stem,
      lines: mine.map((a) => ({ kind: a.kind, color: a.color, quote: a.quote, body: a.body })),
    });
  });

  const parents = crumbs.path.slice(0, -1).map((t) => t.name);
  return {
    title: topic.name,
    subtitle: [crumbs.subject.name, ...parents].filter(Boolean).join(" · "),
    mcqHref: `/read/${topicId}/mcq`,
    cqHref: `/read/${topicId}/cq`,
    questions: notes,
  };
}
