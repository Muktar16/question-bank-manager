import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HIGHLIGHT_COLORS, annotations } from "@/db/schema";
import { currentUser } from "@/lib/user-auth";

const UUID = /^[0-9a-f-]{36}$/i;
const cleanText = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

type Ctx = RouteContext<"/api/annotations/[id]">;

/** Edits what an annotation says (its color or its note body), never where it sits. */
export async function PATCH(request: Request, ctx: Ctx) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in to annotate." }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "Bad id." }, { status: 400 });

  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }

  const patch: Partial<typeof annotations.$inferInsert> = { updatedAt: new Date() };
  if ("color" in b) {
    const color = b.color as (typeof HIGHLIGHT_COLORS)[number] | null;
    if (color !== null && !(HIGHLIGHT_COLORS as readonly string[]).includes(color)) {
      return Response.json({ error: "Bad color." }, { status: 400 });
    }
    patch.color = color;
  }
  if ("body" in b) patch.body = cleanText(b.body, 3000);

  const [row] = await db
    .update(annotations)
    .set(patch)
    .where(and(eq(annotations.id, id), eq(annotations.userId, user.id)))
    .returning();
  if (!row) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json(row);
}

export async function DELETE(_request: Request, ctx: Ctx) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in to annotate." }, { status: 401 });
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "Bad id." }, { status: 400 });

  const [row] = await db
    .delete(annotations)
    .where(and(eq(annotations.id, id), eq(annotations.userId, user.id)))
    .returning({ id: annotations.id });
  if (!row) return Response.json({ error: "Not found." }, { status: 404 });
  return Response.json({ ok: true });
}
