"use client";

import { useEffect, useRef } from "react";
import { Caveat } from "next/font/google";
import { Figure, IDLE, SketchDefs, walkPose, type Pose } from "./stickman";
import { ScenePill, clamp, easeOutBack, lerp, manAt, useEscape, useLoop } from "./scene-ui";
import { clack, sparkle } from "./audio";

const hand = Caveat({ subsets: ["latin"], weight: "700" });

const DW = 9;
const DH = 36;
const S = 0.72;
const PER = 0.13; // seconds to place one domino
const P = (o: Partial<Pose>): Pose => ({ ...IDLE, ...o });

type Phase = "setup" | "ready" | "falling" | "done";

export default function DominoScene({ onDone }: { onDone: () => void }) {
  useEscape(onDone);

  const cfg = useRef<{ N: number; x0: number; gap: number; ground: number } | null>(null);
  if (!cfg.current) {
    const vw = window.innerWidth;
    const N = Math.max(10, Math.min(34, Math.floor((vw - 200) / 34)));
    cfg.current = {
      N,
      x0: 90,
      gap: Math.max(24, Math.min(40, (vw - 220) / (N - 1))),
      ground: window.innerHeight - 66,
    };
  }
  const { N, x0, gap, ground } = cfg.current;

  const g = useRef({
    t0: null as number | null,
    el: 0,
    phase: "setup" as Phase,
    fs: null as number | null,
    doneAt: 0,
    appear: Array.from({ length: N }, (_, i) => i * PER + 0.05),
    sounded: new Set<number>(),
  });

  const push = () => {
    const s = g.current;
    if (s.phase !== "ready") return;
    s.phase = "falling";
    s.fs = s.el;
    s.sounded.clear();
  };
  const again = () => {
    const s = g.current;
    s.appear = Array.from({ length: N }, (_, i) => s.el + i * 0.012);
    s.fs = null;
    s.phase = "ready";
    s.sounded.clear();
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        push();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLoop((_, t) => {
    const s = g.current;
    if (s.t0 === null) s.t0 = t;
    s.el = t - s.t0;

    if (s.phase === "setup" && s.el > N * PER + 0.9) s.phase = "ready";

    if (s.phase === "falling" && s.fs !== null) {
      for (let i = 0; i < N; i++) {
        if (!s.sounded.has(i) && s.el > s.fs + i * 0.1 + 0.12) {
          s.sounded.add(i);
          clack(i);
        }
      }
      if (s.el > s.fs + (N - 1) * 0.1 + 0.55) {
        s.phase = "done";
        s.doneAt = s.el;
        sparkle();
      }
    }
  });

  const s = g.current;
  const e = s.el;
  const xEnd = x0 + (N - 1) * gap + 60;

  /* stickman */
  const placeP = clamp(e / (N * PER));
  const settingUp = s.phase === "setup";
  const sx = settingUp ? lerp(-40, xEnd, placeP) : xEnd;
  const face = settingUp ? 1 : -1;
  let pose: Pose;
  if (settingUp) pose = { ...walkPose(e, 14), lean: 12, ra: [35, 30] };
  else if (s.phase === "done") {
    const u = e - s.doneAt;
    pose = P({
      lean: 0,
      la: [160 + 10 * Math.sin(u * 9), 10],
      ra: [-160 - 10 * Math.cos(u * 9), 10],
      ll: [8, 6],
      rl: [-8, 6],
      dy: -Math.abs(Math.sin(u * 7)) * 14,
    });
  } else pose = P({ lean: -2, la: [14, 10], ra: [-14, 10], dy: Math.sin(e * 2) * 0.4 });

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[95] text-zinc-800 dark:text-zinc-100">
        <SketchDefs />
        <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
            <path d={`M0 ${ground + 2} L${window.innerWidth} ${ground + 2}`} strokeWidth={1.4} strokeDasharray="5 7" opacity={0.5} />

            {/* the dominoes */}
            {Array.from({ length: N }, (_, i) => {
              const cx = x0 + i * gap;
              const pop = easeOutBack((e - s.appear[i]) / 0.2);
              if (pop <= 0) return null;
              const u = s.fs === null ? 0 : clamp((e - s.fs - i * 0.1) / 0.32);
              const ang = u * u * 76;
              return (
                <g key={i} transform={`rotate(${ang} ${cx + DW / 2} ${ground})`}>
                  <g transform={`translate(${cx} ${ground}) scale(1 ${pop}) translate(${-cx} ${-ground})`}>
                    <rect
                      x={cx - DW / 2}
                      y={ground - DH}
                      width={DW}
                      height={DH}
                      rx={1.8}
                      strokeWidth={1.8}
                      className="fill-white dark:fill-zinc-900"
                    />
                    <path d={`M${cx - DW / 2} ${ground - DH / 2} L${cx + DW / 2} ${ground - DH / 2}`} strokeWidth={1} />
                    <circle cx={cx} cy={ground - DH * 0.75} r={1.1} fill="currentColor" stroke="none" />
                    <circle cx={cx} cy={ground - DH * 0.25} r={1.1} fill="currentColor" stroke="none" />
                  </g>
                </g>
              );
            })}

            {/* the stickman */}
            <g transform={manAt(sx, ground, S, face)}>
              <Figure pose={pose} />
            </g>
          </g>

          {/* hint on the first domino */}
          {s.phase === "ready" && (
            <>
              <text
                x={x0 - 10}
                y={ground - DH - 18}
                fontSize={22}
                className={hand.className}
                fill="#0ea5e9"
                opacity={0.65 + 0.35 * Math.sin(e * 5)}
              >
                push me!
              </text>
              <rect
                x={x0 - 26}
                y={ground - DH - 28}
                width={52}
                height={DH + 28}
                fill="transparent"
                style={{ pointerEvents: "all", cursor: "pointer" }}
                onPointerDown={push}
              />
            </>
          )}
        </svg>
      </div>

      <ScenePill
        onLeave={onDone}
        extra={
          s.phase === "done" ? (
            <button
              type="button"
              onClick={again}
              className="cursor-pointer font-medium text-zinc-700 transition-colors hover:text-sky-500 focus:outline-none dark:text-zinc-300"
            >
              again
            </button>
          ) : undefined
        }
      >
        {s.phase === "setup"
          ? "setting up the dominoes…"
          : s.phase === "ready"
            ? "click the first domino (or press Enter)"
            : s.phase === "falling"
              ? "…"
              : "nice one!"}
      </ScenePill>
    </>
  );
}