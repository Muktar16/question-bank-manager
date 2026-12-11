"use client";

import { useSyncExternalStore } from "react";

/**
 * "Read" marks, one per question: the pen stroke the reader drew, kept in
 * localStorage because there are no accounts yet. When sign-in arrives, swap
 * read/write here for a server sync; the components don't need to change.
 */
export type Mark = {
  /** SVG path in the number button's own (unzoomed) pixel space */
  d: string;
  at: number;
};
type Marks = Record<string, Mark>;

const KEY = "qbank.marks.v1";
const EMPTY: Marks = {};
const listeners = new Set<() => void>();
let cache: Marks | null = null;

function read(): Marks {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    cache = parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    cache = {};
  }
  return cache!;
}

const notify = () => listeners.forEach((l) => l());

function onStorage(e: StorageEvent) {
  if (e.key !== KEY) return;
  cache = null; // another tab changed it
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function setMark(id: string, mark: Mark | null) {
  const next = { ...read() };
  if (mark) next[id] = mark;
  else delete next[id];
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked (private mode): the mark still shows this session
  }
  notify();
}

export function useMarks(): Marks {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
