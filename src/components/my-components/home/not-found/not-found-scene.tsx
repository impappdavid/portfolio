"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Caveat } from "next/font/google";
import { motion, useReducedMotion } from "framer-motion";
import {
  Figure,
  IDLE,
  SketchDefs,
  mixPose,
  walkPose,
  type Pose,
} from "@/components/my-components/home/animations/stickman";
import {
  clamp,
  lerp,
  manAt,
  smooth,
  useLoop,
} from "@/components/my-components/home/animations/scene-ui";
import { boing, clack } from "@/components/my-components/home/animations/audio";
import { goWithTransition } from "@/components/page-transition";
import { goBackOrHome } from "@/lib/nav-history";

const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: ["500", "700"] });

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const VB_W = 1000;
const VB_H = 430;
const GY = 352; // ground line
const MAN = 1.25; // stickman scale
const FEET = 86;
const ZERO_X = 480;
const PAPER = "fill-white dark:fill-zinc-900";

const LINES = [
  "hmm…",
  "not here either",
  "still 404…",
  "it was right here!",
  "did you check the footer?",
  "I swear it existed",
  "maybe in another tab?",
  "*sigh*",
];
const PASS = ["shortcut!", "wait… I’ve been here", "wrong door!", "the zero loops back"];

const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
const rad = (d: number) => (d * Math.PI) / 180;

function shorten(p: string) {
  let s = p || "/";
  try {
    s = decodeURIComponent(s);
  } catch {
    /* keep it as it is */
  }
  return s.length > 14 ? `${s.slice(0, 13)}…` : s;
}

/* -------------------------------------------------------------------------- */
/*  Framer Motion's `pathLength` typing is very strict in `initial`/`animate` */
/*  (it wants CustomValueType / MotionValue, not plain numbers). We cast the  */
/*  two tiny objects once here so the rest of the file stays clean.           */
/* -------------------------------------------------------------------------- */

const PATH_FROM = { pathLength: 0 } as any;
const PATH_TO = { pathLength: 1 } as any;

/* -------------------------------------------------------------------------- */
/*  Drawings                                                                  */
/* -------------------------------------------------------------------------- */

// A hand-drawn zero: it overshoots where it closes, like a quick pencil loop.
const ZERO_D = (() => {
  const n = 56;
  let d = "";
  for (let i = 0; i <= n; i++) {
    const a = -Math.PI * 0.62 + (i / n) * (Math.PI * 2 + 0.32);
    const k = 1 + 0.022 * Math.sin(i * 0.8) + (i / n) * 0.035;
    d += `${i ? "L" : "M"}${(ZERO_X + Math.cos(a) * 94 * k).toFixed(1)} ${(201 + Math.sin(a) * 150 * k).toFixed(1)} `;
  }
  return d;
})();

// Shading along the lower-left inside of the zero.
const HATCH = Array.from({ length: 8 }, (_, i) => {
  const a = Math.PI * (0.62 + i * 0.06);
  const x = ZERO_X + Math.cos(a) * 78;
  const y = 201 + Math.sin(a) * 132;
  return `M${x.toFixed(1)} ${y.toFixed(1)} l-10 12`;
}).join(" ");

// A scribbled ball: the tumbleweed.
const BALL = (() => {
  let d = "";
  for (let j = 0; j < 3; j++) {
    const r0 = 15 - j * 3;
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2 + j;
      const r = r0 * (0.78 + 0.3 * Math.abs(Math.sin(i * 12.9898 + j * 78.233)));
      d += `${i || j ? "L" : "M"}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)} `;
    }
  }
  return d;
})();

const ARCH = "M452 350 L452 294 Q480 262 508 294 L508 350";

/* -------------------------------------------------------------------------- */
/*  State (lives in a ref, drawn every frame)                                 */
/* -------------------------------------------------------------------------- */

type Mode = "idle" | "walk" | "search" | "hop" | "enter" | "gone";

type Hero = {
  x: number;
  face: 1 | -1;
  mode: Mode;
  mt: number;
  target: number;
  next: number;
  say: string;
  sayAt: number;
  sayLen: number;
  door: number;
  k: number;
  a: number;
  up: number;
  lift: number;
  hopT: number;
  arriveSay: boolean;
  onArrive: (() => void) | null;
  noHop: number;
};

type State = {
  t: number;
  t0: number | null;
  hov: number;
  hero: Hero;
  dig: { a: number; v: number }[];
  poster: { a: number; v: number };
  ball: { on: boolean; x: number; speed: number; rot: number; next: number };
  leaving: boolean;
  went: boolean;
};

const makeState = (): State => ({
  t: 0,
  t0: null,
  hov: -1,
  hero: {
    x: 210, face: 1, mode: "idle", mt: 0, target: 210, next: 2.4,
    say: "", sayAt: -9, sayLen: 2,
    door: 0, k: 1, a: 1, up: 0, lift: 0, hopT: 0,
    arriveSay: false, onArrive: null, noHop: 0,
  },
  dig: [{ a: 0, v: 0 }, { a: 0, v: 0 }, { a: 0, v: 0 }],
  poster: { a: 0, v: 0 },
  ball: { on: false, x: 0, speed: 100, rot: 0, next: 5 },
  leaving: false,
  went: false,
});

const speak = (s: State, text: string, len = 2.2) => {
  s.hero.say = text;
  s.hero.sayAt = s.t;
  s.hero.sayLen = len;
};

const walkTo = (s: State, x: number, onArrive: (() => void) | null = null) => {
  if (s.leaving) return;
  const h = s.hero;
  if (h.mode === "enter" || h.mode === "gone") return;
  h.mode = "walk";
  h.mt = 0;
  h.lift = 0;
  h.target = clamp(x, 50, 950);
  h.onArrive = onArrive;
  h.arriveSay = false;

};

// Where his right hand is (same maths as <Figure />), in scene units.
function handScene(p: Pose, x: number, feet: number, k: number, face: number): [number, number] {
  const sx = 30 + Math.sin(rad(p.lean)) * 23;
  const sy = 52 + (p.dy ?? 0) - Math.cos(rad(p.lean)) * 23;
  const ex = sx + Math.sin(rad(p.ra[0])) * 13;
  const ey = sy + Math.cos(rad(p.ra[0])) * 13;
  const a = p.ra[0] + p.ra[1];
  const hx = ex + Math.sin(rad(a)) * 12;
  const hy = ey + Math.cos(rad(a)) * 12;
  return [x + face * k * (hx - 30), feet - FEET * k + k * hy];
}

/* -------------------------------------------------------------------------- */
/*  Small pieces                                                              */
/* -------------------------------------------------------------------------- */

// Draws itself with a pencil, then adds a thin offset second line.
function Stroke({
  d,
  delay,
  reduce,
  w = 5,
}: {
  d: string;
  delay: number;
  reduce: boolean | null;
  w?: number;
}) {
  const initial = reduce ? false : PATH_FROM;
  return (
    <>
      <motion.path
        d={d}
        strokeWidth={w}
        initial={initial}
        animate={PATH_TO}
        transition={{ duration: 0.9, delay, ease: "easeOut" }}
      />
      <g transform="translate(3 2)" opacity={0.5}>
        <motion.path
          d={d}
          strokeWidth={1.4}
          initial={initial}
          animate={PATH_TO}
          transition={{ duration: 0.9, delay: delay + 0.12, ease: "easeOut" }}
        />
      </g>
    </>
  );
}

// An invisible, keyboard-friendly click area.
function Hit({
  x,
  y,
  w,
  h,
  label,
  onAct,
  onHover,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  onAct: () => void;
  onHover?: (on: boolean) => void;
}) {
  return (
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      fill="transparent"
      role="button"
      tabIndex={0}
      aria-label={label}
      data-cursor-hover
      className="cursor-pointer outline-none focus-visible:stroke-sky-500 focus-visible:stroke-2"
      style={{ pointerEvents: "all" }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onAct();
      }}
      onPointerEnter={() => onHover?.(true)}
      onPointerLeave={() => onHover?.(false)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAct();
        }
      }}
    />
  );
}

const pill =
  "group relative inline-flex cursor-pointer items-center gap-2 px-5 py-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500";

/* -------------------------------------------------------------------------- */
/*  The page                                                                  */
/* -------------------------------------------------------------------------- */

export default function NotFoundScene() {
  const reduce = useReducedMotion();
  const router = useRouter();
  const label = shorten(usePathname());

  const svgRef = useRef<SVGSVGElement>(null);
  const ref = useRef<State | null>(null);
  if (!ref.current) ref.current = makeState();
  const s = ref.current;

  useEffect(() => {
    document.title = "404 · page not found";
  }, []);

  /* ---- the simulation -------------------------------------------------- */
  useLoop((dt0, now) => {
    if (s.t0 === null) s.t0 = now;
    const t = now - s.t0;
    s.t = t;
    const dt = Math.min(dt0, 1 / 30);
    const h = s.hero;

    // springs: digits wobble, the poster sways
    for (const d of s.dig) {
      d.v += (-95 * d.a - 3.6 * d.v) * dt;
      d.a += d.v * dt;
    }
    const p = s.poster;
    p.v += (-26 * p.a - 1.1 * p.v + 22 * Math.sin(t * 0.8)) * dt;
    p.a += p.v * dt;

    // the tumbleweed
    const b = s.ball;
    if (!b.on) {
      b.next -= dt;
      if (b.next <= 0) {
        b.on = true;
        b.x = VB_W + 40;
        b.speed = 90 + Math.random() * 60;
      }
    } else {
      b.x -= b.speed * dt;
      b.rot -= ((b.speed * dt) / 16) * 57.3;
      if (b.x < -50) {
        b.on = false;
        b.next = 11 + Math.random() * 8;
      }
    }

    // he hops over it
    if (
      b.on &&
      t > h.noHop &&
      (h.mode === "idle" || h.mode === "walk" || h.mode === "search") &&
      Math.abs(b.x - h.x) < 34
    ) {
      h.mode = "hop";
      h.hopT = 0;
      h.onArrive = null;
      h.noHop = t + 2;
      speak(s, "whoa!", 1.4);
    }

    h.mt += dt;
    switch (h.mode) {
      case "idle":
        if (h.mt > h.next) {
          h.mode = "walk";
          h.mt = 0;
          let tx = 90 + Math.random() * 820;
          if (Math.abs(tx - h.x) < 120) tx = h.x < 500 ? h.x + 200 : h.x - 200;
          h.target = clamp(tx, 60, 940);
        }
        break;

      case "walk": {
        const dx = h.target - h.x;
        const dir: 1 | -1 = dx >= 0 ? 1 : -1;
        h.face = dir;
        h.x += dir * Math.min(Math.abs(dx), 135 * dt);
        if (Math.abs(h.target - h.x) < 0.5) {
          h.mt = 0;
          if (h.onArrive) {
            const f = h.onArrive;
            h.onArrive = null;
            f();
          } else if (h.arriveSay) {
            h.arriveSay = false;
            h.mode = "idle";
            h.next = 2 + Math.random() * 2;
            speak(s, pick(PASS), 2.6);
          } else {
            h.mode = "search";
            speak(s, pick(LINES), 2.4);
          }
        }
        break;
      }

      case "search":
        if (h.mt > 2.5) {
          h.mode = "idle";
          h.mt = 0;
          h.next = 1.6 + Math.random() * 3;
        }
        break;

      case "hop": {
        h.hopT += dt;
        const u = h.hopT / 0.55;
        if (u >= 1) {
          h.lift = 0;
          h.mode = "idle";
          h.mt = 0;
          h.next = 1.2 + Math.random() * 2;
        } else h.lift = 46 * 4 * u * (1 - u);
        break;
      }

      case "enter": {
        const m = h.mt;
        h.face = 1;
        if (m < 0.45) h.door = smooth(m / 0.45);
        else if (m < 1.25) {
          const u = (m - 0.45) / 0.8;
          h.door = 1;
          h.k = lerp(1, 0.5, smooth(u));
          h.up = 12 * smooth(u);
          h.a = 1 - smooth((u - 0.35) / 0.65);
        } else if (m < 1.75) {
          h.door = 1 - smooth((m - 1.25) / 0.5);
          h.a = 0;
        } else {
          h.door = 0;
          h.mode = "gone";
          h.mt = 0;
        }
        break;
      }

      case "gone":
        if (s.leaving) {
          // the door has closed behind him: now take the visitor home
          if (h.mt > 0.45 && !s.went) {
            s.went = true;
            goWithTransition("/");
          }
        } else if (h.mt > 1.4) {
          h.x = -70;
          h.face = 1;
          h.k = 1;
          h.a = 1;
          h.up = 0;
          h.mode = "walk";
          h.mt = 0;
          h.target = 210;
          h.arriveSay = true;
        }
        break;
    }
  }, !reduce);

  /* ---- things you can click -------------------------------------------- */
  const poke = (i: number, power = 62) => {
    if (s.leaving) return;
    s.dig[i].v += (Math.random() < 0.5 ? -1 : 1) * power;
    clack(i);
  };
  const goZero = () => {
    if (s.leaving) return;
    poke(1, 26);
    walkTo(s, ZERO_X, () => {
      s.leaving = true; // from now on nothing else reacts
      s.hero.mode = "enter";
      s.hero.mt = 0;
      speak(s, "home sweet home!", 1.6);
    });
  };
  const readPoster = () => {
    if (s.leaving) return;
    s.poster.v += 55;
    clack(4);
    walkTo(s, 866, () => {
      s.hero.mode = "search";
      speak(s, `last seen: ${label}`, 3.2);
    });
  };
  const hopHero = () => {
    if (s.leaving) return;
    const h = s.hero;
    if (h.mode === "enter" || h.mode === "gone") return;
    h.mode = "hop";
    h.hopT = 0;
    h.onArrive = null;
    speak(s, pick(["hey!", "ow!", "boing!"]), 1.4);
    boing();
  };
  const onBackground = (e: React.PointerEvent<SVGSVGElement>) => {
    if (s.leaving) return;
    const r = svgRef.current?.getBoundingClientRect();
    if (!r) return;
    walkTo(s, ((e.clientX - r.left) / r.width) * VB_W);
  };
  const goBack = () => goBackOrHome(router);

  /* ---- this frame ------------------------------------------------------- */
  const t = s.t;
  const h = s.hero;
  const m = h.mt;
  const kk = MAN * h.k;
  const feet = GY + 2 - h.lift - h.up;
  const visible = h.mode !== "gone" && h.a > 0.01;

  let pose: Pose = { ...IDLE, lean: 3, dy: Math.sin(t * 1.6) * 0.4 };
  let mag = 0;
  if (h.mode === "walk") pose = walkPose(t, 9);
  else if (h.mode === "search") {
    mag = smooth(clamp(m / 0.35)) * (1 - smooth(clamp((m - 2.1) / 0.4)));
    const lookPose: Pose = {
      ...IDLE,
      lean: 8,
      ra: [68 + 14 * Math.sin(m * 3.1), 26 + 10 * Math.cos(m * 2.3)],
      la: [30, -95],
      ll: [8, 5],
      rl: [-8, 4],
      dy: Math.sin(m * 6) * 0.3,
    };
    pose = mixPose(pose, lookPose, mag);
  } else if (h.mode === "hop") {
    pose = { ...IDLE, la: [150, 10], ra: [-150, 10], ll: [10, 22], rl: [-10, 22] };
  } else if (h.mode === "enter") {
    pose = m < 0.45 ? { ...IDLE, lean: 4 } : walkPose(t, 6);
  }

  const hand0 = handScene(pose, h.x, feet, kk, h.face);
  const lens: [number, number] = [hand0[0] + h.face * 15, hand0[1] - 9];

  const sayAge = t - h.sayAt;
  const showSay = !!h.say && sayAge < h.sayLen && visible;
  const sayOp = clamp(sayAge / 0.15) * (1 - clamp((sayAge - (h.sayLen - 0.35)) / 0.35));
  const bw = Math.max(64, h.say.length * 8.6 + 24);
  const bx = clamp(h.x, bw / 2 + 8, VB_W - bw / 2 - 8);
  const by = feet - FEET * kk - 16;
  const tx = clamp(h.x, bx - bw / 2 + 16, bx + bw / 2 - 16);

  const leaf = 56 * (1 - 0.82 * h.door);

  return (
    <main className="relative mx-auto flex min-h-screen w-full max-w-5xl flex-col items-center justify-center px-4 py-14 text-zinc-800 dark:text-zinc-100">
      {/* static pencil wobble for the buttons */}
      <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
        <defs>
          <filter id="nf-pencil" x="-10%" y="-20%" width="120%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="9" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <SketchDefs />

      <svg
        ref={svgRef}
        role="group"
        aria-label="An interactive sketch of a big 404"
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        className="w-full max-w-[1000px] touch-manipulation select-none overflow-visible"
        onPointerDown={reduce ? undefined : onBackground}
      >
        {/* ground */}
        <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeLinecap="round">
          <path
            d={`M0 ${GY + 3} Q250 ${GY + 1} 500 ${GY + 3} T1000 ${GY + 3}`}
            strokeWidth={1.5}
            strokeDasharray="6 8"
            opacity={0.5}
          />
        </g>

        {/* 4 · 0 · 4 */}
        <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
          {[
            { i: 0, pivot: 261 },
            { i: 1, pivot: ZERO_X },
            { i: 2, pivot: 751 },
          ].map(({ i, pivot }) => (
            <g
              key={i}
              transform={`rotate(${s.dig[i].a.toFixed(2)} ${pivot} ${GY})`}
              className={s.hov === i ? "text-sky-500" : ""}
            >
              <g filter="url(#sketch)">
                {i === 1 ? (
                  <>
                    <Stroke d={ZERO_D} delay={0.9} reduce={reduce} />
                    <path d={HATCH} strokeWidth={1.4} opacity={0.4} />
                  </>
                ) : (
                  <>
                    <Stroke
                      d={`M${(i ? 640 : 150) + 108} 52 L${(i ? 640 : 150) + 2} 252 L${(i ? 640 : 150) + 176} 250`}
                      delay={i ? 1.8 : 0}
                      reduce={reduce}
                    />
                    <Stroke
                      d={`M${(i ? 640 : 150) + 108} 52 L${(i ? 640 : 150) + 112} 350`}
                      delay={i ? 2.3 : 0.5}
                      reduce={reduce}
                    />
                  </>
                )}
              </g>
            </g>
          ))}
        </g>

        {/* the little door inside the zero */}
        <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
          <path d={ARCH} className={PAPER} />
          <path d={ARCH} fill="#0c0c12" stroke="none" opacity={h.door} />
          {h.door > 0.02 && (
            <polygon
              className={PAPER}
              points={`452,350 ${452 + leaf},${350 - 3 * h.door} ${452 + leaf},${294 + 6 * h.door} 452,294`}
            />
          )}
          <circle cx={500} cy={326} r={1.8} fill="currentColor" stroke="none" opacity={1 - h.door} />
        </g>

        {/* the tumbleweed */}
        {s.ball.on && (
          <g
            filter="url(#sketch)"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinecap="round"
            opacity={0.8}
            transform={`translate(${s.ball.x} ${GY - 15}) rotate(${s.ball.rot})`}
          >
            <path d={BALL} />
          </g>
        )}

        {/* the missing-page poster */}
        <g transform={`rotate(${s.poster.a.toFixed(2)} 925 8)`}>
          <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <circle cx={925} cy={8} r={3.5} fill="currentColor" />
            <path d="M925 11 L925 58" strokeWidth={1.4} />
            <rect x={865} y={58} width={120} height={180} rx={3} className={PAPER} />
            <path d="M900 104 L940 104 L952 116 L952 164 L900 164 Z M940 104 L940 116 L952 116" />
            <path d="M908 152 l30 0" strokeWidth={1.2} opacity={0.5} />
          </g>
          <text x={925} y={90} textAnchor="middle" fontSize={26} className={hand.className} fill="currentColor">
            MISSING
          </text>
          <text x={926} y={146} textAnchor="middle" fontSize={40} className={hand.className} fill="#0ea5e9">
            ?
          </text>
          <text x={925} y={188} textAnchor="middle" fontSize={15} className={hand.className} fill="currentColor" opacity={0.65}>
            last seen at:
          </text>
          <text x={925} y={210} textAnchor="middle" fontSize={18} className={hand.className} fill="currentColor">
            {label}
          </text>
          <text x={925} y={230} textAnchor="middle" fontSize={14} className={hand.className} fill="currentColor" opacity={0.55}>
            reward: a hug
          </text>
        </g>

        {/* the stickman */}
        {visible && (
          <g opacity={h.a}>
            <g
              filter="url(#sketch)"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              transform={manAt(h.x, feet, kk, h.face)}
            >
              <Figure pose={pose} />
            </g>

            {mag > 0.02 && (
              <g
                filter="url(#sketch)"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                opacity={mag}
              >
                <path d={`M${hand0[0]} ${hand0[1]} L${lens[0] - h.face * 8} ${lens[1] + 5}`} strokeWidth={2.6} />
                <circle cx={lens[0]} cy={lens[1]} r={12} className="fill-sky-100/60 dark:fill-sky-900/40" />
                <path d={`M${lens[0] - 6} ${lens[1] - 4} Q${lens[0] - 4} ${lens[1] - 8} ${lens[0] + 1} ${lens[1] - 8}`} strokeWidth={1.4} opacity={0.7} />
              </g>
            )}
          </g>
        )}

        {/* speech bubble */}
        {showSay && (
          <g opacity={sayOp}>
            <g filter="url(#sketch)" strokeWidth={1.8} stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
              <rect x={bx - bw / 2} y={by - 30} width={bw} height={30} rx={9} className={PAPER} />
              <path d={`M${tx - 6} ${by - 1.5} L${tx} ${by + 10} L${tx + 6} ${by - 1.5}`} className={PAPER} />
            </g>
            <text x={bx} y={by - 9} textAnchor="middle" fontSize={21} className={hand.className} fill="currentColor">
              {h.say}
            </text>
          </g>
        )}

        {/* click areas */}
        {!reduce && (
          <>
            {[
              { i: 0, x: 150, w: 180, label: "Poke the first 4" },
              { i: 2, x: 640, w: 180, label: "Poke the second 4" },
            ].map((d) => (
              <Hit
                key={d.i}
                x={d.x}
                y={46}
                w={d.w}
                h={306}
                label={d.label}
                onAct={() => poke(d.i)}
                onHover={(on) => (s.hov = on ? d.i : -1)}
              />
            ))}
            <Hit
              x={384}
              y={46}
              w={192}
              h={306}
              label="Send the stickman through the zero"
              onAct={goZero}
              onHover={(on) => (s.hov = on ? 1 : -1)}
            />
            <g transform={`rotate(${s.poster.a.toFixed(2)} 925 8)`}>
              <Hit x={865} y={58} w={120} h={180} label="Read the missing poster" onAct={readPoster} />
            </g>
            {visible && h.mode !== "enter" && (
              <Hit
                x={h.x - 28}
                y={feet - FEET * kk - 6}
                w={56}
                h={FEET * kk + 10}
                label="Make the stickman hop"
                onAct={hopHero}
              />
            )}
          </>
        )}
      </svg>

      {/* words + the way home */}
      <div className="mt-2 flex flex-col items-center text-center">
        <h1 className="sr-only">404 – page not found</h1>

        <p
          className={`${hand.className} text-4xl font-bold leading-tight text-zinc-800 sm:text-5xl dark:text-zinc-100`}
        >
          this page wandered off…
        </p>
        <svg
          viewBox="0 0 100 6"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="mt-0.5 h-1.5 w-36 text-sky-500"
          style={{ filter: "url(#nf-pencil)" }}
        >
          <motion.path
            d="M2 3.4 Q9 0.6 16 3.2 T30 3 T44 3.4 T58 2.8 T72 3.3 T86 3 T98 3.2"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
            initial={reduce ? false : PATH_FROM}
            animate={PATH_TO}
            transition={{ duration: 0.8, delay: 2.6, ease: "easeOut" }}
          />
        </svg>

        <p className="mt-4 max-w-md text-[15px] leading-7 text-zinc-600 dark:text-zinc-300">
          The link may be broken, or the page may have moved. Send the stickman through the zero (takes you home).
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
          <Link href="/" data-cursor-hover className={pill}>
            <span
              aria-hidden="true"
              style={{ filter: "url(#nf-pencil)" }}
              className="absolute inset-0 rounded-full border-[1.5px] border-zinc-700 bg-white shadow-[2px_2px_0_0_rgba(24,24,27,0.25)] transition-colors group-hover:border-sky-500 dark:border-zinc-300 dark:bg-zinc-900 dark:shadow-[2px_2px_0_0_rgba(228,228,231,0.2)] dark:group-hover:border-sky-500"
            />
            <span
              className={`${hand.className} relative text-xl font-bold leading-6 text-zinc-800 transition-colors group-hover:text-sky-500 dark:text-zinc-100`}
            >
              take me home
            </span>
          </Link>


        </div>
      </div>
    </main>
  );
}