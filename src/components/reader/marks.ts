"use client";

import { useSyncExternalStore } from "react";

/**
 * "Read" marks, one per question: the pen stroke the reader drew.
 *
 * Local-first, like before: strokes land in localStorage instantly and work
 * offline or without an account. When the reader signs in, this module also
 * syncs with the server (GET/POST /api/marks):
 *
 * - On the first read after sign-in, server marks and guest marks merge with
 *   last-write-wins per question (the `at` timestamps), so whatever the reader
 *   drew before having an account migrates into their account.
 * - Every change queues an operation and flushes a moment later; queued ops
 *   survive reloads and go out even while the page is being hidden.
 * - Erasures sync too: the store keeps a tombstone per erased question, so an
 *   erase on one device is not undone by an older stroke from another.
 *
 * The components only see `useMarks()` / `setMark()` and don't know any of
 * this is happening.
 */
export type Mark = {
  /** SVG path in the number button's own (unzoomed) pixel space */
  d: string;
  at: number;
};
type Marks = Record<string, Mark>;
/** v2 store: live marks + erase tombstones (id → erased-at). */
type Store = { m: Marks; e: Record<string, number> };
/** One pending change for the server. */
type Op = { id: string; mark: Mark | null; at: number };

const KEY = "qbank.marks.v2";
const LEGACY_KEY = "qbank.marks.v1";
const QUEUE_KEY = "qbank.marks.queue.v1";
const EMPTY: Marks = {};
const MAX_OPS = 500;

const listeners = new Set<() => void>();
let cache: Store | null = null;
let queue: Op[] | null = null;
/** null = not checked yet; the answer arrives from /api/me */
let signedIn: boolean | null = null;
let hydrated = false;
let checking = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/* ------------------------------- storage --------------------------------- */

function readStore(): Store {
  if (cache) return cache;
  let store: Store = { m: {}, e: {} };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && parsed.m) store = { m: parsed.m, e: parsed.e ?? {} };
    } else {
      // v1 kept only the marks, no tombstones; keep its marks and upgrade.
      const legacy = JSON.parse(localStorage.getItem(LEGACY_KEY) ?? "{}");
      if (legacy && typeof legacy === "object") store.m = legacy;
      writeStore(store);
    }
  } catch {
    store = { m: {}, e: {} };
  }
  cache = store;
  return store;
}

function writeStore(store: Store) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // storage full or blocked (private mode): the marks still show this session
  }
}

function readQueue(): Op[] {
  if (queue) return queue;
  try {
    const parsed = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "[]");
    queue = Array.isArray(parsed) ? parsed : [];
  } catch {
    queue = [];
  }
  return queue;
}

function writeQueue() {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    /* dropping un-sent ops beats losing the page */
  }
}

/* -------------------------------- server --------------------------------- */

function ensureSession() {
  // Re-checked on every reader mount while signed out: sign-in and sign-out
  // are client-side navigations, so a stale "guest" would never sync.
  if (signedIn === true || checking) return;
  checking = true;
  fetch("/api/me", { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((user) => {
      checking = false;
      const now = !!user;
      if (signedIn === true && !now) hydrated = false; // signed out elsewhere
      signedIn = now;
      if (now) hydrate();
      notify();
    })
    .catch(() => {
      checking = false;
    });
}

/** One-time merge of the server's marks with this device's, then push what won locally. */
async function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const r = await fetch("/api/marks", { credentials: "same-origin" });
    if (!r.ok) {
      hydrated = false;
      if (r.status === 401) signedIn = false;
      return;
    }
    const rows: { id: string; mark: Mark | null; at: number }[] = await r.json();
    const atOf = new Map(rows.map((row) => [row.id, row.at]));
    const store = readStore();
    const merged: Store = { m: { ...store.m }, e: { ...store.e } };

    for (const row of rows) {
      const localAt = merged.m[row.id]?.at ?? merged.e[row.id];
      if (localAt === undefined || row.at > localAt) {
        if (row.mark) {
          delete merged.e[row.id];
          merged.m[row.id] = row.mark;
        } else {
          delete merged.m[row.id];
          merged.e[row.id] = row.at;
        }
      }
    }
    // Whatever ends up newer than the server goes back: guest marks migrate.
    const ops: Op[] = [];
    for (const [id, mark] of Object.entries(merged.m)) {
      if (mark.at > (atOf.get(id) ?? -1)) ops.push({ id, mark, at: mark.at });
    }
    for (const [id, at] of Object.entries(merged.e)) {
      if (at > (atOf.get(id) ?? -1)) ops.push({ id, mark: null, at });
    }
    cache = merged;
    writeStore(merged);
    if (ops.length) {
      queue = [...readQueue(), ...ops].slice(-MAX_OPS);
      writeQueue();
    }
    notify();
    scheduleFlush(0);
  } catch {
    hydrated = false;
  }
}

function scheduleFlush(delay = 1200) {
  if (signedIn !== true) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, delay);
}

export async function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (signedIn !== true) return;
  const ops = readQueue();
  if (!ops.length) return;
  try {
    const r = await fetch("/api/marks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ ops }),
    });
    if (r.ok) {
      queue = [];
      writeQueue();
    } else if (r.status === 401) {
      signedIn = false; // signed out elsewhere; ops stay queued for next sign-in
    }
  } catch {
    /* offline: ops stay queued */
  }
}

function onPageHide() {
  if (signedIn !== true || !readQueue().length) return;
  // Best effort: the beacon carries cookies, so the marks arrive even if the
  // page is going away. Duplicates are harmless (the server keeps the newest).
  const body = JSON.stringify({ ops: readQueue() });
  navigator.sendBeacon?.("/api/marks", new Blob([body], { type: "application/json" }));
  queue = [];
  writeQueue();
}

/* ------------------------------- the store -------------------------------- */

const notify = () => listeners.forEach((l) => l());

function onStorage(e: StorageEvent) {
  if (e.key !== KEY && e.key !== QUEUE_KEY) return;
  cache = null; // another tab changed it
  queue = null;
  notify();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", onPageHide);
    ensureSession();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", onPageHide);
      if (timer) clearTimeout(timer);
    }
  };
}

export function setMark(id: string, mark: Mark | null) {
  const store = readStore();
  const at = Date.now();
  const next: Store = { m: { ...store.m }, e: { ...store.e } };
  if (mark) {
    delete next.e[id];
    next.m[id] = mark;
  } else {
    delete next.m[id];
    next.e[id] = at;
  }
  cache = next;
  writeStore(next);
  queue = [...readQueue(), { id, mark, at }].slice(-MAX_OPS);
  writeQueue();
  notify();
  scheduleFlush();
}

export function useMarks(): Marks {
  return useSyncExternalStore(subscribe, () => readStore().m, () => EMPTY);
}
