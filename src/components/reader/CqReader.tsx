"use client";

import type { ReactNode } from "react";
import type { CqPart } from "@/db/schema";
import { ReaderShell, type ReaderPage } from "./ReaderShell";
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

function CqItem({ q, num, head }: { q: CqView; num: ReactNode; head: boolean }) {
  return (
    <div className="cq-item">
      {head && <h4 className="section-head">{q.section}</h4>}
      <div className="stem">
        {num}
        <span className="pre">
          <MathText text={q.stem} />
        </span>
      </div>
      <FigureBlock q={q} />
      <ul className="parts">
        {q.parts.map((p, j) => (
          <li key={j}>
            <span className="t">
              ({p.label}){" "}
              <span className="pre">
                <MathText text={p.text} />
              </span>
            </span>
            <span className="m">{p.marks ?? ""}</span>
          </li>
        ))}
      </ul>
      <div style={{ marginLeft: 34 }}>
        <SourceLine q={q} />
      </div>
    </div>
  );
}

export function CqReader({ questions, info }: { questions: CqView[]; info: ReadingInfo }) {
  const r = useReading(questions, haystack);
  const { shown } = r;
  const format = usePageFormat();
  const { measureRef, layout } = usePaginate(1, shown.map((q) => q.id).join(","), format);
  const W = contentWidth(format);
  const head = (i: number) => !!shown[i].section && shown[i].section !== shown[i - 1]?.section;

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
        [N.B. — Figures in the right margin are full marks. Swipe across a question number, or tap it, to mark it as read.]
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
            {pg.cols[0].map((i) => (
              <CqItem key={shown[i].id} q={shown[i]} num={r.num(shown[i])} head={head(i)} />
            ))}
          </div>
        </div>
        {pg.hasEnd && <div className="fr">{end}</div>}
      </>
    ),
  }));

  return (
    <>
      <ReaderShell
        fileName={`${info.title} — CQ.pdf`}
        pages={pages}
        tools={r.tools}
        backHref={info.backHref}
        format={format}
      />
      <div className="measure" ref={measureRef} aria-hidden>
        <div className="fr" data-m="header" style={{ width: W }}>
          {header}
        </div>
        <div style={{ width: W }}>
          {shown.map((q, i) => (
            <div data-m="item" key={q.id} className="fr">
              <CqItem q={q} num={<span className="qnum">{q.n}.</span>} head={head(i)} />
            </div>
          ))}
        </div>
        <div className="fr" data-m="end" style={{ width: W }}>
          {end}
        </div>
      </div>
      {r.overlays}
    </>
  );
}
