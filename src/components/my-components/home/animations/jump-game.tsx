"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Figure, IDLE, SketchDefs, type Pose } from "./stickman";
import { FEET, ScenePill, clamp, useEscape, useLoop } from "./scene-ui";
import { boing, sparkle } from "./audio";

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const G = 1500; // gravity, px/s²
const BOUNCE = Math.sqrt(2 * G * 190); // every landing bounces ~190px high
const SPEED = 340; // sideways speed, px/s
const MAXGAP = 150; // biggest vertical gap between solid platforms
const FRAGILE = 0.35; // share of text lines that crumble after you land
const S = 0.62; // stickman scale

type Kind = "solid" | "fragile" | "ledge" | "floor";
type Plat = {
  id: number;
  x1: number;
  x2: number;
  y: number; // surface (document coordinates)
  top: number; // text line box top
  h: number;
  kind: Kind;
  hitAt: number | null;
  goneAt: number;
};

/* -------------------------------------------------------------------------- */
/*  Turn the page's text lines into platforms                                 */
/* -------------------------------------------------------------------------- */

function collect() {
  const vw = window.innerWidth;
  const sy = window.scrollY;
  const docH = document.documentElement.scrollHeight;

  const fixedCache = new Map<Element, boolean>();
  const isFixed = (start: Element | null) => {
    for (let e = start; e && e !== document.documentElement; e = e.parentElement) {
      let f = fixedCache.get(e);
      if (f === undefined) {
        const pos = getComputedStyle(e).position;
        f = pos === "fixed" || pos === "sticky";
        fixedCache.set(e, f);
      }
      if (f) return true;
    }
    return false;
  };

  const raw: { x1: number; x2: number; top: number; h: number }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  let n: Node | null;

  while ((n = walker.nextNode())) {
    if ((n.nodeValue ?? "").trim().length < 2) continue;
    const el = n.parentElement;
    if (!el) continue;
    if (el.closest("[data-game],[aria-hidden='true'],svg,script,style,noscript,[data-no-platform]")) continue;
    if (isFixed(el)) continue;

    const cv = (el as HTMLElement & { checkVisibility?: (o?: object) => boolean }).checkVisibility;
    if (cv && !cv.call(el, { checkOpacity: true, checkVisibilityCSS: true })) continue;

    range.selectNodeContents(n);
    for (const rc of Array.from(range.getClientRects())) {
      if (rc.width < 36 || rc.height < 8 || rc.height > 70) continue;
      raw.push({ x1: rc.left, x2: rc.right, top: rc.top + sy, h: rc.height });
    }
  }

  // thin them out: one platform per spot
  raw.sort((a, b) => a.top - b.top);
  const kept: typeof raw = [];
  for (const r of raw) {
    const clash = kept.some((k) => Math.abs(k.top - r.top) < 34 && k.x1 < r.x2 && r.x1 < k.x2);
    if (!clash) kept.push(r);
  }
  const lines = kept.length > 140 ? kept.filter((_, i) => i % 2 === 0) : kept;

  let id = 1;
  const real: Plat[] = lines.map((r, i) => ({
    id: id++,
    x1: r.x1,
    x2: r.x2,
    y: r.top + 3,
    top: r.top,
    h: r.h,
    kind: i > 1 && Math.random() < FRAGILE ? "fragile" : "solid",
    hitAt: null,
    goneAt: Infinity,
  }));

  const floorY = docH - 8;
  const floor: Plat = {
    id: 0,
    x1: -1e5,
    x2: 1e5,
    y: floorY,
    top: floorY,
    h: 0,
    kind: "floor",
    hitAt: null,
    goneAt: Infinity,
  };

  // Always keep a path to the top: if the solid platforms are too far apart,
  // add pencil ledges in between (they never crumble).
  const solids = real.filter((p) => p.kind === "solid").sort((a, b) => b.y - a.y);
  const ledges: Plat[] = [];
  let prevY = floorY;
  let prevX = vw / 2;
  for (const s of solids) {
    while (prevY - s.y > MAXGAP) {
      prevY -= MAXGAP * 0.85;
      const cx = clamp(prevX + (Math.random() - 0.5) * 300, 80, vw - 80);
      ledges.push({
        id: id++,
        x1: cx - 45,
        x2: cx + 45,
        y: prevY,
        top: prevY,
        h: 0,
        kind: "ledge",
        hitAt: null,
        goneAt: Infinity,
      });
      prevX = cx;
    }
    prevY = s.y;
    prevX = (s.x1 + s.x2) / 2;
  }

  const all = [floor, ...real, ...ledges];
  const winY = Math.min(...all.filter((p) => p.kind !== "floor").map((p) => p.y)) - 20;
  return { plats: all, winY, floorY };
}

/* -------------------------------------------------------------------------- */
/*  Drawing the platforms (static, so memoised)                               */
/* -------------------------------------------------------------------------- */

function wavy(x1: number, x2: number, y: number) {
  let d = `M${x1.toFixed(0)} ${y.toFixed(1)}`;
  let x = x1;
  let up = true;
  while (x < x2) {
    const nx = Math.min(x + 12, x2);
    d += ` Q${((x + nx) / 2).toFixed(1)} ${(y + (up ? -2.6 : 2.6)).toFixed(1)} ${nx.toFixed(1)} ${y.toFixed(1)}`;
    x = nx;
    up = !up;
  }
  return d;
}

function hatch(x1: number, x2: number, y: number) {
  let d = "";
  for (let x = x1 + 6; x < x2; x += 10) d += `M${x} ${y + 3} l-4 6 `;
  return d;
}

function scribble(x1: number, x2: number, top: number, h: number) {
  let d = `M${x1 - 4} ${top - 1}`;
  let x = x1 - 4;
  let down = true;
  while (x < x2 + 4) {
    x += 9;
    d += ` L${x} ${down ? top + h + 1 : top - 1}`;
    down = !down;
  }
  return d;
}

const Platforms = memo(function Platforms({
  plats,
  erase,
  bg,
}: {
  plats: Plat[];
  erase: Record<number, number>;
  bg: string;
}) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {plats.map((p) => {
        if (p.kind === "floor") return null;
        const hit = erase[p.id] !== undefined;
        return (
          <g key={p.id}>
            {p.kind === "ledge" ? (
              <>
                <path d={wavy(p.x1, p.x2, p.y)} stroke="currentColor" strokeWidth={2.2} />
                <path d={hatch(p.x1, p.x2, p.y)} stroke="currentColor" strokeWidth={1.2} opacity={0.5} />
              </>
            ) : p.kind === "fragile" ? (
              <path
                d={wavy(p.x1, p.x2, p.y - 1)}
                stroke={hit ? "#f43f5e" : "#f43f5e"}
                strokeWidth={1.6}
                strokeDasharray="4 4"
                opacity={hit ? 1 : 0.6}
              />
            ) : (
              <path d={wavy(p.x1, p.x2, p.y - 1)} stroke="#0ea5e9" strokeWidth={1.6} opacity={0.75} />
            )}

            {/* crumbling text gets scribbled out */}
            {p.kind === "fragile" && hit && (
              <path
                d={scribble(p.x1, p.x2, p.top, p.h)}
                pathLength={1}
                stroke={bg}
                strokeWidth={12}
                className="gm-scrib"
              />
            )}
          </g>
        );
      })}
    </g>
  );
});

/* -------------------------------------------------------------------------- */
/*  Game                                                                      */
/* -------------------------------------------------------------------------- */

export default function JumpGame({
  onDone,
  onWin,
}: {
  onDone: () => void;
  onWin: () => void;
}) {
  const [phase, setPhase] = useState<"prep" | "play" | "won">("prep");
  const [plats, setPlats] = useState<Plat[]>([]);
  const [erase, setErase] = useState<Record<number, number>>({});

  const platsRef = useRef<Plat[]>([]);
  const bg = useRef("#ffffff");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const g = useRef({
    p: { x: 0, y: 0, vx: 0, vy: 0, face: 1 as 1 | -1 },
    cam: 0,
    sy: 0,
    winY: 0,
    floorY: 0,
    start: 0,
    won: false,
    keys: { l: false, r: false },
    ptr: { down: false, x: 0 },
    puffs: [] as { x: number; y: number; t: number }[],
  });

  const leave = () => {
    window.scrollTo({ top: g.current.start, behavior: "instant" as ScrollBehavior });
    onDone();
  };
  useEscape(leave);

  /* ---- 1. warm up the page, then find the platforms ---- */
  useEffect(() => {
    let dead = false;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const to = (y: number) => window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });

    (async () => {
      const s = g.current;
      s.start = window.scrollY;
      const vh = window.innerHeight;
      const docH = () => document.documentElement.scrollHeight;

      // scroll through the page once, so every section has animated in
      for (let y = window.scrollY; y < docH() - vh; y += vh * 0.7) {
        to(y);
        await sleep(110);
        if (dead) return;
      }
      to(docH());
      await sleep(750);
      if (dead) return;

      // paper colour, used to scribble text out
      const read = (el: Element) => getComputedStyle(el).backgroundColor;
      let c = read(document.body);
      if (c === "rgba(0, 0, 0, 0)" || c === "transparent") c = read(document.documentElement);
      if (c === "rgba(0, 0, 0, 0)" || c === "transparent")
        c = document.documentElement.classList.contains("dark") ? "#09090b" : "#ffffff";
      bg.current = c;

      const { plats: list, winY, floorY } = collect();
      platsRef.current = list;
      s.winY = winY;
      s.floorY = floorY;
      s.p = { x: window.innerWidth / 2, y: floorY, vx: 0, vy: -BOUNCE, face: 1 };
      s.cam = window.scrollY;
      s.sy = window.scrollY;

      setPlats(list);
      setPhase("play");
    })();

    return () => {
      dead = true;
      clearTimeout(timer.current);
    };
  }, []);

  /* ---- 2. input, and keep the page from scrolling by itself ---- */
  useEffect(() => {
    const s = g.current;
    const w0 = window.innerWidth;
    const stop = (e: Event) => e.preventDefault();

    const key = (down: boolean) => (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "arrowleft" || k === "a") s.keys.l = down;
      else if (k === "arrowright" || k === "d") s.keys.r = down;
      if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(k)) e.preventDefault();
    };
    const kd = key(true);
    const ku = key(false);
    const onResize = () => {
      if (Math.abs(window.innerWidth - w0) > 40) leave();
    };

    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    window.addEventListener("wheel", stop, { passive: false });
    window.addEventListener("touchmove", stop, { passive: false });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchmove", stop);
      window.removeEventListener("resize", onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---- 3. the game loop ---- */
  useLoop((dt) => {
    const s = g.current;
    if (s.won) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const now = performance.now() / 1000;
    const p = s.p;

    // sideways input: keys, or follow the finger / mouse while it is down
    let target = 0;
    if (s.keys.l) target -= SPEED;
    if (s.keys.r) target += SPEED;
    if (!target && s.ptr.down) {
      const d = s.ptr.x - p.x;
      if (Math.abs(d) > 8) target = clamp(d * 6, -SPEED, SPEED);
    }
    p.vx += (target - p.vx) * Math.min(1, dt * 14);
    if (Math.abs(p.vx) > 20) p.face = p.vx > 0 ? 1 : -1;

    // physics, two sub-steps
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      const prev = p.y;
      p.vy += G * h;
      p.y += p.vy * h;
      p.x += p.vx * h;
      if (p.x < -8) p.x = vw + 8;
      else if (p.x > vw + 8) p.x = -8;

      if (p.vy > 0) {
        for (const pl of platsRef.current) {
          if (now >= pl.goneAt) continue;
          if (prev <= pl.y + 1 && p.y >= pl.y && p.x >= pl.x1 - 8 && p.x <= pl.x2 + 8) {
            p.y = pl.y;
            p.vy = -BOUNCE;
            boing();
            s.puffs.push({ x: p.x, y: pl.y, t: now });
            if (pl.kind === "fragile" && pl.hitAt === null) {
              pl.hitAt = now;
              pl.goneAt = now + 0.8; // scribbled out shortly after you land
              setErase((e) => ({ ...e, [pl.id]: now }));
            }
            break;
          }
        }
      }
    }
    s.puffs = s.puffs.filter((q) => now - q.t < 0.4);

    // camera follows the player
    const docH = document.documentElement.scrollHeight;
    const camT = clamp(p.y - vh * 0.62, 0, Math.max(0, docH - vh));
    s.cam += (camT - s.cam) * Math.min(1, dt * 6);
    window.scrollTo({ top: s.cam, behavior: "instant" as ScrollBehavior });
    s.sy = window.scrollY;

    // reached the top?
    if (p.y < s.winY) {
      s.won = true;
      setPhase("won");
      sparkle();
      timer.current = setTimeout(onWin, 900);
    }
  }, phase === "play");

  /* ---- render ---- */
  const s = g.current;
  const p = s.p;
  const now = performance.now() / 1000;
  const progress = s.floorY > s.winY ? clamp((s.floorY - p.y) / (s.floorY - s.winY)) : 0;

  const rising = p.vy < 0;
  const pose: Pose = rising
    ? { ...IDLE, lean: 4, la: [150, 20], ra: [-150, 20], ll: [24, 22], rl: [-8, 34] }
    : { ...IDLE, lean: 0, la: [72, 12], ra: [-72, 12], ll: [14, 6], rl: [-14, 6] };

  return (
    <>
      <style>{`
        .gm-scrib{stroke-dasharray:1;stroke-dashoffset:1;animation:gm-scrib .35s ease-out .45s forwards}
        @keyframes gm-scrib{to{stroke-dashoffset:0}}
      `}</style>

      <div
        data-game
        className="fixed inset-0 z-[96] touch-none text-zinc-800 dark:text-zinc-100"
        onPointerDown={(e) => {
          s.ptr = { down: true, x: e.clientX };
        }}
        onPointerMove={(e) => {
          s.ptr.x = e.clientX;
        }}
        onPointerUp={() => {
          s.ptr.down = false;
        }}
        onPointerCancel={() => {
          s.ptr.down = false;
        }}
      >
        <SketchDefs />

        <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
          {phase !== "prep" && (
            <g transform={`translate(0 ${-s.sy})`}>
              <Platforms plats={plats} erase={erase} bg={bg.current} />

              {/* finish line */}
              <path
                d={`M0 ${s.winY} L${window.innerWidth} ${s.winY}`}
                stroke="#0ea5e9"
                strokeWidth={1.4}
                strokeDasharray="6 8"
                opacity={0.6}
              />

              {/* landing dust */}
              {s.puffs.map((q, i) => {
                const a = (now - q.t) / 0.4;
                return (
                  <g key={i} transform={`translate(${q.x} ${q.y})`} stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" opacity={1 - a}>
                    <path d={`M${-6 - a * 8} -2 L${-12 - a * 8} -6 M0 ${-4 - a * 6} L0 ${-10 - a * 6} M${6 + a * 8} -2 L${12 + a * 8} -6`} />
                  </g>
                );
              })}

              {/* the player */}
              <g filter="url(#sketch)" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
                <g transform={`translate(${p.x} ${p.y - FEET * S}) scale(${p.face * S} ${S}) translate(-30 0)`}>
                  <Figure pose={pose} />
                </g>
              </g>
            </g>
          )}
        </svg>

        {/* progress meter */}
        {phase !== "prep" && (
          <div className="pointer-events-none absolute right-3 top-[28%] h-[44%] w-4">
            <div className="absolute inset-y-0 left-1/2 w-px bg-zinc-300 dark:bg-zinc-700" />
            <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-[10px] text-zinc-400">top</div>
            <div
              className="absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full bg-sky-500"
              style={{ bottom: `${progress * 100}%` }}
            />
          </div>
        )}
      </div>

      <ScenePill onLeave={leave}>
        {phase === "prep"
          ? "getting the page ready…"
          : phase === "won"
            ? "you made it!"
            : "← → or A D to move (drag on touch) · reach the top!"}
      </ScenePill>
    </>
  );
}