import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { db } from "@/db";
import { AdminPage, Card, PageLoading } from "@/components/admin/AdminPage";
import { AddNode, DeleteNode, MoveButtons, RenameField } from "@/components/admin/NodeControls";
import { flatten, isUuid, topicTree, type TopicNode } from "@/lib/catalog";

export const metadata = { title: "Subject · Admin" };

function Rows({ nodes }: { nodes: TopicNode[] }) {
  return nodes.map((t, i) => (
    <Fragment key={t.id}>
      <tr>
        <td className="tight">
          <MoveButtons kind="topic" id={t.id} first={i === 0} last={i === nodes.length - 1} />
        </td>
        <td>
          <span className="tree" style={{ paddingLeft: t.depth * 24 }}>
            {t.depth > 0 && <span className="tree-tick">└</span>}
            <RenameField kind="topic" id={t.id} name={t.name} href={`/admin/topics/${t.id}`} />
          </span>
        </td>
        <td className="num">
          <Link href={`/admin/topics/${t.id}?type=mcq`}>{t.counts.mcq}</Link>
        </td>
        <td className="num">
          <Link href={`/admin/topics/${t.id}?type=cq`}>{t.counts.cq}</Link>
        </td>
        <td className="tight">
          <span className="row-actions">
            <Link className="btn btn-sm" href={`/admin/topics/${t.id}`}>
              Questions
            </Link>
            <DeleteNode kind="topic" id={t.id} name={t.name} />
          </span>
        </td>
      </tr>
      <Rows nodes={t.children} />
    </Fragment>
  ));
}

async function Subject({ params }: { params: Promise<{ subjectId: string }> }) {
  const { subjectId } = await params;
  if (!isUuid(subjectId)) notFound();
  const subject = await db.query.subjects.findFirst({ where: (s, { eq }) => eq(s.id, subjectId) });
  if (!subject) notFound();
  const [level, tree] = await Promise.all([
    db.query.levels.findFirst({ where: (l, { eq }) => eq(l.id, subject.levelId) }),
    topicTree(subjectId),
  ]);
  const flat = flatten(tree);

  return (
    <AdminPage
      crumbs={[{ label: "Question bank", href: "/admin" }, { label: level?.name ?? "—", href: "/admin" }, { label: subject.name }]}
      title={<RenameField kind="subject" id={subject.id} name={subject.name} />}
      subtitle={`${level?.name} · ${flat.length} topics`}
      actions={
        <>
          <Link className="btn" href={`/subjects/${subject.id}`} target="_blank">
            View on site
          </Link>
          <DeleteNode kind="subject" id={subject.id} name={subject.name} back="/admin" />
        </>
      }
    >
      <Card title="Topics" flush>
        {tree.length ? (
          <table className="table">
            <thead>
              <tr>
                <th className="tight">Order</th>
                <th>Topic</th>
                <th className="num">MCQ</th>
                <th className="num">CQ</th>
                <th className="tight" />
              </tr>
            </thead>
            <tbody>
              <Rows nodes={tree} />
            </tbody>
          </table>
        ) : (
          <p className="empty-row">
            No topics yet. Add chapters first (e.g. <i>Chapter 2: Qualitative Chemistry</i>), then parts inside a
            chapter (e.g. <i>Part 1: Atomic Models</i>).
          </p>
        )}
      </Card>

      <Card title="Add a topic">
        <AddNode
          kind="topic"
          placeholder="e.g. Chapter 2: Qualitative Chemistry"
          hidden={{ subjectId: subject.id }}
          parents={flat.map((t) => ({ id: t.id, label: `${"  ".repeat(t.depth)}${t.name}` }))}
        />
        <p className="hint">To add a part or sub-topic, choose its chapter under “Inside…”.</p>
      </Card>
    </AdminPage>
  );
}

export default function SubjectPage({ params }: PageProps<"/admin/subjects/[subjectId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Subject params={params} />
    </Suspense>
  );
}
