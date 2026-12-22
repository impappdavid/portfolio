"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Caveat } from "next/font/google";
import { animate, useReducedMotion } from "framer-motion";
import { markInAppNav } from "@/lib/nav-history";

const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: "700" });

/* -------------------------------------------------------------------------- */
/*  Tweak these (all in milliseconds)                                         */
/* -------------------------------------------------------------------------- */

const SHUT_MS = 420; // the two paper halves slam shut along the line
const FALL_START = 300; // the stickmen start falling this long after the click
const FALL_DUR = 360; // how long the fall takes
const STAGGER = 70; // the right one drops a moment later
const DRAW_MS = 240; // they bring their swords down
const BEAT = 440; // one sword exchange
const MIN_FIGHT_MS = 1750; // never open sooner than this after the click
const SLASH_MS = 280; // the winner's final slash
const REVEAL_MS = 650; // the halves slide apart
const WAIT_MAX_MS = 6000; // open anyway if the new route never arrives
const READY_MAX_MS = 1500; // max extra wait for fonts / visible images
const SPARK = "#f59e0b"; // the only colour: sparks when the swords hit

type Ease = [number, number, number, number] | "easeIn" | "easeOut" | "linear";
const EASE_SHUT: Ease = [0.4, 0, 0.2, 1];
const EASE_OPEN: Ease = [0.6, 0, 0.2, 1];

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

/** Lets any code start a transition: goWithTransition("/") */
export function goWithTransition(href: string) {
  window.dispatchEvent(new CustomEvent("page-transition", { detail: href }));
}

/** Run ANY navigation (router.back(), goBackOrHome(router), ...) inside the
 *  transition: the screen closes first, then `action` runs. */
export function runWithTransition(action: () => void) {
  window.dispatchEvent(new CustomEvent("page-transition", { detail: action }));
}

/* -------------------------------------------------------------------------- */
/*  CSS                                                                       */
/* -------------------------------------------------------------------------- */

const CSS = `
.pt-portal{position:fixed;inset:0;z-index:2147483000;overflow:hidden;
  visibility:hidden;pointer-events:none;cursor:default;contain:layout paint style}
.pt-portal.on{visibility:visible}
.pt-portal.on.block{pointer-events:auto}
.pt-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.pt-ink{fill:none;stroke:var(--pt-ink,#111);stroke-linecap:round;stroke-linejoin:round}
.pt-paper{fill:var(--pt-paper,#fff);stroke:none}
.pt-pi{fill:var(--pt-paper,#fff);stroke:var(--pt-ink,#111);stroke-linecap:round;stroke-linejoin:round}
.pt-note-wrap{position:absolute;left:0;right:0;top:var(--pt-cap-top,62%);display:flex;
  justify-content:center;transform:translateY(-50%);animation:pt-note .4s ease both}
.pt-note{font-size:2rem;line-height:1.1;padding:.05em .7em .15em;border-radius:999px;
  color:var(--pt-ink,#111);background:var(--pt-paper,#fff)}
@keyframes pt-note{from{opacity:0}to{opacity:1}}
html.sketch-cursor.pt-active,html.sketch-cursor.pt-active *{cursor:default!important}
`;

/* -------------------------------------------------------------------------- */
/*  Small helpers                                                             */
/* -------------------------------------------------------------------------- */

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const easeOutCubic = (u: number) => 1 - Math.pow(1 - u, 3);
const easeIn = (u: number) => u * u;
const smooth = (u: number) => u * u * (3 - 2 * u);
const RAD = Math.PI / 180;

type V = [number, number];
const mid = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const mix = (a: V, b: V, t: number): V => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

type Phase = "idle" | "covering" | "covered" | "revealing";
type Controls = { stop: () => void };
type Key = "p" | "sl" | "r";

export default function PageTransition() {
  const reduce = useReducedMotion();
  const router = useRouter();
  const pathname = usePathname();

  const [captionOn, setCaptionOn] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const api = useRef<{ onPath: () => void } | null>(null);
  const prevPath = useRef(pathname);

  // The route changed. Runs BEFORE the browser paints the new page, so the
  // screen can already be closed over it (this is what stops flashes on back/forward).
  useIsoLayoutEffect(() => {
    if (prevPath.current === pathname) return;
    prevPath.current = pathname;
    markInAppNav();
    api.current?.onPath();
  }, [pathname]);

  useEffect(() => {
    // Reduced motion: plain, instant navigation. No overlay at all.
    if (reduce) {
      const onGo = (e: Event) => {
        const d = (e as CustomEvent<string | (() => void)>).detail;
        if (typeof d === "function") d();
        else router.push(d);
      };
      window.addEventListener("page-transition", onGo);
      return () => window.removeEventListener("page-transition", onGo);
    }

    const wrap = wrapRef.current;
    if (!wrap) return;
    const q = <T extends Element>(k: string) => wrap.querySelector(`[data-k="${k}"]`) as T;
    const rect = q<SVGRectElement>("rect");
    const topG = q<SVGGElement>("top");
    const botG = q<SVGGElement>("bot");
    const fightG = q<SVGGElement>("fight");
    const topPoly = q<SVGPathElement>("topPoly");
    const topA = q<SVGPathElement>("topA");
    const topB = q<SVGPathElement>("topB");
    const botPoly = q<SVGPathElement>("botPoly");
    const botA = q<SVGPathElement>("botA");
    const botB = q<SVGPathElement>("botB");
    const hatch = q<SVGPathElement>("hatch");
    const trail = q<SVGPathElement>("trail");
    const spark = q<SVGGElement>("spark");
    const fighters = [0, 1].map((i) => {
      const g = wrap.querySelector(`[data-fighter="${i}"]`) as SVGGElement;
      return {
        b0: g.children[0] as SVGPathElement,
        b1: g.children[1] as SVGPathElement,
        s0: g.children[2] as SVGPathElement,
        s1: g.children[3] as SVGPathElement,
        head: g.children[4] as SVGCircleElement,
        dust: g.children[5] as SVGPathElement,
      };
    });
    if (!rect || !topG || !botG || !fightG || !topPoly || !botPoly || !trail || !spark) return;

    const root = document.documentElement;

    const s = {
      phase: "idle" as Phase,
      p: 0, // the two halves: 0 = open, 1 = shut
      sl: 0, // the final slash 0..1
      r: 0, // the halves sliding apart 0..1
      tok: { p: 0, sl: 0, r: 0 } as Record<Key, number>,
      anims: { p: null, sl: null, r: null } as Record<Key, Controls | null>,
      readyTok: 0,
      target: null as string | (() => void) | null,
      navigated: false,
      arrived: false,
      coveredAt: 0,
      waitTimer: 0,
      capTimer: 0,
      raf: 0,
      t0: 0, // when the click happened (the fighters' clock)
      w: 0,
      h: 0,
      cx: 0,
      cy: 0,
      S: 90, // stickman height in px
      d: 58, // half the distance between the fighters
      lw: 5,
      winner: 0 as 0 | 1,
      baseAlpha: [55, 55],
      slFrom: [55, 55],
      locked: false,
    };

    /* ------------------------------ scroll lock ----------------------------- */
    let prevOverflow = "";
    let prevPad = "";
    const stopEvt = (e: Event) => e.preventDefault();
    const scrollKeys = new Set([" ", "PageUp", "PageDown", "Home", "End", "ArrowUp", "ArrowDown"]);
    const onKey = (e: KeyboardEvent) => {
      if (scrollKeys.has(e.key)) e.preventDefault();
    };
    const lock = () => {
      if (s.locked) return;
      s.locked = true;
      const before = root.clientWidth;
      prevOverflow = root.style.overflow;
      prevPad = document.body.style.paddingRight;
      root.style.overflow = "hidden";
      const gap = root.clientWidth - before; // scrollbar width that just vanished
      if (gap > 0) {
        const base = parseFloat(getComputedStyle(document.body).paddingRight) || 0;
        document.body.style.paddingRight = `${base + gap}px`;
      }
      window.addEventListener("wheel", stopEvt, { passive: false });
      window.addEventListener("touchmove", stopEvt, { passive: false });
      window.addEventListener("keydown", onKey);
    };
    const unlock = () => {
      if (!s.locked) return;
      s.locked = false;
      root.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPad;
      window.removeEventListener("wheel", stopEvt);
      window.removeEventListener("touchmove", stopEvt);
      window.removeEventListener("keydown", onKey);
    };

    /* -------------------------------- palette ------------------------------- */
    // Any CSS colour (rgb, oklch, ...) -> rgb, by letting a canvas parse it.
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    const rgbOf = (c: string): [number, number, number] => {
      if (!pctx) return [255, 255, 255];
      pctx.clearRect(0, 0, 1, 1);
      pctx.fillStyle = "#ffffff";
      pctx.fillStyle = c;
      pctx.fillRect(0, 0, 1, 1);
      const d = pctx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    // Paper = your page background (light or dark). Ink = the contrasting pencil colour.
    const readPalette = () => {
      const bgOf = (el: Element) => getComputedStyle(el).backgroundColor;
      const none = (c: string) => !c || c === "transparent" || /(,|\/)\s*0\)$/.test(c);
      let c = bgOf(document.body);
      if (none(c)) c = bgOf(root);
      if (none(c)) c = root.classList.contains("dark") ? "#09090b" : "#ffffff";
      const [r, g, b] = rgbOf(c);
      const ink = 0.2126 * r + 0.7152 * g + 0.0722 * b > 128 ? "#0c0c0d" : "#ededf0";
      wrap.style.setProperty("--pt-paper", `rgb(${r},${g},${b})`);
      wrap.style.setProperty("--pt-ink", ink);
    };

    /* -------------------------------- sizing -------------------------------- */
    // Builds the hand-drawn ground line (and the two paper halves around it).
    const measure = () => {
      const r = wrap.getBoundingClientRect();
      const w = Math.max(1, Math.round(r.width || window.innerWidth));
      const h = Math.max(1, Math.round(r.height || window.innerHeight));
      s.w = w;
      s.h = h;
      s.cx = w / 2;
      s.cy = h / 2;
      s.S = clamp(Math.min(w, h) * 0.14, 64, 120);
      s.d = s.S * 0.64;
      s.lw = Math.max(1.6, s.S * 0.026); // thin pencil stroke

      const rnd = mulberry32(31337);
      const xs: number[] = [];
      for (let x = -20; x <= w + 20; x += 36) xs.push(x);
      xs.push(w + 20);
      const yA = xs.map((x) => s.cy + Math.sin(x * 0.011 + 1.3) * 1.8 + (rnd() - 0.5) * 2.2);
      const yB = xs.map((x) => s.cy + 1.7 + Math.sin(x * 0.017 + 0.4) * 1.6 + (rnd() - 0.5) * 2);
      const lineD = (ys: number[]) =>
        xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)} ${ys[i].toFixed(1)}`).join(" ");
      const A = lineD(yA);
      const B = lineD(yB);

      topPoly.setAttribute("d", `${A} L${w + 20} -80 L-20 -80Z`);
      botPoly.setAttribute("d", `${A} L${w + 20} ${h + 80} L-20 ${h + 80}Z`);
      const lineW = clamp(s.S * 0.02, 1.4, 2); // the ground line: thin
      for (const el of [topA, botA]) {
        el.setAttribute("d", A);
        el.setAttribute("stroke-width", String(lineW));
      }
      for (const el of [topB, botB]) {
        el.setAttribute("d", B);
        el.setAttribute("stroke-width", String(lineW * 0.5));
      }

      // a few pencil hatch marks under the line (the ground)
      let hd = "";
      for (let i = 0; i < 34; i++) {
        const x = s.cx + (rnd() - 0.5) * w * 0.9;
        const y = s.cy + 12 + rnd() * s.S * 0.45;
        hd += `M${x.toFixed(1)} ${y.toFixed(1)} l${(6 + rnd() * 6).toFixed(1)} ${(8 + rnd() * 6).toFixed(1)} `;
      }
      hatch.setAttribute("d", hd);
      hatch.setAttribute("stroke-width", "1.4");

      fighters.forEach((fe) => {
        fe.b0.setAttribute("stroke-width", String(s.lw));
        fe.b1.setAttribute("stroke-width", String(s.lw * 0.5));
        fe.s0.setAttribute("stroke-width", String(s.lw * 0.9));
        fe.s1.setAttribute("stroke-width", String(s.lw * 0.4));
        fe.head.setAttribute("stroke-width", String(s.lw));
        fe.dust.setAttribute("stroke-width", String(s.lw * 0.6));
      });
      trail.setAttribute("stroke-width", String(s.lw * 1.3));
      wrap.style.setProperty("--pt-cap-top", `${s.cy + 46}px`);
    };

    /* ------------------------------ the fighters ---------------------------- */
    const FIGHT_START = FALL_START + STAGGER + FALL_DUR + 60 + DRAW_MS;

    type Pose = { H: V; f: number; L: number };
    const drawFighter = (i: 0 | 1, tau: number, now: number): Pose => {
      const f = i === 0 ? 1 : -1;
      const S = s.S;
      const x0 = s.cx + (i === 0 ? -s.d : s.d);
      const delay = i * STAGGER;
      const land = FALL_START + delay + FALL_DUR;
      const ground = s.cy - 1.5;

      let y = ground;
      let air = 0;
      let crouch = 0;
      let drawU = 1;
      if (tau < land) {
        const u = clamp((tau - FALL_START - delay) / FALL_DUR, 0, 1);
        y = -S * 1.7 + (ground + S * 1.7) * u * u; // gravity
        air = 1;
        drawU = 0;
      } else {
        crouch = Math.max(0, 1 - (tau - land) / 110); // squash on landing
        drawU = clamp((tau - land - 60) / DRAW_MS, 0, 1);
      }

      // sword angle (degrees, 0 = pointing at the enemy, 90 = straight up)
      let alpha = lerp(100, 55, easeOutCubic(drawU));
      let lean = 0.06;
      let push = 0;
      let strike = 0;
      const tf = tau - FIGHT_START;
      if (tf >= 0) {
        const b = Math.floor(tf / BEAT);
        const u = (tf % BEAT) / BEAT;
        const attacker = b % 2 === i;
        if (attacker) {
          if (u < 0.5) {
            const k = easeOutCubic(u / 0.5);
            alpha = lerp(55, 125, k);
            push = -0.05 * k;
            lean = 0.02;
          } else if (u < 0.62) {
            const k = easeIn((u - 0.5) / 0.12);
            alpha = lerp(125, 34, k);
            push = lerp(-0.05, 0.1, k);
            lean = lerp(0.02, 0.12, k);
            strike = k;
            y -= S * 0.04 * Math.sin(Math.PI * ((u - 0.5) / 0.12)); // a little hop
          } else {
            const k = easeOutCubic((u - 0.62) / 0.38);
            alpha = lerp(34, 55, k);
            push = lerp(0.1, 0, k);
            lean = lerp(0.12, 0.06, k);
          }
        } else if (u < 0.5) {
          alpha = 55 + 6 * Math.sin(u * Math.PI * 2);
        } else if (u < 0.62) {
          const k = (u - 0.5) / 0.12;
          alpha = lerp(55, 44, k);
          push = -0.05 * k;
          lean = 0.06 - 0.03 * k;
        } else {
          const k = easeOutCubic((u - 0.62) / 0.38);
          alpha = lerp(44, 55, k);
          push = lerp(-0.05, 0, k);
          lean = lerp(0.03, 0.06, k);
        }
      }
      s.baseAlpha[i] = alpha;

      // the final slash: the winner swings through, the loser is knocked back
      const sl = s.sl;
      const r = s.r;
      if (sl > 0 || r > 0) {
        const strk = easeIn(clamp((sl - 0.36) / 0.64, 0, 1));
        if (s.winner === i) {
          alpha = sl < 0.36 ? lerp(s.slFrom[i], 130, easeOutCubic(clamp(sl / 0.36, 0, 1))) : lerp(130, -30, strk);
          push = lerp(push, 0.28, strk);
          lean = lerp(lean, 0.2, strk);
          if (r > 0) alpha = lerp(-30, 85, smooth(clamp(r * 3, 0, 1))); // victory!
        } else {
          alpha = lerp(alpha, 10, strk);
          push = lerp(push, -0.3, strk);
          lean = lerp(lean, -0.12, strk);
        }
      }
      alpha = lerp(alpha, 100, air);

      /* ---- skeleton ---- */
      const x = x0 + f * push * S;
      const bob = tf >= 0 ? Math.sin(tau * 0.014 + i) * 0.008 : 0;
      const hip: V = [x, y - S * (0.47 - 0.05 * crouch) + bob * S];
      const sh: V = [x + f * lean * S, hip[1] - S * 0.3];
      const headC: V = [sh[0] + f * 0.02 * S, sh[1] - 0.15 * S];

      // legs: wide stance on the ground, pedalling in the air
      const ph = tau * 0.03 + i * 2;
      const foot1 = mix([x + f * 0.1 * S, y], [x + Math.sin(ph) * 0.12 * S, hip[1] + 0.46 * S + Math.cos(ph) * 0.05 * S], air);
      const foot2 = mix([x - f * 0.09 * S, y], [x - Math.sin(ph) * 0.12 * S, hip[1] + 0.46 * S - Math.cos(ph) * 0.05 * S], air);
      const m1 = mid(hip, foot1);
      const m2 = mid(hip, foot2);
      const knee1: V = [m1[0] + f * 0.045 * S * (1 - air * 0.6), m1[1]];
      const knee2: V = [m2[0] - f * 0.03 * S, m2[1]];

      // arms: sword hand in front, the other one back for balance (both up while falling)
      const HF = mix([sh[0] + f * (0.22 + 0.05 * strike) * S, sh[1] + 0.05 * S], [sh[0] + f * 0.1 * S, sh[1] - 0.3 * S], air);
      const HB = mix([sh[0] - f * 0.13 * S, sh[1] + 0.1 * S], [sh[0] - f * 0.14 * S, sh[1] - 0.28 * S], air);
      const eF: V = [mid(sh, HF)[0] + f * 0.05 * S * air, mid(sh, HF)[1] + S * (0.03 * (1 - air) - 0.02 * air)];
      const eB: V = [mid(sh, HB)[0], mid(sh, HB)[1] + S * 0.04 * (1 - air)];

      // the sword
      const a = alpha * RAD;
      const dir: V = [f * Math.cos(a), -Math.sin(a)];
      const L = 0.66 * S;
      const tip: V = [HF[0] + dir[0] * L, HF[1] + dir[1] * L];
      const pommel: V = [HF[0] - dir[0] * 0.1 * S, HF[1] - dir[1] * 0.1 * S];
      const gc: V = [HF[0] + dir[0] * 0.09 * S, HF[1] + dir[1] * 0.09 * S];
      const nrm: V = [-dir[1], dir[0]];
      const g1: V = [gc[0] + nrm[0] * 0.06 * S, gc[1] + nrm[1] * 0.06 * S];
      const g2: V = [gc[0] - nrm[0] * 0.06 * S, gc[1] - nrm[1] * 0.06 * S];

      // pencil "boil": two passes, re-jittered every ~90ms
      const qn = Math.floor(now / 90);
      const hs = (n: number) => {
        const v = Math.sin(qn * 91.7 + n * 17.3 + i * 5.1) * 43758.5453;
        return v - Math.floor(v) - 0.5;
      };
      const build = (ox: number, oy: number) => {
        const p = (v: V) => `${(v[0] + ox).toFixed(1)} ${(v[1] + oy).toFixed(1)}`;
        return {
          body: `M${p(sh)}L${p(hip)}M${p(hip)}L${p(knee1)}L${p(foot1)}M${p(hip)}L${p(knee2)}L${p(foot2)}M${p(sh)}L${p(eF)}L${p(HF)}M${p(sh)}L${p(eB)}L${p(HB)}`,
          sword: `M${p(pommel)}L${p(tip)}M${p(g1)}L${p(g2)}`,
        };
      };
      const A = build(hs(1) * 0.006 * S, hs(2) * 0.006 * S);
      const B = build(hs(3) * 0.02 * S, hs(4) * 0.02 * S);
      const fe = fighters[i];
      fe.b0.setAttribute("d", A.body);
      fe.b1.setAttribute("d", B.body);
      fe.s0.setAttribute("d", A.sword);
      fe.s1.setAttribute("d", B.sword);
      fe.head.setAttribute("cx", headC[0].toFixed(1));
      fe.head.setAttribute("cy", headC[1].toFixed(1));
      fe.head.setAttribute("r", (0.09 * S).toFixed(1));

      // landing dust
      const age = tau - land;
      if (age >= 0 && age < 260) {
        const o = 1 - age / 260;
        const gy = ground - 2;
        fe.dust.setAttribute(
          "d",
          `M${(x - 0.22 * S).toFixed(1)} ${gy.toFixed(1)}l${(-0.14 * S).toFixed(1)} ${(-0.06 * S).toFixed(1)}` +
            `M${(x + 0.22 * S).toFixed(1)} ${gy.toFixed(1)}l${(0.14 * S).toFixed(1)} ${(-0.06 * S).toFixed(1)}` +
            `M${(x - 0.3 * S).toFixed(1)} ${gy.toFixed(1)}l${(-0.13 * S).toFixed(1)} 0` +
            `M${(x + 0.3 * S).toFixed(1)} ${gy.toFixed(1)}l${(0.13 * S).toFixed(1)} 0`
        );
        fe.dust.setAttribute("opacity", o.toFixed(2));
      } else if (fe.dust.getAttribute("d")) {
        fe.dust.setAttribute("d", "");
      }

      return { H: HF, f, L };
    };

    /* -------------------------------- drawing ------------------------------- */
    const apply = (now: number) => {
      const tau = now - s.t0;

      // both halves slide together: closing (1 - p) and, later, opening (r)
      const off = 1 - s.p + s.r;
      const topY = -(s.cy + 90) * off;
      const botY = (s.h - s.cy + 90) * off;
      topG.setAttribute("transform", `translate(0 ${topY.toFixed(1)})`);
      botG.setAttribute("transform", `translate(0 ${botY.toFixed(1)})`);
      // the fighters only follow the closing halves; when the screen opens they simply vanish
      const closeY = (s.h - s.cy + 90) * (1 - s.p);
      fightG.setAttribute("transform", `translate(0 ${closeY.toFixed(1)})`);
      fightG.setAttribute("opacity", (1 - clamp(s.r * 8, 0, 1)).toFixed(2));
      // a plain full-screen sheet, only when completely shut (guards against any hairline seam)
      rect.style.display = s.p >= 0.9995 && s.r < 0.0005 ? "" : "none";

      // the overlay only swallows clicks once it actually hides something
      wrap.classList.toggle("block", (s.phase === "covered" || s.p > 0.35) && s.r < 0.5);

      const show = tau >= FALL_START - 40 && 1 - s.p < 0.999 && s.r < 0.14;
      fightG.style.display = show ? "" : "none";
      if (!show) return;

      const poses = [drawFighter(0, tau, now), drawFighter(1, tau, now)];

      // sparks where the swords meet
      const tf = tau - FIGHT_START;
      let sparkOn = false;
      if (tf >= 0.62 * BEAT && s.sl === 0 && s.r === 0) {
        const age = (tf - 0.62 * BEAT) % BEAT;
        if (age < 170) {
          sparkOn = true;
          const k = age / 170;
          const dx = Math.abs(s.cx - poses[0].H[0]);
          const sy = poses[0].H[1] - dx * Math.tan(39 * RAD);
          const beatIdx = Math.floor((tf - 0.62 * BEAT) / BEAT);
          const sc = s.S * (0.5 + 0.5 * easeOutCubic(k));
          spark.setAttribute(
            "transform",
            `translate(${s.cx.toFixed(1)} ${sy.toFixed(1)}) rotate(${(beatIdx * 40) % 360}) scale(${sc.toFixed(1)})`
          );
          spark.setAttribute("opacity", (1 - k).toFixed(2));
        }
      }
      spark.style.display = sparkOn ? "" : "none";

      // the slash trail follows the winner's sword
      if (s.sl > 0.36) {
        const wp = poses[s.winner];
        const strk = easeIn(clamp((s.sl - 0.36) / 0.64, 0, 1));
        const aNow = lerp(130, -30, strk);
        let d = "";
        for (let k = 0; k <= 12; k++) {
          const a = lerp(130, aNow, k / 12) * RAD;
          const rad = wp.L * 1.18;
          d += `${k ? "L" : "M"}${(wp.H[0] + wp.f * Math.cos(a) * rad).toFixed(1)} ${(wp.H[1] - Math.sin(a) * rad).toFixed(1)} `;
        }
        trail.setAttribute("d", d);
        trail.setAttribute("opacity", (1 - clamp(s.r * 3, 0, 1)).toFixed(2));
        trail.style.display = "";
      } else if (trail.style.display !== "none") {
        trail.style.display = "none";
      }
    };

    const tick = (now: number) => {
      apply(now);
      s.raf = requestAnimationFrame(tick);
    };
    const startLoop = () => {
      if (!s.raf) s.raf = requestAnimationFrame(tick);
    };
    const stopLoop = () => {
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };

    /* ---------------------------- show / hide overlay ----------------------- */
    const captionOff = () => setCaptionOn(false);
    const show = () => {
      measure();
      apply(performance.now()); // put everything in place BEFORE it becomes visible
      wrap.classList.add("on");
      root.classList.add("pt-active");
      lock();
      startLoop();
    };
    const hide = () => {
      stopLoop();
      wrap.classList.remove("on", "block");
      root.classList.remove("pt-active");
      unlock();
      captionOff();
    };

    /* -------------------------------- animation ----------------------------- */
    const tween = (key: Key, to: number, duration: number, ease: Ease, delay = 0, done?: () => void) => {
      s.anims[key]?.stop();
      const t = ++s.tok[key];
      s.anims[key] = animate(s[key], to, {
        duration: Math.max(0.01, duration),
        delay,
        ease,
        onUpdate: (v: number) => {
          if (t === s.tok[key]) s[key] = v;
        },
        onComplete: () => {
          if (t !== s.tok[key]) return;
          s[key] = to;
          done?.();
        },
      });
    };
    const stopTweens = () => {
      (["p", "sl", "r"] as Key[]).forEach((k) => {
        s.tok[k]++;
        s.anims[k]?.stop();
        s.anims[k] = null;
      });
    };

    /* ----------------------------- "is the page ready?" --------------------- */
    const waitReady = async () => {
      // two frames: the new route has been committed and painted underneath us
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const jobs: Promise<unknown>[] = [];
      const fonts = (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts;
      if (fonts?.ready) jobs.push(fonts.ready);
      const vh = window.innerHeight;
      document.querySelectorAll("img").forEach((img) => {
        if (img.complete) return;
        const r = img.getBoundingClientRect();
        if (r.width > 0 && r.bottom > 0 && r.top < vh) jobs.push(img.decode().catch(() => {}));
      });
      await Promise.race([Promise.all(jobs), sleep(READY_MAX_MS)]);
    };

    /* ------------------------------- state machine -------------------------- */
    const finish = () => {
      s.phase = "idle";
      s.p = 0;
      s.sl = 0;
      s.r = 0;
      s.navigated = false;
      s.arrived = false;
      hide();
    };

    const reveal = () => {
      window.clearTimeout(s.waitTimer);
      window.clearTimeout(s.capTimer);
      captionOff();
      s.phase = "revealing";
      s.target = null;
      s.winner = Math.random() < 0.5 ? 0 : 1; // whoever wins swings
      s.slFrom = [...s.baseAlpha];
      // slash -> the cut line opens
      tween("sl", 1, SLASH_MS / 1000, "easeIn", 0, () => {
        tween("r", 1, REVEAL_MS / 1000, EASE_OPEN, 0, finish);
      });
    };

    const scheduleReveal = (force = false) => {
      const tok = ++s.readyTok;
      void (async () => {
        if (!force) await waitReady();
        const left = s.t0 + MIN_FIGHT_MS - performance.now();
        if (left > 0) await sleep(left);
        if (tok !== s.readyTok || s.phase !== "covered") return;
        reveal();
      })();
    };

    const navigateNow = () => {
      const target = s.target;
      if (!target) return;
      s.target = null;
      s.navigated = true;
      s.arrived = false;
      window.clearTimeout(s.waitTimer);
      s.waitTimer = window.setTimeout(() => {
        if (s.phase === "covered") scheduleReveal(true);
      }, WAIT_MAX_MS);
      // only ever called once the screen is fully shut
      if (typeof target === "function") target();
      else router.push(target);
    };

    const onCovered = () => {
      s.phase = "covered";
      s.p = 1;
      s.sl = 0;
      s.r = 0;
      s.coveredAt = performance.now();
      window.clearTimeout(s.capTimer);
      s.capTimer = window.setTimeout(() => setCaptionOn(true), 1600);
      if (s.target) navigateNow();
      else if (s.arrived) scheduleReveal();
    };

    const startCover = () => {
      const fromReveal = s.phase === "revealing";
      s.phase = "covering";
      s.navigated = false;
      s.arrived = false;
      s.readyTok++;
      window.clearTimeout(s.waitTimer);
      window.clearTimeout(s.capTimer);
      captionOff();
      if (fromReveal) {
        // already opening: slam it shut again, the fight carries on
        tween("sl", 0, 0.15, "easeOut");
        tween("r", 0, Math.max(0.2, 0.3 * (1 - s.r) + 0.1), "easeOut", 0, onCovered);
      } else {
        tween("p", 1, SHUT_MS / 1000, EASE_SHUT, 0, onCovered);
      }
    };

    /** Instantly shut (no animation). Used when the route changed
     *  without us starting it (browser back/forward, router.push from code). */
    const snapCover = () => {
      stopTweens();
      window.clearTimeout(s.waitTimer);
      window.clearTimeout(s.capTimer);
      readPalette();
      s.t0 = performance.now() - 5000; // the fighters are already in the middle of their duel
      s.p = 1;
      s.sl = 0;
      s.r = 0;
      show();
      s.phase = "covered";
      s.coveredAt = performance.now();
      s.arrived = true;
      s.navigated = false;
      s.target = null;
      apply(performance.now()); // painted synchronously, before the browser paints
      s.capTimer = window.setTimeout(() => setCaptionOn(true), 1600);
    };

    const go = (target: string | (() => void)) => {
      s.target = target; // the latest click always wins
      switch (s.phase) {
        case "idle":
          readPalette();
          s.p = 0;
          s.sl = 0;
          s.r = 0;
          s.t0 = performance.now();
          show();
          startCover();
          break;
        case "covering":
          break; // already closing; will navigate to the newest target when shut
        case "covered":
          s.readyTok++; // cancel a pending reveal
          window.clearTimeout(s.waitTimer);
          navigateNow();
          break;
        case "revealing":
          startCover(); // slam it shut again from wherever it is
          break;
      }
    };

    const onPath = () => {
      switch (s.phase) {
        case "covered":
          s.arrived = true;
          scheduleReveal();
          break;
        case "covering":
          // route changed on its own mid-animation (e.g. back button)
          s.target = null;
          s.arrived = true;
          break;
        case "revealing":
        case "idle":
          snapCover();
          scheduleReveal();
          break;
      }
    };
    api.current = { onPath };

    /* --------------------------------- events ------------------------------- */
    const parse = (href: string) => {
      try {
        return new URL(href, window.location.href);
      } catch {
        return null;
      }
    };

    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const el = e.target as Element | null;
      const a = el?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (a.closest("[data-no-transition]")) return;

      const raw = a.getAttribute("href") ?? "";
      if (!raw || raw.startsWith("#") || /^(mailto|tel|sms|javascript):/i.test(raw)) return;

      const url = parse(a.href);
      if (!url || url.origin !== window.location.origin) return;
      if (/\.[a-z0-9]{2,5}$/i.test(url.pathname)) return; // files like /resume.pdf
      if (url.pathname === window.location.pathname) return; // same page: let Next handle it

      e.preventDefault();
      e.stopPropagation(); // keeps Next's own <Link> handler from also navigating
      go(url.pathname + url.search + url.hash);
    };

    const onGo = (e: Event) => {
      const detail = (e as CustomEvent<string | (() => void)>).detail;
      if (typeof detail === "function") {
        go(detail);
        return;
      }
      const url = parse(detail);
      if (!url) return;
      if (url.origin !== window.location.origin) {
        window.location.assign(url.href);
        return;
      }
      if (url.pathname === window.location.pathname) {
        router.push(detail);
        return;
      }
      go(url.pathname + url.search + url.hash);
    };

    const onResize = () => {
      if (s.phase === "idle") return;
      measure();
      apply(performance.now());
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("page-transition", onGo);
    window.addEventListener("resize", onResize);

    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("page-transition", onGo);
      window.removeEventListener("resize", onResize);
      window.clearTimeout(s.waitTimer);
      window.clearTimeout(s.capTimer);
      s.readyTok++;
      stopTweens();
      api.current = null;
      hide();
    };
  }, [reduce, router]);

  return (
    <>
      <style>{CSS}</style>
      {/* Always mounted, never reset. Hidden only with `visibility` when idle. */}
      <div ref={wrapRef} className="pt-portal" aria-hidden="true">
        <svg className="pt-svg" focusable="false">
          {/* plain sheet: guarantees 100% opacity once fully shut */}
          <rect data-k="rect" className="pt-paper" x="0" y="0" width="100%" height="100%" style={{ display: "none" }} />

          {/* the top paper half (its lower edge is the ground line) */}
          <g data-k="top">
            <path data-k="topPoly" className="pt-paper" />
            <path data-k="topA" className="pt-ink" />
            <path data-k="topB" className="pt-ink" opacity={0.6} />
          </g>

          {/* the bottom paper half */}
          <g data-k="bot">
            <path data-k="botPoly" className="pt-paper" />
            <path data-k="botA" className="pt-ink" />
            <path data-k="botB" className="pt-ink" opacity={0.6} />
            <path data-k="hatch" className="pt-ink" opacity={0.4} />
          </g>

          {/* the fighters ride on the bottom half */}
          <g data-k="fight" style={{ display: "none" }}>
            {[0, 1].map((i) => (
              <g key={i} data-fighter={i}>
                <path className="pt-ink" />
                <path className="pt-ink" opacity={0.55} />
                <path className="pt-ink" />
                <path className="pt-ink" opacity={0.55} />
                <circle className="pt-pi" />
                <path className="pt-ink" />
              </g>
            ))}
            <path data-k="trail" className="pt-ink" style={{ display: "none" }} />
            <g data-k="spark" style={{ display: "none" }}>
              <path
                d="M0.16 0 L0.42 0 M-0.16 0 L-0.42 0 M0 0.16 L0 0.42 M0 -0.16 L0 -0.42 M0.11 0.11 L0.3 0.3 M-0.11 0.11 L-0.3 0.3 M0.11 -0.11 L0.3 -0.3 M-0.11 -0.11 L-0.3 -0.3"
                fill="none"
                stroke={SPARK}
                strokeWidth={0.05}
                strokeLinecap="round"
              />
              <circle r={0.07} fill={SPARK} />
            </g>
          </g>
        </svg>

        {captionOn && (
          <div className="pt-note-wrap">
            <span className={`${hand.className} pt-note`}>one moment…</span>
          </div>
        )}
      </div>
    </>
  );
}