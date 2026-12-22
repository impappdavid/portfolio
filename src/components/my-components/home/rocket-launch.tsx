"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, X } from "lucide-react";
import {
  COUNTDOWN,
  FLAG_T,
  MECO,
  ORBIT_T,
  PIP_END,
  R_END,
  R_FLIP_END,
  R_LAND,
  SECO,
  SEP,
  SPLIT_A,
  SPLIT_B,
  clamp,
  clamp01,
  gAlt,
  gAltR,
  lerp,
  rad,
  scrollFor,
  smooth,
  stage1,
  stage2,
} from "./rocket/data";
import {
  BoosterBody,
  CLOUD_FAR,
  CLOUD_NEAR,
  Flag,
  GRAIN_DARK,
  GRAIN_LIGHT,
  LAND_PUFFS,
  PUFFS,
  Puffs,
  RocketDefs,
  STAR_FAR,
  STAR_NEAR,
  TC_FAR,
  TC_NEAR,
  TS_FAR,
  TS_NEAR,
  Tile,
  UpperBody,
  b1Flame,
  hand,
  paletteVars,
  pose,
  useIsDark,
} from "./rocket/sketch";
import type { Dim } from "./rocket/sketch";
import { Hud, Chip } from "./rocket/hud";
import { Pip } from "./rocket/pip";
import type { Rect } from "./rocket/pip";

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

// Hatching that makes a flat colour look like pencil shading.
const HATCH = "repeating-linear-gradient(115deg,rgba(30,40,50,.07) 0 1px,transparent 1px 7px)";
const OUTLINE = "2px 2px 0 var(--rl-paper),-2px -2px 0 var(--rl-paper),2px -2px 0 var(--rl-paper),-2px 2px 0 var(--rl-paper)";

export default function RocketLaunch({
  onDone,
  footerSelector = "footer",
}: {
  onDone: () => void;
  footerSelector?: string;
}) {
  const dark = useIsDark();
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

    const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
    const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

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
  const ph = Math.floor(t * 12); // flames and plasma "boil" about 12 times a second

  /* Sky: darkens with stage 2's altitude (page fully gone ~3 s before
     separation) */
  const darkSky = smooth((s2.alt - 6) / 42);
  const starOp = smooth((s2.alt - 25) / 40);
  const glow = smooth((s2.alt - 20) / 45) * 0.9;
  const earthTop = g.vh * (1.02 - 0.28 * smooth(s2.alt / 300));

  /* Atmosphere on the way back: the chalkboard sky turns into a pencil-blue
     one, with clouds streaking past, and fades out just above the pad */
  const fadeEnd = 1 - smooth((3.4 - s2.alt) / 3.1);
  const atmCore = returning ? smooth((115 - s2.alt) / 60) : 0;
  const atm = atmCore * fadeEnd;
  const lowSky = atmCore * smooth((45 - s2.alt) / 38) * fadeEnd;
  const cloudMain = atm * smooth((95 - s2.alt) / 30);

  /* Split screen: stage 1 landing on the left, stage 2 on the right */
  const split = smooth((t - SPLIT_A) / 1.4) * (1 - smooth((t - SPLIT_B) / 1.4));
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
  const bOff = g.uh / 2 + g.bh / 2 + (preSep ? 0 : 150 * g.s * Math.pow(tau, 1.6));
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
      ? (s1.engines / 9) * (t < 0 ? 1.2 : 2 * (1 - clamp01(s2.alt / 6)) + 0.4)
      : 0;
  const ampLand = returning && s2.throttle > 50 && s2.alt < 1.5 && !s2.landed ? 1.1 : 0;
  const amp = Math.max(ampAsc, hv * 2.4, ampLand);
  const shake = `translate(${Math.sin(t * 113) * amp}px, ${Math.cos(t * 97) * amp}px)`;

  /* Pad: it lives on the page, so it moves with the scroll */
  const scrollNow = scrollFor(t, ra, g.S0);
  const padScreen = g.padY + (g.S0 - scrollNow);
  const padVisible = padScreen < g.vh + 150;
  const ascGlow = t < MECO ? (s1.engines / 9) * (1 - clamp01(s2.alt / 8)) : 0;
  const landGlow = returning ? (s2.throttle / 100) * (1 - clamp01(s2.alt / 0.7)) : 0;
  const launchGlow = Math.max(ascGlow, landGlow);
  const touchP = returning ? clamp01((r - R_LAND) / 1.1) : 0;

  const sepP = clamp01((t - SEP) / 0.7);
  const jx = xUp - sinT * (g.uh / 2);
  const jy = yUp + cosT * (g.uh / 2);

  /* Flag + overlays */
  const flagOp = smooth((t - FLAG_T) / 0.8) * (1 - smooth(r / 0.6));
  const pipOp = smooth((t - SEP) / 0.5) * (1 - smooth((t - PIP_END) / 0.6));
  const showReturn = t >= ORBIT_T && ra === null;
  const retOp = smooth((t - ORBIT_T) / 0.8);

  return createPortal(
    <div
      className="fixed inset-0 z-[90] touch-none overflow-hidden transition-opacity duration-700"
      style={{
        ...paletteVars(dark),
        opacity: finishing ? 0 : 1,
        pointerEvents: finishing ? "none" : "auto",
      }}
    >
      <RocketDefs />

      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {/* Night sky: a chalkboard that gets darker with height */}
        <div
          className="absolute inset-0"
          style={{
            opacity: darkSky,
            background: "linear-gradient(to top,#2b2823 0%,#1b1a17 45%,#100f0e 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{ opacity: 0.14 * darkSky, backgroundImage: GRAIN_LIGHT, backgroundSize: "260px 260px" }}
        />

        {/* Stars: two tiled layers that drift against the direction of travel */}
        {starOp > 0.01 && (
          <>
            <div className="absolute inset-0 animate-pulse">
              <Tile img={STAR_FAR} tw={TS_FAR} th={TS_FAR} W={g.vw} H={g.vh} ox={ox * 0.35} oy={oy * 0.35} opacity={starOp} />
            </div>
            <Tile img={STAR_NEAR} tw={TS_NEAR} th={TS_NEAR} W={g.vw} H={g.vh} ox={ox * 0.8} oy={oy * 0.8} opacity={starOp} />
          </>
        )}

        {/* Warm chalk glow along the horizon */}
        <div
          className="absolute inset-0"
          style={{
            opacity: glow,
            background:
              "radial-gradient(120% 55% at 50% 118%,rgba(255,226,170,.38),rgba(255,226,170,.12) 45%,transparent 70%)",
          }}
        />

        {/* Earth's curve (a wide cap: much lighter on the GPU than a full circle), shaded with pencil lines */}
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
              "repeating-linear-gradient(120deg,rgba(244,240,228,.17) 0 1.5px,transparent 1.5px 9px),radial-gradient(ellipse at 50% 0%,#4a453b,#26241f 40%,#12110f 78%)",
            borderTop: "3px solid rgba(244,240,228,.78)",
            boxShadow: "0 -6px 22px rgba(255,226,170,.22)",
          }}
        />

        {/* Entering the atmosphere: the chalkboard turns into a pencil-blue sky, with clouds */}
        {atm > 0.01 && (
          <div
            className="absolute inset-0"
            style={{
              opacity: atm,
              background: `${HATCH},linear-gradient(to bottom,#22292f 0%,#6a879d 50%,#cddde7 100%)`,
            }}
          />
        )}
        {lowSky > 0.01 && (
          <div
            className="absolute inset-0"
            style={{
              opacity: lowSky,
              background: `${HATCH},linear-gradient(to bottom,#a6c5d9,#eceee3)`,
            }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{ opacity: 0.12 * atm, backgroundImage: GRAIN_DARK, backgroundSize: "260px 260px" }}
        />
        <Tile img={CLOUD_FAR} tw={TC_FAR} th={TC_FAR} W={g.vw} H={g.vh} ox={ox * 0.6} oy={oy * 0.6} opacity={cloudMain * 0.7} />
        <Tile img={CLOUD_NEAR} tw={TC_NEAR} th={TC_NEAR} W={g.vw} H={g.vh} ox={ox * 1.1} oy={oy * 1.1} opacity={cloudMain * 0.65} />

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
              background: "radial-gradient(circle,rgba(251,146,60,.5),transparent 60%)",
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
                background: "radial-gradient(ellipse at 50% 100%,rgba(251,146,60,.8),transparent 70%)",
              }}
            />
            {/* the pad: a thick pencil line with hatching under it */}
            <div
              className="absolute"
              style={{
                left: g.cx - 62 * g.s,
                top: padScreen - 1,
                width: 124 * g.s,
                height: 3,
                borderRadius: 2,
                background: "var(--rl-ink)",
                filter: "url(#rl-wpx)",
              }}
            />
            <div
              className="absolute"
              style={{
                left: g.cx - 62 * g.s,
                top: padScreen + 3,
                width: 124 * g.s,
                height: 12,
                opacity: 0.75,
                backgroundImage:
                  "repeating-linear-gradient(135deg,color-mix(in srgb,var(--rl-ink) 60%,transparent) 0 1.4px,transparent 1.4px 7px)",
              }}
            />
            {returning && !s2.landed && r > 20 && (
              <div
                className="absolute rounded-[50%]"
                style={{
                  left: g.cx - 55 * g.s,
                  top: padScreen - 6 * g.s,
                  width: 110 * g.s,
                  height: 12 * g.s,
                  border: "1.8px dashed var(--rl-acc)",
                  opacity: 0.5 + 0.35 * Math.sin(t * 4),
                }}
              />
            )}
            {touchP > 0 && touchP < 1 && (
              <div
                className="absolute rounded-[50%]"
                style={{
                  left: g.cx - 55 * g.s,
                  top: padScreen - 6 * g.s,
                  width: 110 * g.s,
                  height: 12 * g.s,
                  border: "2px dashed #16a34a",
                  opacity: 1 - touchP,
                  transform: `scale(${1 + touchP * 3})`,
                }}
              />
            )}
            <Puffs tm={t} list={PUFFS} cx={g.cx} y={padScreen} s={g.s} />
            {returning && (
              <Puffs tm={r - (R_FLIP_END + 0.8)} list={LAND_PUFFS} cx={g.cx} y={padScreen} s={g.s} />
            )}
          </>
        )}

        {/* Separation flash: a pencil ring */}
        {sepP > 0 && sepP < 1 && (
          <span
            className="absolute rounded-[48%_52%_50%_50%/52%_48%_52%_48%]"
            style={{
              left: jx - (20 + sepP * 90) / 2,
              top: jy - (20 + sepP * 90) / 2,
              width: 20 + sepP * 90,
              height: 20 + sepP * 90,
              border: "2.4px solid #f4f0e4",
              boxShadow: "0 0 0 1px rgba(28,27,25,.55)",
              transform: `rotate(${sepP * 90}deg)`,
              opacity: 1 - sepP,
            }}
          />
        )}

        {/* Stage 1 landing: little window, then the left half of a split screen */}
        {pipOp > 0.01 && (
          <Pip t={t} s1={s1} rect={rect} split={split} hudSafe={hudSafe} op={pipOp} k0={g.k0} gs={g.s} />
        )}

        {/* HUD (never changes, also during the split) */}
        <Hud t={hudT} ra={ra ?? -1} />

        {/* Rocket */}
        <div className="absolute inset-0 z-30" style={{ transform: shake }}>
          {bOp > 0.01 && (
            <div style={{ ...pose(bx, by, bRot, g.w, g.bh), opacity: bOp }}>
              <BoosterBody d={g} legs={0} flame={bFlame} ph={ph} />
            </div>
          )}
          <div style={pose(xUp, yUp, s2.rot, g.w, g.uh)}>
            <UpperBody d={g} flame={uFlame} heat={hv} rcs={s2.rcs} fl={fl} ph={ph} />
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
            className={`${hand.className} absolute inset-x-0 top-[20%] z-40 text-center font-bold`}
            style={{
              color: "var(--rl-ink)",
              textShadow: OUTLINE,
              fontSize: t < 0 ? 130 : 70,
              letterSpacing: t < 0 ? 0 : "0.12em",
              lineHeight: 1,
              opacity: t < 0 ? 1 : 1 - smooth(t / 1.4),
            }}
          >
            {t < 0 ? Math.ceil(-t) : "liftoff!"}
          </div>
        )}

        {s2.landed && (
          <div
            className="absolute inset-x-0 top-[16%] z-40 flex justify-center"
            style={{ opacity: smooth((r - R_LAND) / 0.6) }}
          >
            <Chip className="px-4 py-0.5 text-2xl sm:text-4xl" style={{ borderColor: "#16a34a", color: "#15803d" }}>
              stage 2 recovered ✓
            </Chip>
          </div>
        )}
      </div>

      {/* Buttons */}
      <button
        type="button"
        onClick={() => skipRef.current?.()}
        className="absolute left-1/2 top-3 z-50 -translate-x-1/2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:top-5"
      >
        <Chip className="flex items-center gap-1 px-3 py-0.5 text-base transition-transform hover:scale-105 sm:text-xl">
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {showReturn ? "close" : "skip"}
        </Chip>
      </button>

      {showReturn && (
        <div
          className="absolute inset-x-0 bottom-44 z-50 flex flex-col items-center gap-2 sm:bottom-60"
          style={{
            opacity: retOp,
            transform: `translateY(${(1 - retOp) * 12}px)`,
          }}
        >
          <Chip className="px-3 py-0.5 text-lg sm:text-2xl">orbit achieved · 420 km</Chip>
          <div className="relative">
            <span
              aria-hidden="true"
              className="absolute inset-0 animate-ping rounded-full"
              style={{ background: "color-mix(in srgb, var(--rl-acc) 45%, transparent)" }}
            />
            <button
              type="button"
              onClick={startReturn}
              className="group relative cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <span
                aria-hidden="true"
                className="absolute inset-0 rounded-full transition-transform group-hover:scale-105"
                style={{
                  filter: "url(#rl-wpx)",
                  border: "2px solid var(--rl-ink)",
                  background: "var(--rl-card)",
                  boxShadow: "3px 3px 0 0 color-mix(in srgb, var(--rl-ink) 25%, transparent)",
                }}
              />
              <span
                className={`${hand.className} relative flex items-center gap-2 px-5 py-1.5 text-xl font-bold transition-transform group-hover:scale-105 sm:text-2xl`}
                style={{ color: "var(--rl-ink)" }}
              >
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
                return to earth
              </span>
            </button>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}