import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { currentUser } from "@/lib/user-auth";

const { readMarks } = schema;

type Op = { id: string; mark: { d: string; at: number } | null; at: number };
const UUID = /^[0-9a-f-]{36}$/i;
const cleanMark = (m: unknown) =>
  m && typeof m === "object" && typeof (m as Op["mark"])!.d === "string" && typeof (m as Op["mark"])!.at === "number"
    ? { d: (m as Op["mark"])!.d.slice(0, 2000), at: (m as Op["mark"])!.at }
    : null;

/** Every mark for the signed-in reader, tombstones included, so the device can merge. */
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });
  const rows = await db
    .select({ id: readMarks.questionId, mark: readMarks.mark, at: readMarks.at })
    .from(readMarks)
    .where(eq(readMarks.userId, user.id));
  return Response.json(rows);
}

/** Applies a batch of operations, last-write-wins per question. */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Not signed in" }, { status: 401 });

  let ops: unknown;
  try {
    ops = (await request.json())?.ops;
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }
  if (!Array.isArray(ops)) return Response.json({ error: "ops must be a list" }, { status: 400 });

  for (const op of ops.slice(0, 500)) {
    const { id, mark, at } = (op ?? {}) as Op;
    if (!UUID.test(id) || typeof at !== "number" || !Number.isFinite(at)) continue;
    const clean = cleanMark(mark);
    if (mark && !clean) continue;
    const atMs = Math.round(at);
    // Newer strokes win: a stale op never overwrites a newer erase or redraw.
    await db
      .insert(readMarks)
      .values({ userId: user.id, questionId: id, mark: clean, at: atMs })
      .onConflictDoUpdate({
        target: [readMarks.userId, readMarks.questionId],
        set: { mark: clean, at: atMs, updatedAt: new Date() },
        where: sql`${readMarks.at} < excluded.at`,
      });
  }
  return Response.json({ ok: true });
}
