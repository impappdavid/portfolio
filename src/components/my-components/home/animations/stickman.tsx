"use client";

import { useEffect, useRef, useState } from "react";

/* Angles are in degrees, measured in the world from "straight down".
   Arms:  [upper arm angle, extra elbow bend forward]
   Legs:  [thigh angle, knee bend backward]                              */
export type Pose = {
  lean: number;
  la: [number, number];
  ra: [number, number];
  ll: [number, number];
  rl: [number, number];
  dy?: number;
};

export const IDLE: Pose = {
  lean: 0,
  la: [6, 8],
  ra: [-6, 8],
  ll: [5, 4],
  rl: [-5, 3],
};

export function walkPose(t: number, speed = 8): Pose {
  const p = t * speed;
  const s = Math.sin(p);
  const c = Math.cos(p);
  return {
    lean: 5,
    la: [-34 * s, 20],
    ra: [34 * s, 20],
    ll: [30 * s, 8 + 32 * Math.max(0, c)],
    rl: [-30 * s, 8 + 32 * Math.max(0, -c)],
    dy: -Math.abs(c) * 1.6,
  };
}

export function mixPose(a: Pose, b: Pose, k: number): Pose {
  const m = (x: number, y: number) => x + (y - x) * k;
  const m2 = (x: [number, number], y: [number, number]): [number, number] => [
    m(x[0], y[0]),
    m(x[1], y[1]),
  ];
  return {
    lean: m(a.lean, b.lean),
    la: m2(a.la, b.la),
    ra: m2(a.ra, b.ra),
    ll: m2(a.ll, b.ll),
    rl: m2(a.rl, b.rl),
    dy: m(a.dy ?? 0, b.dy ?? 0),
  };
}

/* -------------------------------------------------------------------------- */
/*  Figure: forward kinematics, drawn in a 60 x 100 box                       */
/* -------------------------------------------------------------------------- */

type Pt = [number, number];
const rad = (d: number) => (d * Math.PI) / 180;
const step = (p: Pt, deg: number, len: number): Pt => [
  p[0] + Math.sin(rad(deg)) * len,
  p[1] + Math.cos(rad(deg)) * len,
];
const pts = (...p: Pt[]) =>
  p.map((q) => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(" ");

export function Figure({ pose }: { pose: Pose }) {
  const hip: Pt = [30, 52 + (pose.dy ?? 0)];
  const up = (len: number): Pt => [
    hip[0] + Math.sin(rad(pose.lean)) * len,
    hip[1] - Math.cos(rad(pose.lean)) * len,
  ];

  const neck = up(26);
  const head = up(34);
  const shoulder = up(23);

  const arm = (a: [number, number]) => {
    const elbow = step(shoulder, a[0], 13);
    const hand = step(elbow, a[0] + a[1], 12);
    return pts(shoulder, elbow, hand);
  };
  const leg = (l: [number, number]) => {
    const knee = step(hip, l[0], 17);
    const foot = step(knee, l[0] - l[1], 17);
    return pts(hip, knee, foot);
  };

  return (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx={head[0]} cy={head[1]} r={7.5} />
      <line x1={neck[0]} y1={neck[1]} x2={hip[0]} y2={hip[1]} />
      <polyline points={arm(pose.ra)} />
      <polyline points={leg(pose.rl)} />
      <polyline points={arm(pose.la)} />
      <polyline points={leg(pose.ll)} />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  Pencil wobble filter ("boiling" lines). Use filter="url(#sketch)".        */
/* -------------------------------------------------------------------------- */

export function SketchDefs() {
  const ref = useRef<SVGFETurbulenceElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let seed = 1;
    const id = setInterval(() => {
      seed = (seed % 6) + 1;
      ref.current?.setAttribute("seed", String(seed));
    }, 160);
    return () => clearInterval(id);
  }, []);

  return (
    <svg
      width="0"
      height="0"
      className="absolute"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <filter id="sketch" x="-15%" y="-15%" width="130%" height="130%">
          <feTurbulence
            ref={ref}
            type="fractalNoise"
            baseFrequency="0.035"
            numOctaves="2"
            seed="1"
            result="n"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="n"
            scale="2.4"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Frame clock (seconds on the performance timeline)                         */
/* -------------------------------------------------------------------------- */

export function useNow(active = true) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = (t: number) => {
      setNow(t / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);

  return now;
}