"use client";

import { useEffect, useRef, useState } from "react";
import { Caveat } from "next/font/google";
import { Figure, IDLE, SketchDefs, type Pose } from "./stickman";
import { ScenePill, clamp, smooth, useEscape, useLoop } from "./scene-ui";
import { boing, clack } from "./audio";
import { fetchTopScores, submitScore, type ScoreRow } from "@/lib/scores";

const TOP = 5; 

const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: "700" });

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const BAND = 230;
const GY = BAND - 70;
const G = 2300;
const JUMP = 820;
const S = 0.75;
const PX = 210;
const RAMP = { x0: 30, flat: 50, w: 130, h: 66 };
const H_STAND = 56;
const H_CROUCH = 38;

const NAME_MAX = 20;
const MIN_SAVE = 25; // a score has to be at least this to go on the board
const STAGES = [0, 150, 350, 700, 1200, 2000, 3500, 5500, 8000];
const stageOf = (score: number) => STAGES.reduce((n, t, i) => (score >= t ? i : n), 0);

type Kind = "crate" | "cone" | "spikes" | "rail" | "bird" | "wall" | "barrel";
type Obs = { x: number; w: number; h: number; lift: number; kind: Kind; vx?: number };
type Phase = "ready" | "ramp" | "run" | "dead";

/* -------------------------------------------------------------------------- */
/*  Obstacle patterns, unlocked step by step                                  */
/* -------------------------------------------------------------------------- */

const BASE: Record<Kind, [number, number, number]> = {
  crate: [30, 32, 0],
  cone: [24, 38, 0],
  spikes: [44, 20, 0],
  rail: [84, 16, 0],
  bird: [38, 20, 42],
  wall: [18, 62, 0],
  barrel: [30, 30, 0],
};
const mk = (kind: Kind, dx = 0, extra: Partial<Obs> = {}): Obs => ({
  kind,
  x: dx,
  w: BASE[kind][0],
  h: BASE[kind][1],
  lift: BASE[kind][2],
  ...extra,
});

type Pattern = { min: number; w: number; build: (v: number) => Obs[] };

const PATTERNS: Pattern[] = [
  { min: 0, w: 5, build: () => [mk("crate")] },
  { min: 0, w: 5, build: () => [mk("cone")] },
  { min: 150, w: 3, build: () => [mk("spikes")] },
  { min: 150, w: 2, build: () => [mk("rail")] },
  { min: 350, w: 3, build: () => [mk("bird")] }, // crouch or jump
  { min: 700, w: 3, build: () => [mk("crate"), mk("crate", 74)] },
  { min: 700, w: 2, build: () => [mk("cone"), mk("cone", 58), mk("cone", 116)] },
  { min: 1200, w: 3, build: () => [mk("bird", 0, { lift: 26 })] }, // must jump
  { min: 1200, w: 2, build: () => [mk("wall")] },
  { min: 2000, w: 3, build: () => [mk("barrel", 0, { vx: 170 })] }, // rolls at you
  { min: 2000, w: 3, build: (v) => [mk("crate"), mk("bird", v * 0.78 + 70)] }, // jump, then crouch
  { min: 3500, w: 3, build: () => [mk("spikes", 0, { w: 110 })] }, // long jump
  { min: 3500, w: 3, build: () => [mk("bird", 0, { vx: 240 })] }, // fast bird
  { min: 5500, w: 3, build: (v) => [mk("cone"), mk("wall", 64), mk("bird", v * 0.8 + 90)] },
  { min: 5500, w: 2, build: () => [mk("barrel", 0, { vx: 260 }), mk("crate", 140)] },
  {
    min: 8000,
    w: 4,
    build: (v) => [mk("crate"), mk("crate", 66), mk("bird", v * 0.74 + 100, { lift: 26 }), mk("spikes", v * 1.5 + 100)],
  },
];

function pickPattern(score: number): Pattern {
  const pool = PATTERNS.filter((p) => score >= p.min);
  const weight = (p: Pattern) => p.w * (1 + p.min / 3000); // newer patterns show up a bit more
  let r = Math.random() * pool.reduce((a, p) => a + weight(p), 0);
  for (const p of pool) {
    r -= weight(p);
    if (r <= 0) return p;
  }
  return pool[0];
}

/* -------------------------------------------------------------------------- */
/*  Drawing                                                                   */
/* -------------------------------------------------------------------------- */

const RAMP_D = (() => {
  const pts = Array.from({ length: 21 }, (_, i) => {
    const u = i / 20;
    return `L${RAMP.x0 + RAMP.flat + RAMP.w * u} ${GY - RAMP.h * (1 - u) * (1 - u)}`;
  });
  return `M${RAMP.x0} ${GY} L${RAMP.x0} ${GY - RAMP.h} L${RAMP.x0 + RAMP.flat} ${GY - RAMP.h} ${pts.join(" ")} L${RAMP.x0 + RAMP.flat + RAMP.w} ${GY} Z`;
})();

const STAND: Pose = { ...IDLE, lean: 8, la: [50, 40], ra: [-35, 40], ll: [22, 10], rl: [-22, 10], dy: 1.6 };
const CROUCH: Pose = { ...IDLE, lean: 28, la: [70, 50], ra: [-20, 50], ll: [60, 100], rl: [-60, -100], dy: 12.5 };
const AIR: Pose = { ...IDLE, lean: 4, la: [60, 20], ra: [-60, 20], ll: [40, 60], rl: [-30, 50] };
const DEAD: Pose = { ...IDLE, lean: -10, la: [130, 20], ra: [-130, 20], ll: [40, 30], rl: [-40, 30] };

const FILL = "fill-white dark:fill-zinc-900";

function ObstacleShape({ o, t }: { o: Obs; t: number }) {
  const x = o.x;
  const b = GY - o.lift;
  const top = b - o.h;
  switch (o.kind) {
    case "crate":
      return (
        <g>
          <rect x={x} y={top} width={o.w} height={o.h} className={FILL} />
          <path d={`M${x} ${top} L${x + o.w} ${b} M${x + o.w} ${top} L${x} ${b}`} strokeWidth={1.3} />
        </g>
      );
    case "cone":
      return (
        <g>
          <path d={`M${x} ${b} L${x + o.w / 2} ${top} L${x + o.w} ${b} Z`} className={FILL} />
          <path d={`M${x + 6} ${b - 13} L${x + o.w - 6} ${b - 13}`} strokeWidth={1.3} />
        </g>
      );
    case "spikes": {
      const n = Math.max(2, Math.round(o.w / 14));
      let d = `M${x} ${b}`;
      for (let i = 0; i < n; i++) d += ` L${x + i * 14 + 7} ${top} L${x + (i + 1) * 14} ${b}`;
      return <path d={d} className={FILL} />;
    }
    case "rail":
      return (
        <g>
          <rect x={x} y={top} width={o.w} height={6} rx={3} className={FILL} />
          <path d={`M${x + 10} ${top + 6} L${x + 10} ${b} M${x + o.w - 10} ${top + 6} L${x + o.w - 10} ${b}`} />
        </g>
      );
    case "wall":
      return (
        <g>
          <rect x={x} y={top} width={o.w} height={o.h} className={FILL} />
          <path d={`M${x} ${top + 20} L${x + o.w} ${top + 20} M${x} ${top + 40} L${x + o.w} ${top + 40}`} strokeWidth={1.2} />
        </g>
      );
    case "barrel": {
      const cx = x + o.w / 2;
      const cy = b - o.h / 2;
      const r = o.h / 2;
      return (
        <g transform={`rotate(${(-t * 420) % 360} ${cx} ${cy})`}>
          <circle cx={cx} cy={cy} r={r} className={FILL} />
          <path d={`M${cx - r} ${cy} L${cx + r} ${cy} M${cx} ${cy - r} L${cx} ${cy + r}`} strokeWidth={1.2} />
        </g>
      );
    }
    case "bird": {
      const cy = top + o.h / 2;
      const flap = 12 * Math.sin(t * 14);
      return (
        <g>
          <ellipse cx={x + 22} cy={cy} rx={13} ry={7} className={FILL} />
          <path d={`M${x + 9} ${cy - 1} L${x + 1} ${cy + 2} L${x + 9} ${cy + 4}`} />
          <path d={`M${x + 35} ${cy} L${x + 41} ${cy - 5}`} />
          <path d={`M${x + 20} ${cy - 4} Q${x + 26} ${cy - 6 - flap} ${x + 33} ${cy - 5}`} />
          <circle cx={x + 14} cy={cy - 2} r={1.2} fill="currentColor" stroke="none" />
        </g>
      );
    }
  }
}

/* -------------------------------------------------------------------------- */
/*  Game                                                                      */
/* -------------------------------------------------------------------------- */

export default function RunnerGame({ onDone }: { onDone: () => void }) {
  useEscape(onDone);

  // scoreboard
  const [board, setBoard] = useState<ScoreRow[]>([]);
  const [boardErr, setBoardErr] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [name, setName] = useState("");
  const [lastScore, setLastScore] = useState(0);
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const refresh = () =>
    fetchTopScores(TOP)
      .then((rows) => {
        setBoard(rows);
        setBoardErr(false);
      })
      .catch(() => setBoardErr(true));

  useEffect(() => {
    try {
      setName(localStorage.getItem("skate-name") ?? "");
    } catch {
      /* storage not available */
    }
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const g = useRef({
    phase: "ready" as Phase,
    rampT: 0,
    scroll: 0,
    speed: 0,
    y: 0,
    vy: 0,
    air: false,
    airT: 0,
    crouch: false,
    obs: [] as Obs[],
    nextIn: 0,
    score: 0,
    best: 0,
    deadAt: 0,
    stage: 0,
    bannerT: 0,
  });

  const act = () => {
    const s = g.current;
    if (s.phase === "ready") {
      s.phase = "ramp";
      s.rampT = 0;
      boing();
    } else if (s.phase === "run") {
      if (!s.air) {
        s.vy = JUMP;
        s.air = true;
        s.airT = 0;
        boing();
      }
    } else if (s.phase === "dead" && performance.now() / 1000 - s.deadAt > 0.5) {
      Object.assign(s, { phase: "ready", rampT: 0, scroll: 0, speed: 0, y: 0, vy: 0, air: false, airT: 0, obs: [], nextIn: 0, score: 0, stage: 0, bannerT: 0 });
      setShowBoard(false);
    }
  };

  useEffect(() => {
    const s = g.current;
    const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.("input,textarea");

    const kd = (e: KeyboardEvent) => {
      if (typing(e)) return; // let people type their name
      if (e.key === " " || e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
        e.preventDefault();
        if (!e.repeat) act();
      } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
        e.preventDefault();
        s.crouch = true;
      }
    };
    const ku = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") s.crouch = false;
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLoop((dt0) => {
    const s = g.current;
    const dt = Math.min(dt0, 1 / 30);
    const vw = window.innerWidth;
    if (s.bannerT > 0) s.bannerT -= dt;

    if (s.phase === "ramp") {
      s.rampT = Math.min(1, s.rampT + dt / 0.85);
      if (s.rampT >= 1) {
        s.phase = "run";
        s.nextIn = 380;
      }
    }

    if (s.phase === "run") {
      // speed keeps rising for a long time: ~690 at 1k, ~1190 at 8k
      s.speed = 430 + 800 * (1 - Math.exp(-s.score / 2600));
      s.scroll += s.speed * dt;
      s.score += (s.speed * dt) / 16;

      const stage = stageOf(s.score);
      if (stage > s.stage) {
        s.stage = stage;
        s.bannerT = 2.2;
        clack(4);
      }

      if (s.air) {
        s.airT += dt;
        s.vy -= G * (s.crouch ? 2.6 : 1) * dt; // crouching in the air = fast fall
        s.y += s.vy * dt;
        if (s.y <= 0) {
          s.y = 0;
          s.vy = 0;
          s.air = false;
          s.airT = 0;
        }
      }

      for (const o of s.obs) o.x -= (s.speed + (o.vx ?? 0)) * dt;
      s.obs = s.obs.filter((o) => o.x > -140);

      s.nextIn -= s.speed * dt;
      if (s.nextIn <= 0) {
        const pat = pickPattern(s.score);
        const list = pat.build(s.speed);
        const base = vw + 60;
        for (const o of list) {
          o.x += base;
          s.obs.push(o);
        }
        const span = Math.max(...list.map((o) => o.x - base + o.w));
        const gap = (0.85 + Math.random() * 0.8) * clamp(1 - s.score / 16000, 0.65, 1);
        s.nextIn = span + s.speed * gap;
      }

      const top = s.y + (s.crouch && !s.air ? H_CROUCH : H_STAND);
      let hit = false;
      for (const o of s.obs) {
        if (PX + 9 > o.x + 4 && PX - 9 < o.x + o.w - 4 && top > o.lift + 2 && s.y < o.lift + o.h - 3) {
          hit = true;
          break;
        }
      }
      if (hit) {
        s.phase = "dead";
        s.deadAt = performance.now() / 1000;
        const sc = Math.floor(s.score);
        s.best = Math.max(s.best, sc);
        clack(0);
        setLastScore(sc);
        setSavedScore(null);
        setSkipped(false);
        setSaveErr(null);
        setShowBoard(false);
        void refresh();
      }
    }
  });

  const save = async () => {
    const n = name.trim();
    if (!n || saving || savedScore === lastScore) return;
    setSaving(true);
    setSaveErr(null);
    const err = await submitScore(n, lastScore);
    setSaving(false);
    if (err) {
      setSaveErr(err);
      return;
    }
    try {
      localStorage.setItem("skate-name", n);
    } catch {
      /* storage not available */
    }
    setSavedScore(lastScore);
    void refresh();
  };

  /* ---- render ----------------------------------------------------------- */
  const s = g.current;
  const vw = window.innerWidth;
  const t = performance.now() / 1000;

  let px = PX;
  let feet = GY - s.y;
  let rot = 0;
  if (s.phase === "ready") {
    px = RAMP.x0 + 28;
    feet = GY - RAMP.h;
  } else if (s.phase === "ramp") {
    const u = smooth(s.rampT);
    px = RAMP.x0 + RAMP.flat + RAMP.w * u;
    feet = GY - RAMP.h * (1 - u) * (1 - u);
    rot = (Math.atan2(2 * RAMP.h * (1 - u), RAMP.w) * 180) / Math.PI;
  } else if (s.phase === "dead") rot = -78;

  let pose: Pose;
  if (s.phase === "dead") pose = DEAD;
  else if (s.air) pose = AIR;
  else if (s.crouch && s.phase === "run") pose = CROUCH;
  else pose = { ...STAND, la: [50 + 8 * Math.sin(t * 9), 40], ra: [-35 - 8 * Math.sin(t * 9), 40] };

  const flip = s.air && s.airT > 0.1 && s.airT < 0.62 ? Math.cos(((s.airT - 0.1) / 0.52) * Math.PI * 2) : 1;

  const pointer = (e: React.PointerEvent<HTMLDivElement>, down: boolean) => {
    if (!down) {
      g.current.crouch = false;
      return;
    }
    const y = e.clientY - (window.innerHeight - BAND);
    if (y < BAND * 0.62) act();
    else g.current.crouch = true;
  };

  const canSave = s.phase === "dead" && lastScore >= MIN_SAVE && savedScore !== lastScore && !skipped;
  const showPanel = (s.phase === "dead" && lastScore > 0) || showBoard;

  return (
    <>
      <div
        data-game
        className="fixed inset-x-0 bottom-0 z-[96] touch-none select-none text-zinc-800 dark:text-zinc-100"
        style={{ height: BAND }}
        onPointerDown={(e) => pointer(e, true)}
        onPointerUp={(e) => pointer(e, false)}
        onPointerCancel={(e) => pointer(e, false)}
      >
        <SketchDefs />
        <svg width={vw} height={BAND} className="absolute inset-0 overflow-visible" aria-hidden="true">
          <rect width={vw} height={BAND} className="fill-white/95 dark:fill-zinc-950/95" />

          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8}>
            <path d={`M0 2 Q${vw / 4} 0 ${vw / 2} 2 T${vw} 2`} strokeWidth={1.4} strokeDasharray="6 8" opacity={0.5} />
            <path d={`M0 ${GY} L${vw} ${GY}`} />
            {Array.from({ length: Math.ceil(vw / 70) + 2 }, (_, i) => {
              const span = vw + 140;
              const x = ((((i * 70 - s.scroll * 0.95) % span) + span) % span) - 70;
              return <path key={i} d={`M${x} ${GY + 9 + (i % 3) * 7} l${12 + (i % 4) * 4} 0`} strokeWidth={1.3} opacity={0.5} />;
            })}

            <g filter="url(#sketch)">
              <g transform={`translate(${-s.scroll} 0)`}>
                <path d={RAMP_D} className={FILL} />
                <path d={`M${RAMP.x0 + 8} ${GY} l10 -16 M${RAMP.x0 + 22} ${GY} l10 -16 M${RAMP.x0 + 36} ${GY} l10 -16`} strokeWidth={1.2} opacity={0.5} />
              </g>

              {s.obs.map((o, i) => (
                <ObstacleShape key={i} o={o} t={t} />
              ))}

              <g transform={`translate(${px} ${feet}) rotate(${rot})`}>
                <g transform={`translate(0 -7) scale(1 ${flip})`}>
                  <path d="M-18 -4 Q-17 0 -12 0 L12 0 Q17 0 18 -4" strokeWidth={2} />
                </g>
                <circle cx={-10} cy={-3} r={3} />
                <circle cx={10} cy={-3} r={3} />
                <g transform="translate(0 -7)">
                  <g transform={`translate(0 ${-86 * S}) scale(${S} ${S}) translate(-30 0)`}>
                    <Figure pose={pose} />
                  </g>
                </g>
              </g>
            </g>
          </g>

          <text x={vw - 18} y={30} textAnchor="end" fontSize={24} className={hand.className} fill="currentColor">
            {`level ${s.stage + 1}   score ${Math.floor(s.score)}   best ${s.best}`}
          </text>

          {s.bannerT > 0 && (
            <text
              x={vw / 2}
              y={58}
              textAnchor="middle"
              fontSize={34}
              className={hand.className}
              fill="#0ea5e9"
              opacity={clamp(s.bannerT / 0.6)}
            >
              {`level ${s.stage + 1}!`}
            </text>
          )}

          {s.phase === "ready" && (
            <text x={vw / 2} y={GY - 40} textAnchor="middle" fontSize={30} className={hand.className} fill="#0ea5e9">
              press space to drop in
            </text>
          )}
          {s.phase === "dead" && (
            <text x={vw / 2} y={GY - 50} textAnchor="middle" fontSize={30} className={hand.className} fill="#f43f5e">
              oof! press space to try again
            </text>
          )}
        </svg>
      </div>

      {/* scoreboard */}
      {showPanel && (
        <div
          data-game
          className="fixed bottom-[244px] left-1/2 z-[97] w-[min(92vw,22rem)] -translate-x-1/2 text-zinc-800 dark:text-zinc-100"
        >
          <span
            aria-hidden="true"
            style={{ filter: "url(#sketch)" }}
            className="absolute inset-0 rounded-[10px_14px_11px_13px/13px_10px_14px_11px] border-[1.5px] border-zinc-500 bg-white shadow-[3px_3px_0_0_rgba(24,24,27,0.15)] dark:bg-zinc-950"
          />
          <div className="relative p-3">
            <div className="flex items-center justify-between">
              <span className={`${hand.className} text-2xl font-bold leading-6`}>
                {s.phase === "dead" ? `you scored ${lastScore}` : "scoreboard"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowBoard(false);
                  setSkipped(true);
                }}
                aria-label="Close"
                className="cursor-pointer px-1 text-lg leading-none text-zinc-400 hover:text-sky-500 focus:outline-none focus-visible:text-sky-500"
              >
                ✕
              </button>
            </div>

            {canSave && (
              <div className="mt-2">
                <p className={`${hand.className} text-lg font-bold leading-5 text-zinc-500 dark:text-zinc-400`}>
                  add your name to save it
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void save();
                    }}
                    maxLength={NAME_MAX}
                    placeholder="your name (required)"
                    aria-label="Your name"
                    autoFocus
                    className="min-w-0 flex-1 rounded-md border-[1.5px] border-zinc-400 bg-transparent px-2 py-1 text-sm placeholder:text-zinc-400 focus:border-sky-500 focus:outline-none dark:border-zinc-600"
                  />
                  <button
                    type="button"
                    onClick={() => void save()}
                    disabled={!name.trim() || saving}
                    className={`${hand.className} shrink-0 cursor-pointer rounded-md bg-zinc-900 px-3 py-0.5 text-lg font-bold leading-6 text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900`}
                  >
                    {saving ? "saving…" : "save"}
                  </button>
                </div>
                {saveErr && <p className="mt-1 text-xs text-red-500">{saveErr}</p>}
                <button
                  type="button"
                  onClick={() => setSkipped(true)}
                  className="mt-1 cursor-pointer text-xs text-zinc-400 hover:text-zinc-600 focus:outline-none dark:hover:text-zinc-300"
                >
                  skip
                </button>
              </div>
            )}

            {s.phase === "dead" && !canSave && savedScore === lastScore && (
              <p className={`${hand.className} mt-1 text-lg font-bold leading-5 text-sky-500`}>saved!</p>
            )}
            {s.phase === "dead" && lastScore > 0 && lastScore < MIN_SAVE && (
              <p className="mt-1 text-xs text-zinc-400">Scores under {MIN_SAVE} aren’t saved.</p>
            )}

            <ol className="mt-2 space-y-0.5">
              {board.map((r, i) => {
                const mine = savedScore !== null && r.score === savedScore && r.name.toLowerCase() === name.trim().toLowerCase();
                return (
                  <li key={r.id} className={`flex items-baseline gap-2 ${mine ? "text-sky-500" : ""}`}>
                    <span className={`${hand.className} w-5 text-lg font-bold text-zinc-400`}>{i + 1}</span>
                    <span className="flex-1 truncate text-sm">{r.name}</span>
                    <span className={`${hand.className} text-xl font-bold leading-5`}>{r.score}</span>
                  </li>
                );
              })}
              {board.length === 0 && (
                <li className="text-xs text-zinc-400">{boardErr ? "Couldn’t load the scores." : "No scores yet. Be the first!"}</li>
              )}
            </ol>

            {s.phase === "dead" && (
              <button
                type="button"
                onClick={act}
                className={`${hand.className} mt-2 cursor-pointer text-lg font-bold leading-5 text-zinc-500 hover:text-sky-500 focus:outline-none dark:text-zinc-400`}
              >
                play again ↵
              </button>
            )}
          </div>
        </div>
      )}

      <ScenePill
        onLeave={onDone}
        extra={
          <button
            type="button"
            onClick={() => {
              setShowBoard((v) => !v);
              void refresh();
            }}
            className="cursor-pointer font-medium text-zinc-700 transition-colors hover:text-sky-500 focus:outline-none dark:text-zinc-300"
          >
            scores
          </button>
        }
      >
        space / ↑ jump · ↓ crouch (touch: tap top = jump, hold bottom = crouch)
      </ScenePill>
    </>
  );
}