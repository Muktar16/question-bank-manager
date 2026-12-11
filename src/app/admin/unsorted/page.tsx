import { Suspense } from "react";
import { asc, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { AdminPage, Card } from "@/components/admin/AdminPage";
import { QuestionPreview } from "@/components/admin/QuestionPreview";
import { QuestionRowActions } from "@/components/admin/QuestionRowActions";
import { TopicSelect } from "@/components/admin/TopicSelect";
import { assignQuestions } from "../actions";
import { allTopicOptions } from "@/lib/catalog";

export const metadata = { title: "Unsorted · Admin" };

const { questions } = schema;

async function Inbox() {
  const [list, options] = await Promise.all([
    db
      .select()
      .from(questions)
      .where(isNull(questions.topicId))
      .orderBy(asc(questions.type), asc(questions.position), asc(questions.createdAt))
      .limit(500),
    allTopicOptions(),
  ]);

  if (!list.length) {
    return (
      <Card>
        <p className="empty-row">
          Nothing to file. Questions show up here when they are imported without a topic, or when their topic is
          deleted.
        </p>
      </Card>
    );
  }

  return (
    <form action={assignQuestions}>
      <Card
        flush
        title={`${list.length} question(s)`}
        actions={
          <span className="toolbar">
            <TopicSelect name="topicId" options={options} aria-label="Move selected to topic" />
            <button className="btn btn-primary">Move selected</button>
          </span>
        }
      >
        {options.length === 0 && <div className="alert warn">Create a topic first, then file questions into it.</div>}
        <ol className="qlist">
          {list.map((q, i) => (
            <li key={q.id} className="pick">
              <label className="pick-box" title="Select">
                <input type="checkbox" name="ids" value={q.id} />
                <span className="badge">{q.type.toUpperCase()}</span>
              </label>
              <QuestionPreview q={q} n={i + 1} />
              <QuestionRowActions id={q.id} first={i === 0} last={i === list.length - 1} movable={false} />
            </li>
          ))}
        </ol>
      </Card>
    </form>
  );
}

export default function UnsortedPage() {
  return (
    <AdminPage
      title="Unsorted"
      subtitle="Questions that aren't filed under a topic yet. Tick them, choose a topic, and move them."
    >
      <Suspense fallback={<div className="skeleton card-sk" />}>
        <Inbox />
      </Suspense>
    </AdminPage>
  );
}
