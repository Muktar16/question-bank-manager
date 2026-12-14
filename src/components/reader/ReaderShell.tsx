"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { TopBar } from "../TopBar";
import { Icon } from "../icons";
import { A4, formatVars, type PageFormat } from "./usePaginate";
import { setPrefs, usePrefs, type FontStep, type Paper } from "./paper";

const STEPS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
const MAX_LIVE_THUMBS = 60;

export type ReaderPage = { content: ReactNode; overflow?: boolean };

/** Remembered positions, per reading: { "mcq:<topicId>": { i, at } }.
 * Legacy entries are plain numbers (device-local, `at` 0). */
const POS_KEY = "qbank.pos.v1";

type SavedPos = { i: number; at: number };

function readPositions(): Record<string, SavedPos> {
  try {
    const raw = JSON.parse(localStorage.getItem(POS_KEY) ?? "{}") ?? {};
    const out: Record<string, SavedPos> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "number") out[k] = { i: v, at: 0 };
      else if (v && typeof v === "object" && typeof (v as SavedPos).i === "number") out[k] = v as SavedPos;
    }
    return out;
  } catch {
    return {};
  }
}

function savePosition(key: string, pageIndex: number) {
  const pos = { i: pageIndex, at: Date.now() };
  try {
    const all = readPositions();
    all[key] = pos;
    localStorage.setItem(POS_KEY, JSON.stringify(all));
  } catch {
    /* private mode: positions just don't persist */
  }
  return pos;
}

/**
 * PDF-reader chrome: toolbar with page number, zoom, fit, print; thumbnail
 * sidebar; grey canvas of white A4 pages. Pages are ordinary React UI.
 * With `resumeKey`, the last page read is remembered per device and the
 * reading resumes there next time.
 */
export function ReaderShell({
  fileName,
  pages,
  tools,
  backHref,
  format = A4,
  resumeKey,
  toc,
  signedIn = false,
}: {
  fileName: string;
  pages: ReaderPage[];
  tools?: ReactNode;
  backHref?: string;
  format?: PageFormat;
  resumeKey?: string;
  toc?: { label: string; page: number }[];
  signedIn?: boolean;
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
  const [tab, setTab] = useState<"pages" | "contents">("pages");
  const prefs = usePrefs();
  const [paperMenu, setPaperMenu] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resumed = useRef(false);

  // Mirror the preferences onto <html> so every paper surface — pages,
  // thumbnails, the off-screen measure box — re-inks together. Leaving the
  // reader returns the site to its default paper.
  useEffect(() => {
    document.documentElement.dataset.paper = prefs.paper;
    document.documentElement.dataset.fs = prefs.fs;
    return () => {
      delete document.documentElement.dataset.paper;
      delete document.documentElement.dataset.fs;
    };
  }, [prefs]);

  useEffect(() => {
    if (!paperMenu) return;
    const close = (e: MouseEvent) => {
      if ((e.target as Element)?.closest?.(".paper-ui, .aa-btn")) return;
      setPaperMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPaperMenu(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [paperMenu]);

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
    if (resumeKey) {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const pos = savePosition(resumeKey, idx);
        // Signed-in readers keep the account in step; last write wins by time.
        if (signedIn) {
          const [kind, topicId] = resumeKey.split(":");
          fetch("/api/progress", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ topicId, kind, pageIndex: idx, at: pos.at }),
          }).catch(() => {});
        }
      }, 600);
    }
  }, [resumeKey, signedIn]);

  // Resume once, after the pages first exist. A too-small page count means
  // the layout is still measuring — wait for it instead of giving up.
  // Signed-in readers compare the account's page with this device's and take
  // the newer of the two.
  useEffect(() => {
    if (!resumeKey || pages.length === 0 || resumed.current) return;
    const local = readPositions()[resumeKey];
    if (signedIn) {
      const [kind, topicId] = resumeKey.split(":");
      fetch(`/api/progress?topicId=${topicId}&kind=${kind}`, { credentials: "same-origin" })
        .then((r) => (r.ok ? r.json() : null))
        .then((server: { pageIndex: number; at: number } | null) => {
          resumed.current = true;
          const target =
            server && server.at > (local?.at ?? 0) && server.pageIndex < pages.length
              ? server.pageIndex
              : local?.i;
          if (target && target > 0 && target < pages.length) goTo(target);
        })
        .catch(() => {
          resumed.current = true;
          if (local && local.i > 0 && local.i < pages.length) goTo(local.i);
        });
      return;
    }
    resumed.current = true;
    if (local && local.i > 0 && local.i < pages.length) goTo(local.i);
  }, [pages.length, resumeKey, goTo, signedIn]);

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
            <button
              className="ibtn aa-btn"
              title="Text size and paper"
              onClick={() => setPaperMenu((v) => !v)}
            >
              <span className="aa">Aa</span>
            </button>
            {tools}
            <button className="ibtn" title="Print / save as PDF" onClick={() => window.print()}>
              <Icon name="print" />
            </button>
          </>
        }
      />
      {paperMenu && (
        <div className="paper-ui anno-ui no-print" style={{ position: "fixed", top: 54, right: 10, transform: "none" }}>
          <div className="paper-row">
            <span className="paper-lbl">Text</span>
            {(["s", "m", "l", "xl"] as FontStep[]).map((s) => (
              <button key={s} className={`anno-btn${prefs.fs === s ? " on" : ""}`} onClick={() => setPrefs({ fs: s })}>
                {s.toUpperCase()}
              </button>
            ))}
          </div>
          <div className="paper-row">
            <span className="paper-lbl">Paper</span>
            {(
              [
                ["white", "White"],
                ["sepia", "Sepia"],
                ["dark", "Dark"],
              ] as [Paper, string][]
            ).map(([p, label]) => (
              <button
                key={p}
                className={`paper-dot pd-${p}${prefs.paper === p ? " on" : ""}`}
                title={label}
                aria-label={`${label} paper`}
                onClick={() => setPrefs({ paper: p })}
              />
            ))}
          </div>
        </div>
      )}
      <div className="main" style={formatVars(format)}>
        <aside className={`sidebar${sidebar === null ? "" : sidebar ? " open" : " hidden"}`}>
          {toc && toc.length > 0 && (
            <div className="side-tabs no-print">
              <button className={tab === "pages" ? "on" : undefined} onClick={() => setTab("pages")}>
                Pages
              </button>
              <button className={tab === "contents" ? "on" : undefined} onClick={() => setTab("contents")}>
                Contents
              </button>
            </div>
          )}
          {(!toc || toc.length === 0 || tab === "pages") ? (
            pages.map((p, i) => (
              <div key={i} className={`thumb${i === current ? " active" : ""}`} onClick={() => goTo(i)}>
                <div className="frame" inert>
                  {pages.length <= MAX_LIVE_THUMBS && <div className="page">{p.content}</div>}
                </div>
                <div className="num">{i + 1}</div>
              </div>
            ))
          ) : (
            <nav className="toc">
              {toc.map((t, i) => (
                <button
                  key={i}
                  className={t.page === current + 1 ? "on" : undefined}
                  onClick={() => {
                    goTo(t.page - 1);
                    if (window.innerWidth < 900) setSidebar(false);
                  }}
                >
                  <span className="toc-label" title={t.label}>
                    {t.label}
                  </span>
                  <span className="toc-p">{t.page}</span>
                </button>
              ))}
            </nav>
          )}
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
