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

export const metadata = { title: "Reader · Question Bank" };

const { questions } = schema;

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

  const topic = crumbs.path.at(-1)!;
  const parents = crumbs.path.slice(0, -1).map((t) => t.name);
  const info: ReadingInfo = {
    title: topic.name,
    subtitle: [crumbs.subject.name, ...parents].join(" · "),
    backHref: `/subjects/${crumbs.subject.id}`,
  };

  const base = rows.map((q, i) => ({
    id: q.id,
    n: i + 1,
    stem: q.stem,
    source: q.source,
    hasFigure: q.hasFigure,
    figureNote: q.figureNote,
    section: q.topicId === topicId ? null : (nameOf.get(q.topicId!) ?? null),
    body: q.body,
  }));

  if (type === "mcq") {
    return (
      <McqReader
        info={info}
        questions={base.map(({ body, ...q }) => ({ ...q, ...(body as McqBody) }))}
      />
    );
  }
  return <CqReader info={info} questions={base.map(({ body, ...q }) => ({ ...q, ...(body as CqBody) }))} />;
}

export default function ReadPage({ params }: PageProps<"/read/[topicId]/[type]">) {
  return (
    <Suspense fallback={<ReaderLoading fileName="Loading…" />}>
      <Reading params={params} />
    </Suspense>
  );
}
