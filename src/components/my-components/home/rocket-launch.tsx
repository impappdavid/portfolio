"use client";

import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, X } from "lucide-react";

/* -------------------------------------------------------------------------- */
/*  Timeline (seconds). Tweak these to change the pacing.                     */
/* -------------------------------------------------------------------------- */

const COUNTDOWN = -3;
const MECO = 11.2; // main engine cutoff
const SEP = 12.0; // stage separation (the page is already gone ~3 s earlier)
const LB_A = 31.2; // booster landing burn starts
const LAND1 = 35.8; // booster touches down
const SECO = 36.5; // second stage engine cutoff (orbit)
const FLAG_T = SECO + 0.6; // flag pops up
const SPLIT_A = LAND1 - 8.5; // split screen starts opening
const SPLIT_B = LAND1 + 2.6; // split screen starts closing
const PIP_END = LAND1 + 6.4; // the little stage 1 window fades out
const ORBIT_T = 40; // the Return button appears
const R_FLIP = 26.1; // seconds after Return: landing flip starts (~1 km)
const R_FLIP_END = 28.6; // ship is vertical again
const R_LAND = 33; // touchdown, seconds after pressing Return
const R_END = R_LAND + 3.4; // overlay fades out
const CLOCK = 13.85; // mission clock speed, so separation reads T+00:02:46
const MISSION = "ORBIT-1";

// Funny flag texts, they rotate every few seconds. Keep them short.
const FLAG_MSG = ["I DID IT!!", "MOM, LOOK!", "NO TRAFFIC!", "SPACE: DONE ✓"];

/* -------------------------------------------------------------------------- */
/*  Math helpers                                                              */
/* -------------------------------------------------------------------------- */

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const clamp01 = (n: number) => clamp(n, 0, 1);
const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
const rad = (d: number) => (d * Math.PI) / 180;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
// Rises over `r` seconds after `a`, falls over `r` seconds before `b`.
const pulse = (t: number, a: number, b: number, r = 0.25) =>
  smooth((t - a) / r) * (1 - smooth((t - (b - r)) / r));
const mix = (a: number[], b: number[], k: number) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * k));
const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
// Second derivative (numerical), used to fire thrusters when the attitude
// changes quickly.
const accOf = (fn: (t: number) => number, t: number, h = 0.06) =>
  (fn(t + h) - 2 * fn(t) + fn(t - h)) / (h * h);

// Altitude (km) to a 0..1 screen fraction. Log scales keep the slow parts
// (the last metres) readable while the whole climb still fits on screen.
const gAlt = (a: number) =>
  clamp01(Math.log(1 + Math.max(0, a) / 1.5) / Math.log(1 + 420 / 1.5));
// Return trip: much finer near the ground so the hover is visible.
const gAltR = (a: number) =>
  clamp01(Math.log(1 + Math.max(0, a) / 0.05) / Math.log(1 + 420 / 0.05));

type Key = [number, number][];

// Smooth curve through keyframes (monotone cubic, so no overshoot).
function curve(points: Key) {
  const n = points.length;
  const ts = points.map((p) => p[0]);
  const vs = points.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    d.push((vs[i + 1] - vs[i]) / (ts[i + 1] - ts[i]));
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    m[i] =
      d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  }
  return (t: number) => {
    if (t <= ts[0]) return vs[0];
    if (t >= ts[n - 1]) return vs[n - 1];
    let i = 0;
    while (t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i];
    const s = (t - ts[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * vs[i] +
      (s3 - 2 * s2 + s) * h * m[i] +
      (-2 * s3 + 3 * s2) * vs[i + 1] +
      (s3 - s2) * h * m[i + 1]
    );
  };
}

/* -------------------------------------------------------------------------- */
/*  Flight data (keyframes: [time, value])                                    */
/*  1 = booster, 2 = second stage / stack, R = stage 2 return                 */
/* -------------------------------------------------------------------------- */

const ALT1 = curve([
  [0, 0], [1, 0.05], [2, 0.8], [3.5, 4], [5, 12], [7, 26], [9, 48],
  [10.5, 62], [12, 74.3], [13.5, 83], [15, 90], [17, 95], [18.8, 96.5],
  [20.5, 92], [22.5, 80], [24.5, 62], [26.5, 40], [28.3, 22], [29.8, 11],
  [31, 5.2], [32, 2.4], [32.9, 1.0], [33.5, 0.5], [34.0, 0.24],
  [34.5, 0.1], [35.0, 0.035], [35.4, 0.01], [35.8, 0],
]);
const SPEED1 = curve([
  [0, 0], [1, 10], [2, 60], [3.5, 330], [5, 900], [7, 2300], [9, 4600],
  [11, 6800], [12, 7810], [13.4, 7600], [15, 6000], [16.5, 3300],
  [18.5, 1700], [20.5, 1750], [22, 2300], [23.2, 2500], [25, 1500],
  [26.5, 1050], [28, 800], [29.8, 540], [31, 340], [32, 190], [32.9, 100],
  [33.5, 55], [34, 28], [34.5, 14], [35, 6], [35.8, 0],
]);
const FUEL1 = curve([
  [-3, 100], [-1.2, 100], [11.2, 27], [12, 26], [14.5, 26], [16.5, 19],
  [22, 19], [25.2, 11], [31, 11], [35.8, 5.5],
]);
// G-force while the two stages fly together (scripted, not simulated).
const G1 = curve([
  [-3, 1], [-1.2, 1], [-0.3, 1.1], [0.8, 1.3], [3, 1.55], [6, 1.8],
  [8.2, 2.3], [10, 3.1], [11.1, 3.5], [11.5, 0.3], [12, 0],
]);
// Degrees clockwise from vertical. Negative = nose swung to the left.
const TILT1B = curve([
  [0, 0], [2, 0], [5, 1.5], [8, 4], [11, 8], [12, 11], [12.6, 14],
  [14.7, -110], [17, -114], [20.2, -114], [22.4, -8], [24, 0], [40, 0],
]);

// Final approach: the booster arrives off-centre and steers back onto the
// deck, leaning into each correction. Units: px at scale 1 (see Pip).
const XO0 = 58;
const TC = 30.6; // steering starts
const XO = (t: number) => {
  if (t < TC) return XO0;
  const k = (t - TC) / (LAND1 - TC);
  const main = XO0 * (1 - smooth(k / 0.82));
  const wob = 8 * Math.sin(2.1 * (t - TC)) * (1 - smooth(k * 1.1));
  return main + wob;
};
const ctlTilt = (t: number) => {
  if (t < TC - 0.2 || t > LAND1) return 0;
  const on = smooth((t - TC + 0.2) / 0.6);
  const off = 1 - smooth((t - (LAND1 - 0.9)) / 0.7);
  return (
    (clamp(accOf(XO, t) * 0.2, -12, 12) + Math.sin(t * 3.3) * 0.7) * on * off
  );
};
const TILT1 = (t: number) => TILT1B(Math.max(t, 0)) + ctlTilt(t);

// Cold-gas thrusters on the booster: fire when its attitude changes fast.
const rcs1 = (t: number) => {
  if (t < SEP + 0.2 || t > LAND1) return 0;
  const a = accOf(TILT1, t, 0.08);
  return Math.sign(a) * clamp((Math.abs(a) - 6) / 30, 0, 1);
};

const ALT2 = curve([
  [0, 0], [1, 0.05], [2, 0.8], [3.5, 4], [5, 12], [7, 26], [9, 48],
  [10.5, 62], [12, 74.3], [13.5, 87], [15, 100], [18, 142], [22, 207],
  [26, 277], [30, 345], [34, 397], [37, 416], [39, 420],
]);
const SPEED2 = curve([
  [0, 0], [1, 10], [2, 60], [3.5, 330], [5, 900], [7, 2300], [9, 4600],
  [11, 6800], [12, 7810], [13.5, 8600], [16, 10800], [20, 14500],
  [24, 19000], [28, 23000], [32, 26200], [35, 27400], [37, 27600],
  [39, 27600],
]);
const FUEL2 = curve([[-3, 100], [12, 100], [36.5, 8], [39, 8]]);
const TILT2 = curve([
  [0, 0], [2, 0], [5, 1.5], [8, 4], [11, 8], [12, 11], [13.5, 22],
  [16, 36], [20, 52], [25, 66], [30, 80], [34, 88], [38, 90], [40, 90],
]);

// Stage 2 coming back: deorbit burn, 45° entry, flip at ~1 km, hover.
const ALT_R = curve([
  [0, 420], [2.5, 420], [8, 404], [10, 385], [13, 255], [16, 140],
  [18, 92], [20, 52], [22, 24], [23.5, 11], [25, 3.6], [26.1, 1.35],
  [27.2, 0.62], [28.6, 0.34], [30, 0.16], [31.2, 0.1], [32.3, 0.095],
  [33, 0],
]);
const SPEED_R = curve([
  [0, 27600], [2.5, 27600], [8, 25900], [10, 25400], [13, 23000],
  [16, 15500], [18, 8800], [20, 3600], [22, 1500], [23.5, 700],
  [25, 420], [26.1, 380], [27.2, 250], [28.6, 120], [30, 60],
  [31.2, 18], [32.3, 10], [33, 3],
]);
const FUEL_R = curve([
  [0, 8], [2.5, 8], [7, 4.5], [26, 4.5], [33, 1.5], [40, 1.5],
]);

// Scroll offset for the speed streaks in the stage 1 window (integral of its
// vertical speed), so the layers keep pace with the fall.
const ST_DT = 0.05;
const STREAK: number[] = [0];
for (let i = 1; i <= 1400; i++) {
  const tm = i * ST_DT;
  const v = (ALT1(tm + 0.05) - ALT1(tm - 0.05)) / 0.1; // km/s
  STREAK.push(STREAK[i - 1] + clamp(v * 34, -320, 320) * ST_DT);
}
const streakAt = (t: number) => {
  const f = clamp(t, 0, 69.9) / ST_DT;
  const i = Math.floor(f);
  return STREAK[i] + (STREAK[i + 1] - STREAK[i]) * (f - i);
};

/* -------------------------------------------------------------------------- */
/*  Vehicle state                                                             */
/* -------------------------------------------------------------------------- */

type S1 = {
  alt: number;
  speed: number;
  tilt: number;
  fuel: number;
  throttle: number;
  engines: number; // 0..9
  g: number; // g-force while stacked
  legs: number;
  xo: number; // sideways offset from the deck
  rcs: number; // cold-gas thrusters, -1..1
  landed: boolean;
};

function stage1(t: number): S1 {
  const tt = Math.max(t, 0);
  const landed = t >= LAND1;
  const pre = t < SEP;

  const asc =
    100 * pulse(t, -1.2, MECO, 0.9) * (1 - 0.28 * pulse(t, 5.5, 8.5, 0.6));
  const burn = Math.max(
    pulse(t, 14.5, 16.5),
    pulse(t, 22, 25.2),
    pulse(t, LB_A, LAND1, 0.2),
  );

  let engines = 0;
  if (pre) {
    engines =
      t < -1.2
        ? 0
        : t < -0.2
          ? Math.min(9, Math.ceil((t + 1.2) * 9))
          : t < MECO - 1.6
            ? 9
            : t < MECO
              ? 3 // most engines shut down before MECO
              : 0;
  } else if (burn > 0.05) {
    engines = t >= LB_A - 0.1 ? 1 : 3;
  }

  return {
    alt: landed ? 0 : ALT1(tt),
    speed: landed ? 0 : SPEED1(tt),
    tilt: TILT1(t),
    fuel: FUEL1(t),
    throttle: pre ? asc : 100 * burn,
    engines,
    g: pre ? G1(t) : 0,
    legs: smooth((t - 29.8) / 1.2),
    xo: XO(tt),
    rcs: rcs1(t),
    landed,
  };
}

type S2 = {
  alt: number;
  speed: number;
  rot: number; // sprite angle, degrees clockwise from nose-up
  heading: number; // direction of travel, same convention
  fuel: number;
  throttle: number;
  sl: number; // sea-level engines lit (0..3, centre)
  vac: number; // vacuum engines lit (0..3, outer ring)
  engines: number;
  heat: number; // 0..1 re-entry heating
  wind: number; // 0..1 how much the belly faces the air
  lat: number; // sideways offset from the pad, in ship widths
  rcs: number; // attitude thrusters, -1..1 (+ = pushing the nose right)
  landed: boolean;
};

// Sideways offset while landing, in ship widths. The ship arrives off-centre
// and steers back over the pad during the hover.
const latR = (r: number) => {
  const on = smooth((r - 21) / 3);
  const a = 5.2 * on * (1 - smooth((r - 25.4) / 5.4));
  const wob =
    1.1 *
    Math.sin(2.2 * (r - R_FLIP)) *
    smooth((r - R_FLIP + 0.3) / 0.6) *
    (1 - smooth((r - (R_FLIP + 1)) / (R_LAND - 1.1 - R_FLIP - 1)));
  return a + wob;
};

// The ship leans into each sideways correction.
const tiltLat = (r: number) => {
  if (r < R_FLIP - 0.4) return 0;
  const on = smooth((r - (R_FLIP - 0.4)) / 0.5);
  const off = 1 - smooth((r - (R_LAND - 0.8)) / 0.6);
  return clamp(accOf(latR, r, 0.08) * 2.6, -14, 14) * on * off;
};

// Attitude (degrees clockwise from nose-up): 90 = nose forward, 270 = flipped
// (engines forward for the deorbit burn), 405 = 45° entry, 360 = vertical.
const rotR = (r: number) => {
  let rot: number;
  if (r < 2.5) rot = 90 + 180 * smooth(r / 2.5);
  else if (r < 7) rot = 270;
  else if (r < 9.5) rot = 270 + 135 * smooth((r - 7) / 2.5);
  // 45° into the air to shed speed and heat, easing to ~65° lower down
  else if (r < R_FLIP) rot = 405 + 20 * smooth((r - 20) / 5);
  else rot = 425 - 65 * smooth((r - R_FLIP) / (R_FLIP_END - R_FLIP));

  // Flaps wobble the belly-first descent a little
  const belly = smooth((r - 9.5) / 1) * (1 - smooth((r - 25.2) / 1));
  rot += Math.sin(r * 1.7) * 3.5 * belly;

  // After the flip: overshoot, then thrusters pull it back to vertical.
  const q = r - (R_FLIP_END - 0.5);
  if (q > 0) {
    rot +=
      -9 *
      Math.exp(-q / 1.1) *
      Math.sin(3.3 * q) *
      (1 - smooth((r - (R_LAND - 1)) / 0.8));
  }
  return rot + tiltLat(r);
};

// Direction of travel: along the orbit, then flatter-down through the
// atmosphere, finally falling straight down.
const headR = (r: number) =>
  r < 6
    ? 90
    : 90 + 28 * smooth((r - 6) / 6) + 62 * smooth((r - 17) / 9);

function stage2(t: number, ra: number | null): S2 {
  const tt = Math.max(t, 0);

  if (ra === null || t < ra) {
    const thr = 100 * pulse(t, SEP + 0.8, SECO, 0.8);
    const on = thr > 3;
    const vac = on ? 3 : 0;
    const sl = on && t < SECO - 8 ? 3 : 0;
    return {
      alt: ALT2(tt),
      speed: SPEED2(tt),
      rot: TILT2(tt),
      heading: TILT2(tt),
      fuel: FUEL2(t),
      throttle: thr,
      sl,
      vac,
      engines: sl + vac,
      heat: 0,
      wind: 0,
      lat: 0,
      rcs: 0,
      landed: false,
    };
  }

  const r = t - ra;
  const landed = r >= R_LAND;
  const rot = rotR(r);
  const heading = headR(r);

  const h = 0.07;
  const a = (rotR(r + h) - 2 * rot + rotR(r - h)) / (h * h);
  const rcs = landed ? 0 : Math.sign(a) * clamp((Math.abs(a) - 4) / 28, 0, 1);

  const dBurn = pulse(r, 2.8, 7, 0.5) * 0.85;
  const lBurn =
    pulse(r, R_FLIP - 0.1, R_LAND + 0.35, 0.45) *
    (0.65 + 0.35 * (1 - smooth((r - 28.5) / 1.5)));
  const thr = 100 * Math.max(dBurn, lBurn);
  const vac = dBurn > 0.03 ? 3 : 0;
  const sl = lBurn > 0.03 ? (r < R_FLIP_END + 0.8 ? 3 : 2) : 0;

  return {
    alt: landed ? 0 : ALT_R(r),
    speed: landed ? 0 : SPEED_R(r),
    rot,
    heading,
    fuel: FUEL_R(r),
    throttle: thr,
    sl,
    vac,
    engines: sl + vac,
    heat: 0.9 * smooth((r - 10.5) / 3.5) * (1 - smooth((r - 20.5) / 4)),
    wind: clamp01(Math.sin(rad(heading - rot))),
    lat: landed ? 0 : latR(r),
    rcs,
    landed,
  };
}

// Page scroll: climbs to the top with the rocket. On the way back the page
// is hidden behind the sky, so it is simply put back at the bottom.
function scrollFor(t: number, ra: number | null, S0: number) {
  if (ra !== null && t >= ra) return S0;
  return S0 * (1 - smooth((t - 1) / 10));
}

/* -------------------------------------------------------------------------- */
/*  Timeline events + clock                                                   */
/* -------------------------------------------------------------------------- */

const EVENTS: [number, string][] = [
  [-1.2, "STARTUP"],
  [0, "LIFTOFF"],
  [6.2, "MAX Q"],
  [SEP, "STAGE SEP"],
  [SEP + 3.3, "FAIRING"],
  [22, "ENTRY BURN"],
  [LAND1, "S1 LANDING"],
  [SECO, "SECO"],
];

// Seconds after pressing Return.
const RETURN_EVENTS: [number, string][] = [
  [0, "RETURN"],
  [2.8, "DEORBIT"],
  [11, "ENTRY"],
  [17, "MAX HEAT"],
  [R_FLIP, "FLIP"],
  [R_LAND - 2, "HOVER"],
  [R_LAND, "TOUCHDOWN"],
];

const fmtClock = (t: number) => {
  const s = t < 0 ? Math.ceil(-t) : Math.floor(t * CLOCK);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return [hh, mm, ss].map((n) => String(n).padStart(2, "0")).join(":");
};

const s1Caption = (t: number) =>
  t < SEP + 1.4
    ? "STAGE SEPARATION"
    : t < 14.7
      ? "FLIP MANEUVER"
      : t < 16.6
        ? "BOOSTBACK BURN"
        : t < 20.2
          ? "COAST"
          : t < 22
            ? "ENTRY FLIP"
            : t < 25.3
              ? "ENTRY BURN"
              : t < 29.8
                ? "DESCENT"
                : t < LB_A
                  ? "LEGS DEPLOY"
                  : t < LAND1
                    ? "LANDING BURN"
                    : "TOUCHDOWN";

/* -------------------------------------------------------------------------- */
/*  Tiled backgrounds (one DOM element each, moved with a transform)          */
/* -------------------------------------------------------------------------- */

const rng = (seed: number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

const svgUrl = (w: number, h: number, body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`,
  )}")`;

function starTile(w: number, n: number, seed: number, rMax: number) {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    s += `<circle cx="${(r() * w).toFixed(1)}" cy="${(r() * w).toFixed(1)}" r="${(0.5 + r() * rMax).toFixed(2)}" fill="#fff" fill-opacity="${(0.45 + r() * 0.55).toFixed(2)}"/>`;
  }
  return svgUrl(w, w, s);
}

function cloudTile(
  w: number,
  h: number,
  n: number,
  seed: number,
  rx: [number, number],
  ry: [number, number],
  blur: number,
) {
  const r = rng(seed);
  let g = "";
  for (let i = 0; i < n; i++) {
    const x = r() * w;
    const y = r() * h;
    const a = rx[0] + r() * (rx[1] - rx[0]);
    const b = ry[0] + r() * (ry[1] - ry[0]);
    const o = (0.35 + r() * 0.4).toFixed(2);
    // Draw wrapped copies so the tile repeats without seams.
    for (const dx of [-w, 0, w]) {
      for (const dy of [-h, 0, h]) {
        const cx = x + dx;
        const cy = y + dy;
        if (cx + a < 0 || cx - a > w || cy + b < 0 || cy - b > h) continue;
        g += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${a.toFixed(0)}" ry="${b.toFixed(0)}" fill-opacity="${o}"/>`;
      }
    }
  }
  return svgUrl(
    w,
    h,
    `<defs><filter id="b" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${blur}"/></filter></defs><g fill="#fff" filter="url(#b)">${g}</g>`,
  );
}

function streakTile(w: number, h: number, n: number, seed: number) {
  const r = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = (r() * w).toFixed(1);
    const y = r() * h;
    const l = 30 + r() * 90;
    const o = (0.25 + r() * 0.5).toFixed(2);
    for (const dy of [-h, 0, h]) {
      const yy = y + dy;
      if (yy + l < 0 || yy > h) continue;
      s += `<line x1="${x}" x2="${x}" y1="${yy.toFixed(0)}" y2="${(yy + l).toFixed(0)}" stroke="#fff" stroke-opacity="${o}" stroke-width="1"/>`;
    }
  }
  return svgUrl(w, h, s);
}

const TS_FAR = 520;
const TS_NEAR = 760;
const TC_FAR = 640;
const TC_NEAR = 720;
const TK_W = 240;
const TK_H = 480;
const STAR_FAR = starTile(TS_FAR, 70, 11, 0.7);
const STAR_NEAR = starTile(TS_NEAR, 45, 29, 1.3);
const CLOUD_FAR = cloudTile(TC_FAR, TC_FAR, 9, 5, [60, 130], [16, 34], 16);
const CLOUD_NEAR = cloudTile(TC_NEAR, TC_NEAR, 6, 17, [110, 220], [26, 52], 22);
const STREAK_TILE = streakTile(TK_W, TK_H, 14, 7);

// A big element with a repeating background, shifted by (ox, oy). Only its
// transform changes per frame, so it costs almost nothing to animate.
function Tile({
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

const PUFFS = Array.from({ length: 14 }, (_, i) => ({
  dir: i % 2 ? 1 : -1,
  spread: 30 + ((i * 37) % 90),
  size: 26 + ((i * 13) % 34),
  delay: -1.2 + i * 0.22,
}));

// Dust kicked up while the ship hovers and touches down.
const LAND_PUFFS = PUFFS.map((p, i) => ({
  ...p,
  spread: p.spread * 1.2,
  delay: i * 0.2,
}));

function Puffs({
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
        const q = clamp01((tm - p.delay) / 3.2);
        if (tm < p.delay || q >= 1) return null;
        return (
          <div
            key={i}
            className="absolute left-0 top-0 rounded-full"
            style={{
              width: p.size,
              height: p.size * 0.7,
              opacity: (1 - q) * 0.5,
              transform: `translate3d(${cx + p.dir * p.spread * q * s - p.size / 2}px, ${y - p.size * 0.6 - q * 14}px, 0) scale(${0.5 + q * 2.2})`,
              background:
                "radial-gradient(circle,rgba(244,244,245,.9),rgba(212,212,216,0) 70%)",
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

type Dim = { w: number; bh: number; uh: number; s: number };

// Fixed-size shapes that are only scaled, so the flame never forces a layout.
function Flame({ len, width }: { len: number; width: number }) {
  if (len < 2) return null;
  return (
    <>
      <div
        className="absolute left-1/2"
        style={{
          top: "calc(100% - 3px)",
          width: 100,
          height: 100,
          transformOrigin: "50% 0",
          transform: `translateX(-50%) scale(${(width * 1.9) / 100}, ${(len * 0.8) / 100})`,
          borderRadius: "45% 45% 50% 50%",
          background:
            "linear-gradient(to bottom,rgba(251,146,60,.4),rgba(239,68,68,0))",
        }}
      />
      <div
        className="absolute left-1/2"
        style={{
          top: "calc(100% - 3px)",
          width: 100,
          height: 100,
          transformOrigin: "50% 0",
          transform: `translateX(-50%) scale(${width / 100}, ${len / 100})`,
          borderRadius: "40% 40% 50% 50%",
          background:
            "linear-gradient(to bottom,#fff 0%,#fde68a 22%,#fb923c 58%,rgba(239,68,68,0) 100%)",
        }}
      />
    </>
  );
}

// Cold-gas thruster puff, coming out of the side of a vehicle.
function Jet({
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
  const dir = side === "l" ? "to left" : "to right";
  return (
    <div
      className="absolute"
      style={{
        ...pos,
        top: y,
        width: len,
        height: thick,
        marginTop: -thick / 2,
        opacity: Math.min(1, op),
        borderRadius: 999,
        background: `linear-gradient(${dir},rgba(255,255,255,.95),rgba(186,230,253,.55) 55%,rgba(186,230,253,0))`,
      }}
    />
  );
}

function b1Flame(s1: S1, bh: number, w: number, flick: number) {
  if (s1.engines === 0 || s1.throttle < 2) return { len: 0, width: 0 };
  const e = s1.engines >= 9 ? 1 : s1.engines >= 3 ? 0.62 : 0.34;
  return {
    len: bh * (0.12 + s1.throttle / 100) * (0.55 + 0.45 * e) * flick,
    width: w * (0.3 + 0.7 * e),
  };
}

function BoosterBody({
  d,
  legs,
  flame,
  rcs = 0,
}: {
  d: Dim;
  legs: number;
  flame: { len: number; width: number };
  rcs?: number;
}) {
  const tipX = 1.5 - 7 * legs;
  const tipY = 48 + 4 * legs;
  const rj = Math.abs(rcs);
  return (
    <>
      <svg
        width={d.w}
        height={d.bh}
        viewBox="0 0 16 52"
        style={{ overflow: "visible" }}
      >
        <path
          d={`M1.5 38 L${tipX} ${tipY}`}
          stroke="#71717a"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <path
          d={`M14.5 38 L${16 - tipX} ${tipY}`}
          stroke="#71717a"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <rect x="-2" y="6" width="3" height="6" rx="0.6" fill="#52525b" />
        <rect x="15" y="6" width="3" height="6" rx="0.6" fill="#52525b" />
        <rect
          x="1"
          y="0"
          width="14"
          height="45"
          rx="1.5"
          fill="#fafafa"
          stroke="#a1a1aa"
          strokeWidth="0.8"
        />
        <rect x="1" y="0" width="14" height="5" rx="1" fill="#27272a" />
        <path d="M4.5 45 H11.5 L13 52 H3 Z" fill="#3f3f46" />
      </svg>
      <Flame len={flame.len} width={flame.width} />
      {rj > 0.04 && (
        <Jet
          side={rcs > 0 ? "l" : "r"}
          y="6%"
          len={d.w * (0.8 + 1.4 * rj)}
          thick={d.w * 0.22}
          op={rj}
        />
      )}
    </>
  );
}

// Heat shield colour: dark tiles, then orange, then white-hot.
const heatColor = (h: number) => {
  const c =
    h < 0.5
      ? mix([39, 39, 42], [239, 100, 40], h * 2)
      : mix([239, 100, 40], [255, 236, 205], (h - 0.5) * 2);
  return rgb(c);
};

const SHIP_BODY = "M2 40 V14 C2 7 6 2 8 0 C10 2 14 7 14 14 V40 Z";

// Starship-style second stage. The black heat-shield side (right) is the belly.
// `heat` is already scaled by how much the belly faces the air.
function UpperBody({
  d,
  flame,
  heat,
  rcs,
  fl,
}: {
  d: Dim;
  flame: { len: number; width: number };
  heat: number;
  rcs: number;
  fl: number;
}) {
  const hot = heat > 0.02;
  const flap = hot ? heatColor(heat) : "#52525b";
  const rj = Math.abs(rcs);
  return (
    <>
      {hot && (
        <>
          {/* Bow shock: plasma hugging the belly, the side touching the air */}
          <div
            className="absolute"
            style={{
              left: "100%",
              top: "-3%",
              height: "106%",
              width: d.w * 3.1,
              marginLeft: -d.w * 0.35,
              transformOrigin: "0 50%",
              transform: `scaleX(${(0.7 + 2.4 * heat) / 3.1})`,
              borderRadius: "0 55% 55% 0 / 0 50% 50% 0",
              background:
                "linear-gradient(to right,rgba(255,251,240,.98) 0%,rgba(253,186,116,.9) 14%,rgba(249,115,22,.6) 42%,rgba(239,68,68,0) 100%)",
              opacity: Math.min(1, heat * 1.2),
            }}
          />
          {/* Bright shock line right on the shield */}
          <div
            className="absolute"
            style={{
              left: "100%",
              top: "5%",
              height: "90%",
              width: 2,
              marginLeft: d.w * 0.02,
              background:
                "linear-gradient(to bottom,transparent,#fff 25%,#fff 75%,transparent)",
              opacity: heat,
            }}
          />
        </>
      )}

      <svg
        width={d.w}
        height={d.uh}
        viewBox="0 0 16 40"
        style={{ overflow: "visible" }}
      >
        <defs>
          <linearGradient id="ss-steel" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#a1a1aa" />
            <stop offset="0.35" stopColor="#f4f4f5" />
            <stop offset="0.7" stopColor="#d4d4d8" />
            <stop offset="1" stopColor="#71717a" />
          </linearGradient>
          <clipPath id="ss-body">
            <path d={SHIP_BODY} />
          </clipPath>
        </defs>

        {/* Forward flaps */}
        <path d="M2 13 L-1.6 14.6 L-1.6 19 L2 18 Z" fill="#52525b" />
        <path d="M14 13 L17.6 14.6 L17.6 19 L14 18 Z" fill={flap} />
        {/* Aft flaps */}
        <path d="M2 31 L-2.6 34.6 L-2.6 40 L2 38 Z" fill="#52525b" />
        <path d="M14 31 L18.6 34.6 L18.6 40 L14 38 Z" fill={flap} />

        {/* Hull */}
        <path
          d={SHIP_BODY}
          fill="url(#ss-steel)"
          stroke="#a1a1aa"
          strokeWidth="0.6"
        />
        <g clipPath="url(#ss-body)">
          <rect x="10.2" y="4" width="4.8" height="38" fill="#18181b" />
          {hot && (
            <rect
              x="10.2"
              y="4"
              width="4.8"
              height="38"
              fill={heatColor(heat)}
              opacity={Math.min(1, heat * 1.2)}
            />
          )}
          <rect x="1" y="22" width="14" height="0.5" fill="#71717a" />
        </g>

        {/* Engines */}
        <path d="M5 40 H11 L12 42.6 H4 Z" fill="#3f3f46" />
      </svg>
      <Flame len={flame.len} width={flame.width} />

      {/* Attitude thrusters: a nose jet and a tail jet on opposite sides */}
      {rj > 0.04 && (
        <>
          <Jet
            side={rcs > 0 ? "l" : "r"}
            y="14%"
            len={d.w * (0.7 + 1.5 * rj)}
            thick={d.w * 0.2}
            op={rj * fl}
          />
          <Jet
            side={rcs > 0 ? "r" : "l"}
            y="80%"
            len={d.w * (0.7 + 1.5 * rj)}
            thick={d.w * 0.2}
            op={rj * fl}
          />
        </>
      )}
    </>
  );
}

const pose = (
  x: number,
  y: number,
  rot: number,
  w: number,
  h: number,
): React.CSSProperties => ({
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

function Flag({ t, s, op }: { t: number; s: number; op: number }) {
  if (op < 0.02) return null;
  const idx = Math.max(0, Math.floor((t - FLAG_T) / 3.4)) % FLAG_MSG.length;
  const text = FLAG_MSG[idx];
  const W = 96 * s;
  const H = 36 * s;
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
  const fs = Math.min(13 * s, (W * 0.84) / (text.length * 0.62));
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
      <line
        x1="0"
        y1="0"
        x2="0"
        y2={-P}
        stroke="#d4d4d8"
        strokeWidth={1.6 * s}
        strokeLinecap="round"
      />
      <circle cx="0" cy={-P} r={1.9 * s} fill="#fff" />
      <g transform={`translate(0 ${-P + 1.5 * s})`}>
        <path
          d={`${top}${bot}Z`}
          fill="#f97316"
          stroke="#fff"
          strokeWidth={0.8 * s}
          strokeLinejoin="round"
        />
        <text
          x={W / 2}
          y={H / 2 + wave(0.5)}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={fs}
          fontWeight={800}
          fill="#fff"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          transform={`rotate(${Math.sin(t * 7 - 2.7) * 2.2} ${W / 2} ${H / 2})`}
        >
          {text}
        </text>
      </g>
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  HUD: gauges, discs, timeline and clock                                    */
/* -------------------------------------------------------------------------- */

const fmtAlt = (a: number) => (a < 10 ? a.toFixed(2) : a.toFixed(1));

// Angle away from vertical, 0..180.
const tiltDev = (rot: number) => {
  const dev = ((rot % 360) + 360) % 360;
  return dev > 180 ? 360 - dev : dev;
};
const degShow = (n: number) => `${Math.round(Math.abs(n) % 360)}°`;

// 270° arc with the gap at the bottom.
const ARC = "M 18.9 81.1 A 44 44 0 1 1 81.1 81.1";

const Disc = ({ children }: { children: React.ReactNode }) => (
  <div className="relative h-[60px] w-[60px] shrink-0 sm:h-24 sm:w-24">
    {children}
  </div>
);

function Panel({
  title,
  extra,
  children,
}: {
  title: string;
  extra: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center">
      <div
        className="flex items-center gap-0.5 rounded-[2rem] p-0.5 sm:gap-1.5 sm:p-1"
        style={{ background: "rgba(0,0,0,.42)" }}
      >
        {children}
      </div>
      <div className="mt-1 text-[8px] font-bold tracking-[0.22em] text-zinc-100 sm:text-[10px]">
        {title}
      </div>
      <div className="hidden text-[9px] tracking-wider text-zinc-400 sm:block">
        {extra}
      </div>
    </div>
  );
}

function Gauge({
  label,
  value,
  unit,
  pct,
}: {
  label: string;
  value: string;
  unit: string;
  pct: number;
}) {
  const p = clamp01(pct) * 100;
  const long = value.length >= 5;
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <path
          d={ARC}
          fill="none"
          stroke="rgba(255,255,255,.18)"
          strokeWidth="3"
          strokeLinecap="round"
          pathLength={100}
        />
        {p > 0.4 && (
          <path
            d={ARC}
            fill="none"
            stroke="#fff"
            strokeWidth="3.4"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${p} 100`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center pt-0.5 text-center leading-none text-white">
        <span className="text-[5.5px] font-semibold tracking-[0.16em] text-zinc-300 sm:text-[8px]">
          {label}
        </span>
        <span
          className={`mt-0.5 font-semibold tabular-nums ${
            long ? "text-[11px] sm:text-[19px]" : "text-[14px] sm:text-[24px]"
          }`}
        >
          {value}
        </span>
        <span className="mt-0.5 text-[5.5px] font-medium tracking-wider text-zinc-400 sm:text-[8px]">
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
      <Gauge
        label="SPEED"
        value={String(Math.round(speed))}
        unit="KM/H"
        pct={speed / speedMax}
      />
      <Gauge
        label="ALTITUDE"
        value={fmtAlt(alt)}
        unit="KM"
        pct={alt / altMax}
      />
    </Panel>
  );
}

// Throttle ring shared by both engine discs.
function ThrottleRing({ thr }: { thr: number }) {
  return (
    <>
      <circle
        cx="50"
        cy="50"
        r="46"
        fill="none"
        stroke="rgba(255,255,255,.18)"
        strokeWidth="3"
      />
      {thr > 0.4 && (
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke="#fff"
          strokeWidth="3.4"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray={`${thr} 100`}
          transform="rotate(-90 50 50)"
        />
      )}
    </>
  );
}

const OFF = "rgba(255,255,255,.2)";

// Booster engine layout: 8 around, 1 in the middle. Lit in a symmetric order.
const POS9 = Array.from({ length: 8 }, (_, i) => [
  50 + 30 * Math.sin(rad(i * 45)),
  50 - 30 * Math.cos(rad(i * 45)),
]);
const ORDER9 = [8, 0, 4, 2, 6, 1, 5, 3, 7]; // 8 = centre

function Engines9({ lit, thr }: { lit: number; thr: number }) {
  const on = new Set(ORDER9.slice(0, clamp(Math.round(lit), 0, 9)));
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <ThrottleRing thr={thr} />
        {POS9.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="8.5"
            fill={on.has(i) ? "#fff" : OFF}
          />
        ))}
        <circle cx="50" cy="50" r="8.5" fill={on.has(8) ? "#fff" : OFF} />
      </svg>
    </Disc>
  );
}

// Starship engine layout: 3 sea-level engines in the middle, 3 vacuum engines
// around them.
const SL_POS = [60, 180, 300].map((a) => [
  50 + 10 * Math.sin(rad(a)),
  50 - 10 * Math.cos(rad(a)),
]);
const VAC_POS = [0, 120, 240].map((a) => [
  50 + 28 * Math.sin(rad(a)),
  50 - 28 * Math.cos(rad(a)),
]);

function Raptors({ sl, vac, thr }: { sl: number; vac: number; thr: number }) {
  return (
    <Disc>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <ThrottleRing thr={thr} />
        {VAC_POS.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="9"
            fill={i < vac ? "#fff" : OFF}
          />
        ))}
        {SL_POS.map(([x, y], i) => (
          <circle
            key={i}
            cx={x}
            cy={y}
            r="5.2"
            fill={i < sl ? "#fff" : OFF}
          />
        ))}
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
        <circle
          cx="50"
          cy="50"
          r="46"
          fill="none"
          stroke="rgba(255,255,255,.18)"
          strokeWidth="3"
        />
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
              stroke={major ? "rgba(255,255,255,.7)" : "rgba(255,255,255,.28)"}
              strokeWidth={major ? 1.6 : 1}
            />
          );
        })}
        <text
          x="50"
          y="25"
          textAnchor="middle"
          fontSize="9"
          fontWeight="700"
          fill="#fff"
        >
          N
        </text>
        <g transform={`translate(50 50) rotate(${rot}) scale(0.78) translate(-8 -20)`}>
          <path d="M2 13 L-1.6 14.6 L-1.6 19 L2 18 Z" fill="#71717a" />
          <path d="M14 13 L17.6 14.6 L17.6 19 L14 18 Z" fill="#71717a" />
          <path d="M2 31 L-2.6 34.6 L-2.6 40 L2 38 Z" fill="#71717a" />
          <path d="M14 31 L18.6 34.6 L18.6 40 L14 38 Z" fill="#71717a" />
          <path d={SHIP_BODY} fill="#f4f4f5" stroke="#a1a1aa" strokeWidth="0.6" />
          <path d="M10.2 6 L14 14 V40 H10.2 Z" fill="#27272a" />
          {jets && (
            <g stroke="#7dd3fc" strokeWidth="1.6" strokeLinecap="round">
              <path d={p ? "M2 8 L-4 8" : "M14 8 L20 8"} />
              <path d={p ? "M14 34 L20 34" : "M2 34 L-4 34"} />
            </g>
          )}
        </g>
      </svg>
    </Disc>
  );
}

// Left side once the booster is down: stage 2 attitude + its engines.
function Stage2Panel({ s2 }: { s2: S2 }) {
  const extra = s2.landed
    ? "LANDED"
    : `TILT ${Math.round(tiltDev(s2.rot))}° · FUEL ${Math.round(s2.fuel)}%${
        Math.abs(s2.rcs) > 0.1 ? " · RCS" : ""
      }`;
  return (
    <Panel title="STAGE 2 · ATTITUDE" extra={extra}>
      <ShipDisc rot={s2.rot} rcs={s2.rcs} />
      <Raptors sl={s2.sl} vac={s2.vac} thr={s2.throttle} />
    </Panel>
  );
}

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
const TL_MASK =
  "linear-gradient(to right,transparent,#000 16%,#000 84%,transparent)";

function Timeline({
  t,
  events,
}: {
  t: number;
  events: [number, string][];
}) {
  const last = events.reduce((acc, e, i) => (e[0] <= t ? i : acc), -1);
  return (
    <svg
      viewBox={`0 0 ${TL_W} ${TL_H}`}
      className="h-auto w-full"
      style={{ maskImage: TL_MASK, WebkitMaskImage: TL_MASK }}
    >
      <path
        d={TL_FUTURE}
        fill="none"
        stroke="rgba(255,255,255,.2)"
        strokeWidth="1.2"
      />
      <path
        d={TL_PAST}
        fill="none"
        stroke="rgba(255,255,255,.85)"
        strokeWidth="1.4"
      />

      {events.map(([te, name], i) => {
        const x = TL_C + (te - t) * TL_PX;
        if (x < -40 || x > TL_W + 40) return null;
        const y = arcY(x);
        const passed = te <= t;
        const current = i === last;
        const fade = clamp01(1 - Math.abs(x - TL_C) / 300);
        const above = i % 2 === 1;
        return (
          <g key={`${i}-${name}`} opacity={0.15 + 0.85 * fade}>
            <circle
              cx={x}
              cy={y}
              r={3.4}
              fill="#0a0a0a"
              stroke={passed ? "#fff" : "rgba(255,255,255,.45)"}
              strokeWidth={1.3}
            />
            <text
              x={x}
              y={above ? y - 9 : y + 17}
              textAnchor="middle"
              fontSize={9}
              fontWeight={current ? 700 : 500}
              letterSpacing={0.6}
              fill={
                current
                  ? "#fff"
                  : passed
                    ? "rgba(255,255,255,.75)"
                    : "rgba(255,255,255,.5)"
              }
            >
              {name}
            </text>
          </g>
        );
      })}

      <line
        x1={TL_C}
        x2={TL_C}
        y1={arcY(TL_C) - 6}
        y2={arcY(TL_C) + 6}
        stroke="#fff"
        strokeWidth="1.5"
      />
    </svg>
  );
}

// Updated at ~30 fps by the parent and skipped by React in between.
const Hud = memo(function Hud({ t, ra }: { t: number; ra: number }) {
  const raN = ra < 0 ? null : ra;
  const s1 = stage1(t);
  const s2 = stage2(t, raN);
  const events: [number, string][] =
    raN === null
      ? EVENTS
      : [
          ...EVENTS,
          ...RETURN_EVENTS.map(([dt, n]): [number, string] => [raN + dt, n]),
        ];
  const label = events.filter((e) => e[0] <= t).slice(-1)[0]?.[1] ?? "";

  const dark = smooth((s2.alt - 6) / 42);
  const split =
    smooth((t - SPLIT_A) / 1.4) * (1 - smooth((t - SPLIT_B) / 1.4));
  const sideOp = smooth((t + 3) / 1.2);
  const centerOp = smooth((t - 3) / 2);
  const leftMix = smooth((t - (LAND1 + 1)) / 0.8); // booster down: swap left
  const rightMix = smooth((t - SEP) / 0.6); // stages apart: swap right

  const x1 = s1.landed
    ? "LANDED"
    : `FUEL ${Math.round(s1.fuel)}% · ENG ${s1.engines}/9 · TILT ${degShow(s1.tilt)}`;
  const x2 = s2.landed
    ? "RECOVERED"
    : `FUEL ${Math.round(s2.fuel)}% · ENG ${s2.engines}/6 · TILT ${Math.round(tiltDev(s2.rot))}°`;

  return (
    <div className="absolute inset-0 z-20">
      <div
        className="absolute inset-x-0 bottom-0 h-44 sm:h-56"
        style={{
          opacity: 0.3 + 0.7 * Math.max(dark, split),
          background: "linear-gradient(to top,#000,rgba(0,0,0,0))",
        }}
      />

      <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 px-2 pb-2 sm:px-6 sm:pb-3">
        {/* Left: stage 1 gauges, then stage 2 attitude after the booster lands */}
        <div className="grid" style={{ opacity: sideOp }}>
          <div style={{ gridArea: "1 / 1", opacity: 1 - leftMix }}>
            <StageGroup
              title="STAGE 1"
              speed={s1.speed}
              alt={s1.alt}
              speedMax={8000}
              altMax={100}
              extra={x1}
            />
          </div>
          <div style={{ gridArea: "1 / 1", opacity: leftMix }}>
            <Stage2Panel s2={s2} />
          </div>
        </div>

        <div
          className="min-w-0 flex-1 pb-1 sm:pb-2"
          style={{ opacity: centerOp }}
        >
          <div className="mx-auto hidden w-full max-w-[560px] md:block">
            <Timeline t={t} events={events} />
          </div>
          <div className="flex items-baseline justify-center gap-1 text-white sm:gap-1.5">
            <span className="text-[11px] font-semibold text-zinc-300 sm:text-sm">
              T{t < 0 ? "−" : "+"}
            </span>
            <span className="text-base font-semibold tabular-nums tracking-wide sm:text-4xl">
              {fmtClock(t)}
            </span>
          </div>
          <div className="text-center text-[8px] tracking-[0.28em] text-zinc-400 sm:text-[10px]">
            {MISSION}
          </div>
          <div className="mt-0.5 truncate text-center text-[8px] font-semibold tracking-[0.2em] text-zinc-200 md:hidden">
            {label}
          </div>
        </div>

        {/* Right: G-force + booster engines while stacked, then stage 2 gauges */}
        <div className="grid" style={{ opacity: sideOp }}>
          <div style={{ gridArea: "1 / 1", opacity: 1 - rightMix }}>
            <Panel
              title="BOOSTER + SHIP"
              extra={`THRUST ${Math.round(s1.throttle)}% · ENG ${s1.engines}/9`}
            >
              <Gauge
                label="G-FORCE"
                value={s1.g.toFixed(1)}
                unit="G"
                pct={s1.g / 4}
              />
              <Engines9 lit={s1.engines} thr={s1.throttle} />
            </Panel>
          </div>
          <div style={{ gridArea: "1 / 1", opacity: rightMix }}>
            <StageGroup
              title="STAGE 2"
              speed={s2.speed}
              alt={s2.alt}
              speedMax={28000}
              altMax={450}
              extra={x2}
            />
          </div>
        </div>
      </div>
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/*  Stage 1 landing view: a camera that follows the booster                   */
/* -------------------------------------------------------------------------- */

// Sky colour by altitude (km): light blue near the ground, black in space.
const SKY: [number, number[]][] = [
  [0, [140, 201, 245]],
  [0.5, [90, 165, 224]],
  [2, [50, 116, 189]],
  [6, [27, 74, 138]],
  [15, [13, 37, 87]],
  [35, [5, 13, 42]],
  [80, [1, 3, 10]],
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

type Rect = { left: number; top: number; width: number; height: number };

const A0 = 0.03; // km, flattens the very last metres of the descent

function Pip({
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
  const aOf = (v: number) =>
    Math.min(500, A0 * (Math.exp(Math.max(0, v) / KV) - 1));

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
  const vigOp = clamp01(Math.abs(vAlt) / 3.5) * 0.85;
  const starOp = smooth((altMid - 24) / 30);

  const amp = s1.throttle > 8 && alt < 60 ? (s1.throttle / 100) * 1.4 : 0;
  const shx = Math.sin(t * 113) * amp;
  const shy = Math.cos(t * 97) * amp;

  const flick = 1 + 0.12 * Math.sin(t * 70);
  const flame = b1Flame(s1, d.bh, d.w, flick);
  const dust = clamp01((t - LAND1) / 1.6);
  const deckGlow = (s1.throttle / 100) * (1 - clamp01(alt / 0.4));

  const fs = lerp(8, 11, split);

  return (
    <div
      className="absolute z-10 overflow-hidden border border-white/25 shadow-2xl"
      style={{
        left: rect.left,
        top: rect.top,
        width: pw,
        height: ph,
        opacity: op,
        borderRadius: lerp(12, 0, split),
        background: sky,
      }}
    >
      {/* Stars: only while the sky is really dark, and they stay still */}
      <Tile
        img={STAR_FAR}
        tw={TS_FAR}
        th={TS_FAR}
        W={pw}
        H={ph}
        ox={0}
        oy={0}
        opacity={starOp * 0.9}
      />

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
              "linear-gradient(to bottom,rgba(190,228,255,.95) 0%,rgba(80,150,215,.95) 10%,#1e4f8a 42%,#0b2a52 100%)",
            boxShadow: "0 -4px 18px rgba(147,197,253,.5)",
          }}
        />
      )}

      {/* Clouds rushing up past the booster (far = slow, near = fast) */}
      <Tile
        img={CLOUD_FAR}
        tw={TC_FAR}
        th={TC_FAR}
        W={pw}
        H={ph}
        ox={0}
        oy={fall * 0.5}
        opacity={cloudOp * 0.55}
      />
      <Tile
        img={CLOUD_NEAR}
        tw={TC_NEAR}
        th={TC_NEAR}
        W={pw}
        H={ph}
        ox={0}
        oy={fall * 1.25}
        opacity={cloudOp * 0.5}
      />

      {/* Wind streaks */}
      <Tile
        img={STREAK_TILE}
        tw={TK_W}
        th={TK_H}
        W={pw}
        H={ph}
        ox={0}
        oy={fall * 2.6}
        opacity={sOp * 0.55}
      />

      {/* World: everything here moves and scales with the camera */}
      <div
        className="absolute left-0 top-0 h-0 w-0"
        style={{
          transform: `translate(${pw / 2 + shx}px, ${cy + shy}px) scale(${zoom}) translate(${-camX}px, ${camV}px)`,
        }}
      >
        {/* Sea */}
        <div
          className="absolute"
          style={{
            left: -1500,
            top: 10 * sc - 46,
            width: 3000,
            height: 46,
            background:
              "linear-gradient(to top,rgba(255,255,255,.42),rgba(255,255,255,0))",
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
              "repeating-linear-gradient(to bottom,rgba(255,255,255,.06) 0 1px,transparent 1px 8px),linear-gradient(to bottom,#2a6aa0 0px,#173f6a 90px,#08203a 360px,#041423 100%)",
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
          <rect x="-62" y="-15" width="17" height="14" fill="#52525b" />
          <rect x="-60" y="-12" width="13" height="3" fill="#0ea5e9" opacity=".6" />
          <rect x="-62" y="-17" width="6" height="2" fill="#71717a" />
          <path d="M -66 0 L 66 0 L 60 11 L -60 11 Z" fill="#27272a" />
          <path d="M -64 4 H 64" stroke="#ea580c" strokeWidth="1.6" />
          <ellipse
            cx="0"
            cy="0"
            rx="62"
            ry="6.5"
            fill="#3f3f46"
            stroke="#71717a"
            strokeWidth="0.8"
          />
          <ellipse
            cx="0"
            cy="0"
            rx="26"
            ry="2.8"
            fill="none"
            stroke="#e4e4e7"
            strokeWidth="0.7"
            strokeDasharray="3 2"
          />
          <path
            d="M -12 -2.2 L 12 2.2 M -12 2.2 L 12 -2.2"
            stroke="#fafafa"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
          {[-56, -40, 40, 56].map((x, i) => (
            <circle
              key={x}
              cx={x}
              cy={0.4}
              r={1.1}
              fill="#fbbf24"
              opacity={0.45 + 0.55 * Math.sin(t * 6 + i) ** 2}
            />
          ))}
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
              background:
                "radial-gradient(ellipse at 50% 50%,rgba(251,146,60,.85),transparent 70%)",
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
              borderRadius: "50%",
              opacity: 0.7 * (1 - dust),
              transform: `scaleX(${dust})`,
              background: "rgba(228,228,231,.85)",
            }}
          />
        )}

        {/* Booster */}
        <div style={pose(xb, -(vOf(alt) + d.bh / 2), s1.tilt, d.w, d.bh)}>
          <BoosterBody d={d} legs={s1.legs} flame={flame} rcs={s1.rcs} />
        </div>
      </div>

      {/* Speed vignette */}
      <div
        className="absolute inset-0"
        style={{
          opacity: vigOp,
          background:
            "radial-gradient(ellipse at 50% 50%,transparent 52%,rgba(0,0,0,.6) 100%)",
        }}
      />

      <div
        className="absolute left-2 top-1.5 flex items-center gap-1 font-mono tracking-widest text-white"
        style={{ fontSize: fs }}
      >
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
        STAGE 1 · LIVE
      </div>
      <div
        className="absolute right-2 top-1.5 font-mono tabular-nums text-zinc-100"
        style={{ fontSize: fs }}
      >
        {fmtAlt(alt)} KM
      </div>
      <div
        className="absolute inset-x-0 text-center font-mono font-semibold tracking-[0.18em] text-white"
        style={{
          top: lerp(18, 26, split),
          fontSize: fs,
          textShadow: "0 1px 6px rgba(0,0,0,.6)",
        }}
      >
        {s1Caption(t)}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

type Geo = Dim & {
  vw: number;
  vh: number;
  cx: number;
  padY: number; // footer top border (screen px) with the page scrolled to the bottom
  S0: number; // scrollY at the bottom
  holdY: number; // where the rocket sits on screen in orbit
  pw: number;
  ph: number;
  k0: number;
};

export default function RocketLaunch({
  onDone,
  footerSelector = "footer",
}: {
  onDone: () => void;
  footerSelector?: string;
}) {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [frame, setFrame] = useState({ t: COUNTDOWN, ox: 0, oy: 0 });
  const [hudT, setHudT] = useState(COUNTDOWN);
  const [returnAt, setReturnAt] = useState<number | null>(null);
  const [finishing, setFinishing] = useState(false);

  const onDoneRef = useRef(onDone);
  const skipRef = useRef<(() => void) | null>(null);
  const tRef = useRef(COUNTDOWN);
  const raRef = useRef<number | null>(null);

  useEffect(() => {
    onDoneRef.current = onDone;
  });

  const startReturn = () => {
    if (raRef.current !== null || tRef.current < ORBIT_T) return;
    raRef.current = tRef.current;
    setReturnAt(tRef.current);
  };

  useEffect(() => {
    let cancelled = false;
    let finished = false;
    let raf = 0;
    let doneTimer: number | undefined;
    let bottomY = -1;

    const html = document.documentElement;
    const prev = {
      overflow: html.style.overflow,
      behavior: html.style.scrollBehavior,
      gutter: html.style.scrollbarGutter,
    };

    const sleep = (ms: number) =>
      new Promise<void>((r) => window.setTimeout(r, ms));
    const nextFrame = () =>
      new Promise<void>((r) => requestAnimationFrame(() => r()));

    const finish = (fast = false) => {
      if (finished || cancelled) return;
      finished = true;
      cancelAnimationFrame(raf);
      if (bottomY >= 0) window.scrollTo(0, bottomY);
      setFinishing(true);
      doneTimer = window.setTimeout(
        () => {
          if (!cancelled) onDoneRef.current();
        },
        fast ? 350 : 800,
      );
    };
    skipRef.current = () => finish(true);

    const run = async () => {
      // Let the pop burst play, then scroll to the bottom.
      await sleep(650);
      if (cancelled || finished) return;

      const target = () => html.scrollHeight - window.innerHeight;
      window.scrollTo({ top: target(), behavior: "smooth" });

      const t0 = performance.now();
      let last = -1;
      let still = 0;
      while (!cancelled && !finished && performance.now() - t0 < 3000) {
        await nextFrame();
        const y = window.scrollY;
        if (Math.abs(y - target()) < 2) break;
        still = y === last ? still + 1 : 0;
        last = y;
        if (still > 10) break;
      }
      if (cancelled || finished) return;

      // Lock user scrolling. From here on only the show moves the page.
      html.style.scrollBehavior = "auto";
      html.style.scrollbarGutter = "stable";
      html.style.overflow = "hidden";
      await nextFrame();
      await nextFrame();
      if (cancelled || finished) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const footer = document.querySelector(footerSelector);
      const rawPad = footer ? footer.getBoundingClientRect().top : vh - 140;
      const padY = clamp(rawPad, vh * 0.45, vh - 4);
      const S0 = window.scrollY;
      bottomY = S0;
      const s = clamp(vh / 620, 0.8, 1.3);
      const pw = clamp(vw * 0.4, 150, 250);

      const g: Geo = {
        vw,
        vh,
        cx: vw / 2,
        padY,
        S0,
        holdY: vh * 0.42,
        s,
        w: 16 * s,
        bh: 52 * s,
        uh: 40 * s,
        pw,
        ph: pw * 0.68,
        k0: pw / 240,
      };
      setGeo(g);

      let ox = 0;
      let oy = 0;
      let lastScroll = S0;
      let restored = false;
      let n = 0;
      const start = performance.now();
      let lastNow = start;

      const tick = (now: number) => {
        if (cancelled || finished) return;
        const dt = Math.min(0.05, (now - lastNow) / 1000);
        lastNow = now;

        const tt = COUNTDOWN + (now - start) / 1000;
        tRef.current = tt;
        const ra = raRef.current;
        const s2 = stage2(tt, ra);

        // Background drifts opposite to the direction of travel.
        const sp = 520 * Math.pow(clamp01(s2.speed / 28000), 0.6);
        const h = rad(s2.heading);
        ox -= Math.sin(h) * sp * dt;
        oy += Math.cos(h) * sp * dt;

        // Scroll the page only while it can be seen. On the way back it is
        // hidden behind the sky, so it is put back once and left alone.
        if (ra !== null && tt >= ra) {
          if (!restored) {
            window.scrollTo(0, S0);
            lastScroll = S0;
            restored = true;
          }
        } else if (smooth((s2.alt - 6) / 42) < 0.995) {
          const y = scrollFor(tt, ra, S0);
          if (Math.abs(y - lastScroll) > 0.4) {
            window.scrollTo(0, y);
            lastScroll = y;
          }
        }

        setFrame({ t: tt, ox, oy });
        if ((n++ & 1) === 0) setHudT(tt); // HUD at ~30 fps

        if (ra !== null && tt - ra >= R_END) {
          finish();
          return;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    run();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.clearTimeout(doneTimer);
      html.style.overflow = prev.overflow;
      html.style.scrollBehavior = prev.behavior;
      html.style.scrollbarGutter = prev.gutter;
    };
  }, [footerSelector]);

  // Esc skips the show.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipRef.current?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!geo) return null;
  const g = geo;
  const { t, ox, oy } = frame;
  const ra = returnAt;
  const returning = ra !== null && t >= ra;
  const r = returning ? t - (ra as number) : 0;

  const s1 = stage1(t);
  const s2 = stage2(t, ra);

  /* Sky: darkens with stage 2's altitude (page fully gone ~3 s before
     separation) */
  const dark = smooth((s2.alt - 6) / 42);
  const starOp = smooth((s2.alt - 25) / 40);
  const glow = smooth((s2.alt - 20) / 45) * 0.9;
  const earthTop = g.vh * (1.02 - 0.28 * smooth(s2.alt / 300));

  /* Atmosphere on the way back: the black sky turns deep blue, then light
     blue, with clouds streaking past, and fades out just above the pad */
  const fadeEnd = 1 - smooth((3.4 - s2.alt) / 3.1);
  const atmCore = returning ? smooth((115 - s2.alt) / 60) : 0;
  const atm = atmCore * fadeEnd;
  const lowSky = atmCore * smooth((45 - s2.alt) / 38) * fadeEnd;
  const cloudMain = atm * smooth((95 - s2.alt) / 30);

  /* Split screen: stage 1 landing on the left, stage 2 on the right */
  const split =
    smooth((t - SPLIT_A) / 1.4) * (1 - smooth((t - SPLIT_B) / 1.4));
  const m = g.vw < 640 ? 12 : 20;
  const rect: Rect = {
    left: lerp(g.vw - g.pw - m, 0, split),
    top: lerp(m, 0, split),
    width: lerp(g.pw, g.vw / 2, split),
    height: lerp(g.ph, g.vh, split),
  };
  const hudSafe = g.vw < 640 ? 96 : 160;

  /* Where stage 2 is on screen */
  const gA = returning ? gAltR(s2.alt) : gAlt(s2.alt);
  const stand = returning ? g.uh / 2 : g.bh + g.uh / 2;
  const yPad = g.padY - stand;
  const bob = !returning && t > SECO ? Math.sin(t * 1.6) * 2.5 : 0;
  const yUp = yPad - (yPad - g.holdY) * gA + bob;
  const lean = returning ? gA : Math.sin(rad(Math.min(s2.rot, 90)));
  const xBase = g.cx + g.vw * 0.12 * lean;
  const xUp = lerp(xBase, g.vw * 0.75, split) + s2.lat * g.w;

  /* Booster in the main view (only until it falls out of frame) */
  const preSep = t < SEP;
  const tau = Math.max(0, t - SEP);
  const bOp = preSep ? 1 : 1 - smooth(tau / 1.5);
  const sinT = Math.sin(rad(s2.rot));
  const cosT = Math.cos(rad(s2.rot));
  const bOff =
    g.uh / 2 + g.bh / 2 + (preSep ? 0 : 150 * g.s * Math.pow(tau, 1.6));
  const bx = xUp - sinT * bOff;
  const by = yUp + cosT * bOff;
  const bRot = preSep ? s2.rot : s1.tilt;

  /* Flames */
  const flick = 1 + 0.1 * Math.sin(t * 70);
  const fl = 0.8 + 0.2 * Math.sin(t * 61);
  const bFlame = b1Flame(s1, g.bh, g.w, flick);
  const uFlame = {
    len: s2.engines > 0 ? g.uh * (0.2 + 0.8 * (s2.throttle / 100)) * flick : 0,
    width: g.w * (0.22 + 0.5 * (s2.engines / 6)),
  };

  /* Re-entry heat sits on the belly, the side touching the air */
  const hv = s2.heat * s2.wind;
  const nx = Math.cos(rad(s2.rot));
  const ny = Math.sin(rad(s2.rot));
  const bellyX = xUp + nx * g.w * 0.8;
  const bellyY = yUp + ny * g.w * 0.8;

  /* Shake: engines near the ground, heating on re-entry, landing burn */
  const ampAsc =
    t < MECO && s1.engines > 0
      ? (s1.engines / 9) *
        (t < 0 ? 1.2 : 2 * (1 - clamp01(s2.alt / 6)) + 0.4)
      : 0;
  const ampLand =
    returning && s2.throttle > 50 && s2.alt < 1.5 && !s2.landed ? 1.1 : 0;
  const amp = Math.max(ampAsc, hv * 2.4, ampLand);
  const shake = `translate(${Math.sin(t * 113) * amp}px, ${Math.cos(t * 97) * amp}px)`;

  /* Pad: it lives on the page, so it moves with the scroll */
  const scrollNow = scrollFor(t, ra, g.S0);
  const padScreen = g.padY + (g.S0 - scrollNow);
  const padVisible = padScreen < g.vh + 150;
  const ascGlow = t < MECO ? (s1.engines / 9) * (1 - clamp01(s2.alt / 8)) : 0;
  const landGlow = returning
    ? (s2.throttle / 100) * (1 - clamp01(s2.alt / 0.7))
    : 0;
  const launchGlow = Math.max(ascGlow, landGlow);
  const touchP = returning ? clamp01((r - R_LAND) / 1.1) : 0;

  const sepP = clamp01((t - SEP) / 0.7);
  const jx = xUp - sinT * (g.uh / 2);
  const jy = yUp + cosT * (g.uh / 2);

  /* Flag + overlays */
  const flagOp = smooth((t - FLAG_T) / 0.8) * (1 - smooth(r / 0.6));
  const pipOp =
    smooth((t - SEP) / 0.5) * (1 - smooth((t - PIP_END) / 0.6));
  const showReturn = t >= ORBIT_T && ra === null;
  const retOp = smooth((t - ORBIT_T) / 0.8);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] touch-none overflow-hidden transition-opacity duration-700"
      style={{
        opacity: finishing ? 0 : 1,
        pointerEvents: finishing ? "none" : "auto",
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {/* Sky */}
        <div
          className="absolute inset-0"
          style={{
            opacity: dark,
            background:
              "linear-gradient(to top,#0b1e45 0%,#050a1c 45%,#010206 100%)",
          }}
        />

        {/* Stars: two tiled layers that drift against the direction of travel */}
        {starOp > 0.01 && (
          <>
            <div className="absolute inset-0 animate-pulse">
              <Tile
                img={STAR_FAR}
                tw={TS_FAR}
                th={TS_FAR}
                W={g.vw}
                H={g.vh}
                ox={ox * 0.35}
                oy={oy * 0.35}
                opacity={starOp}
              />
            </div>
            <Tile
              img={STAR_NEAR}
              tw={TS_NEAR}
              th={TS_NEAR}
              W={g.vw}
              H={g.vh}
              ox={ox * 0.8}
              oy={oy * 0.8}
              opacity={starOp}
            />
          </>
        )}

        <div
          className="absolute inset-0"
          style={{
            opacity: glow,
            background:
              "radial-gradient(120% 55% at 50% 118%,rgba(56,189,248,.5),rgba(59,130,246,.2) 45%,transparent 70%)",
          }}
        />

        {/* Earth's curve (a wide cap: much lighter on the GPU than a full circle) */}
        <div
          className="absolute"
          style={{
            left: -g.vw * 0.7,
            top: 0,
            width: g.vw * 2.4,
            height: g.vh * 0.8,
            transform: `translate3d(0, ${earthTop}px, 0)`,
            opacity: starOp,
            borderRadius: "50% 50% 0 0 / 100% 100% 0 0",
            background:
              "radial-gradient(ellipse at 50% 0%,rgba(56,189,248,.5),rgba(30,64,175,.55) 14%,#0b1e45 40%,#020617 75%)",
            borderTop: "2px solid rgba(125,211,252,.55)",
            boxShadow: "0 -6px 24px rgba(96,165,250,.45)",
          }}
        />

        {/* Entering the atmosphere: deep blue turning light blue, with clouds */}
        {atm > 0.01 && (
          <div
            className="absolute inset-0"
            style={{
              opacity: atm,
              background:
                "linear-gradient(to bottom,#071a3d 0%,#1d57a3 50%,#7fc4f0 100%)",
            }}
          />
        )}
        {lowSky > 0.01 && (
          <div
            className="absolute inset-0"
            style={{
              opacity: lowSky,
              background: "linear-gradient(to bottom,#4f9ad8,#b6e0fa)",
            }}
          />
        )}
        <Tile
          img={CLOUD_FAR}
          tw={TC_FAR}
          th={TC_FAR}
          W={g.vw}
          H={g.vh}
          ox={ox * 0.6}
          oy={oy * 0.6}
          opacity={cloudMain * 0.5}
        />
        <Tile
          img={CLOUD_NEAR}
          tw={TC_NEAR}
          th={TC_NEAR}
          W={g.vw}
          H={g.vh}
          ox={ox * 1.1}
          oy={oy * 1.1}
          opacity={cloudMain * 0.45}
        />

        {/* Heat glow centred on the belly, not on the ship */}
        {hv > 0.02 && (
          <div
            className="absolute left-0 top-0"
            style={{
              width: 560,
              height: 560,
              marginLeft: -280,
              marginTop: -280,
              transform: `translate3d(${bellyX}px, ${bellyY}px, 0)`,
              opacity: hv * 0.6,
              background:
                "radial-gradient(circle,rgba(251,146,60,.5),transparent 60%)",
            }}
          />
        )}

        {/* Pad, landing marker, ignition glow */}
        {padVisible && (
          <>
            <div
              className="absolute"
              style={{
                left: g.cx - 140,
                top: padScreen - 90,
                width: 280,
                height: 100,
                opacity: launchGlow,
                background:
                  "radial-gradient(ellipse at 50% 100%,rgba(251,146,60,.8),transparent 70%)",
              }}
            />
            <div
              className="absolute rounded bg-zinc-400"
              style={{
                left: g.cx - 48 * g.s,
                top: padScreen - 1,
                width: 96 * g.s,
                height: 3,
              }}
            />
            {returning && !s2.landed && r > 20 && (
              <div
                className="absolute rounded-[50%] border border-cyan-400"
                style={{
                  left: g.cx - 55 * g.s,
                  top: padScreen - 6 * g.s,
                  width: 110 * g.s,
                  height: 12 * g.s,
                  opacity: 0.35 + 0.25 * Math.sin(t * 4),
                }}
              />
            )}
            {touchP > 0 && touchP < 1 && (
              <div
                className="absolute rounded-[50%] border-2 border-emerald-400"
                style={{
                  left: g.cx - 55 * g.s,
                  top: padScreen - 6 * g.s,
                  width: 110 * g.s,
                  height: 12 * g.s,
                  opacity: 1 - touchP,
                  transform: `scale(${1 + touchP * 3})`,
                }}
              />
            )}
            <Puffs tm={t} list={PUFFS} cx={g.cx} y={padScreen} s={g.s} />
            {returning && (
              <Puffs
                tm={r - (R_FLIP_END + 0.8)}
                list={LAND_PUFFS}
                cx={g.cx}
                y={padScreen}
                s={g.s}
              />
            )}
          </>
        )}

        {/* Separation flash */}
        {sepP > 0 && sepP < 1 && (
          <span
            className="absolute rounded-full border-2 border-white"
            style={{
              left: jx - (20 + sepP * 90) / 2,
              top: jy - (20 + sepP * 90) / 2,
              width: 20 + sepP * 90,
              height: 20 + sepP * 90,
              opacity: 1 - sepP,
            }}
          />
        )}

        {/* Stage 1 landing: little window, then the left half of a split screen */}
        {pipOp > 0.01 && (
          <Pip
            t={t}
            s1={s1}
            rect={rect}
            split={split}
            hudSafe={hudSafe}
            op={pipOp}
            k0={g.k0}
            gs={g.s}
          />
        )}

        {/* HUD (never changes, also during the split) */}
        <Hud t={hudT} ra={ra ?? -1} />

        {/* Rocket */}
        <div className="absolute inset-0 z-30" style={{ transform: shake }}>
          {bOp > 0.01 && (
            <div style={{ ...pose(bx, by, bRot, g.w, g.bh), opacity: bOp }}>
              <BoosterBody d={g} legs={0} flame={bFlame} />
            </div>
          )}
          <div style={pose(xUp, yUp, s2.rot, g.w, g.uh)}>
            <UpperBody
              d={g}
              flame={uFlame}
              heat={hv}
              rcs={s2.rcs}
              fl={fl}
            />
          </div>

          {/* Flag planted on the ship's back while it sits in orbit */}
          {flagOp > 0.02 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                transform: `translate(${xUp}px, ${yUp - g.w * 0.45}px)`,
              }}
            >
              <Flag t={t} s={g.s} op={flagOp} />
            </div>
          )}
        </div>

        {/* Countdown / liftoff text */}
        {t < 1.4 && (
          <div
            className="absolute inset-x-0 top-[20%] z-40 text-center font-mono font-semibold text-white"
            style={{
              textShadow: "0 2px 20px rgba(0,0,0,.75)",
              fontSize: t < 0 ? 84 : 40,
              letterSpacing: t < 0 ? 0 : "0.3em",
              opacity: t < 0 ? 1 : 1 - smooth(t / 1.4),
            }}
          >
            {t < 0 ? Math.ceil(-t) : "LIFTOFF"}
          </div>
        )}

        {s2.landed && (
          <div
            className="absolute inset-x-0 top-[18%] z-40 text-center font-mono text-xs tracking-[0.35em] text-emerald-300 sm:text-sm"
            style={{
              opacity: smooth((r - R_LAND) / 0.6),
              textShadow: "0 2px 14px rgba(0,0,0,.7)",
            }}
          >
            STAGE 2 RECOVERED
          </div>
        )}
      </div>

      {/* Buttons */}
      <button
        type="button"
        onClick={() => skipRef.current?.()}
        className="absolute left-1/2 top-3 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/65 px-3 py-1.5 text-xs text-white backdrop-blur-sm transition-colors hover:bg-black/85 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:top-5"
      >
        <X className="h-3 w-3" aria-hidden="true" />
        {showReturn ? "Close" : "Skip"}
      </button>

      {showReturn && (
        <div
          className="absolute inset-x-0 bottom-44 z-50 flex flex-col items-center gap-2 sm:bottom-60"
          style={{
            opacity: retOp,
            transform: `translateY(${(1 - retOp) * 12}px)`,
          }}
        >
          <span
            className="font-mono text-[10px] tracking-[0.25em] text-sky-300 sm:text-xs"
            style={{ textShadow: "0 1px 10px rgba(0,0,0,.8)" }}
          >
            ORBIT ACHIEVED · 420 KM
          </span>
          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-ping rounded-full bg-white/50"
            />
            <button
              type="button"
              onClick={startReturn}
              className="relative flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 shadow-lg transition-transform hover:scale-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            >
              <ArrowDown className="h-4 w-4" aria-hidden="true" />
              Return to Earth
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}