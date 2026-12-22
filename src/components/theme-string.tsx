
"use client";

import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { useReducedMotion } from "framer-motion";

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

const N = 10; // rope segments
const SEG = 9; // segment length in px
const CX = 30; // anchor x inside the svg
const W = 60;
const H = 170;
const MAX_STRETCH = 0.5;
const WIND = 1;
const REVEAL_MS = 900;

const clamp = (n: number, a: number, b: number) =>
  Math.min(b, Math.max(a, n));

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

export default function ThemeString() {
  const reduce = useReducedMotion();
  const { resolvedTheme, setTheme } = useTheme();

  // Prevent hydration mismatch
  const [mounted, setMounted] = useState(false);

  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const lineRef = useRef<SVGPathElement>(null);
  const hitRef = useRef<SVGPathElement>(null);
  const knobRef = useRef<SVGCircleElement>(null);
  const hitKnobRef = useRef<SVGCircleElement>(null);

  // Rope state lives in a ref: no React re-render per frame.
  const sim = useRef({
    x: [] as number[],
    y: [] as number[],
    px: [] as number[],
    py: [] as number[],
    stretch: 0,
    sv: 0,
    target: 0,
    dragging: false,
    startY: 0,
    moved: 0,
  });

  const busy = useRef(false);

  /* ------------------------------ drawing ------------------------------- */

  const draw = () => {
    const s = sim.current;

    if (!lineRef.current || !s.x.length) return;

    let d = `M${s.x[0].toFixed(1)} ${s.y[0].toFixed(1)}`;

    for (let i = 1; i < N; i++) {
      const mx = (s.x[i] + s.x[i + 1]) / 2;
      const my = (s.y[i] + s.y[i + 1]) / 2;

      d += ` Q${s.x[i].toFixed(1)} ${s.y[i].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }

    d += ` L${s.x[N].toFixed(1)} ${s.y[N].toFixed(1)}`;

    lineRef.current.setAttribute("d", d);
    hitRef.current?.setAttribute("d", d);

    const kx = s.x[N].toFixed(1);
    const ky = (s.y[N] + 5).toFixed(1);

    for (const el of [knobRef.current, hitKnobRef.current]) {
      el?.setAttribute("cx", kx);
      el?.setAttribute("cy", ky);
    }
  };

  /* ------------------------------ physics ------------------------------- */

  useEffect(() => {
    const s = sim.current;

    s.x = Array.from({ length: N + 1 }, () => CX);
    s.y = Array.from({ length: N + 1 }, (_, i) => i * SEG);
    s.px = [...s.x];
    s.py = [...s.y];

    draw();

    if (reduce) return;

    let raf = 0;
    let last = 0;

    const frame = (ms: number) => {
      const t = ms / 1000;
      const dt = Math.min(0.033, last ? t - last : 0.016);

      last = t;

      const k = dt * 60;

      // Pull and spring physics
      if (s.dragging) {
        s.stretch +=
          (s.target - s.stretch) * Math.min(1, 14 * dt);

        s.sv = 0;
      } else {
        s.sv += (-170 * s.stretch - 8 * s.sv) * dt;
        s.stretch += s.sv * dt;
      }

      s.stretch = clamp(s.stretch, -0.2, MAX_STRETCH + 0.1);

      // Verlet integration with gravity and wind
      for (let i = 1; i <= N; i++) {
        const vx = (s.x[i] - s.px[i]) * 0.985;
        const vy = (s.y[i] - s.py[i]) * 0.985;

        s.px[i] = s.x[i];
        s.py[i] = s.y[i];

        const w =
          (
            Math.sin(t * 0.9 + i * 0.35) * 0.03 +
            Math.sin(t * 0.37) * 0.025
          ) *
          (i / N) *
          WIND;

        s.x[i] += vx + w * k;
        s.y[i] += vy + 0.28 * k * k;
      }

      // Keep every segment the right length
      const len = SEG * (1 + s.stretch);

      for (let it = 0; it < 9; it++) {
        s.x[0] = CX;
        s.y[0] = 0;

        for (let i = 0; i < N; i++) {
          const dx = s.x[i + 1] - s.x[i];
          const dy = s.y[i + 1] - s.y[i];

          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (dist - len) / dist;

          if (i === 0) {
            s.x[1] -= dx * diff;
            s.y[1] -= dy * diff;
          } else {
            s.x[i] += dx * diff * 0.5;
            s.y[i] += dy * diff * 0.5;

            s.x[i + 1] -= dx * diff * 0.5;
            s.y[i + 1] -= dy * diff * 0.5;
          }
        }
      }

      draw();

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => cancelAnimationFrame(raf);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  /* ---------------------------- theme change ---------------------------- */

  async function toggleTheme() {
    if (busy.current) return;

    const next = resolvedTheme === "dark" ? "light" : "dark";

    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (!document.startViewTransition || reduceMotion) {
      setTheme(next);
      return;
    }

    // Reveal circle grows from the knob
    const rect = knobRef.current?.getBoundingClientRect();

    const x = rect
      ? rect.left + rect.width / 2
      : window.innerWidth - 40;

    const y = rect
      ? rect.top + rect.height / 2
      : 80;

    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );

    busy.current = true;

    const transition = document.startViewTransition(() => {
      flushSync(() => setTheme(next));
    });

    try {
      await transition.ready;

      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${radius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: REVEAL_MS,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );

      await transition.finished;
    } catch {
      // Theme is still applied if the transition is interrupted
    } finally {
      busy.current = false;
    }
  }

  /* ----------------------------- interaction ---------------------------- */

  const swing = () => {
    const s = sim.current;
    const dir = Math.random() < 0.5 ? -1 : 1;

    for (let i = 3; i <= N; i++) {
      s.px[i] = s.x[i] - dir * 1.1 * (i / N);
    }
  };

  const onPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (e.button !== 0 || busy.current) return;

    e.currentTarget.setPointerCapture(e.pointerId);

    const s = sim.current;

    s.dragging = true;
    s.startY = e.clientY;
    s.moved = 0;
    s.target = 0.14;
  };

  const onPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const s = sim.current;

    if (!s.dragging) return;

    const dy = e.clientY - s.startY;

    s.moved = Math.max(s.moved, Math.abs(dy));

    s.target = clamp(
      dy / (N * SEG),
      0.14,
      MAX_STRETCH,
    );
  };

  const onPointerUp = () => {
    const s = sim.current;

    if (!s.dragging) return;

    s.dragging = false;
    s.target = 0;

    swing();

    void toggleTheme();
  };

  const onPointerCancel = () => {
    const s = sim.current;

    s.dragging = false;
    s.target = 0;
  };

  const onKeyDown = (e: React.KeyboardEvent<SVGGElement>) => {
    if (e.key !== "Enter" && e.key !== " ") return;

    e.preventDefault();

    if (e.repeat || busy.current) return;

    sim.current.sv = 2.2;

    swing();

    void toggleTheme();
  };

  /* -------------------------------- render ------------------------------- */

  return (
    <div
      className="pointer-events-none fixed right-2 top-0 z-[60] sm:right-6"
      style={{ width: W, height: H }}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className={`overflow-visible transition-colors duration-150 ${
          hover || focus
            ? "text-sky-500 dark:text-sky-400"
            : "text-zinc-700 dark:text-zinc-200"
        }`}
        style={{ touchAction: "none" }}
      >
        <defs>
          {/* Static pencil wobble */}
          <filter
            id="cord-sketch"
            x="-30%"
            y="-10%"
            width="160%"
            height="130%"
          >
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.05"
              numOctaves="2"
              seed="5"
              result="n"
            />

            <feDisplacementMap
              in="SourceGraphic"
              in2="n"
              scale="1.3"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>

        <g
          role="button"
          tabIndex={0}
          aria-label={
            mounted
              ? `Pull the cord to switch to ${
                  resolvedTheme === "dark" ? "light" : "dark"
                } theme`
              : "Pull the cord to switch theme"
          }
          data-cursor-hover
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onPointerEnter={() => setHover(true)}
          onPointerLeave={() => setHover(false)}
          onKeyDown={onKeyDown}
          onFocus={(e) =>
            setFocus(e.currentTarget.matches(":focus-visible"))
          }
          onBlur={() => setFocus(false)}
          style={{ outline: "none" }}
        >
          <title>Pull to switch theme</title>

          {/* Visible sketched cord */}
          <g filter="url(#cord-sketch)">
            <path
              ref={lineRef}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.7}
              strokeLinecap="round"
            />

            <circle
              ref={knobRef}
              r={6}
              fill="currentColor"
              stroke={focus ? "#0ea5e9" : "none"}
              strokeWidth={2.5}
            />
          </g>

          {/* Invisible hit area */}
          <path
            ref={hitRef}
            fill="none"
            stroke="transparent"
            strokeWidth={30}
            strokeLinecap="round"
            style={{
              pointerEvents: "stroke",
              cursor: "grab",
            }}
          />

          <circle
            ref={hitKnobRef}
            r={18}
            fill="transparent"
            style={{
              pointerEvents: "all",
              cursor: "grab",
            }}
          />
        </g>
      </svg>
    </div>
  );
}
