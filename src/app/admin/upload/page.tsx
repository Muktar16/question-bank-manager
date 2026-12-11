import { Suspense } from "react";
import { connection } from "next/server";
import { AdminPage } from "@/components/admin/AdminPage";
import { UploadForm } from "./UploadForm";
import { aiAvailable } from "@/lib/extract/claude";
import { allTopicOptions } from "@/lib/catalog";

export const metadata = { title: "Import · Admin" };

async function AiStatus() {
  await connection(); // read the env at request time, not build time
  return aiAvailable() ? (
    <div className="alert info">
      AI reading is on. Claude reads images, scanned PDFs and text, and sorts each question into MCQ or CQ.
    </div>
  ) : (
    <div className="alert warn">
      AI reading is off: <code>ANTHROPIC_API_KEY</code> isn&apos;t set. Pasted text, .txt files and PDFs that
      contain real text still work with the built-in parser. Images and scanned PDFs need the key.
    </div>
  );
}

async function Form() {
  return <UploadForm topics={await allTopicOptions()} />;
}

export default function UploadPage() {
  return (
    <AdminPage title="Import questions" subtitle="Upload images, PDFs or text. Questions are sorted into MCQ and CQ and filed under the topic you choose.">
      <Suspense fallback={null}>
        <AiStatus />
      </Suspense>
      <Suspense fallback={<div className="skeleton card-sk" />}>
        <Form />
      </Suspense>
    </AdminPage>
  );
}
