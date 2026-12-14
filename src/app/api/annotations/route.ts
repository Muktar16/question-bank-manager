import { db, schema } from "@/db";
import type { AnnotationKind, HighlightColor } from "@/db/schema";
import { validAnchor } from "@/lib/annotate";
import { currentUser } from "@/lib/user-auth";

const { ANNOTATION_KINDS, HIGHLIGHT_COLORS, annotations } = schema;
const UUID = /^[0-9a-f-]{36}$/i;

const cleanText = (v: unknown, max: number) =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/**
 * Creates an annotation for the signed-in reader. Guests can't annotate:
 * this is per-user server data (unlike read marks, which stay local-first).
 */
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: "Sign in to annotate." }, { status: 401 });

  let b: Record<string, unknown>;
  try {
    b = await request.json();
  } catch {
    return Response.json({ error: "Bad JSON" }, { status: 400 });
  }

  const questionId = String(b.questionId ?? "");
  if (!UUID.test(questionId)) return Response.json({ error: "Bad question." }, { status: 400 });

  const kind = b.kind as AnnotationKind;
  if (!(ANNOTATION_KINDS as readonly string[]).includes(kind)) {
    return Response.json({ error: "Bad kind." }, { status: 400 });
  }

  let color: HighlightColor | null = null;
  if (kind === "highlight") {
    color = b.color as HighlightColor;
    if (!(HIGHLIGHT_COLORS as readonly string[]).includes(color)) {
      return Response.json({ error: "Pick one of the five colors." }, { status: 400 });
    }
  }

  const anchor = kind === "bookmark" ? null : validAnchor(b.anchor) ? b.anchor : null;
  if (kind !== "bookmark" && !anchor) return Response.json({ error: "Bad selection." }, { status: 400 });

  const quote = anchor ? cleanText(b.quote, 3000) : null;
  const body = kind === "note" ? cleanText(b.body, 3000) : null;
  if (kind === "note" && !body) return Response.json({ error: "Write the note first." }, { status: 400 });

  const [row] = await db
    .insert(annotations)
    .values({ userId: user.id, questionId, kind, color, anchor, quote, body })
    .returning();
  return Response.json(row, { status: 201 });
}
