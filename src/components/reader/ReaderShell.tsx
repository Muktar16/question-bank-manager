"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TopBar } from "../TopBar";
import { Icon } from "../icons";
import { A4, formatVars, type PageFormat } from "./usePaginate";

const STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const MAX_LIVE_THUMBS = 60;

export type ReaderPage = { content: ReactNode; overflow?: boolean };

/**
 * PDF-reader chrome: toolbar with page number, zoom, fit, print; thumbnail
 * sidebar; grey canvas of white A4 pages. Pages are ordinary React UI.
 */
export function ReaderShell({
  fileName,
  pages,
  tools,
  backHref,
  format = A4,
}: {
  fileName: string;
  pages: ReaderPage[];
  tools?: ReactNode;
  backHref?: string;
  format?: PageFormat;
}) {
  const viewerRef = useRef<HTMLElement>(null);
  const pageRefs = useRef<(HTMLElement | null)[]>([]);
  const [current, setCurrent] = useState(0);
  const [pageText, setPageText] = useState("1");
  const [zoom, setZoom] = useState(1);
  // null = default: shown on wide screens, hidden on narrow ones (see CSS)
  const [sidebar, setSidebar] = useState<boolean | null>(null);
  // Narrow screens (phones): fit the page to the width until the user zooms.
  const [autoFit, setAutoFit] = useState(true);

  const goTo = useCallback((i: number) => {
    const el = pageRefs.current[Math.max(0, Math.min(pageRefs.current.length - 1, i))];
    if (el && viewerRef.current) viewerRef.current.scrollTop = el.offsetTop - 16;
  }, []);

  const onScroll = useCallback(() => {
    const v = viewerRef.current;
    if (!v) return;
    const mid = v.scrollTop + v.clientHeight / 3;
    let idx = 0;
    pageRefs.current.forEach((p, i) => {
      if (p && p.offsetTop <= mid) idx = i;
    });
    setCurrent(idx);
    if (document.activeElement?.id !== "page-input") setPageText(String(idx + 1));
  }, []);

  const fitWidth = useCallback(() => {
    const v = viewerRef.current;
    return v ? Math.max(0.3, Math.floor(((v.clientWidth - (v.clientWidth < 600 ? 12 : 48)) / format.w) * 100) / 100) : 1;
  }, [format.w]);

  useEffect(() => {
    if (!autoFit) return;
    const apply = () => {
      const v = viewerRef.current;
      if (v && v.clientWidth < format.w + 48) setZoom(fitWidth());
      else setZoom(1);
    };
    apply();
    const ro = new ResizeObserver(apply);
    if (viewerRef.current) ro.observe(viewerRef.current);
    return () => ro.disconnect();
  }, [autoFit, fitWidth, format.w]);

  // Keep the current page in view while zooming.
  const zoomTo = (z: number) => {
    setAutoFit(false);
    const keep = current;
    setZoom(Math.round(z * 100) / 100);
    requestAnimationFrame(() => goTo(keep));
  };

  useEffect(() => {
    pageRefs.current.length = pages.length;
    onScroll();
  }, [pages.length, onScroll]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || document.querySelector(".overlay")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        goTo(current + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goTo(current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, goTo]);

  useEffect(() => {
    document.querySelector(".thumb.active")?.scrollIntoView({ block: "nearest" });
  }, [current]);

  const center = (
    <>
      <button className="ibtn" title="Previous page" onClick={() => goTo(current - 1)} disabled={current === 0}>
        <Icon name="prev" />
      </button>
      <div className="pagebox">
        <input
          id="page-input"
          aria-label="Page number"
          value={pageText}
          onChange={(e) => setPageText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && goTo(parseInt(pageText, 10) - 1)}
          onBlur={() => setPageText(String(current + 1))}
        />
        <span>/</span>
        <span>{pages.length}</span>
      </div>
      <button
        className="ibtn"
        title="Next page"
        onClick={() => goTo(current + 1)}
        disabled={current >= pages.length - 1}
      >
        <Icon name="next" />
      </button>
      <div className="divider hide-sm" />
      <button className="ibtn hide-sm" title="Zoom out" onClick={() => zoomTo([...STEPS].reverse().find((s) => s < zoom) ?? zoom)}>
        <Icon name="minus" />
      </button>
      <span className="zoomval hide-sm">{Math.round(zoom * 100)}%</span>
      <button className="ibtn hide-sm" title="Zoom in" onClick={() => zoomTo(STEPS.find((s) => s > zoom) ?? zoom)}>
        <Icon name="plus" />
      </button>
      <button
        className="ibtn"
        title="Fit to width"
        onClick={() => zoomTo(fitWidth())}
      >
        <Icon name="fit" />
      </button>
    </>
  );

  return (
    <>
      <TopBar
        fileName={fileName}
        backHref={backHref}
        onMenu={() => setSidebar((s) => !(s ?? window.innerWidth >= 900))}
        center={center}
        right={
          <>
            {tools}
            <button className="ibtn" title="Print / save as PDF" onClick={() => window.print()}>
              <Icon name="print" />
            </button>
          </>
        }
      />
      <div className="main" style={formatVars(format)}>
        <aside className={`sidebar${sidebar === null ? "" : sidebar ? " open" : " hidden"}`}>
          {pages.map((p, i) => (
            <div key={i} className={`thumb${i === current ? " active" : ""}`} onClick={() => goTo(i)}>
              <div className="frame" inert>
                {pages.length <= MAX_LIVE_THUMBS && <div className="page">{p.content}</div>}
              </div>
              <div className="num">{i + 1}</div>
            </div>
          ))}
        </aside>
        <main
          className="viewer"
          ref={viewerRef}
          onScroll={onScroll}
          style={{ "--zoom": zoom } as CSSProperties}
        >
          {pages.map((p, i) => (
            <section
              key={i}
              className={`page${p.overflow ? " auto" : ""}`}
              ref={(el) => {
                pageRefs.current[i] = el;
              }}
            >
              {p.content}
              <div className="folio">{i + 1}</div>
            </section>
          ))}
        </main>
      </div>
    </>
  );
}
