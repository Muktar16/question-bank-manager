import Link from "next/link";
import { Suspense } from "react";
import { asc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { PaperScreen } from "@/components/TopBar";

const { levels, subjects } = schema;

async function Library() {
  const [lv, sb, counts] = await Promise.all([
    db.select().from(levels).orderBy(asc(levels.position), asc(levels.createdAt)),
    db.select().from(subjects).orderBy(asc(subjects.position), asc(subjects.createdAt)),
    db.execute<{ subject_id: string; mcq: number; cq: number }>(sql`
      select t.subject_id,
        count(q.id) filter (where q.type = 'mcq')::int as mcq,
        count(q.id) filter (where q.type = 'cq')::int as cq
      from topics t join questions q on q.topic_id = t.id
      group by t.subject_id`),
  ]);
  const n = new Map(counts.rows.map((r) => [r.subject_id, r]));

  if (!lv.length) {
    return (
      <div className="empty" style={{ marginTop: 60 }}>
        <b>The question bank is empty.</b>
        <p>
          An admin can start building it from the <Link href="/admin">admin panel</Link>.
        </p>
      </div>
    );
  }

  return lv.map((l) => {
    const subs = sb.filter((s) => s.levelId === l.id);
    return (
      <section key={l.id} className="shelf">
        <h3>{l.name}</h3>
        {l.description && <p className="src">{l.description}</p>}
        {subs.length ? (
          <div className="book-grid">
            {subs.map((s) => {
              const c = n.get(s.id);
              return (
                <Link key={s.id} href={`/subjects/${s.id}`} className="book">
                  <b>{s.name}</b>
                  <span>
                    {c?.mcq ?? 0} MCQ · {c?.cq ?? 0} CQ
                  </span>
                </Link>
              );
            })}
          </div>
        ) : (
          <p className="note">Subjects coming soon.</p>
        )}
      </section>
    );
  });
}

export default function Home() {
  return (
    <PaperScreen fileName="Question_Bank.pdf">
      <div className="paper-head">
        <h2>QUESTION BANK</h2>
        <div className="sub">Choose a class, then a subject, then a topic to read</div>
      </div>
      <div className="meta">
        <span>Library</span>
        <span>MCQ · CQ</span>
      </div>
      <Suspense fallback={<p className="note">Loading…</p>}>
        <Library />
      </Suspense>
    </PaperScreen>
  );
}
