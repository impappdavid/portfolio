"use client";

import { useEffect, useState } from "react";
import { Caveat } from "next/font/google";
import { FLAG_MSG, FLAG_T, mix, rgb, rng } from "./data";
import type { S1 } from "./data";

/* -------------------------------------------------------------------------- */
/*  Font, palette, shared filters                                             */
/* -------------------------------------------------------------------------- */

export const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: ["500", "700"] });

export const PALETTE = {
  light: { paper: "#f7f6f2", card: "#fffefb", ink: "#1c1b19", muted: "#6b6860", faint: "#cfccc3", acc: "#0ea5e9" },
  dark: { paper: "#1e1d1b", card: "#262421", ink: "#e9e6df", muted: "#a8a49b", faint: "#4b4842", acc: "#38bdf8" },
};

/** CSS variables for the HUD and chips. Sprites use fixed paper/ink colours so they read on any sky. */
export function paletteVars(dark: boolean): React.CSSProperties {
  const p = dark ? PALETTE.dark : PALETTE.light;
  return {
    "--rl-paper": p.paper,
    "--rl-card": p.card,
    "--rl-ink": p.ink,
    "--rl-muted": p.muted,
    "--rl-faint": p.faint,
    "--rl-acc": p.acc,
  } as React.CSSProperties;
}

export function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const el = document.documentElement;
    const read = () => setDark(el.classList.contains("dark"));
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

// Sprite colours (fixed, so the rocket is readable on the light sky and on the dark one)
export const PAPER = "#fbfaf6";
export const INK = "#1c1b19";
const SHADE = "#2b2925";

/** The pencil-wobble filters. Render once inside the overlay. */
export function RocketDefs() {
  const turb = (f: string, o = 2, seed = 3) => (
    <feTurbulence type="fractalNoise" baseFrequency={f} numOctaves={o} seed={seed} result="n" />
  );
  const disp = (s: string) => (
    <feDisplacementMap in="SourceGraphic" in2="n" scale={s} xChannelSelector="R" yChannelSelector="G" />
  );
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        {/* rocket sprites (viewBox 16 wide) */}
        <filter id="rl-w16" filterUnits="userSpaceOnUse" x="-14" y="-14" width="48" height="84">
          {turb(".28")}
          {disp(".55")}
        </filter>
        {/* HUD discs (viewBox 100) */}
        <filter id="rl-w100" filterUnits="userSpaceOnUse" x="-10" y="-10" width="120" height="120">
          {turb(".05", 2, 5)}
          {disp("1.7")}
        </filter>
        {/* plain HTML boxes and borders (pixels) */}
        <filter id="rl-wpx" x="-5%" y="-5%" width="110%" height="110%">
          {turb(".035", 2, 7)}
          {disp("2.4")}
        </filter>
        {/* the flag (pixels) */}
        <filter id="rl-wfl" filterUnits="userSpaceOnUse" x="-20" y="-140" width="200" height="180">
          {turb(".045", 2, 9)}
          {disp("1.8")}
        </filter>
        {/* the landing ship in the little window */}
        <filter id="rl-wsh" filterUnits="userSpaceOnUse" x="-90" y="-40" width="180" height="90">
          {turb(".07", 2, 11)}
          {disp("1.1")}
        </filter>
      </defs>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  Tiled backgrounds (one DOM element each, moved with a transform)          */
/* -------------------------------------------------------------------------- */

const svgUrl = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  )}")`;

// Chalk stars: dots, crooked pluses and little asterisks, never two the same.
function starTile(w: number, n: number, seed: number, rMax: number) {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * w;
    const kind = r();
    const o = (0.4 + r() * 0.5).toFixed(2);
    const col = `stroke="#f4f0e4" stroke-opacity="${o}" fill="none" stroke-width="${(0.8 + r() * 0.5).toFixed(2)}" stroke-linecap="round"`;
    if (kind < 0.5) {
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.7 + r() * rMax).toFixed(2)}" fill="#f4f0e4" fill-opacity="${o}"/>`;
    } else if (kind < 0.88) {
      const a = 1.8 + r() * 3.4 * rMax;
      const j = (r() - 0.5) * 1.6;
      s += `<path ${col} d="M${(x - a).toFixed(1)} ${(y + j).toFixed(1)}L${(x + a).toFixed(1)} ${(y - j).toFixed(1)}M${(x - j).toFixed(1)} ${(y - a).toFixed(1)}L${(x + j).toFixed(1)} ${(y + a).toFixed(1)}"/>`;
    } else {
      const a = 2 + r() * 2.4 * rMax;
      let d = "";
      for (let k = 0; k < 3; k++) {
        const t = (k / 3) * Math.PI + r() * 0.4;
        d += `M${(x - Math.cos(t) * a).toFixed(1)} ${(y - Math.sin(t) * a).toFixed(1)}L${(x + Math.cos(t) * a).toFixed(1)} ${(y + Math.sin(t) * a).toFixed(1)}`;
      }
      s += `<path ${col} d="${d}"/>`;
    }
  }
  return svgUrl(w, w, s);
}

// Pencil clouds: bumpy outlines with a few hatch lines under them.
function cloudTile(w: number, h: number, n: number, seed: number, rx: [number, number], ry: [number, number]) {
  const r = rng(seed);
  let g = "";
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const cw = (rx[0] + r() * (rx[1] - rx[0])) * 2;
    const ch = ry[0] + r() * (ry[1] - ry[0]);
    const bumps = 3 + Math.floor(r() * 2);
    const bw = cw / bumps;
    const o = (0.55 + r() * 0.35).toFixed(2);
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        const x0 = x - cw / 2 + dx;
        const y0 = y + dy;
        if (x0 + cw < 0 || x0 > w || y0 + ch < 0 || y0 - ch * 2 > h) continue;
        let d = `M${x0.toFixed(0)} ${y0.toFixed(0)}`;
        for (let b = 0; b < bumps; b++) {
          const rr = bw * (0.55 + ((b * 37 + i * 11) % 20) / 100);
          d += ` A${rr.toFixed(1)} ${(rr * (0.85 + ((b * 13 + i) % 10) / 40)).toFixed(1)} 0 0 1 ${(x0 + (b + 1) * bw).toFixed(1)} ${y0.toFixed(0)}`;
        }
        d += " Z";
        g += `<path d="${d}" fill="#fff" fill-opacity=".28" stroke="#fff" stroke-opacity="${o}" stroke-width="1.7" stroke-linejoin="round"/>`;
        g += `<path d="M${(x0 + bw * 0.4).toFixed(0)} ${(y0 + 6).toFixed(0)}l${(bw * 0.7).toFixed(0)} 0M${(x0 + bw * 1.2).toFixed(0)} ${(y0 + 11).toFixed(0)}l${(bw * 0.8).toFixed(0)} 0" stroke="#fff" stroke-opacity="${(+o * 0.7).toFixed(2)}" stroke-width="1.2" stroke-linecap="round"/>`;
      }
    }
  }
  return svgUrl(w, h, g);
}

// Pencil speed lines, a little crooked.
function streakTile(w: number, h: number, n: number, seed: number) {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const l = 30 + r() * 90;
    const j = (r() - 0.5) * 3;
    const o = (0.25 + r() * 0.5).toFixed(2);
    for (const dy of [-h, 0, h]) {
      const yy = y + dy;
      if (yy + l < 0 || yy > h) continue;
      s += `<path d="M${x.toFixed(1)} ${yy.toFixed(0)}L${(x + j).toFixed(1)} ${(yy + l).toFixed(0)}" stroke="#fff" stroke-opacity="${o}" stroke-width="1.3" stroke-linecap="round"/>`;
    }
  }
  return svgUrl(w, h, s);
}

// Paper grain: speckle, dark for light skies and light (chalk) for the night sky.
function grainTile(light: boolean) {
  const c = light ? "1" : "0";
  return svgUrl(
    260,
    260,
    `<filter id="g" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${c}  0 0 0 0 ${c}  0 0 0 0 ${c}  0 0 0 .9 -.35"/></filter><rect width="260" height="260" filter="url(#g)"/>`,
  );
}

export const TS_FAR = 520;
export const TS_NEAR = 760;
export const TC_FAR = 640;
export const TC_NEAR = 720;
export const TK_W = 240;
export const TK_H = 480;
export const STAR_FAR = starTile(TS_FAR, 70, 11, 0.7);
export const STAR_NEAR = starTile(TS_NEAR, 45, 29, 1.3);
export const CLOUD_FAR = cloudTile(TC_FAR, TC_FAR, 9, 5, [34, 70], [14, 26]);
export const CLOUD_NEAR = cloudTile(TC_NEAR, TC_NEAR, 6, 17, [60, 120], [22, 40]);
export const STREAK_TILE = streakTile(TK_W, TK_H, 14, 7);
export const GRAIN_DARK = grainTile(false);
export const GRAIN_LIGHT = grainTile(true);

// A big element with a repeating background, shifted by (ox, oy). Only its
// transform changes per frame, so it costs almost nothing to animate.
export function Tile({
  img,
  tw,
  th,
  W,
  H,
  ox,
  oy,
  opacity,
}: {
  img: string;
  tw: number;
  th: number;
  W: number;
  H: number;
  ox: number;
  oy: number;
  opacity: number;
}) {
  if (opacity < 0.01) return null;
  const mx = ((ox % tw) + tw) % tw;
  const my = ((oy % th) + th) % th;
  return (
    <div
      className="absolute left-0 top-0"
      style={{
        width: W + tw,
        height: H + th,
        opacity,
        backgroundImage: img,
        backgroundSize: `${tw}px ${th}px`,
        transform: `translate3d(${mx - tw}px, ${my - th}px, 0)`,
      }}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Dust puffs: little pencil loops                                           */
/* -------------------------------------------------------------------------- */

export const PUFFS = Array.from({ length: 14 }, (_, i) => ({
  dir: i % 2 ? 1 : -1,
  spread: 30 + ((i * 37) % 90),
  size: 26 + ((i * 13) % 34),
  delay: -1.2 + i * 0.22,
}));

// Dust kicked up while the ship hovers and touches down.
export const LAND_PUFFS = PUFFS.map((p, i) => ({
  ...p,
  spread: p.spread * 1.2,
  delay: i * 0.2,
}));

export function Puffs({
  tm,
  list,
  cx,
  y,
  s,
}: {
  tm: number;
  list: typeof PUFFS;
  cx: number;
  y: number;
  s: number;
}) {
  return (
    <>
      {list.map((p, i) => {
        const q = Math.min(1, Math.max(0, (tm - p.delay) / 3.2));
        if (tm < p.delay || q >= 1) return null;
        const radius =
          i % 3 === 0
            ? "46% 54% 48% 52% / 56% 44% 58% 42%"
            : i % 3 === 1
              ? "54% 46% 52% 48% / 44% 58% 42% 56%"
              : "50% 50% 44% 56% / 52% 48% 56% 44%";
        return (
          <div
            key={i}
            className="absolute left-0 top-0"
            style={{
              width: p.size,
              height: p.size * 0.7,
              opacity: (1 - q) * 0.75,
              borderRadius: radius,
              border: "1.6px solid color-mix(in srgb, var(--rl-ink) 55%, transparent)",
              background: "color-mix(in srgb, var(--rl-paper) 50%, transparent)",
              transform: `translate3d(${cx + p.dir * p.spread * q * s - p.size / 2}px, ${y - p.size * 0.6 - q * 14}px, 0) rotate(${i * 37 + q * 120}deg) scale(${0.5 + q * 2.2})`,
            }}
          />
        );
      })}
    </>
  );
}

/* -------------------------------------------------------------------------- */
/*  Rocket sprites                                                            */
/* -------------------------------------------------------------------------- */

export type Dim = { w: number; bh: number; uh: number; s: number };

// Flame shapes, three versions that swap about 12 times a second so the fire "boils".
const FLAME_OUT = [
  "M22 0 C12 28 16 62 50 100 C84 62 88 28 78 0",
  "M18 0 L24 22 L12 42 L30 60 L25 80 L50 100 L75 80 L70 60 L88 42 L76 22 L82 0",
  "M24 0 C8 34 22 58 38 74 C44 88 50 94 50 100 C56 94 62 88 66 74 C80 58 92 34 76 0",
];
const FLAME_IN = [
  "M38 0 C32 26 38 50 50 70 C62 50 68 26 62 0",
  "M36 0 L40 20 L34 38 L46 54 L50 70 L54 54 L66 38 L60 20 L64 0",
  "M40 0 C30 28 42 48 50 66 C58 48 70 28 60 0",
];

export function Flame({ len, width, ph }: { len: number; width: number; ph: number }) {
  if (len < 2) return null;
  const v = Math.abs(ph) % 3;
  const w = width * 1.35;
  return (
    <svg
      className="absolute left-1/2"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={{
        top: "calc(100% - 3px)",
        width: w,
        height: len,
        overflow: "visible",
        transform: "translateX(-50%)",
      }}
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d={FLAME_OUT[v]} fill="rgba(251,146,60,.4)" stroke="#c2410c" strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
        <path d={FLAME_IN[v]} fill="rgba(253,224,71,.75)" stroke="#d97706" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
        <path d="M50 6 L50 46" stroke="#fffbea" strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
        <path d="M30 14 L34 42 M70 14 L66 42" stroke="#ea580c" strokeWidth={1.1} opacity={0.75} vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

// Cold-gas thruster puff: three short pencil strokes coming out of the side of a vehicle.
export function Jet({
  side,
  y,
  len,
  thick,
  op,
}: {
  side: "l" | "r";
  y: string;
  len: number;
  thick: number;
  op: number;
}) {
  if (op < 0.04) return null;
  const pos: React.CSSProperties =
    side === "l" ? { right: "calc(100% - 1px)" } : { left: "calc(100% - 1px)" };
  return (
    <svg
      className="absolute"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      style={{
        ...pos,
        top: y,
        width: len,
        height: thick * 3,
        marginTop: -thick * 1.5,
        opacity: Math.min(1, op),
        overflow: "visible",
        transform: side === "l" ? "scaleX(-1)" : undefined,
      }}
    >
      <g fill="none" stroke="#0284c7" strokeWidth={1.6} strokeLinecap="round" vectorEffect="non-scaling-stroke">
        <path d="M0 15 L100 14" vectorEffect="non-scaling-stroke" />
        <path d="M2 10 L82 2" vectorEffect="non-scaling-stroke" />
        <path d="M2 20 L82 28" vectorEffect="non-scaling-stroke" />
        <circle cx="100" cy="14" r="3" fill="#bae6fd" vectorEffect="non-scaling-stroke" />
      </g>
    </svg>
  );
}

export function b1Flame(s1: S1, bh: number, w: number, flick: number) {
  if (s1.engines === 0 || s1.throttle < 2) return { len: 0, width: 0 };
  const e = s1.engines >= 9 ? 1 : s1.engines >= 3 ? 0.62 : 0.34;
  return {
    len: bh * (0.12 + s1.throttle / 100) * (0.55 + 0.45 * e) * flick,
    width: w * (0.3 + 0.7 * e),
  };
}

const strokeProps = {
  fill: "none",
  stroke: INK,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function BoosterBody({
  d,
  legs,
  flame,
  rcs = 0,
  ph,
}: {
  d: Dim;
  legs: number;
  flame: { len: number; width: number };
  rcs?: number;
  ph: number;
}) {
  const tipX = 1.5 - 7 * legs;
  const tipY = 48 + 4 * legs;
  const rj = Math.abs(rcs);
  return (
    <>
      <svg width={d.w} height={d.bh} viewBox="0 0 16 52" style={{ overflow: "visible" }}>
        <g filter="url(#rl-w16)" {...strokeProps} strokeWidth={0.7}>
          {/* landing legs */}
          <path d={`M1.6 38 L${tipX} ${tipY}`} strokeWidth={1.1} />
          <path d={`M14.4 38 L${16 - tipX} ${tipY}`} strokeWidth={1.1} />
          {/* grid fins */}
          <path d="M-2 6.2 L1.3 5.6 L1.3 12 L-2 11.4 Z" fill={PAPER} />
          <path d="M17.9 6.2 L14.7 5.6 L14.7 12 L17.9 11.4 Z" fill={PAPER} />
          {/* body, drawn twice */}
          <path
            d="M1.2 1.6 L1.5 44.6 Q1.5 45.4 2.4 45.4 L13.6 45.2 Q14.6 45.2 14.8 44.4 L14.6 1.3 Q14.6 0.2 13.6 0.2 L2.2 0.3 Q1.2 0.3 1.2 1.6 Z"
            fill={PAPER}
          />
          <path d="M1.7 2 L1.9 44 M14.1 1.8 L14.2 43.8" strokeWidth={0.3} opacity={0.5} transform="translate(.35 .3)" />
          {/* dark cap */}
          <path d="M1.3 0.4 H14.6 V5 H1.3 Z" fill={SHADE} />
          {/* shading on the right side */}
          <path d="M10.5 10 l3.4 -3.4 M10.5 15 l3.4 -3.4 M10.5 20 l3.4 -3.4 M10.5 25 l3.4 -3.4 M10.5 36 l3.4 -3.4 M10.5 41 l3.4 -3.4" strokeWidth={0.4} opacity={0.55} />
          <path d="M1.5 31 Q8 31.7 14.6 30.8" strokeWidth={0.5} />
          {/* engine section */}
          <path d="M4.6 45.4 H11.4 L13 52 H3 Z" fill="#cfc9bb" />
          <path d="M5.4 47 l1.4 4 M8 47 l0 4.6 M10.6 47 l-1.4 4" strokeWidth={0.4} opacity={0.6} />
        </g>
      </svg>
      <Flame len={flame.len} width={flame.width} ph={ph} />
      {rj > 0.04 && (
        <Jet side={rcs > 0 ? "l" : "r"} y="6%" len={d.w * (0.8 + 1.4 * rj)} thick={d.w * 0.22} op={rj} />
      )}
    </>
  );
}

// Heat shield colour: dark tiles, then orange, then white-hot.
export const heatColor = (h: number) => {
  const c =
    h < 0.5
      ? mix([43, 41, 37], [239, 100, 40], h * 2)
      : mix([239, 100, 40], [255, 236, 205], (h - 0.5) * 2);
  return rgb(c);
};

export const SHIP_BODY = "M2.1 40 L1.8 14.2 C2 7.2 6 2.2 8.1 0 C10 2.2 14.2 7 14.1 14 L13.9 40 Z";

// Starship-style second stage. The dark hatched side (right) is the heat shield, the belly.
// `heat` is already scaled by how much the belly faces the air.
export function UpperBody({
  d,
  flame,
  heat,
  rcs,
  fl,
  ph,
}: {
  d: Dim;
  flame: { len: number; width: number };
  heat: number;
  rcs: number;
  fl: number;
  ph: number;
}) {
  const hot = heat > 0.02;
  const flap = hot ? heatColor(heat) : PAPER;
  const rj = Math.abs(rcs);
  return (
    <>
      {hot && (
        // Plasma hugging the belly: scribbled arcs that grow with the heat
        <svg
          className="absolute"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          style={{
            left: "100%",
            top: "-3%",
            height: "106%",
            width: d.w * 3.1,
            marginLeft: -d.w * 0.2,
            overflow: "visible",
            transformOrigin: "0 50%",
            transform: `scaleX(${(0.7 + 2.4 * heat) / 3.1})`,
            opacity: Math.min(1, heat * 1.2),
          }}
        >
          <g fill="none" strokeLinecap="round" vectorEffect="non-scaling-stroke">
            <path d="M0 4 Q86 50 0 96 Z" fill="rgba(253,186,116,.4)" stroke="none" />
            {[0, 1, 2, 3, 4].map((i) => (
              <path
                key={i}
                d={`M0 ${6 + i * 3} Q${44 + i * 13 + ((ph + i) % 3) * 3} 50 0 ${94 - i * 3}`}
                stroke={i < 2 ? "#ea580c" : i < 4 ? "#f97316" : "#fbbf24"}
                strokeWidth={1.7}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d="M0 10 L0 90" stroke="#fde047" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />
          </g>
        </svg>
      )}

      <svg width={d.w} height={d.uh} viewBox="0 0 16 40" style={{ overflow: "visible" }}>
        <defs>
          <clipPath id="rl-ss-body">
            <path d={SHIP_BODY} />
          </clipPath>
        </defs>
        <g filter="url(#rl-w16)" {...strokeProps} strokeWidth={0.7}>
          {/* flaps */}
          <path d="M2 13 L-1.6 14.6 L-1.6 19 L2 18 Z" fill={PAPER} />
          <path d="M14 13 L17.6 14.6 L17.6 19 L14 18 Z" fill={flap} />
          <path d="M2 31 L-2.6 34.6 L-2.6 40 L2 38 Z" fill={PAPER} />
          <path d="M14 31 L18.6 34.6 L18.6 40 L14 38 Z" fill={flap} />

          {/* hull */}
          <path d={SHIP_BODY} fill={PAPER} />
          <g clipPath="url(#rl-ss-body)">
            <rect x="10.2" y="4" width="4.8" height="38" fill={SHADE} stroke="none" />
            {hot && <rect x="10.2" y="4" width="4.8" height="38" fill={heatColor(heat)} stroke="none" opacity={Math.min(1, heat * 1.2)} />}
            {/* shield hatching */}
            <path d="M10.2 8 l4.8 -3 M10.2 13 l4.8 -3 M10.2 18 l4.8 -3 M10.2 23 l4.8 -3 M10.2 28 l4.8 -3 M10.2 33 l4.8 -3 M10.2 38 l4.8 -3" stroke="#f4f0e4" strokeWidth={0.35} opacity={0.5} />
            {/* a few shading lines on the steel */}
            <path d="M3.2 18 l3.6 -2.4 M3.2 24 l3.6 -2.4 M3.2 30 l3.6 -2.4" strokeWidth={0.35} opacity={0.4} />
            <path d="M1 22 Q8 22.6 15 22" strokeWidth={0.5} />
          </g>
          <path d="M2.4 39 L2.1 14.4" strokeWidth={0.3} opacity={0.5} transform="translate(.3 .2)" />

          {/* engines */}
          <path d="M5 40 H11 L12 42.6 H4 Z" fill="#cfc9bb" />
        </g>
      </svg>
      <Flame len={flame.len} width={flame.width} ph={ph} />

      {/* Attitude thrusters: a nose jet and a tail jet on opposite sides */}
      {rj > 0.04 && (
        <>
          <Jet side={rcs > 0 ? "l" : "r"} y="14%" len={d.w * (0.7 + 1.5 * rj)} thick={d.w * 0.2} op={rj * fl} />
          <Jet side={rcs > 0 ? "r" : "l"} y="80%" len={d.w * (0.7 + 1.5 * rj)} thick={d.w * 0.2} op={rj * fl} />
        </>
      )}
    </>
  );
}

export const pose = (x: number, y: number, rot: number, w: number, h: number): React.CSSProperties => ({
  position: "absolute",
  left: 0,
  top: 0,
  width: w,
  height: h,
  transform: `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${rot}deg)`,
  transformOrigin: "center",
});

/* -------------------------------------------------------------------------- */
/*  The flag planted on the ship in orbit                                     */
/* -------------------------------------------------------------------------- */

export function Flag({ t, s, op }: { t: number; s: number; op: number }) {
  if (op < 0.02) return null;
  const idx = Math.max(0, Math.floor((t - FLAG_T) / 3.4)) % FLAG_MSG.length;
  const text = FLAG_MSG[idx];
  const W = 100 * s;
  const H = 38 * s;
  const P = 56 * s;
  const N = 8;
  const wave = (k: number) => Math.sin(k * 5.5 - t * 7) * 3.6 * s * k;
  let top = "";
  let bot = "";
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    top += `${i ? "L" : "M"}${(k * W).toFixed(1)} ${wave(k).toFixed(1)}`;
  }
  for (let i = N; i >= 0; i--) {
    const k = i / N;
    bot += `L${(k * W).toFixed(1)} ${(wave(k) + H).toFixed(1)}`;
  }
  const fs = Math.min(21 * s, (W * 0.86) / (text.length * 0.46));
  return (
    <svg
      width="1"
      height="1"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        overflow: "visible",
        opacity: op,
        transform: `scale(${0.7 + 0.3 * op})`,
        transformOrigin: "0 0",
      }}
    >
      <g filter="url(#rl-wfl)">
        <line x1="0" y1="0" x2="0" y2={-P} stroke="#e9e4d6" strokeWidth={2.4 * s} strokeLinecap="round" />
        <line x1="0" y1="0" x2="0" y2={-P} stroke={INK} strokeWidth={1 * s} strokeLinecap="round" />
        <circle cx="0" cy={-P} r={2.2 * s} fill={PAPER} stroke={INK} strokeWidth={1 * s} />
        <g transform={`translate(0 ${-P + 1.5 * s})`}>
          <path d={`${top}${bot}Z`} fill="#fb923c" stroke={INK} strokeWidth={1.4 * s} strokeLinejoin="round" />
          <path d={`${top}${bot}Z`} fill="none" stroke={INK} strokeWidth={0.6 * s} opacity={0.4} transform={`translate(${0.8 * s} ${0.7 * s})`} />
        </g>
      </g>
      <g transform={`translate(0 ${-P + 1.5 * s})`}>
        <text
          x={W / 2}
          y={H / 2 + wave(0.5)}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fs}
          fontWeight={700}
          fill={INK}
          className={hand.className}
          transform={`rotate(${Math.sin(t * 7 - 2.7) * 2.2} ${W / 2} ${H / 2})`}
        >
          {text}
        </text>
      </g>
    </svg>
  );
}