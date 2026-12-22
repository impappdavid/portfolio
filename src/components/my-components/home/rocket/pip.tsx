"use client";

import {
  ALT1,
  LAND1,
  clamp01,
  fmtAlt,
  lerp,
  mix,
  rgb,
  s1Caption,
  smooth,
  streakAt,
} from "./data";
import type { S1 } from "./data";
import {
  BoosterBody,
  CLOUD_FAR,
  CLOUD_NEAR,
  GRAIN_DARK,
  GRAIN_LIGHT,
  INK,
  PAPER,
  STAR_FAR,
  STREAK_TILE,
  TC_FAR,
  TC_NEAR,
  TK_H,
  TK_W,
  TS_FAR,
  Tile,
  b1Flame,
  pose,
} from "./sketch";
import type { Dim } from "./sketch";
import { Chip } from "./hud";

/* -------------------------------------------------------------------------- */
/*  Stage 1 landing view: a camera that follows the booster                   */
/* -------------------------------------------------------------------------- */

// Sky colour by altitude (km): pale pencil blue near the ground, chalkboard black in space.
const SKY: [number, number[]][] = [
  [0, [205, 224, 234]],
  [0.5, [178, 205, 222]],
  [2, [138, 172, 198]],
  [6, [86, 112, 142]],
  [15, [46, 56, 72]],
  [35, [28, 30, 34]],
  [80, [17, 16, 15]],
];
const skyAt = (a: number) => {
  if (a <= SKY[0][0]) return rgb(SKY[0][1]);
  for (let i = 1; i < SKY.length; i++) {
    if (a <= SKY[i][0]) {
      const [a0, c0] = SKY[i - 1];
      const [a1, c1] = SKY[i];
      return rgb(mix(c0, c1, (a - a0) / (a1 - a0)));
    }
  }
  return rgb(SKY[SKY.length - 1][1]);
};

export type Rect = { left: number; top: number; width: number; height: number };

const A0 = 0.03; // km, flattens the very last metres of the descent

export function Pip({
  t,
  s1,
  rect,
  split,
  hudSafe,
  op,
  k0,
  gs,
}: {
  t: number;
  s1: S1;
  rect: Rect;
  split: number;
  hudSafe: number;
  op: number;
  k0: number;
  gs: number;
}) {
  const pw = rect.width;
  const ph = rect.height;
  const cy = ph / 2;

  // One world unit is `sc` px. The booster is 52 units tall.
  const sc = lerp(0.75 * k0, gs * 1.15, split);
  const d: Dim = { w: 16 * sc, bh: 52 * sc, uh: 40 * sc, s: sc };
  const KV = 42 * sc;
  const vOf = (a: number) => KV * Math.log(1 + Math.max(0, a) / A0);
  const aOf = (v: number) => Math.min(500, A0 * (Math.exp(Math.max(0, v) / KV) - 1));

  const alt = s1.alt;
  const yPad = ph - lerp(34 * k0, hudSafe + 60, split);

  // Camera: tight on the booster while it falls, then it pulls back to show
  // the ship, and finally locks on the deck while the booster settles.
  const zH = lerp(2.05, 1.6, split);
  const zL = lerp(1, 0.9, split);
  const zoom = lerp(zH, zL, smooth((6.5 - alt) / 4.3));
  const vc = vOf(alt) + d.bh / 2;
  const yF = ph * lerp(0.4, 0.24, smooth((3 - alt) / 2.2));
  const followV = vc - (cy - yF) / zoom;
  const landV = (yPad - cy) / zoom;
  const camV = Math.max(followV, landV);

  const xb = s1.xo * sc;
  const camX = lerp(xb, 0, smooth((2.6 - alt) / 1.6));

  // Sky for the slice of atmosphere that is on screen
  const altTop = aOf(camV + cy / zoom);
  const altMid = aOf(camV);
  const altBot = aOf(camV - cy / zoom);
  const sky = `linear-gradient(to bottom,${skyAt(altTop)} 0%,${skyAt(altMid)} 50%,${skyAt(altBot)} 100%)`;

  // Falling cues: Earth swelling up from below, cloud layers rushing past at
  // different speeds, wind streaks and a vignette that tightens with speed.
  const vAlt = (ALT1(t + 0.05) - ALT1(t - 0.05)) / 0.1; // km/s
  const fall = streakAt(t);
  const e = smooth((82 - alt) / 78);
  const capOp = smooth((95 - alt) / 12) * (1 - smooth((3.2 - alt) / 2.2));
  const sx = (1.6 + 4 * e) / 5.6;
  const sy = (0.12 + 0.46 * e) / 0.6;
  const cloudOp = smooth((24 - alt) / 9) * (1 - smooth((1 - alt) / 0.8));
  const sOp = clamp01(Math.abs(vAlt) / 1.1) * (1 - smooth((1.6 - alt) / 1));
  const vigOp = clamp01(Math.abs(vAlt) / 3.5) * 0.7;
  const starOp = smooth((altMid - 24) / 30);
  const grainDark = 1 - starOp;

  const amp = s1.throttle > 8 && alt < 60 ? (s1.throttle / 100) * 1.4 : 0;
  const shx = Math.sin(t * 113) * amp;
  const shy = Math.cos(t * 97) * amp;

  const flick = 1 + 0.12 * Math.sin(t * 70);
  const flame = b1Flame(s1, d.bh, d.w, flick);
  const dust = clamp01((t - LAND1) / 1.6);
  const deckGlow = (s1.throttle / 100) * (1 - clamp01(alt / 0.4));
  const phase = Math.floor(t * 12);

  const fs = lerp(12, 16, split);
  const shadow = lerp(4, 0, split);

  return (
    <div
      className="absolute z-10 overflow-hidden"
      style={{
        left: rect.left,
        top: rect.top,
        width: pw,
        height: ph,
        opacity: op,
        borderRadius: lerp(12, 0, split),
        background: sky,
        boxShadow: `${shadow}px ${shadow}px 0 0 color-mix(in srgb, var(--rl-ink) 22%, transparent)`,
      }}
    >
      {/* Paper grain, dark on the light sky and chalk in space */}
      <div className="absolute inset-0" style={{ opacity: 0.1 * grainDark, backgroundImage: GRAIN_DARK, backgroundSize: "260px 260px" }} />
      <div className="absolute inset-0" style={{ opacity: 0.14 * starOp, backgroundImage: GRAIN_LIGHT, backgroundSize: "260px 260px" }} />

      {/* Stars: only while the sky is really dark, and they stay still */}
      <Tile img={STAR_FAR} tw={TS_FAR} th={TS_FAR} W={pw} H={ph} ox={0} oy={0} opacity={starOp * 0.9} />

      {/* Earth coming up from below: it grows and flattens as the booster falls */}
      {capOp > 0.01 && (
        <div
          className="absolute"
          style={{
            left: pw / 2 - pw * 2.8,
            bottom: -2,
            width: pw * 5.6,
            height: ph * 0.6,
            transformOrigin: "50% 100%",
            transform: `scale(${sx}, ${sy})`,
            opacity: capOp,
            borderRadius: "50% 50% 0 0 / 100% 100% 0 0",
            background:
              "repeating-linear-gradient(118deg,rgba(255,255,255,.3) 0 1.6px,transparent 1.6px 9px),linear-gradient(to bottom,#d6e6ee 0%,#86abc4 10%,#4a6d8c 42%,#27405a 100%)",
            borderTop: "2px solid rgba(28,27,25,.55)",
          }}
        />
      )}

      {/* Clouds rushing up past the booster (far = slow, near = fast) */}
      <Tile img={CLOUD_FAR} tw={TC_FAR} th={TC_FAR} W={pw} H={ph} ox={0} oy={fall * 0.5} opacity={cloudOp * 0.7} />
      <Tile img={CLOUD_NEAR} tw={TC_NEAR} th={TC_NEAR} W={pw} H={ph} ox={0} oy={fall * 1.25} opacity={cloudOp * 0.65} />

      {/* Wind streaks */}
      <Tile img={STREAK_TILE} tw={TK_W} th={TK_H} W={pw} H={ph} ox={0} oy={fall * 2.6} opacity={sOp * 0.6} />

      {/* World: everything here moves and scales with the camera */}
      <div
        className="absolute left-0 top-0 h-0 w-0"
        style={{
          transform: `translate(${pw / 2 + shx}px, ${cy + shy}px) scale(${zoom}) translate(${-camX}px, ${camV}px)`,
        }}
      >
        {/* Sea: pencil water lines */}
        <div
          className="absolute"
          style={{
            left: -1500,
            top: 10 * sc - 40,
            width: 3000,
            height: 40,
            background: "linear-gradient(to top,rgba(255,255,255,.55),rgba(255,255,255,0))",
          }}
        />
        <div
          className="absolute"
          style={{
            left: -1500,
            top: 10 * sc,
            width: 3000,
            height: 900,
            background:
              "repeating-linear-gradient(to bottom,rgba(255,255,255,.28) 0 1.2px,transparent 1.2px 9px),linear-gradient(to bottom,#7aa3bd 0px,#4f7a98 90px,#2f5069 360px,#1d3144 100%)",
          }}
        />
        <div
          className="absolute"
          style={{
            left: -1500,
            top: 10 * sc,
            width: 3000,
            height: 2,
            background: "rgba(28,27,25,.6)",
          }}
        />

        {/* Landing ship */}
        <svg
          className="absolute overflow-visible"
          style={{ left: -80 * sc, top: -30 * sc }}
          width={160 * sc}
          height={62 * sc}
          viewBox="-80 -30 160 62"
        >
          <g filter="url(#rl-wsh)" stroke={INK} strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round">
            {/* container block */}
            <rect x="-62" y="-15" width="17" height="14" fill={PAPER} />
            <path d="M-60 -12 H-47 M-60 -9 H-47 M-60 -6 H-47" fill="none" strokeWidth="0.7" opacity=".6" />
            <path d="M-62 -17 L-56 -17" fill="none" />
            {/* hull */}
            <path d="M -66 0 L 66 0 L 60 11 L -60 11 Z" fill="#cfc9bb" />
            <path d="M -60 4 H 60 M -54 8 H 54" fill="none" stroke="#c2410c" strokeWidth="1.6" />
            <path d="M-50 11 l3 -6 M-40 11 l3 -6 M-30 11 l3 -6 M-20 11 l3 -6 M20 11 l3 -6 M30 11 l3 -6 M40 11 l3 -6 M50 11 l3 -6" fill="none" strokeWidth="0.6" opacity=".5" />
            {/* deck */}
            <ellipse cx="0" cy="0" rx="62" ry="6.5" fill={PAPER} />
            <ellipse cx="0" cy="0" rx="26" ry="2.8" fill="none" strokeWidth="0.8" strokeDasharray="3 2" />
            <path d="M -12 -2.2 L 12 2.2 M -12 2.2 L 12 -2.2" fill="none" strokeWidth="1.6" />
            {[-56, -40, 40, 56].map((x, i) => (
              <circle key={x} cx={x} cy={0.4} r={1.4} fill="#f59e0b" stroke="none" opacity={0.45 + 0.55 * Math.sin(t * 6 + i) ** 2} />
            ))}
          </g>
        </svg>

        {/* Engine glow on the deck + dust at touchdown */}
        {deckGlow > 0.02 && (
          <div
            className="absolute"
            style={{
              left: -70 * sc,
              top: -12 * sc,
              width: 140 * sc,
              height: 24 * sc,
              opacity: deckGlow,
              background: "radial-gradient(ellipse at 50% 50%,rgba(251,146,60,.85),transparent 70%)",
            }}
          />
        )}
        {dust > 0 && dust < 1 && (
          <span
            className="absolute"
            style={{
              left: -70 * sc,
              top: -5 * sc,
              width: 140 * sc,
              height: 9 * sc,
              borderRadius: "46% 54% 50% 50% / 60% 40% 55% 45%",
              border: "1.6px solid rgba(28,27,25,.5)",
              background: "rgba(251,250,246,.45)",
              opacity: 0.85 * (1 - dust),
              transform: `scaleX(${dust})`,
            }}
          />
        )}

        {/* Booster */}
        <div style={pose(xb, -(vOf(alt) + d.bh / 2), s1.tilt, d.w, d.bh)}>
          <BoosterBody d={d} legs={s1.legs} flame={flame} rcs={s1.rcs} ph={phase} />
        </div>
      </div>

      {/* Speed vignette */}
      <div
        className="absolute inset-0"
        style={{
          opacity: vigOp,
          background: "radial-gradient(ellipse at 50% 50%,transparent 52%,rgba(20,18,14,.5) 100%)",
        }}
      />

      {/* The pencil frame (only this layer wobbles) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20"
        style={{ filter: "url(#rl-wpx)", border: "2px solid var(--rl-ink)", borderRadius: lerp(12, 0, split) }}
      />

      <div className="absolute left-2 top-2 z-30 flex items-center gap-1">
        <Chip style={{ fontSize: fs }} className="flex items-center gap-1">
          <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
          stage 1 · live
        </Chip>
      </div>
      <div className="absolute right-2 top-2 z-30">
        <Chip style={{ fontSize: fs }} className="tabular-nums">
          {fmtAlt(alt)} km
        </Chip>
      </div>
      <div className="absolute inset-x-0 z-30 text-center" style={{ top: lerp(30, 40, split) }}>
        <Chip style={{ fontSize: lerp(13, 19, split) }} className="lowercase">
          {s1Caption(t)}
        </Chip>
      </div>
    </div>
  );
}