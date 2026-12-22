"use client";

import { useSyncExternalStore } from "react";

let on = false;
const subs = new Set<() => void>();

export function setSnow(v: boolean) {
  if (v === on) return;
  on = v;
  try {
    sessionStorage.setItem("snow", v ? "1" : "0");
  } catch {
    /* storage not available */
  }
  subs.forEach((f) => f());
}

export function restoreSnow() {
  try {
    if (sessionStorage.getItem("snow") === "1") setSnow(true);
  } catch {
    /* storage not available */
  }
}

export function useSnow() {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    () => on,
    () => false,
  );
}