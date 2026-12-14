import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

const { questionFigures } = schema;
const UUID = /^[0-9a-f-]{36}$/i;

/** Serves a question figure's bytes. Immutable: edits create new figures. */
export async function GET(_request: Request, ctx: RouteContext<"/api/figures/[id]/file">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const [f] = await db
    .select({ data: questionFigures.data, mimeType: questionFigures.mimeType })
    .from(questionFigures)
    .where(eq(questionFigures.id, id));
  if (!f) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mimeType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
