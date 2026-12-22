/* Flight data, timeline and state. No drawing in this file: it is your original logic. */

/* -------------------------------------------------------------------------- */
/*  Timeline (seconds). Tweak these to change the pacing.                     */
/* -------------------------------------------------------------------------- */

export const COUNTDOWN = -3;
export const MECO = 11.2; // main engine cutoff
export const SEP = 12.0; // stage separation (the page is already gone ~3 s earlier)
export const LB_A = 31.2; // booster landing burn starts
export const LAND1 = 35.8; // booster touches down
export const SECO = 36.5; // second stage engine cutoff (orbit)
export const FLAG_T = SECO + 0.6; // flag pops up
export const SPLIT_A = LAND1 - 8.5; // split screen starts opening
export const SPLIT_B = LAND1 + 2.6; // split screen starts closing
export const PIP_END = LAND1 + 6.4; // the little stage 1 window fades out
export const ORBIT_T = 40; // the Return button appears
export const R_FLIP = 26.1; // seconds after Return: landing flip starts (~1 km)
export const R_FLIP_END = 28.6; // ship is vertical again
export const R_LAND = 33; // touchdown, seconds after pressing Return
export const R_END = R_LAND + 3.4; // overlay fades out
export const CLOCK = 13.85; // mission clock speed, so separation reads T+00:02:46
export const MISSION = "ORBIT-1";

// Funny flag texts, they rotate every few seconds. Keep them short.
export const FLAG_MSG = ["I DID IT!!", "MOM, LOOK!", "NO TRAFFIC!", "SPACE: DONE ✓"];

/* -------------------------------------------------------------------------- */
/*  Math helpers                                                              */
/* -------------------------------------------------------------------------- */

export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const clamp01 = (n: number) => clamp(n, 0, 1);
export const smooth = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
export const rad = (d: number) => (d * Math.PI) / 180;
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
// Rises over `r` seconds after `a`, falls over `r` seconds before `b`.
export const pulse = (t: number, a: number, b: number, r = 0.25) =>
  smooth((t - a) / r) * (1 - smooth((t - (b - r)) / r));
export const mix = (a: number[], b: number[], k: number) =>
  a.map((v, i) => Math.round(v + (b[i] - v) * k));
export const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`;
// Second derivative (numerical), used to fire thrusters when the attitude
// changes quickly.
export const accOf = (fn: (t: number) => number, t: number, h = 0.06) =>
  (fn(t + h) - 2 * fn(t) + fn(t - h)) / (h * h);

// Altitude (km) to a 0..1 screen fraction. Log scales keep the slow parts
// (the last metres) readable while the whole climb still fits on screen.
export const gAlt = (a: number) =>
  clamp01(Math.log(1 + Math.max(0, a) / 1.5) / Math.log(1 + 420 / 1.5));
// Return trip: much finer near the ground so the hover is visible.
export const gAltR = (a: number) =>
  clamp01(Math.log(1 + Math.max(0, a) / 0.05) / Math.log(1 + 420 / 0.05));

type Key = [number, number][];

// Smooth curve through keyframes (monotone cubic, so no overshoot).
export function curve(points: Key) {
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

export const ALT1 = curve([
  [0, 0], [1, 0.05], [2, 0.8], [3.5, 4], [5, 12], [7, 26], [9, 48],
  [10.5, 62], [12, 74.3], [13.5, 83], [15, 90], [17, 95], [18.8, 96.5],
  [20.5, 92], [22.5, 80], [24.5, 62], [26.5, 40], [28.3, 22], [29.8, 11],
  [31, 5.2], [32, 2.4], [32.9, 1.0], [33.5, 0.5], [34.0, 0.24],
  [34.5, 0.1], [35.0, 0.035], [35.4, 0.01], [35.8, 0],
]);
export const SPEED1 = curve([
  [0, 0], [1, 10], [2, 60], [3.5, 330], [5, 900], [7, 2300], [9, 4600],
  [11, 6800], [12, 7810], [13.4, 7600], [15, 6000], [16.5, 3300],
  [18.5, 1700], [20.5, 1750], [22, 2300], [23.2, 2500], [25, 1500],
  [26.5, 1050], [28, 800], [29.8, 540], [31, 340], [32, 190], [32.9, 100],
  [33.5, 55], [34, 28], [34.5, 14], [35, 6], [35.8, 0],
]);
export const FUEL1 = curve([
  [-3, 100], [-1.2, 100], [11.2, 27], [12, 26], [14.5, 26], [16.5, 19],
  [22, 19], [25.2, 11], [31, 11], [35.8, 5.5],
]);
// G-force while the two stages fly together (scripted, not simulated).
export const G1 = curve([
  [-3, 1], [-1.2, 1], [-0.3, 1.1], [0.8, 1.3], [3, 1.55], [6, 1.8],
  [8.2, 2.3], [10, 3.1], [11.1, 3.5], [11.5, 0.3], [12, 0],
]);
// Degrees clockwise from vertical. Negative = nose swung to the left.
export const TILT1B = curve([
  [0, 0], [2, 0], [5, 1.5], [8, 4], [11, 8], [12, 11], [12.6, 14],
  [14.7, -110], [17, -114], [20.2, -114], [22.4, -8], [24, 0], [40, 0],
]);

// Final approach: the booster arrives off-centre and steers back onto the
// deck, leaning into each correction. Units: px at scale 1 (see Pip).
export const XO0 = 58;
export const TC = 30.6; // steering starts
export const XO = (t: number) => {
  if (t < TC) return XO0;
  const k = (t - TC) / (LAND1 - TC);
  const main = XO0 * (1 - smooth(k / 0.82));
  const wob = 8 * Math.sin(2.1 * (t - TC)) * (1 - smooth(k * 1.1));
  return main + wob;
};
export const ctlTilt = (t: number) => {
  if (t < TC - 0.2 || t > LAND1) return 0;
  const on = smooth((t - TC + 0.2) / 0.6);
  const off = 1 - smooth((t - (LAND1 - 0.9)) / 0.7);
  return (
    (clamp(accOf(XO, t) * 0.2, -12, 12) + Math.sin(t * 3.3) * 0.7) * on * off
  );
};
export const TILT1 = (t: number) => TILT1B(Math.max(t, 0)) + ctlTilt(t);

// Cold-gas thrusters on the booster: fire when its attitude changes fast.
export const rcs1 = (t: number) => {
  if (t < SEP + 0.2 || t > LAND1) return 0;
  const a = accOf(TILT1, t, 0.08);
  return Math.sign(a) * clamp((Math.abs(a) - 6) / 30, 0, 1);
};

export const ALT2 = curve([
  [0, 0], [1, 0.05], [2, 0.8], [3.5, 4], [5, 12], [7, 26], [9, 48],
  [10.5, 62], [12, 74.3], [13.5, 87], [15, 100], [18, 142], [22, 207],
  [26, 277], [30, 345], [34, 397], [37, 416], [39, 420],
]);
export const SPEED2 = curve([
  [0, 0], [1, 10], [2, 60], [3.5, 330], [5, 900], [7, 2300], [9, 4600],
  [11, 6800], [12, 7810], [13.5, 8600], [16, 10800], [20, 14500],
  [24, 19000], [28, 23000], [32, 26200], [35, 27400], [37, 27600],
  [39, 27600],
]);
export const FUEL2 = curve([[-3, 100], [12, 100], [36.5, 8], [39, 8]]);
export const TILT2 = curve([
  [0, 0], [2, 0], [5, 1.5], [8, 4], [11, 8], [12, 11], [13.5, 22],
  [16, 36], [20, 52], [25, 66], [30, 80], [34, 88], [38, 90], [40, 90],
]);

// Stage 2 coming back: deorbit burn, 45° entry, flip at ~1 km, hover.
export const ALT_R = curve([
  [0, 420], [2.5, 420], [8, 404], [10, 385], [13, 255], [16, 140],
  [18, 92], [20, 52], [22, 24], [23.5, 11], [25, 3.6], [26.1, 1.35],
  [27.2, 0.62], [28.6, 0.34], [30, 0.16], [31.2, 0.1], [32.3, 0.095],
  [33, 0],
]);
export const SPEED_R = curve([
  [0, 27600], [2.5, 27600], [8, 25900], [10, 25400], [13, 23000],
  [16, 15500], [18, 8800], [20, 3600], [22, 1500], [23.5, 700],
  [25, 420], [26.1, 380], [27.2, 250], [28.6, 120], [30, 60],
  [31.2, 18], [32.3, 10], [33, 3],
]);
export const FUEL_R = curve([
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
export const streakAt = (t: number) => {
  const f = clamp(t, 0, 69.9) / ST_DT;
  const i = Math.floor(f);
  return STREAK[i] + (STREAK[i + 1] - STREAK[i]) * (f - i);
};

/* -------------------------------------------------------------------------- */
/*  Vehicle state                                                             */
/* -------------------------------------------------------------------------- */

export type S1 = {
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

export function stage1(t: number): S1 {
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

export type S2 = {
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

export function stage2(t: number, ra: number | null): S2 {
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
export function scrollFor(t: number, ra: number | null, S0: number) {
  if (ra !== null && t >= ra) return S0;
  return S0 * (1 - smooth((t - 1) / 10));
}

/* -------------------------------------------------------------------------- */
/*  Timeline events + clock                                                   */
/* -------------------------------------------------------------------------- */

export const EVENTS: [number, string][] = [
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
export const RETURN_EVENTS: [number, string][] = [
  [0, "RETURN"],
  [2.8, "DEORBIT"],
  [11, "ENTRY"],
  [17, "MAX HEAT"],
  [R_FLIP, "FLIP"],
  [R_LAND - 2, "HOVER"],
  [R_LAND, "TOUCHDOWN"],
];

export const fmtClock = (t: number) => {
  const s = t < 0 ? Math.ceil(-t) : Math.floor(t * CLOCK);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return [hh, mm, ss].map((n) => String(n).padStart(2, "0")).join(":");
};

export const s1Caption = (t: number) =>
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

export const fmtAlt = (a: number) => (a < 10 ? a.toFixed(2) : a.toFixed(1));

// Angle away from vertical, 0..180.
export const tiltDev = (rot: number) => {
  const dev = ((rot % 360) + 360) % 360;
  return dev > 180 ? 360 - dev : dev;
};
export const degShow = (n: number) => `${Math.round(Math.abs(n) % 360)}°`;

export const rng = (seed: number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};