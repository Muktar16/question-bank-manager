import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AdminPage, PageLoading } from "@/components/admin/AdminPage";
import { isUuid, topicCrumbs } from "@/lib/catalog";
import { AiImportForm } from "./AiImportForm";

export const metadata = { title: "Import with AI · Admin" };

async function AiImport({ params }: { params: Promise<{ topicId: string }> }) {
  const { topicId } = await params;
  if (!isUuid(topicId)) notFound();
  const crumbs = await topicCrumbs(topicId);
  if (!crumbs) notFound();
  const topic = crumbs.path.at(-1)!;
  const context = [crumbs.level.name, crumbs.subject.name, ...crumbs.path.map((t) => t.name)].join(" › ");

  return (
    <AdminPage
      crumbs={[
        { label: "Question bank", href: "/admin" },
        { label: crumbs.level.name, href: "/admin" },
        { label: crumbs.subject.name, href: `/admin/subjects/${crumbs.subject.id}` },
        ...crumbs.path.map((t) => ({ label: t.name, href: `/admin/topics/${t.id}` })),
        { label: "Import with AI" },
      ]}
      title="Upload question text for AI"
      subtitle={`Questions are added to ${topic.name} · ${crumbs.subject.name}`}
      actions={
        <Link className="btn" href={`/admin/topics/${topic.id}`}>
          Back to topic
        </Link>
      }
    >
      <AiImportForm topicId={topic.id} context={context} />
    </AdminPage>
  );
}

export default function AiImportPage({ params }: PageProps<"/admin/topics/[topicId]/ai-import">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AiImport params={params} />
    </Suspense>
  );
}
