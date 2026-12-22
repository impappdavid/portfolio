"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Caveat } from "next/font/google";
import { useReducedMotion } from "framer-motion";
import {
  Figure,
  IDLE,
  SketchDefs,
  mixPose,
  walkPose,
  type Pose,
} from "./stickman";
import { useWideContent } from "@/lib/wide-content";

const hand = Caveat({ subsets: ["latin"], weight: "700" });

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const VB_W = 372;
const VB_H = 110;
const MAN = 1.2;
const FEET = 86;

const OUT_T = 1.5; // seconds for the car to drive off
const IN_T = 2.3; // seconds for the car to drive in
const WALK_SPEED = 85;

const FAST_T = 0.8; // tuck: seconds for the car to travel 0 → gone
const FOLLOW_DELAY = 0.25;
const FAST_WALK = 230;
const PEEK = 56;

const ROAD_OUT = 0.4; // road taken away: fraction of its length per second (slow)
const ROAD_IN = 1.2; // road laid back down

type Kind = "skyline" | "porsche";
type Mode = "home" | "away" | "tuck";

const CAR = {
  skyline: { mirror: true, spot: 40, spotFeet: 104, delay: 0, tuckStagger: 0, inDir: 1 as 1 | -1 },
  porsche: { mirror: false, spot: -26, spotFeet: 102, delay: 0.4, tuckStagger: 0.1, inDir: -1 as 1 | -1 },
};

const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (t: number) => t * t * (3 - 2 * t);

const STROKE = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/* -------------------------------------------------------------------------- */
/*  Poses                                                                     */
/* -------------------------------------------------------------------------- */

const P = (o: Partial<Pose>): Pose => ({ ...IDLE, ...o });
const STAND = P({ lean: 4 });

function chillPose(t: number): Pose {
  const breathe = Math.sin(t * 1.4);
  const tapping = Math.sin(t * 0.5) > 0.55 ? 1 : 0;
  const tap = Math.max(0, Math.sin(t * 6.5)) * tapping;
  return P({
    lean: -5 + breathe * 0.8,
    la: [16, 84],
    ra: [10, 88],
    ll: [4, 3],
    rl: [-14 + tap * 5, 4],
    dy: breathe * 0.3,
  });
}

function workPose(t: number): Pose {
  const s = Math.sin(t * 7);
  return P({ lean: 8, ra: [92 + s * 3, 14 + s * 7], la: [30, -95], ll: [14, 6], rl: [-8, 4] });
}

const LOOK = P({ lean: -3, ra: [20, 140], la: [30, -95], ll: [10, 5], rl: [-10, 4] });

function lookAmt(t: number) {
  const u = t % 9;
  return smooth(clamp((u - 5.5) / 0.6)) * (1 - smooth(clamp((u - 8.2) / 0.6)));
}

/* -------------------------------------------------------------------------- */
/*  State machine for one car + its owner + its road                          */
/* -------------------------------------------------------------------------- */

type Unit = {
  p: number; // 0 parked … 1 gone
  w: number; // 0 at his spot … 1 off-screen
  road: number; // 0 = whole road … 1 = no road
  roadT: number; // where the road is heading
  hold: number;
  mode: Mode;
  wait: number;
  fast: boolean;
  dir: 1 | -1;
  face: number;
  v: number;
  moveK: number;
};

const makeUnit = (hold: number, inDir: 1 | -1): Unit => ({
  p: 1,
  w: 1,
  road: 1,
  roadT: 1,
  hold,
  mode: "home",
  wait: 0,
  fast: false,
  dir: inDir,
  face: 1,
  v: 0,
  moveK: 0,
});

function tick(
  u: Unit,
  dt: number,
  mode: Mode,
  c: (typeof CAR)[Kind],
  walkDist: number,
  pTuck: number,
) {
  if (mode !== u.mode) {
    u.mode = mode;
    u.wait = 0;
    if (mode === "tuck") u.fast = true;
    else if (mode === "away") u.fast = false;
    const quick = mode === "tuck" || (mode === "home" && u.fast);
    u.hold = Math.max(u.hold, quick ? c.tuckStagger : c.delay);
  }

  if (u.hold > 0) {
    u.hold -= dt;
    u.v = 0;
    u.moveK += (0 - u.moveK) * Math.min(1, dt * 12);
    return;
  }

  u.wait += dt;
  const prev = u.p;
  let walking = false;

  const speed = u.fast ? FAST_WALK : WALK_SPEED;
  const step = (speed * dt) / Math.max(40, walkDist);
  const rate = dt / FAST_T;

  if (mode === "tuck") {
    u.p = u.p < pTuck ? Math.min(pTuck, u.p + rate) : Math.max(pTuck, u.p - rate);
    if (u.wait > FOLLOW_DELAY && u.w < 1) {
      u.w = Math.min(1, u.w + step);
      u.dir = (-c.inDir) as 1 | -1;
      walking = true;
    }
  } else if (mode === "away") {
    if (u.w < 1) {
      u.w = Math.min(1, u.w + step);
      u.dir = (-c.inDir) as 1 | -1;
      walking = true;
    } else {
      u.p = Math.min(1, u.p + dt / OUT_T);
    }
  } else if (u.fast) {
    if (u.p > 0) u.p = Math.max(0, u.p - rate);
    if (u.wait > FOLLOW_DELAY && u.w > 0) {
      u.w = Math.max(0, u.w - step);
      u.dir = c.inDir;
      walking = true;
    }
    if (u.p === 0 && u.w === 0) u.fast = false;
  } else if (u.p > 0) {
    u.p = Math.max(0, u.p - dt / IN_T);
  } else if (u.w > 0) {
    u.w = Math.max(0, u.w - step);
    u.dir = c.inDir;
    walking = true;
  }

  u.v = (u.p - prev) / dt;
  u.moveK += ((walking ? 1 : 0) - u.moveK) * Math.min(1, dt * 12);

  // The road is drawn while the car drives in, and taken away slowly, only
  // once the stickman has left (the car only moves after he is gone).
  u.roadT = clamp(Math.min(u.p, u.w) * 1.15);
  const rr = u.roadT > u.road ? ROAD_OUT : ROAD_IN;
  u.road += clamp(u.roadT - u.road, -rr * dt, rr * dt);

  const target = walking ? u.dir : 1;
  u.face += (target - u.face) * Math.min(1, dt * 9);
}

/* -------------------------------------------------------------------------- */
/*  Drawing                                                                   */
/* -------------------------------------------------------------------------- */

function Wheel({ cx, rot, spokes }: { cx: number; rot: number; spokes: number }) {
  return (
    <g transform={`translate(${cx} 82)`}>
      <circle r={20} />
      <circle r={16.5} strokeWidth={1.2} />
      <circle r={13.5} />
      <g transform={`rotate(${rot.toFixed(1)})`}>
        {Array.from({ length: spokes }, (_, i) => (
          <line
            key={i}
            x1={0}
            y1={-4.5}
            x2={0}
            y2={-13.5}
            transform={`rotate(${(i * 360) / spokes})`}
            strokeWidth={spokes > 6 ? 1.2 : 2}
          />
        ))}
        <circle r={3.2} />
        <circle cx={0} cy={-18.2} r={1} fill="currentColor" stroke="none" />
      </g>
    </g>
  );
}

function Skyline({ rot }: { rot: number }) {
  return (
    <g {...STROKE}>
      <path d="M14 86 L10 66 Q9 52 20 47 L62 44 L96 22 Q101 17 112 16 L152 16 Q158 17 163 22 L196 42 L254 47 Q278 49 288 61 Q292 67 291 78 L288 90 L274 93 L262 93 Q258 92 257 84 A25 25 0 0 0 207 84 Q206 92 200 93 L104 93 Q98 92 97 84 A25 25 0 0 0 47 84 Q46 92 40 93 L22 93 Q15 92 14 86 Z" />
      <path d="M8 46 Q24 37 48 38 L49 41 Q28 42 11 49 Z" />
      <path d="M20 43 L21 47 M41 40 L42 45" />
      <path d="M68 42 L99 24 Q103 21 111 21 L151 21 Q155 21 158 25 L186 42 Z" />
      <path d="M127 21 L127 42" />
      <path d="M114 38 L128 24 M122 40 L137 25 M141 40 L151 29" strokeWidth={1.1} opacity={0.55} />
      <path d="M100 44 Q98 68 99 89 M189 43 Q191 68 190 89 M172 52 L182 52 M104 87 L200 87" />
      <path d="M187 41 L195 38 Q200 39 199 43 L190 44" />
      <path d="M277 53 Q285 56 289 63 L280 64 Z" />
      <path d="M271 79 L290 79 M271 84 L288 84" strokeWidth={1.3} />
      <path d="M10 58 L15 56 L16 64 L11 66" />
      <Wheel cx={72} rot={rot} spokes={6} />
      <Wheel cx={232} rot={rot} spokes={6} />
    </g>
  );
}

function Porsche({ rot }: { rot: number }) {
  return (
    <g {...STROKE}>
      <path d="M12 86 L8 70 Q7 57 15 51 C38 44 76 30 110 23 Q121 20 132 21 C150 22 170 33 190 46 Q198 49 212 49 L230 49 Q262 55 280 64 Q288 70 286 80 L284 88 L268 92 L262 92 Q258 91 256 86 A26 26 0 0 0 204 86 Q203 91 197 92 L112 92 Q106 91 106 86 A26 26 0 0 0 54 86 Q53 91 47 92 L22 92 Q13 91 12 86 Z" />
      <path d="M4 29 L9 23 L46 22 L50 28 L46 34 L8 36 Z" />
      <path d="M6 30 Q28 24 48 27" strokeWidth={1.2} />
      <path d="M34 27 C37 38 29 41 26 49" />
      <path d="M92 44 C98 33 108 26 122 25 L136 26 C154 28 170 38 183 46 Z" />
      <path d="M100 42 L116 28 M110 43 L126 29 M140 44 L158 33" strokeWidth={1.1} opacity={0.55} />
      <path d="M108 46 Q106 68 108 90 M186 48 Q189 70 188 90 M160 55 L170 55 M112 87 L200 87" />
      <path d="M186 46 L194 43 Q199 44 198 48 L189 49" />
      <path d="M114 58 L128 55 L128 72 L114 70 Z M116 62 L127 60 M116 66 L127 65" strokeWidth={1.4} />
      <path d="M238 52 L250 55 M238 55 L249 58" strokeWidth={1.3} />
      <ellipse cx={272} cy={62} rx={5} ry={6.5} />
      <circle cx={273} cy={62} r={2.3} />
      <path d="M268 92 L290 90 M16 84 L46 90 M9 64 L14 60" />
      <text x={120} y={83} fontSize={13} className={hand.className} fill="currentColor" stroke="none" transform="rotate(-1 120 83)">
        GT3 RS
      </text>
      <Wheel cx={80} rot={rot} spokes={10} />
      <Wheel cx={230} rot={rot} spokes={10} />
    </g>
  );
}

/**
 * The road, drawn as pencil dashes.
 *  Skyline (left):  drawn LEFT → RIGHT from the screen edge, erased RIGHT → LEFT.
 *  Porsche (right): drawn RIGHT → LEFT from the screen edge, erased LEFT → RIGHT.
 * The dashes stay where they are, so nothing slides.
 */
function Road({ left, u, x0, edge }: { left: boolean; u: Unit; x0: number; edge: number }) {
  const far = left ? x0 + VB_W : x0; // the end next to the page content
  const vis = Math.abs(far - edge) * (1 - u.road);
  if (vis < 4) return null;

  const dir = left ? 1 : -1;
  let d = "";
  for (let i = 0; i * 11 < vis; i++) {
    const a = edge + dir * i * 11;
    const b = edge + dir * Math.min(i * 11 + 5, vis);
    d += `M${a.toFixed(1)} ${(104.5 + Math.sin(a * 0.04)).toFixed(1)} L${b.toFixed(1)} ${(104.5 + Math.sin(b * 0.04)).toFixed(1)} `;
  }

  return (
    <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" opacity={0.5}>
      <path d={d} />
    </g>
  );
}

const manTransform = (cx: number, feet: number, k: number, face: number) =>
  `translate(${cx} ${feet - FEET * k}) scale(${face * k} ${k}) translate(-30 0)`;

function Lot({
  kind,
  u,
  t,
  dist,
  outX,
  x0,
  edge,
}: {
  kind: Kind;
  u: Unit;
  t: number;
  dist: number;
  outX: number;
  x0: number;
  edge: number;
}) {
  const c = CAR[kind];
  const mirror = c.mirror;

  const gone = u.p >= 1;
  const off = u.p * u.p * dist;
  const rot = (off / 20) * (180 / Math.PI);
  const fwd = Math.max(0, 2 * u.p * dist * u.v);
  const speedLen = clamp(fwd * 0.05, 0, 46);
  const pitch = clamp(fwd * 0.004, 0, 2.5);

  const idleW = 1 - clamp(u.w * 20);
  const lookRaw = kind === "porsche" ? lookAmt(t) : 0;
  const look = lookRaw * idleW;
  const idlePose = kind === "skyline" ? chillPose(t) : mixPose(workPose(t), LOOK, lookRaw);
  const pose = mixPose(mixPose(STAND, idlePose, idleW), walkPose(t, u.fast ? 14 : 10), u.moveK);
  const manX = lerp(c.spot, outX, u.w) - 10 * look;
  const manFeet = lerp(c.spotFeet, 107, smooth(clamp(u.w * 4)));

  const tinking = kind === "porsche" && u.w < 0.01 && look < 0.2 && Math.sin(t * 7) > 0.9;

  return (
    <g>
      <Road left={mirror} u={u} x0={x0} edge={edge} />

      {!gone && (
        <g transform={`translate(${mirror ? -off : off} 0)`}>
          <g transform={mirror ? "translate(371 0) scale(-1 1)" : undefined}>
            <g transform={`rotate(${-pitch} 150 102)`}>
              <g filter="url(#sketch)">
                {kind === "skyline" ? <Skyline rot={rot} /> : <Porsche rot={rot} />}
              </g>
            </g>

            {speedLen > 1 && (
              <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" opacity={0.7}>
                <path d={`M-4 62 L${-4 - speedLen} 62 M-4 74 L${-4 - speedLen * 0.7} 74 M-4 86 L${-4 - speedLen * 0.9} 86`} />
              </g>
            )}
          </g>
        </g>
      )}

      {tinking && (
        <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round">
          <path d="M3 27 L-3 23 M4 25 L2 19 M7 24 L10 19" />
        </g>
      )}

      {u.w < 0.999 && (
        <g filter="url(#sketch)" transform={manTransform(manX, manFeet, MAN, u.face)}>
          <Figure pose={pose} />
        </g>
      )}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  Scene                                                                     */
/* -------------------------------------------------------------------------- */

export default function GarageScene({ away }: { away: boolean }) {
  const reduce = useReducedMotion();
  const wideContent = useWideContent();
  const mode: Mode = away ? "away" : wideContent ? "tuck" : "home";

  const [wide, setWide] = useState(false);
  const [, setFrame] = useState(0);

  const L = useRef<Unit>(makeUnit(1.2 + CAR.skyline.delay, CAR.skyline.inDir));
  const R = useRef<Unit>(makeUnit(1.2 + CAR.porsche.delay, CAR.porsche.inDir));
  const modeRef = useRef<Mode>(mode);
  const clock = useRef(0);
  const dist = useRef({
    left: 700,
    right: 700,
    outL: -60,
    outR: 900,
    pL: 0.85,
    pR: 0.75,
    edgeL: -20, // the screen edges, in each svg's own coordinates
    edgeR: 316,
  });
  const leftRef = useRef<SVGSVGElement>(null);
  const rightRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const measure = useCallback(() => {
    const l = leftRef.current;
    const r = rightRef.current;
    if (!l || !r) return;
    const lr = l.getBoundingClientRect();
    const rr = r.getBoundingClientRect();
    const ppu = lr.width / VB_W || 1;

    const left = (lr.right + 60) / ppu;
    const right = (window.innerWidth - rr.left + 60) / ppu;

    const edgeL = -lr.left / ppu;
    const tuckL = 363 - edgeL - PEEK;
    const edgeR = (window.innerWidth - rr.left) / ppu - 76;
    const tuckR = edgeR - PEEK - 4;

    dist.current = {
      left,
      right,
      outL: edgeL - 50,
      outR: edgeR + 50,
      pL: Math.sqrt(clamp(tuckL / left, 0, 1)),
      pR: Math.sqrt(clamp(tuckR / right, 0, 1)),
      edgeL,
      edgeR,
    };
  }, []);

  useEffect(() => {
    if (!wide) return;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [wide, measure]);

  useEffect(() => {
    if (!reduce) return;
    const d = dist.current;
    const apply = (u: Unit, pTuck: number) => {
      u.p = mode === "away" ? 1 : mode === "tuck" ? pTuck : 0;
      u.w = mode === "home" ? 0 : 1;
      u.road = u.roadT = clamp(Math.min(u.p, u.w) * 1.15);
      u.moveK = 0;
      u.v = 0;
      u.hold = 0;
      u.mode = mode;
      u.face = 1;
    };
    apply(L.current, d.pL);
    apply(R.current, d.pR);
    clock.current = 0;
    setFrame((n) => n + 1);
  }, [reduce, mode]);

  useEffect(() => {
    if (!wide || reduce) return;
    let raf = 0;
    let last = 0;
    let wasSettled = false;

    const loop = (ms: number) => {
      const t = ms / 1000;
      const dt = last ? Math.min(0.05, t - last) : 1 / 60;
      last = t;

      const m = modeRef.current;
      const d = dist.current;
      tick(L.current, dt, m, CAR.skyline, Math.abs(d.outL - CAR.skyline.spot), d.pL);
      tick(R.current, dt, m, CAR.porsche, Math.abs(d.outR - CAR.porsche.spot), d.pR);
      clock.current = t;

      // Settled = nothing is moving, and the road has finished too.
      const done = (u: Unit, pTuck: number) =>
        Math.abs(u.road - u.roadT) < 0.002 &&
        (m === "tuck"
          ? Math.abs(u.p - pTuck) < 0.001 && u.w >= 1
          : m === "away"
            ? u.p >= 1 && u.w >= 1
            : false);
      const settled = done(L.current, d.pL) && done(R.current, d.pR);

      if (!settled || !wasSettled) setFrame((n) => (n + 1) % 1_000_000);
      wasSettled = settled;

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [wide, reduce]);

  if (!wide) return null;

  const t = clock.current;
  const d = dist.current;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden text-zinc-700 dark:text-zinc-300"
    >
      <SketchDefs />

      <div className="absolute left-[1.5vw] top-1/2 w-[26vw] max-w-[440px] -translate-y-1/2">
        <svg ref={leftRef} viewBox={`0 0 ${VB_W} ${VB_H}`} className="block w-full overflow-visible">
          <Lot kind="skyline" u={L.current} t={t} dist={d.left} outX={d.outL} x0={0} edge={d.edgeL} />
        </svg>
      </div>

      <div className="absolute right-[1.5vw] top-1/2 w-[26vw] max-w-[440px] -translate-y-1/2">
        <svg ref={rightRef} viewBox={`-76 0 ${VB_W} ${VB_H}`} className="block w-full overflow-visible">
          <Lot kind="porsche" u={R.current} t={t} dist={d.right} outX={d.outR} x0={-76} edge={d.edgeR} />
        </svg>
      </div>
    </div>
  );
}