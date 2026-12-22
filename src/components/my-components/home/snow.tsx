"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { restoreSnow, useSnow } from "@/lib/snow-store";
import { usePathname } from "next/navigation";

const SNOW_OFF = ["/work"];

type Flake = {
  x: number; y: number; s: number; vy: number; ph: number; sw: number;
  rot: number; vr: number; k: number; a: number; dead?: boolean;
};

const FADE_MS = 2600; // how long the snow takes to fade away
const KINDS = 9;
const FRAMES = 2; // two versions of every doodle, swapped to make the pencil "boil"
const SIZE = 64;
const TAU = Math.PI * 2;

const rgbFor = (dark: boolean) => (dark ? "255,255,255" : "63, 63, 70");

// small seeded random: the same doodle keeps its shape, only the shake changes
function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSprite(kind: number, frame: number, rgb: string) {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const g = c.getContext("2d")!;
  const R = rng(1000 + kind * 17); // the shape of the doodle (same in both frames)
  const Jr = rng(5000 + kind * 31 + frame * 977); // the shake of the pencil (differs per frame)
  const J = () => (Jr() - 0.5) * 2;

  g.translate(SIZE / 2, SIZE / 2);
  g.strokeStyle = `rgb(${rgb})`;
  g.fillStyle = `rgb(${rgb})`;
  g.lineCap = "round";
  g.lineJoin = "round";

  // a wobbly line, drawn twice like a quick pencil stroke
  const wob = (x1: number, y1: number, x2: number, y2: number, w = 4.6) => {
    for (let p = 0; p < 2; p++) {
      g.lineWidth = w * (p ? 0.55 : 1);
      g.beginPath();
      g.moveTo(x1 + J() * 1.4, y1 + J() * 1.4);
      g.quadraticCurveTo((x1 + x2) / 2 + J() * 3.4, (y1 + y2) / 2 + J() * 3.4, x2 + J() * 1.4, y2 + J() * 1.4);
      g.stroke();
    }
  };

  // a scribbled loop that spirals inward
  const scrib = (r0: number, turns: number, a0: number, w = 4.8) => {
    g.lineWidth = w;
    g.beginPath();
    const n = Math.round(14 + turns * 10);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = a0 + t * turns * TAU;
      const r = r0 * (1 - 0.5 * t) * (1 + 0.16 * J());
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.92;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  };

  const dot = (x: number, y: number, r: number) => {
    g.beginPath();
    g.arc(x + J() * 1.2, y + J() * 1.2, r * (1 + 0.2 * J()), 0, TAU);
    g.fill();
  };

  switch (kind) {
    case 0: // tiny scribbled loop, like a "G"
      scrib(15 + R() * 5, 1.5 + R() * 0.4, R() * TAU);
      break;

    case 1: { // sloppy asterisk
      const n = 3 + Math.floor(R() * 2);
      const a0 = R() * Math.PI;
      for (let i = 0; i < n; i++) {
        const a = a0 + (i / n) * Math.PI + R() * 0.25;
        const l1 = 14 + R() * 10;
        const l2 = 14 + R() * 10;
        wob(-Math.cos(a) * l1, -Math.sin(a) * l1, Math.cos(a) * l2, Math.sin(a) * l2);
      }
      break;
    }

    case 2: // six wobbly spokes with crooked barbs
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + R() * 0.35 - 0.17;
        const len = 14 + R() * 13;
        const ex = Math.cos(a) * len;
        const ey = Math.sin(a) * len;
        wob(0, 0, ex, ey);
        if (R() > 0.35) {
          const d = R() > 0.5 ? 1 : -1;
          const bx = ex * 0.6;
          const by = ey * 0.6;
          wob(bx, by, bx + Math.cos(a + d * 0.9) * 7, by + Math.sin(a + d * 0.9) * 7, 3.6);
        }
      }
      break;

    case 3: { // scribbled blob
      const r0 = 10 + R() * 5;
      const rs = Array.from({ length: 12 }, () => 0.72 + R() * 0.5);
      for (let p = 0; p < 2; p++) {
        g.lineWidth = p ? 3 : 4.8;
        g.beginPath();
        for (let i = 0; i <= 13; i++) {
          const a = (i / 12) * TAU + p * 0.6;
          const r = r0 * rs[i % 12] * (1 + 0.1 * J());
          const x = Math.cos(a) * r;
          const y = Math.sin(a) * r;
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      }
      wob(-5, 2, 4, -3, 3);
      break;
    }

    case 4: // a few dots and a tick
      for (let i = 0; i < 4; i++) dot((R() - 0.5) * 30, (R() - 0.5) * 30, 3 + R() * 2.6);
      wob(-4, -2, 6, 5, 3.6);
      break;

    case 5: // open "C" hook with a barb
      scrib(15 + R() * 4, 0.8 + R() * 0.3, R() * TAU, 5.4);
      wob(-2, 9, 8, 15, 3.6);
      break;

    case 6: // crooked plus with a dot
      wob(-17 - R() * 4, -2 + R() * 4, 17 + R() * 4, 2 - R() * 4);
      wob(-3 + R() * 6, -18 - R() * 4, 3 - R() * 6, 18 + R() * 4);
      dot(14, -13, 3.4);
      break;

    case 7: { // doodle star in one stroke
      const r0 = 16 + R() * 5;
      g.lineWidth = 4.2;
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = -Math.PI / 2 + ((i * 2) % 5) * (TAU / 5) + R() * 0.12;
        const r = r0 * (1 + 0.12 * J());
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r;
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
      break;
    }

    default: // tight spiral
      scrib(18, 2.4, R() * TAU, 4.4);
  }
  return c;
}

const makeSet = (dark: boolean) =>
  Array.from({ length: KINDS }, (_, k) =>
    Array.from({ length: FRAMES }, (_, f) => makeSprite(k, f, rgbFor(dark))),
  );

export default function Snow() {
  const pathname = usePathname();
  const wanted = useSnow();
  const blocked = SNOW_OFF.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const on = wanted && !blocked;
  const reduce = useReducedMotion();
  const ref = useRef<HTMLCanvasElement>(null);

  // The canvas stays mounted while the snow fades out.
  const [mounted, setMounted] = useState(false);
  const onRef = useRef(on);
  onRef.current = on;

  useEffect(() => {
    restoreSnow();
  }, []);

  useEffect(() => {
    if (on) {
      setMounted(true);
      return;
    }
    const id = window.setTimeout(() => setMounted(false), FADE_MS + 250);
    return () => window.clearTimeout(id);
  }, [on]);

  useEffect(() => {
    const c = ref.current;
    if (!mounted || !c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;

    let w = 0;
    let h = 0;
    let dpr = 1;
    let target = 0;
    let flakes: Flake[] = [];
    let dark = document.documentElement.classList.contains("dark");
    let sprites = makeSet(dark);

    const spawn = (anywhere: boolean): Flake => {
      const depth = Math.random(); // 0 far … 1 near
      return {
        x: Math.random() * w,
        y: anywhere ? Math.random() * h : -30,
        s: 11 + depth * 17,
        vy: 24 + depth * 56,
        ph: Math.random() * 6.28,
        sw: 8 + Math.random() * 18,
        rot: Math.random() * 6.28,
        vr: (Math.random() - 0.5) * 1.1,
        k: Math.floor(Math.random() * KINDS),
        a: 0.5 + depth * 0.45,
      };
    };

    const render = (t: number) => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, c.width, c.height);
      for (const f of flakes) {
        const cs = Math.cos(f.rot) * dpr;
        const sn = Math.sin(f.rot) * dpr;
        const fr = Math.floor(t * 6 + f.ph) & 1; // swap between the two drawings
        ctx.globalAlpha = f.a;
        ctx.setTransform(cs, sn, -sn, cs, f.x * dpr, f.y * dpr);
        ctx.drawImage(sprites[f.k][fr], -f.s / 2, -f.s / 2, f.s, f.s);
      }
    };

    const resize = () => {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      c.width = w * dpr;
      c.height = h * dpr;
      target = Math.round(Math.min(110, Math.max(40, (w * h) / 16000)));
      flakes = Array.from({ length: onRef.current ? target : Math.round(target * 0.6) }, () =>
        spawn(true),
      );
      if (reduce) render(0);
    };

    resize();
    window.addEventListener("resize", resize);

    let raf = 0;
    if (!reduce) {
      let last = 0;
      const loop = (ms: number) => {
        const t = ms / 1000;
        const dt = Math.min(0.05, last ? t - last : 0.016);
        last = t;

        const d = document.documentElement.classList.contains("dark");
        if (d !== dark) {
          dark = d;
          sprites = makeSet(dark);
        }

        const snowing = onRef.current;

        for (const f of flakes) {
          f.y += f.vy * dt;
          f.x += (Math.sin(t * 0.7 + f.ph) * f.sw + 6) * dt; // sway + a little wind
          f.rot += f.vr * dt;
          if (f.y > h + 30) {
            // while it is snowing a flake starts again at the top; while it fades, it just leaves
            if (snowing) Object.assign(f, spawn(false));
            else f.dead = true;
          }
          if (f.x > w + 30) f.x = -30;
          else if (f.x < -30) f.x = w + 30;
        }

        if (snowing) {
          // snow came back during the fade: let it fall in again from the top
          if (flakes.length < target && Math.random() < dt * 30) flakes.push(spawn(false));
        } else if (flakes.some((f) => f.dead)) {
          flakes = flakes.filter((f) => !f.dead);
        }

        render(t);
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [mounted, reduce]);

  if (!mounted) return null;

  return (
    <>
      <style>{"@keyframes snow-in{from{opacity:0}to{opacity:1}}"}</style>
      <canvas
        ref={ref}
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[40] h-full w-full"
        style={{
          opacity: on ? 1 : 0,
          transition: `opacity ${FADE_MS}ms ease-in-out`,
          animation: "snow-in 1.2s ease-out",
        }}
      />
    </>
  );
}