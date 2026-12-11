import { after } from "next/server";
import { desc, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { UploadKind } from "@/db/schema";
import { isUuid } from "@/lib/catalog";
import { IMAGE_TYPES } from "@/lib/extract/claude";
import { processUpload } from "@/lib/extract/process";

const { uploads } = schema;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;

// Columns safe to send to the browser (no file bytes).
const publicCols = {
  id: uploads.id,
  fileName: uploads.fileName,
  kind: uploads.kind,
  size: uploads.size,
  status: uploads.status,
  method: uploads.method,
  error: uploads.error,
  topicId: uploads.topicId,
  mcqAdded: uploads.mcqAdded,
  cqAdded: uploads.cqAdded,
  duplicates: uploads.duplicates,
  skipped: uploads.skipped,
  createdAt: uploads.createdAt,
  finishedAt: uploads.finishedAt,
};

function kindOf(file: File): UploadKind | null {
  const name = file.name.toLowerCase();
  if ((IMAGE_TYPES as readonly string[]).includes(file.type)) return "image";
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type.startsWith("text/") || /\.(txt|md)$/.test(name)) return "text";
  return null;
}

const bad = (error: string) => Response.json({ error }, { status: 400 });

export async function POST(request: Request) {
  const form = await request.formData();
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const pasted = String(form.get("text") ?? "").trim();
  const rawTopic = String(form.get("topicId") ?? "").trim();
  if (rawTopic && !isUuid(rawTopic)) return bad("Unknown topic.");
  const topicId = rawTopic || null;
  if (topicId && !(await db.query.topics.findFirst({ where: (t, { eq }) => eq(t.id, topicId) }))) {
    return bad("That topic no longer exists. Reload the page.");
  }
  const defaultSource = String(form.get("source") ?? "").trim() || null;

  if (!files.length && !pasted) return bad("Add at least one file or paste some text.");
  if (files.length > MAX_FILES) return bad(`Upload at most ${MAX_FILES} files at a time.`);

  const rows: (typeof uploads.$inferInsert)[] = [];
  for (const file of files) {
    const kind = kindOf(file);
    if (!kind) return bad(`${file.name}: unsupported type. Use JPG, PNG, WebP, GIF, PDF or TXT.`);
    if (file.size > MAX_FILE_BYTES) return bad(`${file.name} is larger than 20 MB.`);
    const buf = Buffer.from(await file.arrayBuffer());
    rows.push({
      fileName: file.name,
      mimeType: kind === "pdf" ? "application/pdf" : file.type || "text/plain",
      kind,
      size: file.size,
      data: kind === "text" ? null : buf,
      textContent: kind === "text" ? buf.toString("utf8") : null,
      topicId,
      defaultSource,
    });
  }
  if (pasted) {
    rows.push({
      fileName: "Pasted text",
      mimeType: "text/plain",
      kind: "text",
      size: Buffer.byteLength(pasted),
      textContent: pasted,
      topicId,
      defaultSource,
    });
  }

  const created = await db.insert(uploads).values(rows).returning(publicCols);

  // Read and classify after the response is sent; the page polls GET for status.
  after(async () => {
    for (const u of created) await processUpload(u.id);
  });

  return Response.json({ uploads: created }, { status: 202 });
}

export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.get("ids");

  // Anything still "processing" after 15 minutes was cut off (e.g. server restart).
  await db
    .update(uploads)
    .set({ status: "failed", error: "Processing was interrupted. Upload the file again." })
    .where(sql`${uploads.status} = 'processing' and ${uploads.createdAt} < now() - interval '15 minutes'`);

  const list = ids
    ? await db.select(publicCols).from(uploads).where(inArray(uploads.id, ids.split(",").slice(0, 50)))
    : await db.select(publicCols).from(uploads).orderBy(desc(uploads.createdAt)).limit(20);
  return Response.json({ uploads: list });
}
