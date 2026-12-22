"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Figure, IDLE, SketchDefs, type Pose } from "./stickman";
import { clamp, smooth } from "./scene-ui";

/* -------------------------------------------------------------------------- */
/*  Tweak these (all in seconds)                                              */
/* -------------------------------------------------------------------------- */

const ASTRO_FIRST = 12; // first visit, after the page loads
const ASTRO_STAY: [number, number] = [60, 120]; // 1 - 2 minutes
const ASTRO_GAP: [number, number] = [600, 900]; // 10 - 15 minutes away
const AS = 0.85; // astronaut scale

const rand = (r: [number, number]) => r[0] + Math.random() * (r[1] - r[0]);

export default function AmbientScene({ away }: { away: boolean }) {
  const reduce = useReducedMotion();
  const [mid, setMid] = useState(false);
  const [, force] = useState(0);

  const awayRef = useRef(away);
  awayRef.current = away;
  const cl = useRef({ t: 0, vis: 0, init: false, t0: 0, t1: 0 });

  // Only where there is room around the content.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setMid(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => {
    if (!mid || reduce) return;
    const c = cl.current;
    let raf = 0;
    let last = 0;
    let acc = 0;

    const loop = (ms: number) => {
      const t = ms / 1000;
      const dt = last ? Math.min(0.1, t - last) : 0.016;
      last = t;

      if (!c.init) {
        c.init = true;
        c.t0 = t + ASTRO_FIRST;
        c.t1 = c.t0 + rand(ASTRO_STAY);
      }
      if (t > c.t1) {
        c.t0 = c.t1 + rand(ASTRO_GAP);
        c.t1 = c.t0 + rand(ASTRO_STAY);
      }

      c.t = t;
      c.vis += ((awayRef.current ? 0 : 1) - c.vis) * Math.min(1, dt * 5);

      // Draw at ~30 fps while he is around, and barely at all while he is away.
      const k = smooth(clamp((t - c.t0) / 5)) * smooth(clamp((c.t1 - t) / 5));
      acc += dt;
      if (acc > (k * c.vis > 0.005 ? 1 / 30 : 0.5)) {
        acc = 0;
        force((n) => (n + 1) % 1_000_000);
      }
      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mid, reduce]);

  if (!mid || reduce) return null;

  const c = cl.current;
  const t = c.t;
  const k = smooth(clamp((t - c.t0) / 5)) * smooth(clamp((c.t1 - t) / 5));
  const opacity = k * c.vis;
  if (opacity < 0.01) return null;

  // He floats in a slow loop around the content and drifts in from outside the screen.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw / 2;
  const cy = vh * 0.5;
  const rx = Math.min(vw * 0.46, 700);
  const ry = vh * 0.36;
  const th = t * 0.1 + 1;
  const px = cx + rx * Math.cos(th) + 30 * Math.sin(t * 0.7);
  const py = cy + ry * Math.sin(th) + 20 * Math.cos(t * 0.5);
  const out = 1 + (1 - k) * 1.2;
  const ax = cx + (px - cx) * out;
  const ay = cy + (py - cy) * out;
  const arot = 25 * Math.sin(t * 0.4);

  const pose: Pose = {
    ...IDLE,
    la: [100 + 25 * Math.sin(t * 1.1), 10],
    ra: [-90 - 25 * Math.sin(t * 0.9 + 1), 10],
    ll: [28 + 8 * Math.sin(t * 0.8), 22],
    rl: [-20 + 8 * Math.sin(t * 0.7 + 1), 22],
  };

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden text-zinc-700 dark:text-zinc-300"
    >
      <SketchDefs />
      <svg className="absolute inset-0 h-full w-full overflow-visible" style={{ opacity }}>
        <g
          filter="url(#sketch)"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <g transform={`translate(${ax} ${ay}) rotate(${arot})`}>
            <g transform={`translate(${-30 * AS} ${-52 * AS}) scale(${AS})`}>
              <rect x={19} y={28} width={8} height={18} rx={2} className="fill-white dark:fill-zinc-900" />
              <Figure pose={pose} />
              <circle cx={30} cy={18} r={12} />
              <path d="M24 13 Q27 9 32 10" strokeWidth={1.2} opacity={0.7} />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}