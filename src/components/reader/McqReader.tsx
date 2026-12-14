"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { Annotation } from "@/db/schema";
import { Icon } from "../icons";
import { Modal } from "../Modal";
import { AnnotatedText } from "./AnnotatedText";
import { AnnotationUI } from "./AnnotationUI";
import { BookmarkButton } from "./BookmarkButton";
import { ReaderShell, type ReaderPage } from "./ReaderShell";
import { useAnnotations } from "./useAnnotations";
import {
  EmptyState,
  Explanation,
  FigureBlock,
  LABELS_BN,
  LABELS_EN,
  Progress,
  SourceLine,
  isBangla,
  useReading,
  type BaseQuestion,
  type ReadingInfo,
} from "./shared";
import { colWidth, contentWidth, usePageFormat, usePaginate } from "./usePaginate";

export type McqView = BaseQuestion & { options: string[]; answer: number | null };

const haystack = (q: McqView) => [q.stem, ...q.options, q.source ?? "", q.section ?? ""].join(" ");

function McqItem({
  q,
  num,
  head,
  selected,
  onSelect,
  reveal,
  checked,
  ann,
  onAnnotationClick,
  bookmarked,
  onBookmark,
  signedIn,
}: {
  q: McqView;
  num: ReactNode;
  head: boolean;
  selected?: number;
  onSelect?: (j: number) => void;
  reveal: boolean;
  checked: boolean;
  ann: Annotation[];
  onAnnotationClick: (a: Annotation, el: HTMLElement) => void;
  bookmarked: boolean;
  onBookmark: () => void;
  signedIn: boolean;
}) {
  const labels = isBangla(q.stem + q.options.join("")) ? LABELS_BN : LABELS_EN;
  const single = q.options.length !== 4 || q.options.some((o) => o.length > 22);
  const known = q.answer !== null;
  const keyed = (reveal || checked) && known;
  return (
    <div className="mcq-item">
      {head && <h4 className="section-head">{q.section}</h4>}
      {checked && known && selected !== undefined && (
        <span className={`mark ${selected === q.answer ? "ok" : "no"}`}>{selected === q.answer ? "✓" : "✗"}</span>
      )}
      <BookmarkButton on={bookmarked} signedIn={signedIn} onToggle={onBookmark} />
      <div className="q">
        {num}
        <span className="pre">
          <AnnotatedText text={q.stem} qid={q.id} field="stem" annotations={ann} onAnnotationClick={onAnnotationClick} />
        </span>
      </div>
      <FigureBlock q={q} />
      <div className={`mcq-opts${single ? " single" : ""}`}>
        {q.options.map((o, j) => {
          const cls = [
            "opt",
            selected === j && "sel",
            keyed && j === q.answer && "correct",
            checked && known && selected === j && j !== q.answer && "wrong",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <span key={j} className={cls} onClick={() => !checked && onSelect?.(j)}>
              <i className="omr" />
              <span>
                ({labels[j] ?? j + 1}){" "}
                <AnnotatedText
                  text={o}
                  qid={q.id}
                  field="option"
                  index={j}
                  annotations={ann}
                  onAnnotationClick={onAnnotationClick}
                />
              </span>
            </span>
          );
        })}
      </div>
      <Explanation q={q} show={reveal || checked} annotations={ann} onAnnotationClick={onAnnotationClick} />
      <SourceLine q={q} />
    </div>
  );
}

export function McqReader({
  questions,
  info,
  annotations = [],
  signedIn = false,
}: {
  questions: McqView[];
  info: ReadingInfo;
  annotations?: Annotation[];
  signedIn?: boolean;
}) {
  const anno = useAnnotations(annotations, signedIn);
  const r = useReading(questions, haystack, { bookmarkIds: anno.bookmarks });
  const { shown } = r;
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [reveal, setReveal] = useState(false);
  const [checked, setChecked] = useState(false);
  const [result, setResult] = useState(false);

  // Two columns on A4; one on a phone-sized page.
  const format = usePageFormat();
  const columns = format.name === "pocket" ? 1 : 2;
  // Revealing the key adds explanations and ✓/✗ marks: re-measure for that state.
  const keyState = reveal || checked ? "+key" : "";
  const { measureRef, layout } = usePaginate(columns, shown.map((q) => q.id).join(",") + keyState, format);
  const W = contentWidth(format);
  const head = (i: number) => !!shown[i].section && shown[i].section !== shown[i - 1]?.section;

  const answered = shown.filter((q) => picks[q.id] !== undefined).length;
  const keyed = shown.filter((q) => q.answer !== null);
  const correct = keyed.filter((q) => picks[q.id] === q.answer).length;
  const wrong = keyed.filter((q) => picks[q.id] !== undefined && picks[q.id] !== q.answer).length;

  const select = (id: string, j: number) =>
    setPicks((p) => {
      const next = { ...p };
      if (next[id] === j) delete next[id];
      else next[id] = j;
      return next;
    });

  const header = (
    <>
      <div className="paper-head">
        <h2>{info.title}</h2>
        <div className="sub">{info.subtitle} · Multiple Choice Questions</div>
      </div>
      <div className="meta">
        <span>Questions: {shown.length}</span>
        <Progress read={r.read} total={r.total} />
      </div>
      <p className="note">
        [Tap a circle to answer, then Check answers at the end. Swipe across a question number, or tap it, to mark it
        as read. Select words to highlight or add a note.]
      </p>
    </>
  );

  const end = shown.length ? (
    <div className="endbar">
      <span>
        Answered {answered} / {shown.length}
      </span>
      <span style={{ display: "flex", gap: 8 }}>
        <button
          className="pbtn"
          onClick={() => {
            setPicks({});
            setChecked(false);
          }}
        >
          ↺ Reset
        </button>
        <button
          className="pbtn solid"
          disabled={checked}
          onClick={() => {
            setChecked(true);
            setResult(true);
          }}
        >
          Check answers
        </button>
      </span>
    </div>
  ) : (
    <EmptyState filtered={r.filtered} kind="MCQ" backHref={info.backHref} />
  );

  const item = (i: number) => {
    const q = shown[i];
    return (
      <McqItem
        key={q.id}
        q={q}
        num={r.num(q)}
        head={head(i)}
        selected={picks[q.id]}
        onSelect={(j) => select(q.id, j)}
        reveal={reveal}
        checked={checked}
        ann={anno.annotationsFor(q.id)}
        onAnnotationClick={anno.onAnnotationClick}
        bookmarked={anno.bookmarks.has(q.id)}
        onBookmark={() => anno.toggleBookmark(q.id)}
        signedIn={anno.signedIn}
      />
    );
  };

  const empty = { cols: Array.from({ length: columns }, () => [] as number[]), overflow: false, hasEnd: false };
  const pages: ReaderPage[] = (layout ?? [empty]).map((pg, pi) => ({
    overflow: pg.overflow,
    content: (
      <>
        <div className="running">
          <span>{info.subtitle}</span>
          <span>{info.title}</span>
        </div>
        {pi === 0 && <div className="fr">{header}</div>}
        {pi === 0 && checked && keyed.length > 0 && (
          <div className="score-stamp">
            {correct} / {keyed.length}
          </div>
        )}
        <div className={`cols${columns === 2 ? " two" : ""}`}>
          {pg.cols.map((c, ci) => (
            <div className="col" key={ci}>
              {c.map(item)}
            </div>
          ))}
        </div>
        {pg.hasEnd && <div className="fr">{end}</div>}
      </>
    ),
  }));

  // Contents: the page where each sub-topic's first question lands.
  const toc = (layout ?? [])
    .map((pg, pi) => {
      const first = pg.cols.flat().find((i) => head(i));
      return first === undefined ? null : { label: shown[first].section ?? "", page: pi + 1 };
    })
    .filter((t): t is { label: string; page: number } => !!t);

  return (
    <>
      <ReaderShell
        fileName={`${info.title} — MCQ.pdf`}
        pages={pages}
        backHref={info.backHref}
        format={format}
        resumeKey={`${info.kind}:${info.topicId}`}
        toc={toc}
        tools={
          <>
            {r.tools}
            {anno.signedIn && (
              <Link
                className="ibtn"
                href={`/notes/${info.topicId}`}
                title="My notes and highlights on this topic"
              >
                <Icon name="doc" />
              </Link>
            )}
            <button
              className={`ibtn${reveal ? " on" : ""}`}
              title={reveal ? "Hide answer key" : "Show answer key"}
              onClick={() => setReveal((v) => !v)}
            >
              <Icon name="eye" />
            </button>
          </>
        }
        signedIn={anno.signedIn}
      />

      {/* Off-screen copy used only to measure heights for pagination. */}
      <div className="measure" ref={measureRef} aria-hidden>
        <div className="fr" data-m="header" style={{ width: W }}>
          {header}
        </div>
        <div style={{ width: colWidth(format, columns) }}>
          {shown.map((q, i) => (
            <div data-m="item" key={q.id} className="fr">
              <McqItem
                q={q}
                num={<span className="qnum">{q.n}.</span>}
                head={head(i)}
                reveal={reveal}
                checked={checked}
                ann={anno.annotationsFor(q.id)}
                onAnnotationClick={anno.onAnnotationClick}
                bookmarked={anno.bookmarks.has(q.id)}
                onBookmark={() => {}}
                signedIn={anno.signedIn}
              />
            </div>
          ))}
        </div>
        <div className="fr" data-m="end" style={{ width: W }}>
          {end}
        </div>
      </div>

      {result && (
        <Modal
          title="MCQ result"
          onClose={() => setResult(false)}
          footer={
            <button className="pbtn solid" onClick={() => setResult(false)}>
              Review on page
            </button>
          }
        >
          <div className="scoregrid">
            <div>
              <b>
                {correct}/{keyed.length}
              </b>
              <span>Score</span>
            </div>
            <div>
              <b style={{ color: "var(--green)" }}>{correct}</b>
              <span>Correct</span>
            </div>
            <div>
              <b style={{ color: "var(--red)" }}>{wrong}</b>
              <span>Wrong</span>
            </div>
            <div>
              <b>{keyed.length - correct - wrong}</b>
              <span>Unanswered</span>
            </div>
          </div>
          {shown.length > keyed.length && (
            <p className="src">
              {shown.length - keyed.length} question(s) have no answer key yet, so they are not scored.
            </p>
          )}
        </Modal>
      )}
      <AnnotationUI anno={anno} />
      {r.overlays}
    </>
  );
}
