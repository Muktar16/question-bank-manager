"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import type { Annotation, CqPart } from "@/db/schema";
import { Icon } from "../icons";
import { AnnotatedText } from "./AnnotatedText";
import { AnnotationUI } from "./AnnotationUI";
import { BookmarkButton } from "./BookmarkButton";
import { ReaderShell, type ReaderPage } from "./ReaderShell";
import { useAnnotations } from "./useAnnotations";
import {
  EmptyState,
  FigureBlock,
  Progress,
  SourceLine,
  useReading,
  type BaseQuestion,
  type ReadingInfo,
} from "./shared";
import { contentWidth, usePageFormat, usePaginate } from "./usePaginate";
import { MathText } from "./MathText";

export type CqView = BaseQuestion & { parts: CqPart[] };

const haystack = (q: CqView) => [q.stem, ...q.parts.map((p) => p.text), q.source ?? "", q.section ?? ""].join(" ");

function CqItem({
  q,
  num,
  head,
  showSol,
  ann,
  onAnnotationClick,
  bookmarked,
  onBookmark,
  signedIn,
}: {
  q: CqView;
  num: ReactNode;
  head: boolean;
  showSol: boolean;
  ann: Annotation[];
  onAnnotationClick: (a: Annotation, el: HTMLElement) => void;
  bookmarked: boolean;
  onBookmark: () => void;
  signedIn: boolean;
}) {
  return (
    <div className="cq-item">
      {head && <h4 className="section-head">{q.section}</h4>}
      <BookmarkButton on={bookmarked} signedIn={signedIn} onToggle={onBookmark} />
      <div className="stem">
        {num}
        <span className="pre">
          <AnnotatedText text={q.stem} qid={q.id} field="stem" annotations={ann} onAnnotationClick={onAnnotationClick} />
        </span>
      </div>
      <FigureBlock q={q} />
      <ul className="parts">
        {q.parts.map((p, j) => (
          <li key={j} className={p.solution && showSol ? "has-sol" : undefined}>
            <span className="t">
              ({p.label}){" "}
              <span className="pre">
                <AnnotatedText
                  text={p.text}
                  qid={q.id}
                  field="part"
                  index={j}
                  annotations={ann}
                  onAnnotationClick={onAnnotationClick}
                />
              </span>
            </span>
            <span className="m">{p.marks ?? ""}</span>
          </li>
        ))}
      </ul>
      {showSol &&
        q.parts.some((p) => p.solution) && (
          <div className="sols">
            {q.parts
              .filter((p) => p.solution)
              .map((p, j) => (
                <div className="sol" key={j}>
                  <span className="sol-l">({p.label})</span> <MathText text={p.solution!} />
                </div>
              ))}
          </div>
        )}
      <div style={{ marginLeft: 34 }}>
        <SourceLine q={q} />
      </div>
    </div>
  );
}

export function CqReader({
  questions,
  info,
  annotations = [],
  signedIn = false,
}: {
  questions: CqView[];
  info: ReadingInfo;
  annotations?: Annotation[];
  signedIn?: boolean;
}) {
  const anno = useAnnotations(annotations, signedIn);
  const r = useReading(questions, haystack, { bookmarkIds: anno.bookmarks });
  const { shown } = r;
  const [revealSol, setRevealSol] = useState(false);
  const format = usePageFormat();
  // Solutions add height: re-measure when they are revealed.
  const { measureRef, layout } = usePaginate(
    1,
    shown.map((q) => q.id).join(",") + (revealSol ? "+sol" : ""),
    format,
  );
  const W = contentWidth(format);
  const head = (i: number) => !!shown[i].section && shown[i].section !== shown[i - 1]?.section;
  const hasSolutions = shown.some((q) => q.parts.some((p) => p.solution));

  const header = (
    <>
      <div className="paper-head">
        <h2>{info.title}</h2>
        <div className="sub">{info.subtitle} · Creative Questions</div>
      </div>
      <div className="meta">
        <span>Questions: {shown.length}</span>
        <Progress read={r.read} total={r.total} />
      </div>
      <p className="note">
        [N.B. — Figures in the right margin are full marks. Swipe across a question number, or tap it, to mark it as
        read. Select words to highlight or add a note.
        {hasSolutions ? " The 👁 toggle shows the solutions." : ""}]
      </p>
    </>
  );

  const end = shown.length ? (
    <p className="src" style={{ textAlign: "center", marginTop: 20 }}>
      — End —
    </p>
  ) : (
    <EmptyState filtered={r.filtered} kind="CQ" backHref={info.backHref} />
  );

  const item = (i: number) => {
    const q = shown[i];
    return (
      <CqItem
        key={q.id}
        q={q}
        num={r.num(q)}
        head={head(i)}
        showSol={revealSol}
        ann={anno.annotationsFor(q.id)}
        onAnnotationClick={anno.onAnnotationClick}
        bookmarked={anno.bookmarks.has(q.id)}
        onBookmark={() => anno.toggleBookmark(q.id)}
        signedIn={anno.signedIn}
      />
    );
  };

  const pages: ReaderPage[] = (layout ?? [{ cols: [[]], overflow: false, hasEnd: false }]).map((pg, pi) => ({
    overflow: pg.overflow,
    content: (
      <>
        <div className="running">
          <span>{info.subtitle}</span>
          <span>{info.title}</span>
        </div>
        {pi === 0 && <div className="fr">{header}</div>}
        <div className="cols">
          <div className="col">
            {pg.cols[0].map((i) => item(i))}
          </div>
        </div>
        {pg.hasEnd && <div className="fr">{end}</div>}
      </>
    ),
  }));

  const toc = (layout ?? [])
    .map((pg, pi) => {
      const first = pg.cols[0].find((i) => head(i));
      return first === undefined ? null : { label: shown[first].section ?? "", page: pi + 1 };
    })
    .filter((t): t is { label: string; page: number } => !!t);

  return (
    <>
      <ReaderShell
        fileName={`${info.title} — CQ.pdf`}
        pages={pages}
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
            {hasSolutions && (
              <button
                className={`ibtn${revealSol ? " on" : ""}`}
                title={revealSol ? "Hide solutions" : "Show solutions"}
                onClick={() => setRevealSol((v) => !v)}
              >
                <Icon name="eye" />
              </button>
            )}
          </>
        }
        signedIn={anno.signedIn}
        backHref={info.backHref}
        format={format}
        resumeKey={`${info.kind}:${info.topicId}`}
        toc={toc}
      />
      <div className="measure" ref={measureRef} aria-hidden>
        <div className="fr" data-m="header" style={{ width: W }}>
          {header}
        </div>
        <div style={{ width: W }}>
          {shown.map((q, i) => (
            <div data-m="item" key={q.id} className="fr">
              <CqItem
                q={q}
                num={<span className="qnum">{q.n}.</span>}
                head={head(i)}
                showSol={revealSol}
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
      <AnnotationUI anno={anno} />
      {r.overlays}
    </>
  );
}
