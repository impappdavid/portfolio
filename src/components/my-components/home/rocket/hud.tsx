"use client";

import { memo } from "react";
import {
  EVENTS,
  LAND1,
  MISSION,
  RETURN_EVENTS,
  SEP,
  SPLIT_A,
  SPLIT_B,
  clamp,
  clamp01,
  degShow,
  fmtAlt,
  fmtClock,
  rad,
  smooth,
  stage1,
  stage2,
  tiltDev,
} from "./data";
import type { S2 } from "./data";
import { INK, PAPER, SHIP_BODY, hand } from "./sketch";

/* -------------------------------------------------------------------------- */
/*  Building blocks: sketch cards, discs, gauges                              */
/* -------------------------------------------------------------------------- */

const txt = (c: string) => ({ color: `var(--${c})` });

// A card with a hand-drawn outline. Only the outline layer wobbles, the content stays crisp.
export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative ${className}`}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          filter: "url(#rl-wpx)",
          border: "1.6px solid var(--rl-ink)",
          background: "var(--rl-card)",
          borderRadius: "14px 18px 15px 17px / 17px 14px 18px 15px",
          boxShadow: "3px 3px 0 0 color-mix(in srgb, var(--rl-ink) 20%, transparent)",
        }}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

// A small paper label for text that sits right on the sky.
export function Chip({ children, className = "", style }: { children: React.ReactNode; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      className={`${hand.className} inline-block rounded-[7px_10px_8px_11px/10px_7px_11px_8px] border-[1.5px] px-2 font-bold leading-[1.15] ${className}`}
      style={{
        color: "var(--rl-ink)",
        borderColor: "var(--rl-ink)",
        background: "color-mix(in srgb, var(--rl-card) 92%, transparent)",
        ...style,
      }}
    >
      {children}
    </span>
  );
}

const Disc = ({ children }: { children: React.ReactNode }) => (
  <div className="relative h-[60px] w-[60px] shrink-0 sm:h-24 sm:w-24">{children}</div>
);

function Panel({ title, extra, children }: { title: string; extra: string; children: React.ReactNode }) {
  return (
    <Card className="px-1 pb-1 pt-1 sm:px-2.5 sm:pb-1.5 sm:pt-2">
      <div className="flex items-center gap-0.5 sm:gap-1.5">{children}</div>
      <div
        className={`${hand.className} mt-0.5 text-center text-[13px] font-bold lowercase leading-none sm:text-[18px]`}
        style={txt("rl-ink")}
      >
        {title}
      </div>
      <div
        className={`${hand.className} hidden text-center text-[13px] font-medium lowercase leading-4 sm:block`}
        style={txt("rl-muted")}
      >
        {extra}
      </div>
    </Card>
  );
}

// 270° arc with the gap at the bottom.
const ARC = "M 18.9 81.1 A 44 44 0 1 1 81.1 81.1";

function Gauge({ label, value, unit, pct }: { label: string; value: string; unit: string; pct: number }) {
  const p = clamp01(pct) * 100;
  const long = value.length >= 5;
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <g filter="url(#rl-w100)" fill="none" strokeLinecap="round">
          <path d={ARC} style={{ stroke: "var(--rl-faint)" }} strokeWidth="4" pathLength={100} />
          {p > 0.4 && (
            <path
              d={ARC}
              style={{ stroke: "var(--rl-ink)" }}
              strokeWidth="4.4"
              pathLength={100}
              strokeDasharray={`${p} 100`}
            />
          )}
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-0.5 text-center leading-none" style={txt("rl-ink")}>
        <span className={`${hand.className} text-[10px] font-bold lowercase sm:text-[14px]`} style={txt("rl-muted")}>
          {label}
        </span>
        <span
          className={`${hand.className} font-bold tabular-nums ${long ? "text-[16px] sm:text-[27px]" : "text-[20px] sm:text-[36px]"}`}
        >
          {value}
        </span>
        <span className={`${hand.className} text-[10px] font-medium lowercase sm:text-[14px]`} style={txt("rl-muted")}>
          {unit}
        </span>
      </div>
    </Disc>
  );
}

function StageGroup({
  title,
  speed,
  alt,
  speedMax,
  altMax,
  extra,
}: {
  title: string;
  speed: number;
  alt: number;
  speedMax: number;
  altMax: number;
  extra: string;
}) {
  return (
    <Panel title={title} extra={extra}>
      <Gauge label="speed" value={String(Math.round(speed))} unit="km/h" pct={speed / speedMax} />
      <Gauge label="altitude" value={fmtAlt(alt)} unit="km" pct={alt / altMax} />
    </Panel>
  );
}

// Throttle ring shared by both engine discs.
function ThrottleRing({ thr }: { thr: number }) {
  return (
    <>
      <circle cx="50" cy="50" r="46" fill="none" style={{ stroke: "var(--rl-faint)" }} strokeWidth="4" />
      {thr > 0.4 && (
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          style={{ stroke: "var(--rl-ink)" }}
          strokeWidth="4.4"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${thr} 100`}
          transform="rotate(-90 50 50)"
        />
      )}
    </>
  );
}

const lit = (on: boolean): React.CSSProperties =>
  on ? { fill: "var(--rl-ink)", stroke: "var(--rl-ink)" } : { fill: "none", stroke: "var(--rl-faint)" };

// Booster engine layout: 8 around, 1 in the middle. Lit in a symmetric order.
const POS9 = Array.from({ length: 8 }, (_, i) => [50 + 30 * Math.sin(rad(i * 45)), 50 - 30 * Math.cos(rad(i * 45))]);
const ORDER9 = [8, 0, 4, 2, 6, 1, 5, 3, 7]; // 8 = centre

function Engines9({ lit: n, thr }: { lit: number; thr: number }) {
  const on = new Set(ORDER9.slice(0, clamp(Math.round(n), 0, 9)));
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <g filter="url(#rl-w100)">
          <ThrottleRing thr={thr} />
          {POS9.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="8" strokeWidth="2.4" style={lit(on.has(i))} />
          ))}
          <circle cx="50" cy="50" r="8" strokeWidth="2.4" style={lit(on.has(8))} />
        </g>
      </svg>
    </Disc>
  );
}

// Starship engine layout: 3 sea-level engines in the middle, 3 vacuum engines around them.
const SL_POS = [60, 180, 300].map((a) => [50 + 10 * Math.sin(rad(a)), 50 - 10 * Math.cos(rad(a))]);
const VAC_POS = [0, 120, 240].map((a) => [50 + 28 * Math.sin(rad(a)), 50 - 28 * Math.cos(rad(a))]);

function Raptors({ sl, vac, thr }: { sl: number; vac: number; thr: number }) {
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <g filter="url(#rl-w100)">
          <ThrottleRing thr={thr} />
          {VAC_POS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="9" strokeWidth="2.4" style={lit(i < vac)} />
          ))}
          {SL_POS.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="5.2" strokeWidth="2" style={lit(i < sl)} />
          ))}
        </g>
      </svg>
    </Disc>
  );
}

const TICKS12 = Array.from({ length: 12 }, (_, i) => i * 30);

// Stage 2 attitude: the ship turns inside a dial, north marked at the top.
function ShipDisc({ rot, rcs }: { rot: number; rcs: number }) {
  const jets = Math.abs(rcs) > 0.1;
  const p = rcs > 0;
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <g filter="url(#rl-w100)" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="50" cy="50" r="46" style={{ stroke: "var(--rl-faint)" }} strokeWidth="4" />
          {TICKS12.map((a) => {
            const major = a % 90 === 0;
            const r2 = major ? 33 : 36.5;
            return (
              <line
                key={a}
                x1={50 + 41 * Math.sin(rad(a))}
                y1={50 - 41 * Math.cos(rad(a))}
                x2={50 + r2 * Math.sin(rad(a))}
                y2={50 - r2 * Math.cos(rad(a))}
                style={{ stroke: major ? "var(--rl-ink)" : "var(--rl-muted)" }}
                strokeWidth={major ? 2 : 1.2}
              />
            );
          })}
          <g transform={`translate(50 50) rotate(${rot}) scale(0.78) translate(-8 -20)`}>
            <path d="M2 13 L-1.6 14.6 L-1.6 19 L2 18 Z" fill={PAPER} stroke={INK} strokeWidth="0.9" />
            <path d="M14 13 L17.6 14.6 L17.6 19 L14 18 Z" fill={PAPER} stroke={INK} strokeWidth="0.9" />
            <path d="M2 31 L-2.6 34.6 L-2.6 40 L2 38 Z" fill={PAPER} stroke={INK} strokeWidth="0.9" />
            <path d="M14 31 L18.6 34.6 L18.6 40 L14 38 Z" fill={PAPER} stroke={INK} strokeWidth="0.9" />
            <path d={SHIP_BODY} fill={PAPER} stroke={INK} strokeWidth="0.9" />
            <path d="M10.2 6 L14 14 V40 H10.2 Z" fill="#2b2925" stroke="none" />
            {jets && (
              <g stroke="#0284c7" strokeWidth="1.8" strokeLinecap="round">
                <path d={p ? "M2 8 L-4 8" : "M14 8 L20 8"} />
                <path d={p ? "M14 34 L20 34" : "M2 34 L-4 34"} />
              </g>
            )}
          </g>
        </g>
        <text x="50" y="26" textAnchor="middle" fontSize="13" fontWeight="700" className={hand.className} style={{ fill: "var(--rl-ink)" }}>
          N
        </text>
      </svg>
    </Disc>
  );
}

// Left side once the booster is down: stage 2 attitude + its engines.
function Stage2Panel({ s2 }: { s2: S2 }) {
  const extra = s2.landed
    ? "landed"
    : `tilt ${Math.round(tiltDev(s2.rot))}° · fuel ${Math.round(s2.fuel)}%${Math.abs(s2.rcs) > 0.1 ? " · rcs" : ""}`;
  return (
    <Panel title="stage 2 · attitude" extra={extra}>
      <ShipDisc rot={s2.rot} rcs={s2.rcs} />
      <Raptors sl={s2.sl} vac={s2.vac} thr={s2.throttle} />
    </Panel>
  );
}

/* -------------------------------------------------------------------------- */
/*  Timeline: a pencil arc with the mission events                            */
/* -------------------------------------------------------------------------- */

const TL_W = 560;
const TL_H = 92;
const TL_C = 280;
const TL_PX = 30; // timeline pixels per second
const arcY = (x: number) => {
  const u = (x - TL_C) / 300;
  return 62 - 22 * (1 - u * u);
};
const arcPath = (a: number, b: number) => {
  let d = "";
  for (let x = a; x <= b; x += 10) {
    d += `${d ? " L" : "M"} ${x} ${arcY(x).toFixed(1)}`;
  }
  return d;
};
const TL_PAST = arcPath(-20, TL_C);
const TL_FUTURE = arcPath(TL_C, TL_W + 20);
const TL_MASK = "linear-gradient(to right,transparent,#000 16%,#000 84%,transparent)";

function Timeline({ t, events }: { t: number; events: [number, string][] }) {
  const last = events.reduce((acc, e, i) => (e[0] <= t ? i : acc), -1);
  return (
    <svg viewBox={`0 0 ${TL_W} ${TL_H}`} className="h-auto w-full" style={{ maskImage: TL_MASK, WebkitMaskImage: TL_MASK }}>
      <path d={TL_FUTURE} fill="none" style={{ stroke: "var(--rl-faint)" }} strokeWidth="1.8" strokeDasharray="5 5" strokeLinecap="round" />
      <path d={TL_PAST} fill="none" style={{ stroke: "var(--rl-ink)" }} strokeWidth="2" strokeLinecap="round" />

      {events.map(([te, name], i) => {
        const x = TL_C + (te - t) * TL_PX;
        if (x < -40 || x > TL_W + 40) return null;
        const y = arcY(x);
        const passed = te <= t;
        const current = i === last;
        const fade = clamp01(1 - Math.abs(x - TL_C) / 300);
        const above = i % 2 === 1;
        return (
          <g key={`${i}-${name}`} opacity={0.2 + 0.8 * fade}>
            <circle cx={x} cy={y} r={4} style={{ fill: passed ? "var(--rl-ink)" : "var(--rl-card)", stroke: "var(--rl-ink)" }} strokeWidth={1.6} />
            <text
              x={x}
              y={above ? y - 10 : y + 19}
              textAnchor="middle"
              fontSize={current ? 15 : 13}
              fontWeight={current ? 700 : 500}
              className={hand.className}
              style={{ fill: current ? "var(--rl-ink)" : passed ? "var(--rl-ink)" : "var(--rl-muted)" }}
            >
              {name.toLowerCase()}
            </text>
          </g>
        );
      })}

      <line x1={TL_C} x2={TL_C} y1={arcY(TL_C) - 7} y2={arcY(TL_C) + 7} style={{ stroke: "var(--rl-acc)" }} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

// Every digit gets the same width, so the clock never jiggles while it counts.
function Clock({ t }: { t: number }) {
  return (
    <span className={`${hand.className} text-[27px] font-bold leading-none sm:text-[52px]`} style={txt("rl-ink")}>
      {fmtClock(t)
        .split("")
        .map((c, i) =>
          c === ":" ? (
            <span key={i} className="inline-block w-[0.28em] text-center">
              :
            </span>
          ) : (
            <span key={i} className="inline-block w-[0.5em] text-center">
              {c}
            </span>
          ),
        )}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  The HUD                                                                   */
/* -------------------------------------------------------------------------- */

// Updated at ~30 fps by the parent and skipped by React in between.
export const Hud = memo(function Hud({ t, ra }: { t: number; ra: number }) {
  const raN = ra < 0 ? null : ra;
  const s1 = stage1(t);
  const s2 = stage2(t, raN);
  const events: [number, string][] =
    raN === null ? EVENTS : [...EVENTS, ...RETURN_EVENTS.map(([dt, n]): [number, string] => [raN + dt, n])];
  const label = events.filter((e) => e[0] <= t).slice(-1)[0]?.[1] ?? "";

  const split = smooth((t - SPLIT_A) / 1.4) * (1 - smooth((t - SPLIT_B) / 1.4));
  void split;
  const sideOp = smooth((t + 3) / 1.2);
  const centerOp = smooth((t - 3) / 2);
  const leftMix = smooth((t - (LAND1 + 1)) / 0.8); // booster down: swap left
  const rightMix = smooth((t - SEP) / 0.6); // stages apart: swap right

  const x1 = s1.landed ? "landed" : `fuel ${Math.round(s1.fuel)}% · eng ${s1.engines}/9 · tilt ${degShow(s1.tilt)}`;
  const x2 = s2.landed
    ? "recovered"
    : `fuel ${Math.round(s2.fuel)}% · eng ${s2.engines}/6 · tilt ${Math.round(tiltDev(s2.rot))}°`;

  return (
    <div className="absolute inset-0 z-20">
      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 px-2 pb-2 sm:px-6 sm:pb-3">
        {/* Left: stage 1 gauges, then stage 2 attitude after the booster lands */}
        <div className="grid" style={{ opacity: sideOp }}>
          <div style={{ gridArea: "1 / 1", opacity: 1 - leftMix }}>
            <StageGroup title="stage 1" speed={s1.speed} alt={s1.alt} speedMax={8000} altMax={100} extra={x1} />
          </div>
          <div style={{ gridArea: "1 / 1", opacity: leftMix }}>
            <Stage2Panel s2={s2} />
          </div>
        </div>

        <div className="min-w-0 flex-1" style={{ opacity: centerOp }}>
          <Card className="mx-auto w-full max-w-[600px] px-2 pb-1 pt-1 sm:px-4 sm:pb-1.5 sm:pt-1.5">
            <div className="mx-auto hidden w-full md:block">
              <Timeline t={t} events={events} />
            </div>
            <div className="flex items-baseline justify-center gap-1 sm:gap-1.5">
              <span className={`${hand.className} text-[14px] font-bold sm:text-[24px]`} style={txt("rl-muted")}>
                T{t < 0 ? "−" : "+"}
              </span>
              <Clock t={t} />
            </div>
            <div className={`${hand.className} text-center text-[12px] font-medium lowercase leading-none sm:text-[17px]`} style={txt("rl-muted")}>
              {MISSION.toLowerCase()}
            </div>
            <div className={`${hand.className} mt-0.5 truncate text-center text-[13px] font-bold lowercase leading-none md:hidden`} style={txt("rl-ink")}>
              {label}
            </div>
          </Card>
        </div>

        {/* Right: G-force + booster engines while stacked, then stage 2 gauges */}
        <div className="grid" style={{ opacity: sideOp }}>
          <div style={{ gridArea: "1 / 1", opacity: 1 - rightMix }}>
            <Panel title="booster + ship" extra={`thrust ${Math.round(s1.throttle)}% · eng ${s1.engines}/9`}>
              <Gauge label="g-force" value={s1.g.toFixed(1)} unit="g" pct={s1.g / 4} />
              <Engines9 lit={s1.engines} thr={s1.throttle} />
            </Panel>
          </div>
          <div style={{ gridArea: "1 / 1", opacity: rightMix }}>
            <StageGroup title="stage 2" speed={s2.speed} alt={s2.alt} speedMax={28000} altMax={450} extra={x2} />
          </div>
        </div>
      </div>
    </div>
  );
});