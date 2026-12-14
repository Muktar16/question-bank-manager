"use client";

import { useSyncExternalStore } from "react";

/**
 * Reading comfort preferences — paper look and text size — kept per device.
 * An external store, like marks.ts: any reader instance reacts to changes,
 * and the snapshot is stable so React can render it anywhere.
 * They ride on <html> as data attributes the reader CSS reacts to.
 */
export type Paper = "white" | "sepia" | "dark";
export type FontStep = "s" | "m" | "l" | "xl";

export type PaperPrefs = { paper: Paper; fs: FontStep };

const KEY = "qbank.paper.v1";
export const DEFAULTS: PaperPrefs = { paper: "white", fs: "m" };

export const FS_PX: Record<FontStep, string> = { s: "13.5px", m: "15px", l: "17px", xl: "19px" };

function read(): PaperPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      paper: (["white", "sepia", "dark"] as const).includes(raw.paper) ? raw.paper : DEFAULTS.paper,
      fs: (["s", "m", "l", "xl"] as const).includes(raw.fs) ? raw.fs : DEFAULTS.fs,
    };
  } catch {
    return DEFAULTS;
  }
}

let cache: PaperPrefs | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): PaperPrefs {
  if (!cache) cache = read();
  return cache;
}

export function usePrefs(): PaperPrefs {
  return useSyncExternalStore(subscribe, getSnapshot, () => DEFAULTS);
}

export function setPrefs(patch: Partial<PaperPrefs>) {
  const next = { ...getSnapshot(), ...patch };
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: preferences stay for this session only */
  }
  listeners.forEach((l) => l());
}
