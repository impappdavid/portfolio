"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion } from "framer-motion";
import { playClick, playRelease } from "@/lib/click-sound";

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const SIZE = 22; // cursor size in px
const TICKS = 4; // pencil ticks on click
const BURST_MS = 450;

const INTERACTIVE =
  'a,button,[role="button"],[role="menuitem"],summary,label,select,[data-cursor-hover]';
const TEXTFIELD =
  'input:not([type="button"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]),textarea,[contenteditable="true"]';

// Hide the native cursor, but keep the normal text caret inside inputs.
const CSS = `
html.sketch-cursor, html.sketch-cursor * { cursor: none !important; }
html.sketch-cursor :is(${TEXTFIELD}) { cursor: text !important; }
`;

// Two loose passes with the pencil, like a quick drawing.
const ARROW = "M4 3 L4 19 L8.5 15 L11.5 21.5 L14 20.5 L11 14 L17 14 Z";
const ARROW_2 =
  "M4.4 2.6 L3.7 19.4 L8.8 14.6 L11.8 21 L14.2 20.2 L11.3 13.6 L17.4 14.4 Z";

/* Framer Motion's `pathLength` in `initial`/`animate` only accepts
   CustomValueType/MotionValue (or [null, ...] for keyframes), not plain
   numbers or number arrays, in this version. Build the two targets once
   here and cast via `any` so the JSX below stays clean. */
const TICK_INITIAL = { pathLength: 0, opacity: 1 } as any;
const TICK_ANIMATE = {
  pathLength: [0, 1, 1],
  opacity: [1, 1, 0],
} as any;

/* -------------------------------------------------------------------------- */
/*  Click effect: a few tiny pencil ticks, nothing else                       */
/* -------------------------------------------------------------------------- */

type Burst = { id: number; x: number; y: number; ticks: string[] };

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function makeBurst(x: number, y: number, id: number): Burst {
  const start = rand(0, Math.PI * 2);
  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const a = start + (i / TICKS) * Math.PI * 2 + rand(-0.3, 0.3);
    const r0 = rand(6, 7.5);
    const r1 = r0 + rand(3.5, 5.5);
    return `M${(Math.cos(a) * r0).toFixed(1)},${(Math.sin(a) * r0).toFixed(1)} L${(Math.cos(a) * r1).toFixed(1)},${(Math.sin(a) * r1).toFixed(1)}`;
  });
  return { id, x, y, ticks };
}

/* -------------------------------------------------------------------------- */
/*  Cursor                                                                    */
/* -------------------------------------------------------------------------- */

export default function SketchCursor() {
  const reduce = useReducedMotion();

  // Plain motion values: the arrow is always exactly on the mouse.
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);

  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [textField, setTextField] = useState(false);
  const [bursts, setBursts] = useState<Burst[]>([]);
  const nextId = useRef(0);

  // Mouse-like devices only. Touch screens keep their normal behaviour.
  useEffect(() => {
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    const on = () => setEnabled(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    root.classList.add("sketch-cursor");

    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      x.set(e.clientX);
      y.set(e.clientY);
      setVisible(true);
    };

    const onOver = (e: PointerEvent) => {
      const el = e.target as Element | null;
      if (!el || !el.closest) return;
      setTextField(!!el.closest(TEXTFIELD));
      setHover(!!el.closest(INTERACTIVE));
    };

    let down = false;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch" || e.button !== 0) return;
      down = true;
      setPressed(true);

      // the click sound (it plays with reduced motion too, it isn't motion)
      const el = e.target as Element | null;
      if (!el?.closest?.(TEXTFIELD)) playClick();

      if (reduce) return;

      const id = nextId.current++;
      setBursts((b) => [...b.slice(-4), makeBurst(e.clientX, e.clientY, id)]);
      window.setTimeout(
        () => setBursts((b) => b.filter((item) => item.id !== id)),
        BURST_MS,
      );
    };

    const onUp = () => setPressed(false);
    const onRelease = () => {
      onUp();
      if (down) {
        down = false;
        playRelease();
      }
    };
    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);

    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("pointerup", onUp, { passive: true });
    document.addEventListener("pointercancel", onUp, { passive: true });
    document.addEventListener("pointerup", onRelease, { passive: true });
    document.addEventListener("pointercancel", onUp, { passive: true });
    root.addEventListener("mouseleave", onLeave);
    root.addEventListener("mouseenter", onEnter);

    return () => {
      root.classList.remove("sketch-cursor");
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      document.removeEventListener("pointerup", onRelease);
      document.removeEventListener("pointercancel", onUp);
      root.removeEventListener("mouseleave", onLeave);
      root.removeEventListener("mouseenter", onEnter);
    };
  }, [enabled, reduce, x, y]);

  if (!enabled) return null;

  return (
    <>
      <style>{CSS}</style>

      {/* Static pencil wobble: cheap, and the cursor never "boils" */}
      <svg
        width="0"
        height="0"
        className="absolute"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <filter
            id="cursor-sketch"
            x="-20%"
            y="-20%"
            width="140%"
            height="140%"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.06"
              numOctaves="2"
              seed="3"
              result="n"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="n"
              scale="1.4"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
      >
        {/* Click: a few tiny ticks */}
        {bursts.map((b) => (
          <svg
            key={b.id}
            viewBox="-18 -18 36 36"
            className="absolute h-9 w-9 overflow-visible text-black dark:text-white"
            style={{ left: b.x - 18, top: b.y - 18 }}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
          >
            <g filter="url(#cursor-sketch)">
              {b.ticks.map((d, i) => (
                <motion.path
                  key={i}
                  d={d}
                  strokeWidth={1.4}
                  initial={TICK_INITIAL}
                  animate={TICK_ANIMATE}
                  transition={{
                    duration: 0.32,
                    times: [0, 0.45, 1],
                    delay: i * 0.01,
                    ease: "easeOut",
                  }}
                />
              ))}
            </g>
          </svg>
        ))}

        {/* The pencil arrow: no easing on anything */}
        <motion.div
          style={{ x, y, opacity: visible && !textField ? 1 : 0 }}
          className="absolute left-0 top-0"
        >
          <svg
            viewBox="0 0 24 24"
            width={SIZE}
            height={SIZE}
            className={`overflow-visible ${
              hover ? "text-sky-500" : "text-zinc-800 dark:text-zinc-100"
            }`}
            style={{
              transformOrigin: "4px 3px",
              transform: `rotate(${pressed ? 4 : hover ? -10 : 0}deg) scale(${
                pressed ? 0.86 : hover ? 1.1 : 1
              })`,
            }}
          >
            <g
              filter="url(#cursor-sketch)"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path
                d={ARROW}
                strokeWidth={1.7}
                className="fill-white dark:fill-zinc-900"
              />
              <path d={ARROW_2} strokeWidth={0.9} opacity={0.55} />
            </g>
          </svg>
        </motion.div>
      </div>
    </>
  );
}