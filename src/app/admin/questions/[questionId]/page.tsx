import { notFound } from "next/navigation";
import { Suspense } from "react";
import { db } from "@/db";
import { AdminPage, Card, PageLoading } from "@/components/admin/AdminPage";
import { QuestionForm } from "@/components/admin/QuestionForm";
import { TYPE_LABEL, allTopicOptions, isUuid, topicCrumbs } from "@/lib/catalog";

export const metadata = { title: "Edit question · Admin" };

async function Edit({ params }: { params: Promise<{ questionId: string }> }) {
  const { questionId } = await params;
  if (!isUuid(questionId)) notFound();
  const q = await db.query.questions.findFirst({ where: (x, { eq }) => eq(x.id, questionId) });
  if (!q) notFound();
  const [crumbs, options, figures] = await Promise.all([
    q.topicId ? topicCrumbs(q.topicId) : null,
    allTopicOptions(),
    db.query.questionFigures.findMany({
      where: (f, { eq }) => eq(f.questionId, questionId),
      columns: { id: true, caption: true },
      orderBy: (f, { asc }) => [asc(f.position), asc(f.createdAt)],
    }),
  ]);
  const back = q.topicId ? `/admin/topics/${q.topicId}?type=${q.type}` : "/admin/unsorted";

  return (
    <AdminPage
      crumbs={[
        { label: "Question bank", href: "/admin" },
        ...(crumbs
          ? [
              { label: crumbs.subject.name, href: `/admin/subjects/${crumbs.subject.id}` },
              ...crumbs.path.map((t) => ({ label: t.name, href: `/admin/topics/${t.id}?type=${q.type}` })),
            ]
          : [{ label: "Unsorted", href: "/admin/unsorted" }]),
        { label: "Edit" },
      ]}
      title={`Edit ${TYPE_LABEL[q.type].short}`}
      subtitle={`Last updated ${q.updatedAt.toLocaleString()}`}
    >
      <Card>
        <QuestionForm
          back={back}
          topics={options}
          draft={{
            id: q.id,
            type: q.type,
            topicId: q.topicId,
            stem: q.stem,
            options: "options" in q.body ? q.body.options : undefined,
            answer: "options" in q.body ? q.body.answer : undefined,
            parts: "parts" in q.body ? q.body.parts : undefined,
            source: q.source,
            sourceBoard: q.sourceBoard,
            sourceYear: q.sourceYear,
            explanation: q.explanation,
            figureNote: q.figureNote,
            figures: figures.map((f) => ({ id: f.id, caption: f.caption })),
          }}
        />
      </Card>
    </AdminPage>
  );
}

export default function EditQuestionPage({ params }: PageProps<"/admin/questions/[questionId]">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Edit params={params} />
    </Suspense>
  );
}
