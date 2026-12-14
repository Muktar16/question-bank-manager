import {
  bigint,
  boolean,
  customType,
  type AnyPgColumn,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/* ------------------------------------------------------------------ */
/* Catalogue: Level → Subject → Topic (tree)                           */
/* ------------------------------------------------------------------ */

/** A class, semester or exam track: "HSC", "SSC", "BCS Preliminary"… */
export const levels = pgTable("levels", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  description: text("description"),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
});

/** A course or paper inside a level: "Chemistry 1st Paper". */
export const subjects = pgTable(
  "subjects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    levelId: uuid("level_id")
      .notNull()
      .references(() => levels.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("subjects_level_idx").on(t.levelId)],
);

/**
 * A chapter, part or sub-topic. Topics nest to any depth through parentId,
 * e.g. "Chapter 2: Qualitative Chemistry" → "Part 1: Atomic Models".
 */
export const topics = pgTable(
  "topics",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subjectId: uuid("subject_id")
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => topics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("topics_subject_idx").on(t.subjectId), index("topics_parent_idx").on(t.parentId)],
);

/* ------------------------------------------------------------------ */
/* Questions                                                           */
/* ------------------------------------------------------------------ */

/**
 * Every question type lives in one table; the type-specific content sits in
 * `body`. Adding a type (true/false, short answer…) means adding a body shape,
 * a form and a reader, not a table.
 */
export const QUESTION_TYPES = ["mcq", "cq"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export type CqPart = {
  label: string;
  text: string;
  marks: number | null;
  /** worked solution (উত্তর/সমাধান), optional; absent on older rows */
  solution?: string | null;
};
export type McqBody = { options: string[]; /** index into options, null if unknown */ answer: number | null };
export type CqBody = { parts: CqPart[] };
export type QuestionBody = McqBody | CqBody;

/** Image mime types accepted for question figures. */
export const FIGURE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export type UploadKind = "image" | "pdf" | "text";
export type UploadStatus = "processing" | "done" | "failed";

/** One uploaded file (or one block of pasted text) for bulk import. */
export const uploads = pgTable("uploads", {
  id: uuid("id").primaryKey().defaultRandom(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  kind: text("kind").$type<UploadKind>().notNull(),
  size: integer("size").notNull().default(0),
  data: bytea("data"),
  textContent: text("text_content"),
  status: text("status").$type<UploadStatus>().notNull().default("processing"),
  /** "ai" (Claude) or "rules" (built-in text parser) */
  method: text("method"),
  error: text("error"),
  /** where imported questions go; null puts them in Unsorted */
  topicId: uuid("topic_id").references(() => topics.id, { onDelete: "set null" }),
  defaultSource: text("default_source"),
  mcqAdded: integer("mcq_added").notNull().default(0),
  cqAdded: integer("cq_added").notNull().default(0),
  duplicates: integer("duplicates").notNull().default(0),
  /** items that looked like questions but were incomplete */
  skipped: integer("skipped").notNull().default(0),
  createdAt: createdAt(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const questions = pgTable(
  "questions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** null = Unsorted (imported but not yet filed, or its topic was deleted) */
    topicId: uuid("topic_id").references(() => topics.id, { onDelete: "set null" }),
    type: text("type").$type<QuestionType>().notNull(),
    /** MCQ question line, or the CQ stimulus (উদ্দীপক) */
    stem: text("stem").notNull(),
    body: jsonb("body").$type<QuestionBody>().notNull(),
    /** e.g. "Dhaka Board 2023" — free text, may hold school or guide names too */
    source: text("source"),
    /** structured source, for board/year filtering later */
    sourceBoard: text("source_board"),
    sourceYear: integer("source_year"),
    /** worked explanation shown with the answer key (MCQ) */
    explanation: text("explanation"),
    hasFigure: boolean("has_figure").notNull().default(false),
    /** fallback when no image has been uploaded yet; set from Claude's import note */
    figureNote: text("figure_note"),
    position: integer("position").notNull().default(0),
    /** normalised text hash, so the same question isn't stored twice */
    contentHash: text("content_hash").notNull().unique(),
    uploadId: uuid("upload_id").references(() => uploads.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("questions_topic_type_idx").on(t.topicId, t.type)],
);

/**
 * A picture that belongs to a question (a circuit, a graph, a table shot).
 * Stored as bytes in the database like uploads, so it needs no extra service;
 * `/api/figures/[id]/file` serves it. If storage outgrows the database,
 * this table is the single place to swap for blob URLs.
 */
export const questionFigures = pgTable(
  "question_figures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    caption: text("caption"),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull().default(0),
    data: bytea("data").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("figures_question_idx").on(t.questionId)],
);

export type Level = typeof levels.$inferSelect;
export type Subject = typeof subjects.$inferSelect;
export type Topic = typeof topics.$inferSelect;
export type Question = typeof questions.$inferSelect;
export type QuestionFigure = typeof questionFigures.$inferSelect;
export type Upload = typeof uploads.$inferSelect;

/* ------------------------------------------------------------------ */
/* Readers: accounts, sessions and synced read marks                   */
/* ------------------------------------------------------------------ */

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  /** scrypt: "scrypt$<salt>$<hash>" — hashed with node:crypto, no external service */
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

/** One row per signed-in device; the cookie holds the raw token, we keep its hash. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export type MarkData = { /** stroke path in the number button's pixel space */ d: string; /** drawn at (ms) */ at: number };

/**
 * The reader's pen marks, one per question. A null `mark` is a tombstone: the
 * reader erased it later than `at`, so a re-draw from another device with an
 * older `at` must not resurrect it.
 */
export const readMarks = pgTable(
  "read_marks",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    mark: jsonb("mark").$type<MarkData | null>(),
    /** epoch ms — bigint, because a 4-byte integer overflows Date.now() */
    at: bigint("at", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("read_marks_user_question_key").on(t.userId, t.questionId)],
);

/** Where each reader stopped, per reading — so the book reopens in place on any device. */
export const readingProgress = pgTable(
  "reading_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    topicId: uuid("topic_id")
      .notNull()
      .references(() => topics.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"mcq" | "cq">().notNull(),
    pageIndex: integer("page_index").notNull(),
    /** epoch ms, for last-write-wins across devices */
    at: bigint("at", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("reading_progress_user_topic_key").on(t.userId, t.topicId, t.kind)],
);

export type User = typeof users.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type ReadMark = typeof readMarks.$inferSelect;
export type ReadingProgress = typeof readingProgress.$inferSelect;

/* ------------------------------------------------------------------ */
/* Annotations: highlights, underlines, strikes, notes, bookmarks      */
/* ------------------------------------------------------------------ */

export const ANNOTATION_KINDS = ["highlight", "underline", "strike", "note", "bookmark"] as const;
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number];

export const HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink", "orange"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/**
 * Where a selection sits in the question's source text. Offsets are UTF-16
 * code units over the field's "display projection": every LaTeX segment
 * counts as one \uFFFC character, so the same numbers work at selection time
 * (over the rendered DOM) and at render time (over the raw string).
 */
export type AnnotationAnchor = {
  field: "stem" | "option" | "part" | "explanation";
  /** which option/part; ignored for stem and explanation (use 0) */
  index: number;
  start: number;
  end: number;
};

/**
 * Reader annotations. Highlights/underlines/strikes point at a text range;
 * notes point at a range too (the annotated words carry the note chip);
 * bookmarks have no anchor — they attach to the whole question.
 */
export const annotations = pgTable(
  "annotations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    kind: text("kind").$type<AnnotationKind>().notNull(),
    color: text("color").$type<HighlightColor>(),
    anchor: jsonb("anchor").$type<AnnotationAnchor | null>(),
    /** exact projected substring at creation; render verifies it still matches */
    quote: text("quote"),
    /** note text (kind = note) */
    body: text("body"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("annotations_user_question_idx").on(t.userId, t.questionId)],
);

export type Annotation = typeof annotations.$inferSelect;
