import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { currentUser } from "@/lib/user-auth";
import { gatherNotes } from "@/lib/notes";
import { isUuid } from "@/lib/catalog";
import { PaperScreen } from "@/components/TopBar";
import { MathText } from "@/components/reader/MathText";

export const metadata = { title: "My notes · Question Bank" };
// The notes page always needs the session — let it block instead of streaming.
export const instant = false;

const KIND_LABEL: Record<string, string> = {
  highlight: "Highlight",
  underline: "Underline",
  strike: "Struck through",
  note: "Note",
  bookmark: "Bookmarked",
};

async function Reading({ topicId }: { topicId: string }) {
  const user = await currentUser();
  if (!user) redirect(`/signin?next=${encodeURIComponent(`/notes/${topicId}`)}`);
  if (!isUuid(topicId)) notFound();
  const notes = await gatherNotes(topicId, user.id);
  if (!notes) notFound();

  const counts = notes.questions.reduce(
    (acc, q) => {
      for (const l of q.lines) acc[l.kind] = (acc[l.kind] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <PaperScreen fileName={`My notes — ${notes.title}`}>
      <div className="paper-head">
        <h2>My notes — {notes.title}</h2>
        <div className="sub">{notes.subtitle}</div>
      </div>
      <div className="meta">
        <span>
          {notes.questions.length} question(s) annotated
          {counts.highlight ? ` · ${counts.highlight} highlight(s)` : ""}
          {counts.note ? ` · ${counts.note} note(s)` : ""}
          {counts.bookmark ? ` · ${counts.bookmark} bookmark(s)` : ""}
        </span>
        <span className="no-print">
          <a href={`/api/export/${topicId}`} className="pbtn" download>
            Download as text
          </a>
        </span>
      </div>
      <p className="note">
        [
        <Link href={notes.mcqHref} className="crumbs-link">
          Open MCQ reading
        </Link>{" "}
        ·{" "}
        <Link href={notes.cqHref} className="crumbs-link">
          Open CQ reading
        </Link>{" "}
        · Print this page to keep a paper copy.]
      </p>

      {notes.questions.length === 0 ? (
        <p className="src" style={{ textAlign: "center", marginTop: 40 }}>
          Nothing here yet — highlight or note something while reading and it will gather on this page.
        </p>
      ) : (
        <div className="notes-list">
          {notes.questions.map((q) => (
            <section className="note-q" key={q.id}>
              <h4>
                Question {q.n} <span className="note-kind">{q.type.toUpperCase()}</span>
              </h4>
              <div className="note-stem">
                <MathText text={q.stem} />
              </div>
              <ul>
                {q.lines.map((l, i) => (
                  <li key={i} className="note-line">
                    <span className={`note-tag${l.color ? ` sw-${l.color}` : ""}`}>{KIND_LABEL[l.kind] ?? l.kind}</span>
                    {l.quote && <span className="note-quote">“{l.quote}”</span>}
                    {l.body && <span className="note-body">— {l.body}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PaperScreen>
  );
}

export default async function NotesPage({ params }: PageProps<"/notes/[topicId]">) {
  const { topicId } = await params;
  if (!isUuid(topicId)) notFound();
  return (
    <Suspense fallback={null}>
      <Reading topicId={topicId} />
    </Suspense>
  );
}
