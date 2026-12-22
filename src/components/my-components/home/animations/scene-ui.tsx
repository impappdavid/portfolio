"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

/* Shared helpers for all scenes */

export const FEET = 86; // feet y inside the stickman's 60x100 box
export const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (t: number) => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};
export const easeOutBack = (x: number) => {
  const k = clamp(x);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2;
};
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Transform that puts a stickman's feet at (x, feet), scaled by k, facing face (1 = right). */
export const manAt = (x: number, feet: number, k: number, face: 1 | -1 | number) =>
  `translate(${x} ${feet - FEET * k}) scale(${face * k} ${k}) translate(-30 0)`;

export function useEscape(fn: () => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") ref.current();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
}

/** rAF loop. cb(dt seconds, t seconds). Re-renders the component every frame. */
export function useLoop(cb: (dt: number, t: number) => void, active = true) {
  const [, force] = useState(0);
  const ref = useRef(cb);
  ref.current = cb;

  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let last = 0;
    const loop = (ms: number) => {
      const t = ms / 1000;
      const dt = last ? Math.min(0.033, t - last) : 1 / 60;
      last = t;
      ref.current(dt, t);
      force((n) => (n + 1) % 1_000_000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
}

/** Small pill at the bottom: hint text, optional extra controls, and "leave". */
export function ScenePill({
  children,
  onLeave,
  extra,
}: {
  children: React.ReactNode;
  onLeave: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <div
      data-game
      className="pointer-events-none fixed inset-x-0 bottom-4 z-[97] flex justify-center px-4"
    >
      <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-500 shadow-md dark:border-zinc-700 dark:bg-zinc-900">
        <span>{children}</span>
        {extra}
        <button
          type="button"
          onClick={onLeave}
          className="flex cursor-pointer items-center gap-1 font-medium text-zinc-700 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-300"
        >
          <X className="h-3 w-3" aria-hidden="true" />
          leave
        </button>
      </div>
    </div>
  );
}