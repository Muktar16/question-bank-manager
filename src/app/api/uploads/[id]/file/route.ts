import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

const { uploads } = schema;
const UUID = /^[0-9a-f-]{36}$/i;

export async function GET(_request: Request, ctx: RouteContext<"/api/uploads/[id]/file">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return new Response("Not found", { status: 404 });
  const [u] = await db.select().from(uploads).where(eq(uploads.id, id));
  if (!u) return new Response("Not found", { status: 404 });

  const body = u.data ?? Buffer.from(u.textContent ?? "", "utf8");
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": u.kind === "text" ? "text/plain; charset=utf-8" : u.mimeType,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(u.fileName)}`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
