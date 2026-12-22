"use client";

import { useEffect, useRef, useState } from "react";
import { Caveat } from "next/font/google";
import { motion, useReducedMotion, AnimatePresence } from "framer-motion";
import { setSnow, useSnow } from "@/lib/snow-store";

const hand = Caveat({ subsets: ["latin"], weight: ["500", "700"] });

const SEASON_ONLY = true; // only show Dec 1 – Jan 6
const RED = "#ef4444";
const PAPER = "fill-white dark:fill-zinc-900";

const inSeason = () => {
  const d = new Date();
  return d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6);
};

/* Framer Motion's `pathLength` in `animate`/`initial` only accepts
   CustomValueType/MotionValue, not plain numbers, in this version.
   We build the sparkle targets once and cast via `any` so the JSX
   below stays clean. */
const sparkleAnim = (open: boolean, i: number) =>
  ({
    pathLength: open ? 1 : 0,
    opacity: open ? 1 : 0,
    transition: { duration: 0.4, delay: open ? 0.15 + i * 0.07 : 0 },
  }) as any;

function HandArrow() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 28 26"
      className="ml-4 h-6 w-7 text-zinc-700 dark:text-zinc-300"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 2 C4 10 9 16 15 22" />
      <path d="M9 21.5 L15.5 22.5 L15 15.5" />
    </svg>
  );
}

export default function ChristmasGift() {
  const reduce = useReducedMotion();
  const open = useSnow();
  const [show, setShow] = useState(!SEASON_ONLY);
  const turb = useRef<SVGFETurbulenceElement>(null);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) wasOpen.current = true;
  }, [open]);

  useEffect(() => {
    if (SEASON_ONLY) setShow(inSeason());
  }, []);

  // the pencil lines "boil" a little, like a hand-drawn animation
  useEffect(() => {
    if (!show || reduce) return;
    let n = 1;
    const id = window.setInterval(() => {
      n = (n % 5) + 1;
      turb.current?.setAttribute("seed", String(n));
    }, 170);
    return () => window.clearInterval(id);
  }, [show, reduce]);

  if (!show) return null;

  return (
    <div className="relative mt-4 flex justify-end bottom-20 sm:absolute sm:bottom-0 sm:right-0 sm:mt-0">
      <div className="relative">
        {/* "click to open" + arrow, same style as the avatar hint */}
        {/* "click to open" + arrow. After closing, it waits for "Merry Christmas" to fade away */}
        <AnimatePresence>
          {!open && (
            <motion.div
              key="hint"
              aria-hidden="true"
              initial={wasOpen.current ? { opacity: 0 } : false}
              animate={{
                opacity: 1,
                transition: { duration: 0.4, delay: wasOpen.current ? 1.0 : 0 },
              }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              className="pointer-events-none absolute bottom-full right-5 mb-0 flex w-max select-none flex-col items-start"
            >
              <span
                className={`${hand.className} -rotate-3 text-[15px] leading-none text-zinc-500 dark:text-zinc-300`}
              >
                click to open
              </span>
              <HandArrow />
            </motion.div>
          )}
        </AnimatePresence>

        {/* the words, written close to the gift */}
        {/* the words, written close to the gift, with a sketchy underline */}
        <AnimatePresence>
          {open && (
            <motion.div
              key="merry"
              aria-hidden="true"
              initial={{ rotate: -12, y: 0 }}
              animate={{ rotate: -12, y: 0 }}
              exit={{
                rotate: -12,
                opacity: 0,
                y: -6,
                transition: { duration: 0.9, ease: "easeIn" },
              }}
              className={`${hand.className} pointer-events-none absolute bottom-full -right-5 mb-4 w-max select-none text-xl font-bold leading-none text-red-500 dark:text-red-400`}
            >
              <motion.span
                className="block"
                initial={{ clipPath: "inset(0 100% 0 0)" }}
                animate={{ clipPath: "inset(0 0% 0 0)" }}
                transition={{
                  duration: reduce ? 0 : 1.0,
                  ease: "easeInOut",
                  delay: 0.25,
                }}
              >
                Merry Christmas
              </motion.span>

              {/* the underline is revealed left to right after the text is written */}
              <motion.svg
                viewBox="0 0 100 8"
                preserveAspectRatio="none"
                className="mt-1 block h-2 w-full overflow-visible"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={{ clipPath: "inset(-4px 100% -4px 0)" }}
                animate={{ clipPath: "inset(-4px 0% -4px 0)" }}
                transition={{
                  duration: reduce ? 0 : 0.55,
                  ease: "easeOut",
                  delay: reduce ? 0 : 1.2,
                }}
              >
                <path
                  d="M1 4.6 Q15 1.4 30 4 T58 3.6 T84 4.3 T99 3"
                  strokeWidth={2.2}
                  vectorEffect="non-scaling-stroke"
                />
                <path
                  d="M6 6.7 Q30 4.7 52 6.2 T92 5.6"
                  strokeWidth={1.3}
                  opacity={0.55}
                  vectorEffect="non-scaling-stroke"
                />
              </motion.svg>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          onClick={() => setSnow(!open)}
          aria-pressed={open}
          aria-label={
            open ? "Close the present and stop the snow" : "Open the present"
          }
          data-cursor-hover
          whileHover={reduce ? undefined : { rotate: [0, -5, 5, -3, 0] }}
          whileTap={{ scale: 0.92 }}
          transition={{ duration: 0.5 }}
          className="block cursor-pointer text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 dark:text-zinc-100"
        >
          <svg
            viewBox="0 0 64 64"
            width={62}
            height={62}
            className="overflow-visible"
          >
            <defs>
              <filter
                id="gift-sketch"
                x="-15%"
                y="-15%"
                width="130%"
                height="130%"
              >
                <feTurbulence
                  ref={turb}
                  type="fractalNoise"
                  baseFrequency="0.07"
                  numOctaves="2"
                  seed="1"
                  result="n"
                />
                <feDisplacementMap
                  in="SourceGraphic"
                  in2="n"
                  scale="2.4"
                  xChannelSelector="R"
                  yChannelSelector="G"
                />
              </filter>
            </defs>

            <g
              filter="url(#gift-sketch)"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.9}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {/* scribbly sparkles that pop out when it opens */}
              {[
                { d: "M32 26 L30.6 19 L33.4 13 L31.8 6", c: "#f59e0b" },
                { d: "M25 27 L19 22 L16 15 L10 12", c: "#0ea5e9" },
                { d: "M39 27 L45 21 L47.5 14 L54 11", c: "#f59e0b" },
              ].map((s, i) => (
                <motion.path
                  key={i}
                  d={s.d}
                  stroke={s.c}
                  strokeWidth={1.6}
                  initial={false}
                  animate={sparkleAnim(open, i)}
                />
              ))}

              {/* the box: crooked walls, drawn twice */}
              <path
                d="M11.5 30.5 L10.6 56.8 Q10.8 58.7 13 58.5 L51.2 58 Q53.4 57.9 53.5 55.6 L53.9 30.2 Z"
                className={PAPER}
              />
              <path
                d="M10.2 31.2 L11.5 57.4 Q11.6 59.1 14 59 L52 58.6"
                strokeWidth={1}
                opacity={0.5}
              />
              <path d="M54.9 31 L54.6 56.6" strokeWidth={1} opacity={0.5} />

              {/* ribbon down the middle */}
              <path
                d="M27.4 30.4 L26.9 58.2 M36.6 30.2 L37.2 58"
                stroke={RED}
              />
              <path
                d="M28.5 31 L28 57.4"
                stroke={RED}
                strokeWidth={1}
                opacity={0.5}
              />
              <path
                d="M27.3 40.5 L36.8 41.3 M27.2 49.6 L37 50.2"
                stroke={RED}
                strokeWidth={1}
                opacity={0.45}
              />

              {/* pencil shading on the right side */}
              <path
                d="M44 37.4 L40.6 43.2 M47.6 38.6 L43 46 M51 41.4 L45.6 50.2 M51.5 49.2 L47.6 55.6 M44.2 47.8 L41 52.6"
                strokeWidth={1.2}
                opacity={0.55}
              />

              {/* the lid + bow lift off when it opens */}
              <motion.g
                style={{ originX: 0.1, originY: 1 }}
                initial={false}
                animate={{ y: open ? -13 : 0, rotate: open ? -17 : 0 }}
                transition={{ type: "spring", stiffness: 220, damping: 14 }}
              >
                <path
                  d="M5.6 20.4 L6.2 30.6 Q6.3 31.7 7.6 31.6 L57 30.9 Q58.3 30.8 58.4 29.6 L58.1 21 Q58 19.6 56.6 19.7 L7.4 19.8 Q5.7 19.9 5.6 20.4 Z"
                  className={PAPER}
                />
                <path d="M6.6 21.6 L7.2 31.4" strokeWidth={1} opacity={0.5} />
                <path
                  d="M27.6 19.8 L27.9 31 M36.4 19.6 L36 30.8"
                  stroke={RED}
                />
                <path
                  d="M45 22.6 L42.6 27.6 M50 22.2 L47 28.6 M55 23.4 L52.4 28"
                  strokeWidth={1.1}
                  opacity={0.5}
                />

                {/* a lopsided bow */}
                <path
                  d="M32 19.4 C25.5 5 9 8 13.6 15.6 C16.4 19.4 26 19.6 32 19.4"
                  stroke={RED}
                />
                <path
                  d="M32 19.4 C38.5 5.4 55 9 50.2 15.4 C47.4 19 38 19.7 32 19.4"
                  stroke={RED}
                />
                <path
                  d="M24.5 15.6 C20.5 11.4 16.6 12.4 17.6 14.8"
                  stroke={RED}
                  strokeWidth={1}
                  opacity={0.6}
                />
                <path
                  d="M40 15.2 C44 11 47.6 12 46.4 14.6"
                  stroke={RED}
                  strokeWidth={1}
                  opacity={0.6}
                />
                <path
                  d="M30 18.6 Q32 15.4 34.4 18.4 Q32.6 21.2 30 18.6"
                  stroke={RED}
                />
              </motion.g>
            </g>
          </svg>
        </motion.button>
      </div>
    </div>
  );
}