"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";

/**
 * Page sizes in CSS px. A4 on wider screens; on phones a smaller "pocket book"
 * page, so the text stays readable instead of shrinking an A4 sheet to fit.
 */
export type PageFormat = { name: "a4" | "pocket"; w: number; h: number; padX: number; padTop: number; padBottom: number };
export const A4: PageFormat = { name: "a4", w: 794, h: 1123, padX: 72, padTop: 64, padBottom: 80 };
export const POCKET: PageFormat = { name: "pocket", w: 380, h: 640, padX: 20, padTop: 54, padBottom: 50 };
export const COL_GAP = 34;

const PHONE = "(max-width: 600px)";
const subscribe = (cb: () => void) => {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function usePageFormat(): PageFormat {
  const phone = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
  return phone ? POCKET : A4;
}

export const contentWidth = (f: PageFormat) => f.w - 2 * f.padX;
export const colWidth = (f: PageFormat, columns: 1 | 2) =>
  columns === 1 ? contentWidth(f) : (contentWidth(f) - COL_GAP) / 2;
const capOf = (f: PageFormat) => f.h - f.padTop - f.padBottom - 6;

/** CSS variables the page, running head and thumbnails read. */
export const formatVars = (f: PageFormat) =>
  ({
    "--page-w": `${f.w}px`,
    "--page-h": `${f.h}px`,
    "--pad-x": `${f.padX}px`,
    "--pad-top": `${f.padTop}px`,
    "--pad-bottom": `${f.padBottom}px`,
    "--thumb-scale": 120 / f.w,
  }) as CSSProperties;

export type PageLayout = { cols: number[][]; overflow: boolean; hasEnd: boolean };

/**
 * Packs measured items into pages: header on page 1, then items flow down
 * column 1, then column 2, then the next page. An end block goes last.
 */
function pack(heights: number[], headerH: number, endH: number, columns: number, cap: number): PageLayout[] {
  const pages: PageLayout[] = [];
  let page!: PageLayout;
  let used: number[] = [];
  let col = 0;
  const newPage = (top: number) => {
    page = { cols: Array.from({ length: columns }, () => []), overflow: false, hasEnd: false };
    pages.push(page);
    used = Array(columns).fill(top);
    col = 0;
  };
  newPage(headerH);

  heights.forEach((h, i) => {
    for (;;) {
      if (used[col] + h <= cap) break;
      if (page.cols[col].length === 0) {
        page.overflow = true; // a single item taller than the page: let the page grow
        break;
      }
      if (col < columns - 1) col++;
      else newPage(0);
    }
    page.cols[col].push(i);
    used[col] += h;
  });

  if (Math.max(...used) + endH > cap && heights.length > 0) newPage(0);
  page.hasEnd = true;
  return pages;
}

/**
 * Render the header, every item and the end block inside `measureRef`
 * (marked data-m="header" | "item" | "end") at the format's widths; this hook
 * reads their heights.
 */
export function usePaginate(columns: 1 | 2, key: string, format: PageFormat) {
  const measureRef = useRef<HTMLDivElement>(null);
  // Remember what a layout was measured for: after a filter or page-size change
  // the old layout's indices may point past the new list, so it must not be used.
  const fullKey = `${format.name}|${columns}|${key}`;
  const [measured, setMeasured] = useState<{ key: string; layout: PageLayout[] } | null>(null);
  const [fontsTick, setFontsTick] = useState(0);
  // Figures load after mount; re-measure when they arrive so pages pack right.
  const [mediaTick, setMediaTick] = useState(0);

  useEffect(() => {
    document.fonts?.ready.then(() => setFontsTick((t) => t + 1));
  }, []);

  useEffect(() => {
    const root = measureRef.current;
    if (!root) return;
    // Capture phase: `load` doesn't bubble, but descendants' events pass through here.
    const onMedia = () => setMediaTick((t) => t + 1);
    root.addEventListener("load", onMedia, true);
    return () => root.removeEventListener("load", onMedia, true);
  }, []);

  useLayoutEffect(() => {
    const root = measureRef.current;
    if (!root) return;
    const h = (sel: string) => root.querySelector<HTMLElement>(sel)?.offsetHeight ?? 0;
    const items = [...root.querySelectorAll<HTMLElement>('[data-m="item"]')].map((e) => e.offsetHeight);
    setMeasured({
      key: fullKey,
      layout: pack(items, h('[data-m="header"]'), h('[data-m="end"]'), columns, capOf(format)),
    });
  }, [fullKey, columns, format, fontsTick, mediaTick]);

  // Measuring happens in a layout effect, so the null frame is never painted.
  return { measureRef, layout: measured?.key === fullKey ? measured.layout : null };
}
