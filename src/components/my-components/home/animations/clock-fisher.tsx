"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Caveat } from "next/font/google";
import { useReducedMotion } from "framer-motion";
import { Figure, IDLE, mixPose, walkPose, type Pose } from "./stickman";
import { clamp, lerp, smooth } from "./scene-ui";

const hand = Caveat({ subsets: ["latin"], weight: "700" });

/* The svg is anchored to the right edge of "pm" / "am": x = 86 is the seat. */
const W = 200;
const H = 150;
const RIGHT = 110;
const TOP = 40;
const K = 0.55; // stickman scale
const SEAT_X = 86;
const SEAT_Y = 40;
const LIFT = 18.5; // how far the hip rises when he stands
const WATER = 98; // the little water line (lower = a longer string)
const WX0 = 112;
const WX1 = 184;
const HOOK_X = 146;
const DEPTH = 132; // how deep the hook goes
const ROD = 27;
const CYCLE = 16; // seconds per catch
const LEAVE_BEFORE = 60; // seconds before am/pm changes

type V = [number, number];
type Mode = "fish" | "rise" | "walkAway" | "away" | "cheer" | "return" | "sit";
type LetterT = { x: number; y: number; rot: number; op: number; off: number };

const rad = (d: number) => (d * Math.PI) / 180;

const sit = (lean: number): Pose => ({
  ...IDLE,
  lean,
  la: [78, 18],
  ra: [85, 10],
  ll: [90, 90],
  rl: [84, 82],
  dy: 0,
});
const STAND: Pose = { ...IDLE, lean: 3 };
const CHEER: Pose = { ...IDLE, la: [150, 10], ra: [-150, 10], ll: [8, 12], rl: [-8, 12] };

// Where his right hand is (same maths as <Figure />), in svg pixels.
function handAt(p: Pose, hx0: number, hy0: number, f: number): V {
  const sx = 30 + Math.sin(rad(p.lean)) * 23;
  const sy = 52 + (p.dy ?? 0) - Math.cos(rad(p.lean)) * 23;
  const ex = sx + Math.sin(rad(p.ra[0])) * 13;
  const ey = sy + Math.cos(rad(p.ra[0])) * 13;
  const a = p.ra[0] + p.ra[1];
  const hx = ex + Math.sin(rad(a)) * 12;
  const hy = ey + Math.cos(rad(a)) * 12;
  return [hx0 + f * K * (hx - 30), hy0 + K * (hy - 52)];
}

function rodOf(p: Pose, hx: number, hy: number, f: number, deg: number) {
  const g = handAt(p, hx, hy, f);
  const th = rad(deg);
  return { g, tip: [g[0] + f * ROD * Math.cos(th), g[1] - ROD * Math.sin(th)] as V };
}

/* -------------------------------------------------------------------------- */
/*  One 16-second fishing round                                               */
/*  0–1.5 cast · 1.5–5.6 wait · 5.6–8 a letter swims in and nibbles ·        */
/*  8 bite · 8.3–12.2 smooth reel · 12.2–15 dangles · 15–16 lets it go        */
/* -------------------------------------------------------------------------- */

const pump = (u: number) => {
  const k = clamp((u - 8.3) / 3.9);
  return 5 * Math.sin(Math.PI * k) * Math.sin((u - 8.3) * 7);
};

function rodAngle(u: number) {
  if (u < 0.5) return lerp(40, 108, smooth(u / 0.5));
  if (u < 0.78) return lerp(108, 18, smooth((u - 0.5) / 0.28));
  if (u < 1.5) return lerp(18, 40, smooth((u - 0.78) / 0.72));
  if (u < 8) return 40 + 1.2 * Math.sin(u * 2);
  if (u < 8.3) return lerp(40, 74, smooth((u - 8) / 0.3));
  if (u < 12.2) return lerp(74, 62, smooth((u - 8.3) / 3.9)) + pump(u);
  if (u < 15) return 62;
  if (u < 15.5) return lerp(62, 26, smooth((u - 15) / 0.5));
  if (u < 15.9) return lerp(26, 40, smooth((u - 15.5) / 0.4));
  return 40;
}

function leanAt(u: number) {
  if (u < 0.5) return lerp(0, -5, smooth(u / 0.5));
  if (u < 0.8) return lerp(-5, 4, smooth((u - 0.5) / 0.3));
  if (u < 1.5) return lerp(4, 0, smooth((u - 0.8) / 0.7));
  if (u < 8) return 0;
  if (u < 8.2) return lerp(0, -8, smooth((u - 8) / 0.2));
  if (u < 12.2) return lerp(-8, -3, smooth((u - 8.2) / 4)) + 1.6 * Math.sin((u - 8.3) * 7) * Math.sin(Math.PI * clamp((u - 8.3) / 3.9));
  if (u < 15) return -3;
  if (u < 15.5) return lerp(-3, 3, smooth((u - 15) / 0.5));
  if (u < 15.9) return lerp(3, 0, smooth((u - 15.5) / 0.4));
  return 0;
}

const tipOf = (u: number) => rodOf(sit(leanAt(u)), SEAT_X, SEAT_Y, 1, rodAngle(u)).tip;

const bob = (u: number) =>
  1.1 * Math.sin(u * 3) +
  (u > 6.2 && u < 6.9 ? 2.4 * Math.max(0, Math.sin((u - 6.2) * 10)) : 0) +
  (u > 7 && u < 7.7 ? 3.2 * Math.max(0, Math.sin((u - 7) * 10)) : 0);

function dangle(u: number): V {
  const tip = tipOf(u);
  const d = Math.max(0, u - 12.2);
  const phi = 0.5 * Math.sin(d * 3.1) * Math.exp(-d * 0.55);
  return [tip[0] + 22 * Math.sin(phi), tip[1] + 22 * Math.cos(phi)];
}

function fishFrame(u: number) {
  const pose = sit(leanAt(u));
  const rod = rodAngle(u);
  const { tip } = rodOf(pose, SEAT_X, SEAT_Y, 1, rod);
  const neutral: V = [tip[0] - 3, tip[1] + 13];

  let E: V;
  if (u < 0.6) E = neutral;
  else if (u < 1.5) {
    const k = (u - 0.6) / 0.9;
    const P0 = tipOf(0.6);
    E = [lerp(P0[0] - 3, HOOK_X, k), lerp(P0[1] + 13, WATER, k) - 30 * Math.sin(Math.PI * k)];
  } else if (u < 8.3) {
    // the bite pulls the bobber down to the hook's depth
    E = [HOOK_X, WATER + bob(u) + smooth((u - 7.95) / 0.35) * (DEPTH - WATER)];
  } else if (u < 12.2) {
    const k = smooth((u - 8.3) / 3.9); // one smooth, long reel
    const hg = dangle(12.2);
    E = [lerp(HOOK_X, hg[0], k) + 9 * Math.sin(Math.PI * k) * (1 - k), lerp(DEPTH, hg[1], k)];
  } else if (u < 15) E = dangle(u);
  else if (u < 15.6) {
    const k = smooth((u - 15) / 0.6);
    const a = dangle(15);
    E = [lerp(a[0], neutral[0], k), lerp(a[1], neutral[1], k)];
  } else E = neutral;

  let L: LetterT | null = null;
  if (u >= 5.6 && u < 8.3) {
    const k = smooth((u - 5.6) / 2.2);
    const nib = u > 6.6 && u < 7.9 ? 1.6 * Math.sin(u * 22) : 0;
    L = { x: HOOK_X + lerp(42, 0, k) + nib * 0.4, y: DEPTH + 11 + nib, rot: 5 * Math.sin(u * 3), op: smooth((u - 5.6) / 0.6), off: 5 };
  } else if (u >= 8.3 && u < 15) {
    let rot = 0;
    if (u >= 12.2) rot = 0.5 * Math.sin((u - 12.2) * 3.1) * Math.exp(-(u - 12.2) * 0.55) * 57;
    L = { x: E[0], y: E[1] + 4, rot, op: 1, off: 12 };
  } else if (u >= 15 && u < 15.9) {
    const k = (u - 15) / 0.9;
    const a = dangle(15);
    L = {
      x: lerp(a[0], HOOK_X - 16, k),
      y: lerp(a[1] + 4, WATER + 6, k * k) - 26 * Math.sin(Math.PI * k),
      rot: 180 * k,
      op: 1 - smooth((k - 0.8) / 0.2),
      off: lerp(12, 5, k),
    };
  }

  const tens = smooth((u - 8.2) / 0.3) * (1 - smooth((u - 12.2) / 0.5));
  return { pose, rod, E, L, tens };
}

/* -------------------------------------------------------------------------- */
/*  Component. Render it inside a span that wraps just "pm" / "am".           */
/* -------------------------------------------------------------------------- */

type St = {
  mode: Mode;
  mt: number;
  last: number;
  t: number;
  fishT0: number;
  freezeU: number;
  dx: number;
  faceS: number;
  faceT: number;
  standK: number;
  target: number;
  apAtLeave: string;
  secs: number;
  secsAt: number;
  rolled: boolean;
  cyc: number;
  ch: string;
};

export default function FishingStickman({ ap, timeZone }: { ap: string; timeZone: string }) {
  const reduce = useReducedMotion();
  const [on, setOn] = useState(false);
  const [, setFrame] = useState(0);
  const svgRef = useRef<SVGSVGElement>(null);
  const apRef = useRef(ap);
  apRef.current = ap;

  const fmt = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hourCycle: "h23",
      }),
    [timeZone],
  );

  const st = useRef<St>({
    mode: "fish", mt: 0, last: 0, t: 0, fishT0: 0, freezeU: 0,
    dx: 0, faceS: 1, faceT: 1, standK: 0, target: -60,
    apAtLeave: "", secs: 43200, secsAt: -9, rolled: false,
    cyc: -1, ch: "a",
  });

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);

  useEffect(() => {
    if (!on || reduce) return;
    const s = st.current;
    s.fishT0 = performance.now() / 1000;

    // seconds until the next am/pm change (midnight or noon)
    const readSecs = () => {
      const parts = fmt.formatToParts(new Date());
      const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      return 43200 - ((n("hour") % 12) * 3600 + n("minute") * 60 + n("second"));
    };

    // how far to walk to stand on the middle of the digits
    const measure = () => {
      const apEl = svgRef.current?.parentElement;
      const hmEl = apEl?.parentElement?.querySelector<HTMLElement>("[data-hm]");
      if (!apEl || !hmEl) return -60;
      const a = apEl.getBoundingClientRect();
      const h = hmEl.getBoundingClientRect();
      return clamp(h.left + h.width / 2 - (a.right - 4), -140, -20);
    };

    const walkDur = () => Math.max(1.3, Math.abs(s.target) / 36);

    const step = (dt: number, t: number) => {
      if (t - s.secsAt > 1) {
        s.secsAt = t;
        const n = readSecs();
        s.rolled = n > s.secs + 1000;
        s.secs = n;
      }

      switch (s.mode) {
        case "fish":
          s.standK = 0;
          s.dx = 0;
          s.faceT = 1;
          if (s.secs <= LEAVE_BEFORE) {
            s.freezeU = (((t - s.fishT0) % CYCLE) + CYCLE) % CYCLE;
            s.apAtLeave = apRef.current;
            s.mode = "rise";
            s.mt = 0;
          }
          break;
        case "rise": // reels in, then stands up
          s.mt += dt;
          s.standK = smooth((s.mt - 0.7) / 0.8);
          if (s.mt > 1.7) {
            s.target = measure();
            s.mode = "walkAway";
            s.mt = 0;
            s.faceT = -1;
          }
          break;
        case "walkAway": {
          s.mt += dt;
          const k = clamp(s.mt / walkDur());
          s.dx = lerp(0, s.target, smooth(k));
          if (k >= 1) {
            s.mode = "away";
            s.mt = 0;
          }
          break;
        }
        case "away":
          s.mt += dt;
          if (s.rolled || apRef.current !== s.apAtLeave || s.mt > 150) {
            s.mode = "cheer";
            s.mt = 0;
            s.faceT = 1;
          }
          break;
        case "cheer":
          s.mt += dt;
          if (s.mt > 1.1) {
            s.mode = "return";
            s.mt = 0;
          }
          break;
        case "return": {
          s.mt += dt;
          const k = clamp(s.mt / walkDur());
          s.dx = lerp(s.target, 0, smooth(k));
          if (k >= 1) {
            s.mode = "sit";
            s.mt = 0;
            s.dx = 0;
          }
          break;
        }
        case "sit":
          s.mt += dt;
          s.standK = 1 - smooth(s.mt / 0.9);
          if (s.mt > 0.9) {
            s.mode = "fish";
            s.fishT0 = t;
            s.standK = 0;
            s.rolled = false;
          }
          break;
      }
      s.faceS += (s.faceT - s.faceS) * Math.min(1, dt * 10);
    };

    let raf = 0;
    let lastDraw = 0;
    const loop = (ms: number) => {
      const t = ms / 1000;
      const dt = Math.min(0.1, s.last ? t - s.last : 0.033);
      s.last = t;
      s.t = t;
      step(dt, t);
      if (t - lastDraw > 1 / 30) {
        lastDraw = t;
        setFrame((n) => (n + 1) % 1_000_000);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [on, reduce, fmt]);

  const s = st.current;
  const t = s.t;
  const mode = s.mode;
  const fishing = mode === "fish";
  const cycT = (t - s.fishT0) / CYCLE;
  const u = reduce ? 3.2 : (((t - s.fishT0) % CYCLE) + CYCLE) % CYCLE;

  // a new random letter for every catch
  const cyc = Math.floor(cycT);
  if (fishing && s.cyc !== cyc) {
    let ch = s.ch;
    while (ch === s.ch) ch = String.fromCharCode(97 + Math.floor(Math.random() * 26));
    s.cyc = cyc;
    s.ch = ch;
  }

  const fr = fishing ? fishFrame(u) : null;
  const frz = mode === "rise" ? fishFrame(s.freezeU) : null;

  /* ---- pose ---- */
  let pose: Pose;
  let rodDeg: number;
  if (fr) {
    pose = fr.pose;
    rodDeg = fr.rod;
  } else {
    const sp = sit(mode === "rise" ? lerp(leanAt(s.freezeU), 0, smooth(s.mt / 0.7)) : 0);
    let p = mixPose(sp, STAND, s.standK);
    if (mode === "walkAway" || mode === "return") {
      const dur = walkDurOf(s.target);
      const wk = clamp(s.mt / 0.2) * (1 - clamp((s.mt - (dur - 0.2)) / 0.2));
      p = mixPose(p, walkPose(t, 8), wk);
    }
    if (mode === "cheer") p = mixPose(p, CHEER, smooth(s.mt / 0.2));
    pose = p;
    rodDeg =
      mode === "rise"
        ? lerp(rodAngle(s.freezeU), 76, smooth(s.mt / 0.7))
        : mode === "sit"
          ? lerp(76, 40, smooth(s.mt / 0.9))
          : 76;
  }

  const hop = mode === "cheer" ? Math.abs(Math.sin(s.mt * 9)) * 6 * (1 - smooth(s.mt / 1.1)) : 0;
  const hipX = SEAT_X + (fishing ? 0 : s.dx);
  const hipY = SEAT_Y - s.standK * LIFT - hop;
  const f = fishing ? 1 : s.faceS;
  const { g, tip } = rodOf(pose, hipX, hipY, f, rodDeg);

  /* ---- line, letter ---- */
  const carryE: V = [tip[0] - 2 * f, tip[1] + 12];
  let E: V = carryE;
  let L: LetterT | null = null;
  let tens = 0;
  if (fr) {
    E = fr.E;
    L = fr.L;
    tens = fr.tens;
  } else if (frz) {
    const kk = smooth(s.mt / 0.7);
    E = [lerp(frz.E[0], carryE[0], kk), lerp(frz.E[1], carryE[1], kk)];
    L = frz.L ? { ...frz.L, op: frz.L.op * (1 - smooth(s.mt / 0.45)) } : null;
  }

  const wy = (x: number) => WATER + Math.sin(x * 0.25 + t * 2);
  const waterD = Array.from({ length: 14 }, (_, i) => {
    const x = WX0 + (i * (WX1 - WX0)) / 13;
    return `${i ? "L" : "M"}${x.toFixed(1)} ${wy(x).toFixed(1)}`;
  }).join(" ");

  const sag = tens > 0.5 ? 1 : 5;
  const lineD = `M${tip[0]} ${tip[1]} Q${(tip[0] + E[0]) / 2} ${(tip[1] + E[1]) / 2 + sag} ${E[0]} ${E[1]}`;
  const rodD = `M${g[0]} ${g[1]} Q${(g[0] + tip[0]) / 2} ${(g[1] + tip[1]) / 2 + 3 * tens} ${tip[0]} ${tip[1]}`;

  const ripples = fishing
    ? [
        { x: HOOK_X, at: 1.5, s: 1 },
        { x: HOOK_X, at: 6.3, s: 0.5 },
        { x: HOOK_X, at: 7.0, s: 0.5 },
        { x: HOOK_X, at: 7.95, s: 1 },
        { x: HOOK_X - 10, at: 9.7, s: 1 }, // the letter breaks the surface
        { x: HOOK_X - 16, at: 15.85, s: 1 },
      ]
        .map((r) => ({ ...r, k: (u - r.at) / 0.9 }))
        .filter((r) => r.k >= 0 && r.k < 1)
    : [];

  const reeling = fishing && u > 8.3 && u < 12.2;
  const dirX = (tip[0] - g[0]) / ROD;
  const dirY = (tip[1] - g[1]) / ROD;
  const rc: V = [g[0] + dirX * 6, g[1] + dirY * 6];
  const ca = reeling ? (u - 8.3) * 16 : 0;

  const letterEl = L && (
    <g transform={`translate(${L.x} ${L.y}) rotate(${L.rot})`} opacity={L.op}>
      <text y={L.off} textAnchor="middle" fontSize={16} className={hand.className} fill="currentColor" stroke="none">
        {s.ch}
      </text>
    </g>
  );

  return (
    <svg
      ref={svgRef}
      aria-hidden="true"
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="pointer-events-none absolute hidden overflow-visible text-zinc-700 md:block dark:text-zinc-300"
      style={{ right: -RIGHT, top: -TOP }}
    >
      <style>{".cf-man g{stroke-width:3.2px}"}</style>
      <defs>
        <clipPath id="cf-above">
          <rect x={-40} y={-40} width={W + 80} height={WATER + 40} />
        </clipPath>
        <clipPath id="cf-below">
          <rect x={-40} y={WATER} width={W + 80} height={H} />
        </clipPath>
      </defs>

      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
        {/* the water */}
        <path d={waterD} strokeWidth={1.3} />
        <path d={`M${WX0 + 10} ${WATER + 7} L${WX1 - 12} ${WATER + 7}`} strokeWidth={1} strokeDasharray="3 4" opacity={0.35} />
        {ripples.map((r, i) => (
          <ellipse key={i} cx={r.x} cy={WATER} rx={(3 + 9 * r.k) * r.s} ry={(1 + 2.2 * r.k) * r.s} strokeWidth={1} opacity={1 - r.k} />
        ))}

        {/* the stickman */}
        <g className="cf-man" transform={`translate(${hipX} ${hipY}) scale(${f * K} ${K}) translate(-30 -52)`}>
          <Figure pose={pose} />
        </g>

        {/* rod, reel, line. Everything below the water line disappears. */}
        <path d={rodD} strokeWidth={1.6} />
        <circle cx={rc[0]} cy={rc[1]} r={2.1} strokeWidth={1} />
        {reeling && <path d={`M${rc[0]} ${rc[1]} L${rc[0] + Math.cos(ca) * 2.1} ${rc[1] + Math.sin(ca) * 2.1}`} strokeWidth={1} />}
        <g clipPath="url(#cf-above)">
          <path d={lineD} strokeWidth={0.9} />
          {fishing && u >= 0.6 && u < 8.3 && <circle cx={E[0]} cy={E[1] - 1.5} r={2.4} className="fill-sky-500" stroke="none" />}
        </g>

        {/* the letter: sharp above the water, faint below it */}
        <g clipPath="url(#cf-above)">{letterEl}</g>
        <g clipPath="url(#cf-below)" opacity={0.3}>
          {letterEl}
        </g>
      </g>

      {fishing && u > 8 && u < 9 && (
        <text x={SEAT_X - 2} y={14} textAnchor="middle" fontSize={15} className={hand.className} fill="#f43f5e">
          !
        </text>
      )}
    </svg>
  );
}

const walkDurOf = (target: number) => Math.max(1.3, Math.abs(target) / 36);