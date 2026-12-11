import Link from "next/link";
import { Suspense } from "react";
import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminPage, Card } from "@/components/admin/AdminPage";
import {
  AddNode,
  DeleteNode,
  MoveButtons,
  RenameField,
} from "@/components/admin/NodeControls";

export const metadata = { title: "Question bank · Admin" };

const { levels, subjects } = schema;

async function Dashboard() {
  const [lv, sb, perSubject, totals] = await Promise.all([
    db
      .select()
      .from(levels)
      .orderBy(asc(levels.position), asc(levels.createdAt)),
    db
      .select()
      .from(subjects)
      .orderBy(asc(subjects.position), asc(subjects.createdAt)),
    db.execute<{
      subject_id: string;
      topics: number;
      mcq: number;
      cq: number;
    }>(sql`
      select t.subject_id, count(distinct t.id)::int as topics,
        count(q.id) filter (where q.type = 'mcq')::int as mcq,
        count(q.id) filter (where q.type = 'cq')::int as cq
      from topics t left join questions q on q.topic_id = t.id
      group by t.subject_id`),
    db.execute<{
      topics: number;
      mcq: number;
      cq: number;
      unsorted: number;
    }>(sql`
      select (select count(*) from topics)::int as topics,
        (select count(*) from questions where type = 'mcq')::int as mcq,
        (select count(*) from questions where type = 'cq')::int as cq,
        (select count(*) from questions where topic_id is null)::int as unsorted`),
  ]);
  const stats = new Map(perSubject.rows.map((r) => [r.subject_id, r]));
  const t = totals.rows[0];

  return (
    <>
      <div className="stats">
        <div className="stat-card">
          <span>Classes</span>
          <b>{lv.length}</b>
        </div>
        <div className="stat-card">
          <span>Subjects</span>
          <b>{sb.length}</b>
        </div>
        <div className="stat-card">
          <span>Topics</span>
          <b>{t.topics}</b>
        </div>
        <div className="stat-card">
          <span>MCQ</span>
          <b>{t.mcq}</b>
        </div>
        <div className="stat-card">
          <span>CQ</span>
          <b>{t.cq}</b>
        </div>
        <Link
          className={`stat-card${t.unsorted ? " warn" : ""}`}
          href="/admin/unsorted"
        >
          <span>Unsorted</span>
          <b>{t.unsorted}</b>
        </Link>
      </div>

      {lv.length === 0 && (
        <div className="callout">
          <b>Start here.</b> Add a class or semester below, for example{" "}
          <b>HSC</b>. Then add subjects to it, topics to each subject, and
          questions to each topic.
        </div>
      )}

      {lv.map((l, li) => {
        const subs = sb.filter((s) => s.levelId === l.id);
        return (
          <Card
            key={l.id}
            flush
            title={
              <span className="title-row">
                <MoveButtons
                  kind="level"
                  id={l.id}
                  first={li === 0}
                  last={li === lv.length - 1}
                />
                <RenameField kind="level" id={l.id} name={l.name} />
                <span className="badge">{subs.length} subjects</span>
              </span>
            }
            actions={<DeleteNode kind="level" id={l.id} name={l.name} />}
          >
            {subs.length > 0 && (
              <table className="table">
                <thead>
                  <tr>
                    <th className="tight">Order</th>
                    <th>Subject</th>
                    <th className="num">Topics</th>
                    <th className="num">MCQ</th>
                    <th className="num">CQ</th>
                    <th className="tight" />
                  </tr>
                </thead>
                <tbody>
                  {subs.map((s, si) => {
                    const st = stats.get(s.id);
                    return (
                      <tr key={s.id}>
                        <td className="tight">
                          <MoveButtons
                            kind="subject"
                            id={s.id}
                            first={si === 0}
                            last={si === subs.length - 1}
                          />
                        </td>
                        <td>
                          <RenameField
                            kind="subject"
                            id={s.id}
                            name={s.name}
                            href={`/admin/subjects/${s.id}`}
                          />
                        </td>
                        <td className="num">{st?.topics ?? 0}</td>
                        <td className="num">{st?.mcq ?? 0}</td>
                        <td className="num">{st?.cq ?? 0}</td>
                        <td className="tight">
                          <span className="row-actions">
                            <Link
                              className="btn btn-sm"
                              href={`/admin/subjects/${s.id}`}
                            >
                              Manage
                            </Link>
                            <DeleteNode
                              kind="subject"
                              id={s.id}
                              name={s.name}
                            />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="card-foot">
              <AddNode
                kind="subject"
                placeholder={`New subject in ${l.name}, e.g. Chemistry 1st Paper`}
                hidden={{ levelId: l.id }}
              />
            </div>
          </Card>
        );
      })}

      <Card title="Add a class / semester">
        <AddNode kind="level" placeholder="e.g. HSC, SSC, BCS Preliminary" />
      </Card>
    </>
  );
}

export default function AdminHome() {
  return (
    <AdminPage
      title="Question bank"
      subtitle="Classes, subjects and the topics inside them"
      actions={
        <Link className="btn" href="/admin/upload">
          Import questions
        </Link>
      }
    >
      <Suspense fallback={<div className="skeleton card-sk" />}>
        <Dashboard />
      </Suspense>
    </AdminPage>
  );
}
