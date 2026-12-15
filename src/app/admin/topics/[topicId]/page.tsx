import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { QuestionType } from "@/db/schema";
import { AdminPage, Card, PageLoading } from "@/components/admin/AdminPage";
import { AddNode, DeleteNode, MoveButtons, RenameField } from "@/components/admin/NodeControls";
import { QuestionForm } from "@/components/admin/QuestionForm";
import { QuestionPreview } from "@/components/admin/QuestionPreview";
import { QuestionRowActions } from "@/components/admin/QuestionRowActions";
import { TYPE_LABEL, allTopicOptions, isUuid, topicCrumbs } from "@/lib/catalog";

export const metadata = { title: "Topic · Admin" };

const { questions, topics } = schema;

async function Topic({
  params,
  searchParams,
}: {
  params: Promise<{ topicId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ topicId }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(topicId)) notFound();
  const type: QuestionType = sp.type === "cq" ? "cq" : "mcq";

  const crumbs = await topicCrumbs(topicId);
  if (!crumbs) notFound();
  const topic = crumbs.path.at(-1)!;

  const [children, list, counts, options] = await Promise.all([
    db.select().from(topics).where(eq(topics.parentId, topicId)).orderBy(asc(topics.position), asc(topics.createdAt)),
    db
      .select()
      .from(questions)
      .where(and(eq(questions.topicId, topicId), eq(questions.type, type)))
      .orderBy(asc(questions.position), asc(questions.createdAt)),
    db.execute<{ type: QuestionType; n: number }>(
      sql`select type, count(*)::int as n from questions where topic_id = ${topicId} group by type`,
    ),
    allTopicOptions(),
  ]);
  const n = (t: QuestionType) => counts.rows.find((r) => r.type === t)?.n ?? 0;
  const parentHref = topic.parentId ? `/admin/topics/${topic.parentId}` : `/admin/subjects/${crumbs.subject.id}`;

  return (
    <AdminPage
      crumbs={[
        { label: "Question bank", href: "/admin" },
        { label: crumbs.level.name, href: "/admin" },
        { label: crumbs.subject.name, href: `/admin/subjects/${crumbs.subject.id}` },
        ...crumbs.path.slice(0, -1).map((t) => ({ label: t.name, href: `/admin/topics/${t.id}` })),
        { label: topic.name },
      ]}
      title={<RenameField kind="topic" id={topic.id} name={topic.name} />}
      subtitle={`${crumbs.subject.name} · ${crumbs.level.name}`}
      actions={
        <>
          <Link className="btn btn-primary" href={`/admin/topics/${topic.id}/ai-import`}>
            Upload Question Text For AI
          </Link>
          <Link className="btn" href={`/read/${topic.id}/${type}`} target="_blank">
            Preview as student
          </Link>
          <DeleteNode kind="topic" id={topic.id} name={topic.name} back={parentHref} />
        </>
      }
    >
      <Card title={`Sub-topics (${children.length})`} flush>
        {children.length > 0 && (
          <table className="table">
            <tbody>
              {children.map((c, i) => (
                <tr key={c.id}>
                  <td className="tight">
                    <MoveButtons kind="topic" id={c.id} first={i === 0} last={i === children.length - 1} />
                  </td>
                  <td>
                    <RenameField kind="topic" id={c.id} name={c.name} href={`/admin/topics/${c.id}`} />
                  </td>
                  <td className="tight">
                    <DeleteNode kind="topic" id={c.id} name={c.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="card-foot">
          <AddNode
            kind="topic"
            placeholder="Add a part inside this topic, e.g. Part 1: Atomic Models"
            hidden={{ subjectId: crumbs.subject.id, parentId: topic.id }}
          />
        </div>
      </Card>

      <nav className="tabs" role="tablist">
        {(["mcq", "cq"] as const).map((t) => (
          <Link key={t} href={`?type=${t}`} role="tab" aria-selected={t === type} className={t === type ? "on" : ""}>
            {TYPE_LABEL[t].long}
            <span className="badge">{n(t)}</span>
          </Link>
        ))}
      </nav>

      <Card title={`${TYPE_LABEL[type].short} questions`} flush>
        {list.length === 0 ? (
          <p className="empty-row">No {TYPE_LABEL[type].short} questions in this topic yet. Add the first one below.</p>
        ) : (
          <ol className="qlist">
            {list.map((q, i) => (
              <li key={q.id}>
                <QuestionPreview q={q} n={i + 1} />
                <QuestionRowActions id={q.id} first={i === 0} last={i === list.length - 1} />
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card title={`Add ${type === "mcq" ? "an MCQ" : "a CQ"}`}>
        <QuestionForm
          key={`${topic.id}-${type}`}
          draft={{ type, topicId: topic.id, stem: "", source: null, figureNote: null }}
          topics={options}
        />
      </Card>
    </AdminPage>
  );
}

export default function TopicPage({ params, searchParams }: PageProps<"/admin/topics/[topicId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Topic params={params} searchParams={searchParams} />
    </Suspense>
  );
}
