import { currentUser } from "@/lib/user-auth";
import { gatherNotes } from "@/lib/notes";
import { isUuid } from "@/lib/catalog";

const KIND_LABEL: Record<string, string> = {
  highlight: "Highlight",
  underline: "Underline",
  strike: "Struck through",
  note: "Note",
  bookmark: "Bookmarked",
};

/** Plain-text export of one topic's highlights and notes. */
export async function GET(_request: Request, ctx: RouteContext<"/api/export/[topicId]">) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in to export." }, { status: 401 });
  const { topicId } = await ctx.params;
  if (!isUuid(topicId)) return Response.json({ error: "Bad topic." }, { status: 400 });

  const notes = await gatherNotes(topicId, user.id);
  if (!notes) return Response.json({ error: "Not found." }, { status: 404 });

  const lines: string[] = [
    `My notes — ${notes.title}`,
    notes.subtitle,
    `Exported ${new Date().toISOString().slice(0, 10)} · ${notes.questions.length} question(s) annotated`,
    "",
  ];
  for (const q of notes.questions) {
    lines.push(`Question ${q.n} (${q.type.toUpperCase()})`);
    const stem = q.stem.replace(/\s+/g, " ").trim().slice(0, 120);
    if (stem) lines.push(`  ${stem}${q.stem.length > 120 ? "…" : ""}`);
    for (const l of q.lines) {
      const tag = KIND_LABEL[l.kind] ?? l.kind;
      const color = l.color ? ` (${l.color})` : "";
      if (l.quote && l.body) lines.push(`  [${tag}${color}] "${l.quote}" — ${l.body}`);
      else if (l.quote) lines.push(`  [${tag}${color}] "${l.quote}"`);
      else if (l.body) lines.push(`  [${tag}${color}] ${l.body}`);
      else lines.push(`  [${tag}${color}]`);
    }
    lines.push("");
  }

  const safe = notes.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "topic";
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="notes-${safe}.txt"`,
    },
  });
}
