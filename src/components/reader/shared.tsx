"use client";

import Link from "next/link";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import type { Annotation } from "@/db/schema";
import { useToast } from "../Modal";
import { AnnotatedText } from "./AnnotatedText";
import { MarkNum } from "./MarkNum";
import { setMark, useMarks, type Mark } from "./marks";

export { LABELS_BN, LABELS_EN, isBangla } from "./labels";

export type BaseQuestion = {
  id: string;
  /** fixed number within this reading, so filters don't renumber */
  n: number;
  stem: string;
  source: string | null;
  sourceBoard: string | null;
  sourceYear: number | null;
  explanation: string | null;
  hasFigure: boolean;
  figureNote: string | null;
  /** uploaded pictures for this question, served by /api/figures/[id]/file */
  figures: { id: string; caption: string | null }[];
  /** sub-topic heading to print above this question, when it starts a new part */
  section: string | null;
};

export type ReadingInfo = {
  title: string;
  /** "Chemistry 1st Paper · HSC" */
  subtitle: string;
  /** the topic's own page in the library */
  backHref: string;
  /** stable key for per-reading state (resume position) */
  topicId: string;
  /** which reading this is */
  kind: "mcq" | "cq";
};

type Show = "all" | "unread" | "read" | "bookmarked";

/** Search, board/year and read/unread filters, read marks and the undo toast, shared by both readers. */
export function useReading<Q extends BaseQuestion>(
  all: Q[],
  haystack: (q: Q) => string,
  /** provided when the reader supports bookmarks */
  opts?: { bookmarkIds?: Set<string> },
) {
  const marks = useMarks();
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<Show>("all");
  const [board, setBoard] = useState("");
  const [year, setYear] = useState("");
  const { toast, toastNode } = useToast();

  // Only boards and years that actually occur here, so empty topics show no extra filters.
  const boards = useMemo(() => [...new Set(all.map((q) => q.sourceBoard).filter((b): b is string => !!b))].sort(), [all]);
  const years = useMemo(
    () => [...new Set(all.map((q) => q.sourceYear).filter((y): y is number => !!y))].sort((a, b) => b - a),
    [all],
  );

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const bookmarked = opts?.bookmarkIds;
    return all.filter(
      (q) =>
        (show === "all" ||
          (show === "bookmarked" ? bookmarked?.has(q.id) === true : (show === "read") === !!marks[q.id])) &&
        (!board || q.sourceBoard === board) &&
        (!year || String(q.sourceYear ?? "") === year) &&
        (!needle || haystack(q).toLowerCase().includes(needle)),
    );
  }, [all, marks, show, search, board, year, haystack, opts?.bookmarkIds]);

  const read = all.filter((q) => marks[q.id]).length;

  const onErase = useCallback(
    (id: string, prev: Mark) => toast("Mark erased", { label: "Undo", run: () => setMark(id, prev) }),
    [toast],
  );

  const num = (q: Q) => <MarkNum id={q.id} n={q.n} mark={marks[q.id]} onErase={(prev) => onErase(q.id, prev)} />;

  const tools = (
    <>
      <input
        className="tb-input"
        type="search"
        placeholder="Search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <select className="tb-select" value={show} onChange={(e) => setShow(e.target.value as Show)} title="Show">
        <option value="all">All questions</option>
        <option value="unread">Not marked</option>
        <option value="read">Marked</option>
        {opts?.bookmarkIds && <option value="bookmarked">Bookmarked</option>}
      </select>
      {boards.length > 0 && (
        <select
          className="tb-select"
          value={board}
          onChange={(e) => setBoard(e.target.value)}
          title="Filter by board"
          aria-label="Board"
        >
          <option value="">Board</option>
          {boards.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      )}
      {years.length > 0 && (
        <select
          className="tb-select"
          value={year}
          onChange={(e) => setYear(e.target.value)}
          title="Filter by year"
          aria-label="Year"
        >
          <option value="">Year</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      )}
    </>
  );

  const filtered = show !== "all" || search.trim() !== "" || board !== "" || year !== "";

  return { shown, read, total: all.length, filtered, search, tools, num, overlays: toastNode };
}


/** Progress line shown under the paper heading. */
export function Progress({ read, total }: { read: number; total: number }) {
  const pct = total ? Math.round((read / total) * 100) : 0;
  return (
    <div className="progress" aria-label={`${read} of ${total} marked as read`}>
      <span className="bar">
        <span style={{ width: `${pct}%` }} />
      </span>
      <span>
        Marked {read} / {total}
      </span>
    </div>
  );
}

export function SourceLine({ q }: { q: BaseQuestion }) {
  // Guidebook style: "[Dhaka Board 2023]", plus any extra source text.
  const head = [q.sourceBoard, q.sourceYear?.toString()].filter(Boolean).join(" ");
  const rest = head && q.source ? ` · ${q.source}` : q.source;
  const line = [head && `[${head}]`, rest].filter(Boolean).join("");
  return line ? <div className="src">{line}</div> : null;
}

/**
 * A question's picture: uploaded figures when there are any, otherwise the
 * note that came from import ("describe the figure") as a fallback.
 */
export function FigureBlock({ q }: { q: BaseQuestion }) {
  if (q.figures.length) {
    return (
      <>
        {q.figures.map((f) => (
          <figure className="fig" key={f.id}>
            <img src={`/api/figures/${f.id}/file`} alt={f.caption ?? "Question figure"} loading="lazy" />
            {f.caption && <figcaption>{f.caption}</figcaption>}
          </figure>
        ))}
      </>
    );
  }
  if (!q.hasFigure) return null;
  return <div className="fignote">[Figure] {q.figureNote ?? "This question refers to a figure."}</div>;
}

/** Worked explanation, shown together with the answer key. */
export function Explanation({
  q,
  show,
  annotations,
  onAnnotationClick,
}: {
  q: BaseQuestion;
  show: boolean;
  annotations?: Annotation[];
  onAnnotationClick?: (a: Annotation, el: HTMLElement) => void;
}) {
  if (!show || !q.explanation) return null;
  return (
    <div className="explain">
      <span className="explain-tag">ব্যাখ্যা</span>
      <AnnotatedText
        text={q.explanation}
        qid={q.id}
        field="explanation"
        annotations={annotations ?? []}
        onAnnotationClick={onAnnotationClick}
      />
    </div>
  );
}

export function EmptyState({ filtered, kind, backHref }: { filtered: boolean; kind: string; backHref: string }): ReactNode {
  return (
    <div className="empty">
      {filtered ? (
        <>
          <b>No questions match.</b>
          <p>Clear the search box or choose “All questions”.</p>
        </>
      ) : (
        <>
          <b>No {kind} questions in this topic yet.</b>
          <p>New questions are added regularly. Check back soon.</p>
          <Link className="pbtn solid" href={backHref}>
            Back to topics
          </Link>
        </>
      )}
    </div>
  );
}
