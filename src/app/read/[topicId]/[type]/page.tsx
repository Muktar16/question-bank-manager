import { notFound } from "next/navigation";
import { Suspense } from "react";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CqBody, McqBody } from "@/db/schema";
import { CqReader } from "@/components/reader/CqReader";
import { McqReader } from "@/components/reader/McqReader";
import { ReaderLoading } from "@/components/reader/Loading";
import type { ReadingInfo } from "@/components/reader/shared";
import { isUuid, topicCrumbs, topicWithDescendants } from "@/lib/catalog";
import { currentUser } from "@/lib/user-auth";

export const metadata = { title: "Reader · Question Bank" };

const { questions, questionFigures, annotations } = schema;

async function Reading({ params }: { params: Promise<{ topicId: string; type: string }> }) {
  const { topicId, type } = await params;
  if (!isUuid(topicId) || (type !== "mcq" && type !== "cq")) notFound();

  const [crumbs, tree] = await Promise.all([topicCrumbs(topicId), topicWithDescendants(topicId)]);
  if (!crumbs || !tree.length) notFound();

  const rows = await db
    .select({
      id: questions.id,
      topicId: questions.topicId,
      stem: questions.stem,
      body: questions.body,
      source: questions.source,
      sourceBoard: questions.sourceBoard,
      sourceYear: questions.sourceYear,
      explanation: questions.explanation,
      hasFigure: questions.hasFigure,
      figureNote: questions.figureNote,
      position: questions.position,
    })
    .from(questions)
    .where(and(inArray(questions.topicId, tree.map((t) => t.id)), eq(questions.type, type)))
    .orderBy(asc(questions.position), asc(questions.createdAt));

  // Book order: by topic (depth-first), then each topic's own order.
  const order = new Map(tree.map((t, i) => [t.id, i]));
  rows.sort((a, b) => order.get(a.topicId!)! - order.get(b.topicId!)!);
  const nameOf = new Map(tree.map((t) => [t.id, t.name]));

  // Figures for every question on screen, in one query.
  const figs = rows.length
    ? await db
        .select({ id: questionFigures.id, questionId: questionFigures.questionId, caption: questionFigures.caption })
        .from(questionFigures)
        .where(inArray(questionFigures.questionId, rows.map((r) => r.id)))
        .orderBy(asc(questionFigures.position), asc(questionFigures.createdAt))
    : [];
  const figuresOf = new Map<string, { id: string; caption: string | null }[]>();
  for (const f of figs) {
    const list = figuresOf.get(f.questionId) ?? [];
    list.push({ id: f.id, caption: f.caption });
    figuresOf.set(f.questionId, list);
  }

  // The signed-in reader's annotations for these questions, in one query.
  const user = await currentUser();
  const anns =
    user && rows.length
      ? await db
          .select()
          .from(annotations)
          .where(and(eq(annotations.userId, user.id), inArray(annotations.questionId, rows.map((r) => r.id))))
      : [];

  const topic = crumbs.path.at(-1)!;
  const parents = crumbs.path.slice(0, -1).map((t) => t.name);
  const info: ReadingInfo = {
    title: topic.name,
    subtitle: [crumbs.subject.name, ...parents].join(" · "),
    backHref: `/subjects/${crumbs.subject.id}`,
    topicId,
    kind: type,
  };

  const base = rows.map((q, i) => ({
    id: q.id,
    n: i + 1,
    stem: q.stem,
    source: q.source,
    sourceBoard: q.sourceBoard,
    sourceYear: q.sourceYear,
    explanation: q.explanation,
    hasFigure: q.hasFigure,
    figureNote: q.figureNote,
    figures: figuresOf.get(q.id) ?? [],
    section: q.topicId === topicId ? null : (nameOf.get(q.topicId!) ?? null),
    body: q.body,
  }));

  if (type === "mcq") {
    return (
      <McqReader
        key={user ? "signed-in" : "guest"}
        info={info}
        questions={base.map(({ body, ...q }) => ({ ...q, ...(body as McqBody) }))}
        annotations={anns}
        signedIn={!!user}
      />
    );
  }
  return (
    <CqReader
      key={user ? "signed-in" : "guest"}
      info={info}
      questions={base.map(({ body, ...q }) => ({ ...q, ...(body as CqBody) }))}
      annotations={anns}
      signedIn={!!user}
    />
  );
}

export default function ReadPage({ params }: PageProps<"/read/[topicId]/[type]">) {
  return (
    <Suspense fallback={<ReaderLoading fileName="Loading…" />}>
      <Reading params={params} />
    </Suspense>
  );
}
