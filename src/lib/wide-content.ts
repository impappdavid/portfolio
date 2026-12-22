"use client";

import { useEffect, useSyncExternalStore } from "react";

/* Tiny shared store: sections report "I'm expanded and need the full width",
   and the garage scene moves the cars out of the way. */

const active = new Set<string>();
const listeners = new Set<() => void>();
let snapshot = false;

function emit() {
  const next = active.size > 0;
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach((l) => l());
}

export function setWideContent(id: string, wide: boolean) {
  if (wide) active.add(id);
  else active.delete(id);
  emit();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/** true while any section is expanded. */
export function useWideContent() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => false,
  );
}

/** Call from a section: reports its expanded state, and cleans up on unmount. */
export function useReportWide(id: string, wide: boolean) {
  useEffect(() => {
    setWideContent(id, wide);
    return () => setWideContent(id, false);
  }, [id, wide]);
}