"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "framer-motion";
import { ThemeToggle } from "@/components/theme-toggle";
import RocketLaunch from "./rocket-launch";

const HOLD_MS = 5000;
const MAX_SCALE = 4;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/* -------------------------------------------------------------------------- */
/*  Pop burst (shockwave + particles), drawn where the avatar was             */
/* -------------------------------------------------------------------------- */

const PARTICLES = Array.from({ length: 18 }, (_, i) => {
  const angle = (i / 18) * Math.PI * 2 + (i % 2 ? 0.15 : 0);
  const dist = 110 + (i % 3) * 55;
  return {
    id: i,
    x: Math.cos(angle) * dist,
    y: Math.sin(angle) * dist,
    size: 4 + (i % 3) * 2,
    color: ["#3b82f6", "#a855f7", "#f97316", "#ffffff"][i % 4],
  };
});

function Burst({ x, y }: { x: number; y: number }) {
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-[110]">
      <motion.div
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(59,130,246,0.35),transparent_60%)]"
        style={{ transformOrigin: `${x}px ${y}px` }}
        initial={{ opacity: 0.9 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.6, ease: "easeOut" }}
      />

      {[0, 0.08].map((delay) => (
        <motion.span
          key={delay}
          className="absolute rounded-full border-2 border-blue-400"
          style={{ left: x - 20, top: y - 20, width: 40, height: 40 }}
          initial={{ scale: 0.4, opacity: 0.9 }}
          animate={{ scale: 9, opacity: 0 }}
          transition={{ duration: 0.8, delay, ease: "easeOut" }}
        />
      ))}

      {PARTICLES.map((p) => (
        <motion.span
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: x - p.size / 2,
            top: y - p.size / 2,
            width: p.size,
            height: p.size,
            background: p.color,
          }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: p.x, y: p.y, opacity: 0, scale: 0.2 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
        />
      ))}
    </div>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/*  Avatar + hold-to-launch                                                   */
/* -------------------------------------------------------------------------- */

export default function ProfileAndControl() {
  const reduce = useReducedMotion();

  const [showHint, setShowHint] = useState(false);
  const [hintKey, setHintKey] = useState(0);
  const [holding, setHolding] = useState(false);
  const [launching, setLaunching] = useState(false);
  const [burst, setBurst] = useState<{ x: number; y: number; id: number } | null>(
    null,
  );

  // 0 → 1 over HOLD_MS. Everything below is derived from this one value.
  const progress = useMotionValue(0);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const opacity = useMotionValue(1);

  const scale = useTransform(
    progress,
    (p) => 1 + (MAX_SCALE - 1) * clamp01(p) ** 2,
  );
  const glow = useTransform(progress, (p) => {
    const a = clamp01(p);
    return `0 0 ${a * 36}px ${a * 6}px rgba(59,130,246,${a * 0.75})`;
  });
  const ringLength = useTransform(progress, (p) => clamp01(p));
  const ringOpacity = useTransform(progress, [0, 0.03], [0, 1]);
  const ringColor = useTransform(
    progress,
    [0, 0.7, 1],
    ["#3b82f6", "#a855f7", "#f97316"],
  );

  const wrapRef = useRef<HTMLDivElement>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const burstTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdAnim = useRef<{ stop: () => void } | null>(null);
  const holdingRef = useRef(false);

  // The avatar trembles harder the longer you hold.
  useEffect(() => {
    if (reduce) return;
    return progress.on("change", (p) => {
      const a = clamp01(p);
      const amp = a * a * a * 3.5;
      x.set(amp ? (Math.random() - 0.5) * 2 * amp : 0);
      y.set(amp ? (Math.random() - 0.5) * 2 * amp : 0);
    });
  }, [progress, x, y, reduce]);

  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
      if (burstTimer.current) clearTimeout(burstTimer.current);
      holdAnim.current?.stop();
    },
    [],
  );

  // New key every time, so the hint animation replays from the start.
  const showHintNow = () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    setHintKey((k) => k + 1);
    setShowHint(true);
    hintTimer.current = setTimeout(() => setShowHint(false), 3500);
  };

  const pop = async () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);

    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      setBurst({
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        id: Date.now(),
      });
      if (burstTimer.current) clearTimeout(burstTimer.current);
      burstTimer.current = setTimeout(() => setBurst(null), 1000);
    }
    navigator.vibrate?.(40);

    await animate(opacity, 0, { duration: 0.12 });

    progress.set(0);
    x.set(0);
    y.set(0);
    opacity.set(1);

    // Reduced motion: no rocket, just bring the hint back.
    if (reduce) showHintNow();
    else setLaunching(true);
  };

  const startHold = () => {
    if (holdingRef.current || launching) return;
    holdingRef.current = true;

    if (hintTimer.current) clearTimeout(hintTimer.current);
    setShowHint(false);
    setHolding(true);

    holdAnim.current?.stop();
    holdAnim.current = animate(progress, 1, {
      duration: HOLD_MS / 1000,
      ease: "linear",
      onComplete: pop,
    });
  };

  // Released early: shrink back, calm down, show the hint.
  const cancelHold = () => {
    if (!holdingRef.current) return;
    holdingRef.current = false;
    holdAnim.current?.stop();
    setHolding(false);
    holdAnim.current = animate(progress, 0, { duration: 0.3, ease: "easeOut" });
    x.set(0);
    y.set(0);
    showHintNow();
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1, ease: "easeOut" }}
        className="mt-4 flex w-full items-center justify-between"
      >
        {/* Left side: avatar + hint */}
        <div className="flex min-w-0 items-center gap-3">
          <motion.div
            whileHover={{ scale: 1.06 }}
            className={`relative shrink-0 ${holding ? "z-50" : "z-10"}`}
          >
            <motion.div
              ref={wrapRef}
              style={{ scale, x, y, opacity, transformOrigin: "left center" }}
              className="relative"
            >
              {/* Glow that builds up while holding */}
              <motion.span
                aria-hidden="true"
                style={{ boxShadow: glow }}
                className="pointer-events-none absolute inset-0 rounded-xl"
              />

              {/* Progress ring that draws itself around the avatar */}
              <svg
                aria-hidden="true"
                viewBox="0 0 52 52"
                className="pointer-events-none absolute -inset-1.5 h-[52px] w-[52px] overflow-visible"
              >
                <motion.rect
                  x={1}
                  y={1}
                  width={50}
                  height={50}
                  rx={14}
                  fill="none"
                  strokeWidth={2.5}
                  strokeLinecap="round"
                  style={{
                    pathLength: ringLength,
                    opacity: ringOpacity,
                    stroke: ringColor,
                  }}
                />
              </svg>

              <button
                type="button"
                aria-label="Hold for 5 seconds for a surprise"
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  try {
                    e.currentTarget.setPointerCapture(e.pointerId);
                  } catch {
                    /* not critical */
                  }
                  startHold();
                }}
                onPointerUp={cancelHold}
                onPointerCancel={cancelHold}
                onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
                    e.preventDefault();
                    startHold();
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === "Enter" || e.key === " ") cancelHold();
                }}
                className="relative block cursor-pointer touch-none select-none overflow-hidden rounded-xl border-none outline-none focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <img
                  src="/profile.png"
                  alt="Profile"
                  draggable={false}
                  className="pointer-events-none h-10 w-10 rounded-xl border border-zinc-300 object-cover dark:border-zinc-800"
                />
              </button>
            </motion.div>
          </motion.div>

          <AnimatePresence mode="wait">
            {showHint && (
              <motion.div
                key={hintKey}
                initial={{ opacity: 0, x: -8, scale: 0.95 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: -8, scale: 0.95 }}
                transition={{ duration: 0.2, ease: "easeInOut" }}
                className="select-none text-xs leading-snug text-zinc-500 sm:text-sm dark:text-zinc-400"
              >
                Hold for 5s for a surprise
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Right side: theme toggle */}
        <div className="shrink-0">
          <ThemeToggle />
        </div>
      </motion.div>

      {burst && <Burst key={burst.id} x={burst.x} y={burst.y} />}

      {/* Rocket launches from the footer's top border */}
      {launching && <RocketLaunch onDone={() => setLaunching(false)} />}
    </>
  );
}