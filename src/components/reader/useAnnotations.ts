"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { Annotation, AnnotationKind, HighlightColor } from "@/db/schema";
import { MATH_CHAR } from "@/lib/annotate";

/**
 * The reader's annotation brain: owns the signed-in reader's annotations for
 * the current reading, watches text selections inside annotated fields, and
 * talks to /api/annotations. Rendering itself is AnnotatedText's job.
 *
 * Selections map to the display projection (src/lib/annotate.ts): KaTeX
 * spans count as one character each, so the offsets replay over the raw
 * text at render time.
 */

export type Field = "stem" | "option" | "part" | "explanation";

export type SelectionSpot = {
  questionId: string;
  field: Field;
  index: number;
  start: number;
  end: number;
  quote: string;
  /** toolbar anchor, viewport coordinates */
  x: number;
  y: number;
};

type Popover = { ann: Annotation; x: number; y: number };
export type NoteDraft = { spot?: SelectionSpot; ann?: Annotation; body: string };

const FIELDS: Field[] = ["stem", "option", "part", "explanation"];

/* --------------------------- DOM ↔ projection ---------------------------- */

/** Nearest element carrying data-field (the AnnotatedText wrapper). */
function locate(node: Node | null): HTMLElement | null {
  const first: Element | null = node ? (node.nodeType === 3 ? node.parentElement : (node as Element)) : null;
  for (let e = first; e; e = e.parentElement) {
    if (e.hasAttribute("data-field")) return e as HTMLElement;
  }
  return null;
}

/**
 * Walks `wrapper`, building the display projection and, when the walk reaches
 * `target`, its offset. KaTeX spans count as one character; note chips don't
 * count at all. Returns the projection string and the target's offset (or -1).
 */
function project(wrapper: Element, target?: Node, offsetInTarget = 0): [string, number] {
  let out = "";
  let at = -1;
  const visit = (node: Node): boolean => {
    if (node === target) {
      at = out.length + offsetInTarget;
      return true;
    }
    if (node.nodeType === 3) {
      out += (node as Text).data;
      return false;
    }
    const el = node as Element;
    const cls = el.classList;
    if (cls?.contains("katex") || cls?.contains("katex-error")) {
      out += MATH_CHAR;
      return false;
    }
    if (el.tagName === "BUTTON") return false;
    for (const child of Array.from(node.childNodes)) {
      if (visit(child)) return true;
    }
    return false;
  };
  visit(wrapper);
  return [out, at];
}

/* -------------------------------- the hook -------------------------------- */

export function useAnnotations(initial: Annotation[], signedIn: boolean) {
  const router = useRouter();
  const [items, setItems] = useState<Annotation[]>(initial);
  const [spot, setSpot] = useState<SelectionSpot | null>(null);
  const [popover, setPopover] = useState<Popover | null>(null);
  const [noteDraft, setNoteDraft] = useState<NoteDraft | null>(null);

  const requireSignIn = useCallback(() => {
    router.push(`/signin?next=${encodeURIComponent(window.location.pathname)}`);
  }, [router]);

  /* ---- selection → spot ---- */
  useEffect(() => {
    if (!signedIn) return;
    const onSelectionChange = () => {
      const sel = document.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        setSpot((s) => (s ? null : s));
        return;
      }
      const range = sel.getRangeAt(0);
      const wrapper = locate(range.startContainer);
      if (!wrapper) {
        setSpot((s) => (s ? null : s));
        return;
      }
      const qid = wrapper.getAttribute("data-qid") ?? "";
      const field = wrapper.getAttribute("data-field") as Field;
      if (!qid || !FIELDS.includes(field)) return;

      const [proj, startAt] = project(wrapper, range.startContainer, range.startOffset);
      if (startAt < 0) return;
      let start = startAt;
      let end: number;
      const focusWrapper = locate(range.endContainer);
      if (focusWrapper === wrapper) {
        const [, endAt] = project(wrapper, range.endContainer, range.endOffset);
        if (endAt < 0) return;
        end = endAt;
      } else {
        end = proj.length; // dragged past the field: clamp to its end
      }
      if (start > end) [start, end] = [end, start];
      if (end <= start) return;

      const rect = range.getBoundingClientRect();
      setSpot({
        questionId: qid,
        field,
        index: Number(wrapper.getAttribute("data-findex") ?? 0),
        start,
        end,
        quote: proj.slice(start, end),
        x: rect.left + rect.width / 2,
        y: rect.top,
      });
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [signedIn]);

  /* ---- dismissals ---- */
  useEffect(() => {
    const clearAll = () => {
      setSpot(null);
      setPopover(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as Element)?.closest?.(".anno-ui")) return;
      if ((e.target as Element)?.closest?.(".note-mark")) return;
      clearAll();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && clearAll();
    document.addEventListener("scroll", clearAll, true);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("scroll", clearAll, true);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  /* ---- server ops ---- */
  const create = useCallback(
    async (payload: Record<string, unknown>): Promise<Annotation | null> => {
      const r = await fetch("/api/annotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) return null;
      const row = (await r.json()) as Annotation;
      return row;
    },
    [],
  );

  const apply = useCallback(
    async (kind: AnnotationKind, color?: HighlightColor) => {
      if (!spot) return;
      if (!signedIn) return requireSignIn();
      const temp: Annotation = {
        id: `temp-${Date.now()}`,
        userId: "",
        questionId: spot.questionId,
        kind,
        color: kind === "highlight" ? (color ?? "yellow") : null,
        anchor: { field: spot.field, index: spot.index, start: spot.start, end: spot.end },
        quote: spot.quote,
        body: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setItems((p) => [...p, temp]);
      setSpot(null);
      document.getSelection()?.removeAllRanges();
      const row = await create({
        questionId: spot.questionId,
        kind,
        color,
        anchor: temp.anchor,
        quote: spot.quote,
      });
      if (!row) setItems((p) => p.filter((a) => a.id !== temp.id));
      else setItems((p) => p.map((a) => (a.id === temp.id ? row : a)));
    },
    [spot, signedIn, requireSignIn, create],
  );

  const remove = useCallback(async (id: string) => {
    const snapshot = items;
    setItems((p) => p.filter((a) => a.id !== id));
    setPopover(null);
    const r = await fetch(`/api/annotations/${id}`, { method: "DELETE" });
    if (!r.ok) setItems(snapshot);
  }, [items]);

  const update = useCallback(
    async (id: string, patch: { color?: HighlightColor; body?: string }) => {
      const snapshot = items;
      setItems((p) =>
        p.map((a) =>
          a.id === id
            ? { ...a, color: patch.color ?? a.color, body: patch.body !== undefined ? patch.body : a.body }
            : a,
        ),
      );
      const r = await fetch(`/api/annotations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!r.ok) setItems(snapshot);
      else {
        const row = (await r.json()) as Annotation;
        setItems((p) => p.map((a) => (a.id === id ? row : a)));
      }
    },
    [items],
  );

  /* ---- notes ---- */
  const openNoteFor = useCallback(
    (spotOrAnn: SelectionSpot | Annotation) => {
      if (!signedIn) return requireSignIn();
      // The note editor replaces any floating chrome above it.
      setSpot(null);
      setPopover(null);
      if ("questionId" in spotOrAnn && "quote" in spotOrAnn && !("userId" in spotOrAnn)) {
        setNoteDraft({ spot: spotOrAnn, body: "" });
      } else {
        const ann = spotOrAnn as Annotation;
        setNoteDraft({ ann, body: ann.body ?? "" });
      }
    },
    [signedIn, requireSignIn],
  );

  const saveNote = useCallback(async () => {
    if (!noteDraft) return;
    const body = noteDraft.body.trim();
    if (!body) return;
    if (noteDraft.ann) {
      await update(noteDraft.ann.id, { body });
    } else if (noteDraft.spot) {
      const s = noteDraft.spot;
      const temp: Annotation = {
        id: `temp-${Date.now()}`,
        userId: "",
        questionId: s.questionId,
        kind: "note",
        color: null,
        anchor: { field: s.field, index: s.index, start: s.start, end: s.end },
        quote: s.quote,
        body,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      setItems((p) => [...p, temp]);
      const row = await create({
        questionId: s.questionId,
        kind: "note",
        anchor: temp.anchor,
        quote: s.quote,
        body,
      });
      if (!row) setItems((p) => p.filter((a) => a.id !== temp.id));
      else setItems((p) => p.map((a) => (a.id === temp.id ? row : a)));
    }
    setNoteDraft(null);
    setSpot(null);
    document.getSelection()?.removeAllRanges();
  }, [noteDraft, update, create]);

  /* ---- bookmarks ---- */
  const bookmarks = useMemo(
    () => new Set(items.filter((a) => a.kind === "bookmark").map((a) => a.questionId)),
    [items],
  );

  const toggleBookmark = useCallback(
    (questionId: string) => {
      if (!signedIn) return requireSignIn();
      const existing = items.find((a) => a.kind === "bookmark" && a.questionId === questionId);
      if (existing) remove(existing.id);
      else
        create({ questionId, kind: "bookmark" }).then((row) => {
          if (row) setItems((p) => [...p, row]);
        });
    },
    [signedIn, items, requireSignIn, remove, create],
  );

  /* ---- annotation click → popover ---- */
  const onAnnotationClick = useCallback((ann: Annotation, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    setPopover({ ann, x: r.left + r.width / 2, y: r.top });
  }, []);

  const annotationsFor = useCallback(
    (questionId: string) => items.filter((a) => a.questionId === questionId),
    [items],
  );

  return {
    items,
    signedIn,
    spot,
    popover,
    noteDraft,
    setNoteDraft,
    saveNote,
    bookmarks,
    annotationsFor,
    apply,
    remove,
    update,
    toggleBookmark,
    onAnnotationClick,
    openNoteFor,
    setPopover,
  };
}
