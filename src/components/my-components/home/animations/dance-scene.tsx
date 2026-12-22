
"use client";

import { useEffect, useRef } from "react";
import { Caveat } from "next/font/google";
import { Figure, IDLE, SketchDefs, walkPose, type Pose } from "./stickman";
import {
  ScenePill,
  clamp,
  hash,
  lerp,
  manAt,
  useEscape,
  useLoop,
} from "./scene-ui";
import { play } from "./audio";

const hand = Caveat({ subsets: ["latin"], weight: "700" });

const DUR = 12;

const COLORS: (string | undefined)[] = [
  undefined,
  undefined,
  "#0ea5e9",
  "#f43f5e",
  "#f59e0b",
  "#8b5cf6",
  "#10b981",
];

const CONFETTI: string[] = [
  "#0ea5e9",
  "#f43f5e",
  "#f59e0b",
  "#8b5cf6",
  "#10b981",
];

const P = (o: Partial<Pose>): Pose => ({
  ...IDLE,
  ...o,
});

type Dancer = {
  side: 1 | -1;
  tx: number;
  row: number;
  delay: number;
  kind: number;
  color: string | undefined;
  ph: number;
  face: 1 | -1;
};

function dancePose(kind: number, t: number, ph: number): Pose {
  const b = t * 7 + ph;
  const s = Math.sin(b);
  const c = Math.cos(b);

  switch (kind) {
    case 0: // pump
      return P({
        lean: s * 4,
        la: [150 + 20 * s, 20],
        ra: [-150 - 20 * s, 20],
        ll: [8 * c, 6],
        rl: [-8 * c, 6],
        dy: -Math.abs(s) * 6,
      });

    case 1: { // disco point
      const up = s > 0;

      return P({
        lean: 6 * s,
        la: [up ? 170 : 40, 0],
        ra: [up ? -40 : -170, 0],
        ll: [14 * s, 8],
        rl: [-14 * s, 8],
        dy: -Math.abs(c) * 3,
      });
    }

    case 2: // sway
      return P({
        lean: 10 * s,
        la: [100 + 60 * Math.sin(b * 2), 30],
        ra: [-100 - 60 * Math.sin(b * 2 + 1), 30],
        ll: [20 * s, 10],
        rl: [-20 * s, 10],
      });

    default: // hop + clap
      return P({
        lean: 0,
        la: [60 + 50 * Math.max(0, s), 90],
        ra: [-60 - 50 * Math.max(0, s), 90],
        ll: [6, 10],
        rl: [-6, 10],
        dy: -Math.abs(s) * 10,
      });
  }
}

type DanceSceneProps = {
  onDone: () => void;
  message?: string;
};

export default function DanceScene({
  onDone,
  message = "let’s dance!",
}: DanceSceneProps) {
  useEscape(onDone);

  const crowd = useRef<Dancer[] | null>(null);

  if (!crowd.current) {
    const vw = window.innerWidth;
    const count = vw < 640 ? 18 : 30;

    crowd.current = Array.from(
      { length: count },
      (_, i): Dancer => ({
        side: i % 2 === 0 ? -1 : 1,
        tx: 30 + hash(i + 1) * (vw - 60),
        row: i % 3,
        delay: hash(i + 9) * 1.8,
        kind: Math.floor(hash(i + 20) * 4),
        color: COLORS[Math.floor(hash(i + 33) * COLORS.length)],
        ph: hash(i + 50) * 6.28,
        face: hash(i + 60) > 0.5 ? 1 : -1,
      }),
    ).sort((a, b) => b.row - a.row);
  }

  const t0 = useRef<number | null>(null);
  const el = useRef<number>(0);
  const ended = useRef<boolean>(false);

  useLoop((_, t) => {
    if (t0.current === null) {
      t0.current = t;
    }

    el.current = t - t0.current;

    if (el.current > DUR + 3.4 && !ended.current) {
      ended.current = true;
      onDone();
    }
  });

  // A simple beat: drums every 250ms, bass every second, keys every two.
  useEffect(() => {
    let n = 0;

    const id = setInterval(() => {
      n++;

      play("drums");

      if (n % 4 === 0) play("bass");
      if (n % 8 === 0) play("keys");
    }, 250);

    return () => clearInterval(id);
  }, []);

  const e = el.current;
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-[95] text-zinc-800 dark:text-zinc-100">
        <SketchDefs />

        <svg
          className="absolute inset-0 h-full w-full overflow-visible"
          aria-hidden="true"
        >
          {/* Confetti */}
          {e < DUR && (
            <g strokeLinecap="round" strokeWidth={2}>
              {Array.from({ length: 50 }, (_, i) => {
                const sp = 70 + hash(i) * 90;
                const x = hash(i + 7) * vw + Math.sin(e * 2 + i) * 22;
                const y =
                  ((e * sp + hash(i + 3) * vh) % (vh + 40)) - 20;
                const a = e * 3 + i;

                return (
                  <line
                    key={i}
                    x1={x}
                    y1={y}
                    x2={x + Math.cos(a) * 6}
                    y2={y + Math.sin(a) * 6}
                    stroke={CONFETTI[i % CONFETTI.length]}
                  />
                );
              })}
            </g>
          )}

          {/* The crowd */}
          <g filter="url(#sketch)">
            {crowd.current.map((d, i) => {
              const sc = 0.82 - d.row * 0.08;
              const feet = vh - 18 - d.row * 30;
              const startX = d.side === -1 ? -70 : vw + 70;

              let x: number;
              let face: 1 | -1;
              let pose: Pose;

              if (e > DUR) {
                const lp = clamp(
                  (e - DUR - d.delay * 0.6) / 2.4,
                );

                const exitX = d.tx < vw / 2 ? -70 : vw + 70;

                x = lerp(d.tx, exitX, lp);
                face = exitX > d.tx ? 1 : -1;
                pose = walkPose(e + d.ph, 13);
              } else {
                const arr = clamp((e - d.delay) / 2.4);

                if (arr < 1) {
                  x = lerp(startX, d.tx, arr);
                  face = d.tx > startX ? 1 : -1;
                  pose = walkPose(e + d.ph, 13);
                } else {
                  x = d.tx;
                  face = d.face;
                  pose = dancePose(d.kind, e, d.ph);
                }
              }

              return (
                <g
                  key={i}
                  transform={manAt(x, feet, sc, face)}
                  style={{ color: d.color }}
                  fill="none"
                  stroke="currentColor"
                >
                  <Figure pose={pose} />
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Banner */}
      <div className="pointer-events-none fixed inset-x-0 top-[14%] z-[96] text-center">
        <p
          className={`${hand.className} inline-block -rotate-3 text-5xl font-bold text-sky-500 sm:text-6xl`}
          style={{
            opacity: clamp(e / 0.5) * (1 - clamp((e - 4) / 1)),
          }}
        >
          {message}
        </p>
      </div>

      <ScenePill onLeave={onDone}>dance party! 🎉</ScenePill>
    </>
  );
}
