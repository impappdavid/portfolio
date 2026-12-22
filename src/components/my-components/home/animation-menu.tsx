"use client";

import { useEffect, useRef } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import { Music, Rocket, CircleDot, PenTool, Gamepad2 } from "lucide-react";
import { SketchDefs } from "./animations/stickman";

import { Dices, Mountain, Orbit } from "lucide-react";

export type SceneId =
  | "rocket"
  | "band"
  | "runner"
  | "orbit"
  | "domino"
  | "jump"
  | "dance"; // not in the menu: Konami code or winning the climb

const OPTIONS = [
  { id: "rocket", label: "Rocket launch", hint: "R", Icon: Rocket },
  { id: "band", label: "The band", hint: "", Icon: Music },
  { id: "runner", label: "Skate runner", hint: "", Icon: Gamepad2 },
  { id: "orbit", label: "Orbit sketch", hint: "", Icon: Orbit },
  { id: "domino", label: "Dominoes", hint: "", Icon: Dices },
  { id: "jump", label: "Climb to the top", hint: "", Icon: Mountain },
] as const;

// Pencil wobble for lines and icons (the filter lives in <SketchDefs />).
const WOBBLE = { filter: "url(#sketch)" } as const;

/* A loose, hand-drawn wavy line used as the hover underline and title rule. */
function Squiggle({
  className = "",
  variants,
}: {
  className?: string;
  variants?: React.ComponentProps<typeof motion.path>["variants"];
}) {
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={className}
      style={WOBBLE}
    >
      <motion.path
        d="M2 3.4 Q9 0.6 16 3.2 T30 3 T44 3.4 T58 2.8 T72 3.3 T86 3 T98 3.2"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        variants={variants}
      />
    </svg>
  );
}

/* A dashed, slightly uneven divider. */
function Divider() {
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="my-1 h-1 w-full text-zinc-400 dark:text-zinc-600"
      style={WOBBLE}
    >
      <path
        d="M1 2 Q25 0.6 50 2.2 T99 1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.3}
        strokeDasharray="3 4"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/* Framer Motion's `Variants` type only accepts CustomValueType/MotionValue
   for `pathLength` (not plain numbers) in this version. Cast the two
   variant objects once here so the JSX below stays clean and typed. */
const underline: Variants = {
  rest: { pathLength: 0, opacity: 0 },
  hover: { pathLength: 0.5, opacity: 1, transition: { duration: 0.28 } },
} as any;

const iconWiggle: Variants = {
  rest: { rotate: 0, scale: 1 },
  hover: {
    rotate: [0, -14, 10, -4, 0],
    scale: 1.12,
    transition: { duration: 0.45 },
  },
} as any;

export default function AnimationMenu({
  open,
  onClose,
  onPick,
  fontClass,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (id: SceneId) => void;
  fontClass: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current?.contains(t)) return;
      if (t.closest("[data-anim-trigger]")) return; // the avatar toggles it itself
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="menu"
          aria-label="Choose an animation"
          initial={{ opacity: 0, y: -8, scale: 0.94, rotate: -2 }}
          animate={{ opacity: 1, y: 0, scale: 1, rotate: -0.6 }}
          exit={{ opacity: 0, y: -8, scale: 0.94, rotate: -2 }}
          transition={{ type: "spring", stiffness: 380, damping: 24 }}
          className="absolute left-0 top-full z-[80] mt-3 w-50 origin-top-left"
        >
          <SketchDefs />

          {/* Hand-drawn card: uneven corners, pencil outline, offset shadow */}
          <div
            aria-hidden="true"
            style={WOBBLE}
            className="absolute inset-0 rounded-[255px_14px_225px_14px/14px_225px_14px_255px] border-2 border-zinc-800 bg-white shadow-[4px_4px_0_0_rgba(24,24,27,0.85)] dark:border-zinc-200 dark:bg-zinc-900 dark:shadow-[4px_4px_0_0_rgba(228,228,231,0.45)]"
          />

          {/* Content stays crisp, only the lines wobble */}
          <div className="relative z-10 px-3 pb-2.5 pt-2.5">
            <p
              className={`${fontClass} text-xl font-bold leading-none text-zinc-800 dark:text-zinc-100`}
            >
              pick an animation
            </p>
            <Squiggle className="mt-1 h-1.5 w-32 text-sky-500" />

            <div className="mt-2 flex flex-col">
              {OPTIONS.map(({ id, label, hint, Icon }, i) => (
                <motion.div
                  key={id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.06 + i * 0.05, duration: 0.25 }}
                >
                  {i > 0 && <Divider />}

                  <motion.button
                    type="button"
                    role="menuitem"
                    onClick={() => onPick(id)}
                    initial="rest"
                    animate="rest"
                    whileHover="hover"
                    whileFocus="hover"
                    whileTap={{ scale: 0.97 }}
                    className="group relative flex w-full cursor-pointer items-center gap-3 px-1 py-1.5 text-left text-zinc-700 transition-colors hover:text-zinc-950 focus:outline-none dark:text-zinc-300 dark:hover:text-white"
                  >
                    <motion.span
                      variants={iconWiggle}
                      className="flex h-6 w-6 shrink-0 items-center justify-center text-sky-500"
                    >
                      <Icon
                        className="h-[22px] w-[22px]"
                        strokeWidth={1.7}
                        style={WOBBLE}
                        aria-hidden="true"
                      />
                    </motion.span>

                    <span className="relative flex-1">
                      <span
                        className={`${fontClass} text-md font-bold leading-none`}
                      >
                        {label}
                      </span>
                      {/* draws itself under the label on hover */}
                      <Squiggle
                        variants={underline}
                        className="absolute -bottom-1.5 left-0 h-1.5 w-full text-sky-500"
                      />
                    </span>

                    {hint && (
                      <span
                        className={`${fontClass} rounded-[6px_3px_7px_3px] border-[1.5px] border-zinc-500 px-1.5 text-sm font-bold leading-5 text-zinc-500 dark:border-zinc-400 dark:text-zinc-400`}
                      >
                        {hint}
                      </span>
                    )}
                  </motion.button>
                </motion.div>
              ))}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}