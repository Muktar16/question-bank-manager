import Link from "next/link";
import { notFound } from "next/navigation";
import { Fragment, Suspense } from "react";
import { db } from "@/db";
import { PaperScreen } from "@/components/TopBar";
import { Crumbs } from "@/components/Crumbs";
import { isUuid, topicTree, type TopicNode } from "@/lib/catalog";

export const metadata = { title: "Topics · Question Bank" };

function Rows({ nodes }: { nodes: TopicNode[] }) {
  return nodes.map((t) => (
    <Fragment key={t.id}>
      <tr className={t.depth === 0 ? "chapter" : undefined}>
        <td style={{ paddingLeft: 6 + t.depth * 22 }}>{t.name}</td>
        <td className="n">
          {t.counts.mcq > 0 ? <Link href={`/read/${t.id}/mcq`}>MCQ ({t.counts.mcq})</Link> : <span className="src">—</span>}
        </td>
        <td className="n">
          {t.counts.cq > 0 ? <Link href={`/read/${t.id}/cq`}>CQ ({t.counts.cq})</Link> : <span className="src">—</span>}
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

  return (
    <>
      <Crumbs items={[{ label: "Library", href: "/" }, { label: level?.name ?? "" }, { label: subject.name }]} />
      <div className="paper-head">
        <h2>{subject.name.toUpperCase()}</h2>
        <div className="sub">{level?.name} · Contents</div>
      </div>
      <div className="meta">
        <span>Topic</span>
        <span>Read</span>
      </div>
      {tree.length ? (
        <table className="ledger contents">
          <tbody>
            <Rows nodes={tree} />
          </tbody>
        </table>
      ) : (
        <p className="note">Topics coming soon.</p>
      )}
      <p className="src" style={{ marginTop: 16 }}>
        Reading a chapter includes every part inside it.
      </p>
    </>
  );
}

export default function SubjectPage({ params }: PageProps<"/subjects/[subjectId]">) {
  return (
    <PaperScreen fileName="Contents.pdf">
      <Suspense fallback={<p className="note">Loading…</p>}>
        <Subject params={params} />
      </Suspense>
    </PaperScreen>
  );
}
