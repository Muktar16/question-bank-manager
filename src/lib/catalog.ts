import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Level, QuestionType, Subject, Topic } from "@/db/schema";

const { levels, subjects, topics } = schema;

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID.test(s);

export type TopicNode = Topic & {
  depth: number;
  children: TopicNode[];
  /** counts include every sub-topic below this one */
  counts: Record<QuestionType, number>;
};

/** All topics of a subject as a tree, with question counts rolled up. */
export async function topicTree(subjectId: string): Promise<TopicNode[]> {
  const [rows, counts] = await Promise.all([
    db.select().from(topics).where(eq(topics.subjectId, subjectId)).orderBy(asc(topics.position), asc(topics.createdAt)),
    db.execute<{ topic_id: string; type: QuestionType; n: number }>(sql`
      select q.topic_id, q.type, count(*)::int as n
      from questions q join topics t on t.id = q.topic_id
      where t.subject_id = ${subjectId}
      group by q.topic_id, q.type`),
  ]);

  const byId = new Map<string, TopicNode>();
  for (const r of rows) byId.set(r.id, { ...r, depth: 0, children: [], counts: { mcq: 0, cq: 0 } });
  for (const c of counts.rows) {
    const n = byId.get(c.topic_id);
    if (n && c.type in n.counts) n.counts[c.type] = c.n;
  }

  const roots: TopicNode[] = [];
  for (const n of byId.values()) {
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    if (parent) parent.children.push(n);
    else roots.push(n);
  }

  const walk = (list: TopicNode[], depth: number) => {
    for (const n of list) {
      n.depth = depth;
      walk(n.children, depth + 1);
      for (const c of n.children) {
        n.counts.mcq += c.counts.mcq;
        n.counts.cq += c.counts.cq;
      }
    }
  };
  walk(roots, 0);
  return roots;
}

/** Depth-first flat list (for selects and indented tables). */
export function flatten(tree: TopicNode[]): TopicNode[] {
  return tree.flatMap((n) => [n, ...flatten(n.children)]);
}

export type Crumbs = { level: Level; subject: Subject; path: Topic[] };

/** Level, subject and the topic chain from root down to (and including) topicId. */
export async function topicCrumbs(topicId: string): Promise<Crumbs | null> {
  const chain = await db.execute<{ id: string; depth: number }>(sql`
    with recursive up as (
      select id, parent_id, 0 as depth from topics where id = ${topicId}
      union all
      select t.id, t.parent_id, up.depth + 1 from topics t join up on t.id = up.parent_id
    )
    select id, depth from up`);
  if (!chain.rows.length) return null;

  const ids = chain.rows.sort((a, b) => b.depth - a.depth).map((r) => r.id);
  const path = await db.query.topics.findMany({ where: (t, { inArray }) => inArray(t.id, ids) });
  path.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));

  const subject = await db.query.subjects.findFirst({ where: (s, { eq }) => eq(s.id, path[0].subjectId) });
  if (!subject) return null;
  const level = await db.query.levels.findFirst({ where: (l, { eq }) => eq(l.id, subject.levelId) });
  if (!level) return null;
  return { level, subject, path };
}

/** The topic itself and every topic below it, depth-first in display order. */
export async function topicWithDescendants(topicId: string): Promise<{ id: string; name: string; depth: number }[]> {
  const res = await db.execute<{ id: string; name: string; depth: number }>(sql`
    with recursive down as (
      select id, name, 0 as depth, ''::text as k
      from topics where id = ${topicId}
      union all
      select t.id, t.name, d.depth + 1,
        d.k || '/' || lpad(t.position::text, 8, '0') || to_char(t.created_at, 'YYYYMMDDHH24MISSUS')
      from topics t join down d on t.parent_id = d.id
    )
    select id, name, depth from down order by k`);
  return res.rows;
}

export type TopicOption = { id: string; label: string; group: string };

/** Every topic in the bank, grouped "Level › Subject", indented by depth. For pickers. */
export async function allTopicOptions(): Promise<TopicOption[]> {
  const [lv, sb] = await Promise.all([
    db.select().from(levels).orderBy(asc(levels.position), asc(levels.createdAt)),
    db.select().from(subjects).orderBy(asc(subjects.position), asc(subjects.createdAt)),
  ]);
  const out: TopicOption[] = [];
  for (const l of lv) {
    for (const s of sb.filter((x) => x.levelId === l.id)) {
      const flat = flatten(await topicTree(s.id));
      for (const t of flat) {
        out.push({ id: t.id, group: `${l.name} › ${s.name}`, label: `${"  ".repeat(t.depth)}${t.name}` });
      }
    }
  }
  return out;
}

export const TYPE_LABEL: Record<QuestionType, { short: string; long: string }> = {
  mcq: { short: "MCQ", long: "Multiple Choice Questions" },
  cq: { short: "CQ", long: "Creative Questions" },
};
