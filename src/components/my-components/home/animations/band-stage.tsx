"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import {
  Figure,
  IDLE,
  SketchDefs,
  useNow,
  walkPose,
  type Pose,
} from "./stickman";
import { play, type InstrumentId } from "./audio";

type Member = {
  id: InstrumentId;
  key: string;
  label: string;
  side: "left" | "right";
  spot: React.CSSProperties;
};

// Scattered around the edges: some high, some low. Nobody stands in the middle.
const MEMBERS: Member[] = [
  { id: "guitar", key: "s", label: "Guitar", side: "left", spot: { left: "7%", top: "15%" } },
  { id: "drums", key: "a", label: "Drums", side: "left", spot: { left: "2%", bottom: "20%" } },
  { id: "bass", key: "d", label: "Bass", side: "right", spot: { right: "3%", top: "38%" } },
  { id: "keys", key: "f", label: "Keys", side: "right", spot: { right: "9%", bottom: "6%" } },
];

const P = (o: Partial<Pose>): Pose => ({ ...IDLE, ...o });

function playPose(id: InstrumentId, now: number, h: number, w: number): Pose {
  const legs = {
    ll: [6, 5] as [number, number],
    rl: [-6, 4] as [number, number],
    dy: Math.sin(now * 3) * 0.6,
  };
  switch (id) {
    case "drums":
      return P({
        ...legs,
        lean: 5 + 4 * h,
        la: [25 + 22 * h * (0.5 + 0.5 * w), 30],
        ra: [18 + 22 * h * (0.5 - 0.5 * w), 36],
      });
    case "guitar":
      return P({ ...legs, lean: 3 + 3 * h, la: [10 + 14 * h * w, 25], ra: [55, 15] });
    case "bass":
      return P({ ...legs, lean: 4 + 3 * h, la: [8 + 12 * h * w, 28], ra: [58, 12] });
    case "keys":
      return P({
        ...legs,
        lean: 6 + 3 * h,
        la: [30 + 10 * h * w, 22],
        ra: [22 - 10 * h * w, 28],
      });
  }
}

/* Pencil instruments, drawn in the figure's 60 x 100 space (facing right). */
function Instrument({ kind }: { kind: InstrumentId }) {
  const g = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (kind) {
    case "drums":
      return (
        <g {...g}>
          <ellipse cx={46} cy={49} rx={9} ry={3} />
          <path d="M37 49 L37 60 M55 49 L55 60 M37 60 Q46 64 55 60" />
          <path d="M46 63 L46 86 M40 86 L52 86" />
          <ellipse cx={56} cy={33} rx={8} ry={1.8} />
          <path d="M56 35 L56 86" />
        </g>
      );
    case "guitar":
      return (
        <g {...g}>
          <ellipse cx={34} cy={50} rx={7.5} ry={5.5} transform="rotate(-20 34 50)" />
          <circle cx={34} cy={50} r={1.6} />
          <path d="M39 46 L58 30" />
          <path d="M58 30 L60 27" />
        </g>
      );
    case "bass":
      return (
        <g {...g}>
          <ellipse cx={33} cy={55} rx={7} ry={5.2} transform="rotate(-15 33 55)" />
          <path d="M38 51 L60 36 M60 36 L62 33" />
        </g>
      );
    case "keys":
      return (
        <g {...g}>
          <rect x={36} y={47} width={22} height={6} rx={1.5} />
          <path d="M41 47 L41 53 M46 47 L46 53 M51 47 L51 53 M39 53 L39 86 M55 53 L55 86" />
        </g>
      );
  }
}

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};

function BandMember({
  m,
  index,
  leaving,
  reduce,
}: {
  m: Member;
  index: number;
  leaving: boolean;
  reduce: boolean;
}) {
  const now = useNow();
  const hitAt = useRef(-10);
  const [arrived, setArrived] = useState(reduce);
  const [notes, setNotes] = useState<{ id: number; dx: number }[]>([]);

  const ready = arrived && !leaving;
  const walking = !ready;

  const hit = useCallback(() => {
    if (!ready) return;
    play(m.id);
    hitAt.current = performance.now() / 1000;
    setNotes((n) => [
      ...n.slice(-5),
      { id: Math.random(), dx: (Math.random() - 0.5) * 36 },
    ]);
  }, [ready, m.id]);

  // Keyboard: press the letter above the stickman.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isTyping(e.target)) return;
      if (e.key.toLowerCase() === m.key) hit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hit, m.key]);

  const h = Math.exp(-(now - hitAt.current) * 5);
  const w = Math.sin(now * 38);
  const pose = walking ? walkPose(now) : playPose(m.id, now, h, w);

  // Left side faces right while arriving; everybody turns around to leave.
  const faceRight = m.side === "left" ? !leaving : leaving;
  const off = m.side === "left" ? "-48vw" : "48vw";

  return (
    <div className="pointer-events-none absolute" style={m.spot}>
      <motion.div
        initial={reduce ? false : { x: off }}
        animate={{ x: leaving ? off : 0 }}
        transition={{
          duration: leaving ? 1.6 : 2.2,
          delay: leaving ? 0 : index * 0.25,
          ease: leaving ? "easeIn" : "easeOut",
        }}
        onAnimationComplete={() => {
          if (!leaving) setArrived(true);
        }}
        className="flex flex-col items-center"
      >
        {/* Letter above the stickman */}
        <div className="flex h-14 flex-col items-center justify-end pb-1">
          <AnimatePresence>
            {ready && (
              <motion.button
                key="key"
                type="button"
                onClick={hit}
                aria-label={`Play ${m.label} (key ${m.key.toUpperCase()})`}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{
                  type: "spring",
                  stiffness: 400,
                  damping: 20,
                  delay: index * 0.08,
                }}
                className="pointer-events-auto flex cursor-pointer flex-col items-center gap-0.5 focus:outline-none"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg border-2 border-zinc-700 bg-white font-mono text-sm font-semibold text-zinc-800 shadow-[0_2px_0_0] shadow-zinc-400 active:translate-y-px dark:border-zinc-300 dark:bg-zinc-900 dark:text-zinc-100 dark:shadow-zinc-500">
                  {m.key.toUpperCase()}
                </span>
                <span className="text-[10px] font-medium text-zinc-500">
                  {m.label}
                </span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>

        <div className="relative">
          <svg
            viewBox="0 0 60 100"
            onPointerDown={hit}
            aria-hidden="true"
            className="pointer-events-auto h-[104px] w-[62px] cursor-pointer overflow-visible text-zinc-800 dark:text-zinc-100 sm:h-[150px] sm:w-[90px]"
          >
            <g filter="url(#sketch)">
              <g transform={faceRight ? undefined : "translate(60 0) scale(-1 1)"}>
                <Figure pose={pose} />
                {ready && <Instrument kind={m.id} />}
              </g>
              {/* little ledge under the feet */}
              <path
                d="M4 88 Q30 90 56 88"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeDasharray="3 3"
                opacity={0.6}
              />
            </g>
          </svg>

          {notes.map((n) => (
            <motion.span
              key={n.id}
              aria-hidden="true"
              className="pointer-events-none absolute -top-1 left-1/2 text-sky-500"
              initial={{ opacity: 1, y: 0, x: 0 }}
              animate={{ opacity: 0, y: -46, x: n.dx }}
              transition={{ duration: 0.9, ease: "easeOut" }}
              onAnimationComplete={() =>
                setNotes((p) => p.filter((x) => x.id !== n.id))
              }
            >
              ♪
            </motion.span>
          ))}
        </div>
      </motion.div>
    </div>
  );
}

export default function BandStage({ onDone }: { onDone: () => void }) {
  const reduce = !!useReducedMotion();
  const [leaving, setLeaving] = useState(false);

  const leave = useCallback(() => setLeaving(true), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leave]);

  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(onDone, reduce ? 0 : 1800);
    return () => clearTimeout(t);
  }, [leaving, onDone, reduce]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[95] overflow-hidden">
      <SketchDefs />

      {MEMBERS.map((m, i) => (
        <BandMember key={m.id} m={m} index={i} leaving={leaving} reduce={reduce} />
      ))}

      {/* One small pill, so nothing important is covered */}
      <div className="absolute inset-x-0 bottom-4 flex justify-center">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: leaving ? 0 : 1, y: 0 }}
          transition={{ delay: leaving ? 0 : 2.4 }}
          className="pointer-events-auto flex items-center gap-3 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-500 shadow-md dark:border-zinc-700 dark:bg-zinc-900"
        >
          <span>
            press <kbd className="font-mono font-semibold">A S D F</kbd> or tap a
            stickman
          </span>
          <button
            type="button"
            onClick={leave}
            className="flex cursor-pointer items-center gap-1 font-medium text-zinc-700 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-300"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            leave
          </button>
        </motion.div>
      </div>
    </div>
  );
}