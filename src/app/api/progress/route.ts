import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/user-auth";

const { readingProgress } = schema;
const UUID = /^[0-9a-f-]{36}$/i;
const KINDS = ["mcq", "cq"] as const;

/** The signed-in reader's saved page for one reading, or null. */
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  const url = new URL(request.url);
  const topicId = url.searchParams.get("topicId") ?? "";
  const kind = url.searchParams.get("kind") ?? "";
  if (!UUID.test(topicId) || !(KINDS as readonly string[]).includes(kind)) {
    return Response.json({ error: "Bad reading." }, { status: 400 });
  }
  const [row] = await db
    .select({ pageIndex: readingProgress.pageIndex, at: readingProgress.at })
    .from(readingProgress)
    .where(
      and(
        eq(readingProgress.userId, user.id),
        eq(readingProgress.topicId, topicId),
        eq(readingProgress.kind, kind as (typeof KINDS)[number]),
      ),
    );
  return Response.json(row ?? null);
}

/** Saves the current page. Last write wins by `at`, so an older device never
 * drags the book backwards. */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  let b: { topicId?: string; kind?: string; pageIndex?: number; at?: number };
  try {
    b = await request.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  const topicId = typeof b.topicId === "string" && UUID.test(b.topicId) ? b.topicId : null;
  const kind = (KINDS as readonly string[]).includes(b.kind ?? "") ? (b.kind as (typeof KINDS)[number]) : null;
  const pageIndex = typeof b.pageIndex === "number" && Number.isFinite(b.pageIndex) && b.pageIndex >= 0 ? Math.round(b.pageIndex) : null;
  const at = typeof b.at === "number" && Number.isFinite(b.at) ? Math.round(b.at) : null;
  if (!topicId || !kind || pageIndex === null || at === null) {
    return Response.json({ error: "Bad progress." }, { status: 400 });
  }
  await db
    .insert(readingProgress)
    .values({ userId: user.id, topicId, kind, pageIndex, at })
    .onConflictDoUpdate({
      target: [readingProgress.userId, readingProgress.topicId, readingProgress.kind],
      set: { pageIndex, at, updatedAt: new Date() },
      where: sql`${readingProgress.at} < excluded.at`,
    });
  return Response.json({ ok: true });
}
