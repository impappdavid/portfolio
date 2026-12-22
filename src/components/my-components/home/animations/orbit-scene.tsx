"use client";

import { useRef } from "react";
import { SketchDefs } from "./stickman";
import { ScenePill, useEscape, useLoop } from "./scene-ui";

const GM = 6e6; // gravity strength of the sun (px³/s²)
const SUN_R = 22;
const MAX = 16;
const COLORS = ["#0ea5e9", "#f43f5e", "#f59e0b", "#8b5cf6", "#10b981"];

type Body = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  c: string;
  trail: number[];
};

function make(cx: number, cy: number, r: number, ang: number, k: number, c: string, size: number): Body {
  const v = Math.sqrt(GM / r) * k; // k = 1 is a circular orbit
  return {
    x: cx + Math.cos(ang) * r,
    y: cy + Math.sin(ang) * r,
    vx: -Math.sin(ang) * v,
    vy: Math.cos(ang) * v,
    r: size,
    c,
    trail: [],
  };
}

const initial = (cx: number, cy: number): Body[] => [
  make(cx, cy, 130, 0.3, 1, COLORS[0], 5),
  make(cx, cy, 210, 2.2, 1, COLORS[1], 7),
  make(cx, cy, 320, 4.1, 1, COLORS[2], 6),
  make(cx, cy, 440, 5.5, 0.55, COLORS[3], 4), // a comet on a stretched ellipse
];

export default function OrbitScene({ onDone }: { onDone: () => void }) {
  useEscape(onDone);

  const w = useRef<{ c: { x: number; y: number }; bodies: Body[]; time: number; frame: number } | null>(null);
  if (!w.current) {
    const c = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    w.current = { c, bodies: initial(c.x, c.y), time: 0, frame: 0 };
  }
  const s = w.current;

  useLoop((dt) => {
    s.time += dt;
    s.frame++;
    const sub = 6;
    const h = dt / sub;
    const far = Math.max(window.innerWidth, window.innerHeight) * 2.2;

    for (const b of s.bodies) {
      for (let k = 0; k < sub; k++) {
        const dx = s.c.x - b.x;
        const dy = s.c.y - b.y;
        const r2 = dx * dx + dy * dy + 400;
        const inv = GM / (r2 * Math.sqrt(r2));
        b.vx += dx * inv * h;
        b.vy += dy * inv * h;
        b.x += b.vx * h;
        b.y += b.vy * h;
      }
      if (s.frame % 2 === 0) {
        b.trail.push(b.x, b.y);
        if (b.trail.length > 150) b.trail.splice(0, 2);
      }
    }

    // swallowed by the sun, or lost in space
    s.bodies = s.bodies.filter((b) => {
      const d = Math.hypot(s.c.x - b.x, s.c.y - b.y);
      return d > SUN_R - 4 && d < far;
    });
  });

  const spawn = (e: React.PointerEvent) => {
    const dx = e.clientX - s.c.x;
    const dy = e.clientY - s.c.y;
    const r = Math.max(70, Math.hypot(dx, dy));
    const ang = Math.atan2(dy, dx);
    const b = make(s.c.x, s.c.y, r, ang, 0.75 + Math.random() * 0.4, COLORS[Math.floor(Math.random() * COLORS.length)], 4 + Math.random() * 4);
    if (Math.random() < 0.2) {
      b.vx *= -1;
      b.vy *= -1; // the odd retrograde planet
    }
    s.bodies.push(b);
    if (s.bodies.length > MAX) s.bodies.shift();
  };

  const trail = (t: number[]) => {
    if (t.length < 4) return "";
    let d = `M${t[0].toFixed(1)} ${t[1].toFixed(1)}`;
    for (let i = 2; i < t.length; i += 2) d += ` L${t[i].toFixed(1)} ${t[i + 1].toFixed(1)}`;
    return d;
  };

  return (
    <>
      <div
        data-game
        onPointerDown={spawn}
        className="fixed inset-0 z-[95] cursor-crosshair text-zinc-800 dark:text-zinc-100"
      >
        <SketchDefs />
        <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          {/* trails */}
          <g fill="none" strokeLinecap="round" strokeDasharray="2 5" strokeWidth={1.4} opacity={0.55}>
            {s.bodies.map((b, i) => (
              <path key={i} d={trail(b.trail)} stroke={b.c} />
            ))}
          </g>

          <g filter="url(#sketch)" fill="none" strokeLinecap="round" strokeLinejoin="round">
            {/* the sun */}
            <g stroke="#f59e0b" strokeWidth={1.8}>
              <circle cx={s.c.x} cy={s.c.y} r={SUN_R} />
              <circle cx={s.c.x} cy={s.c.y} r={SUN_R - 6} strokeWidth={1} opacity={0.6} />
              <g transform={`rotate(${s.time * 12} ${s.c.x} ${s.c.y})`}>
                {Array.from({ length: 12 }, (_, i) => {
                  const a = (i / 12) * Math.PI * 2;
                  const r0 = SUN_R + 5;
                  const r1 = SUN_R + (i % 2 ? 11 : 16);
                  return (
                    <line
                      key={i}
                      x1={s.c.x + Math.cos(a) * r0}
                      y1={s.c.y + Math.sin(a) * r0}
                      x2={s.c.x + Math.cos(a) * r1}
                      y2={s.c.y + Math.sin(a) * r1}
                    />
                  );
                })}
              </g>
            </g>

            {/* planets */}
            {s.bodies.map((b, i) => (
              <g key={i} stroke={b.c} strokeWidth={1.8}>
                <circle cx={b.x} cy={b.y} r={b.r} fill={b.c} fillOpacity={0.18} />
                {b.r > 6 && <ellipse cx={b.x} cy={b.y} rx={b.r * 1.7} ry={b.r * 0.5} opacity={0.7} />}
              </g>
            ))}
          </g>
        </svg>
      </div>

      <ScenePill
        onLeave={onDone}
        extra={
          <button
            type="button"
            onClick={() => {
              s.bodies = initial(s.c.x, s.c.y);
            }}
            className="cursor-pointer font-medium text-zinc-700 transition-colors hover:text-sky-500 focus:outline-none dark:text-zinc-300"
          >
            reset
          </button>
        }
      >
        click anywhere to add a planet · {s.bodies.length} orbiting
      </ScenePill>
    </>
  );
}