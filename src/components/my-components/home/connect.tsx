"use client";

import { useEffect, useRef, useState } from "react";
import { Caveat } from "next/font/google";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { MotionStyle } from "framer-motion";
import ChristmasGift from "@/components/my-components/home/christmas-gift";


const handwriting = Caveat({ subsets: ["latin"], weight: ["500", "700"] });

const EASE = [0.22, 1, 0.36, 1] as const;

/* Edit these */
const EMAIL = "impappdavid@gmail.com"; // put your real email here
const HANDLE = "impappdavid";

const LINKS = [
  { label: "twitter/x", card: `x/${HANDLE}`, href: `https://x.com/${HANDLE}` },
  {
    label: "linkedin",
    card: `linkedin/${HANDLE}`,
    href: `https://linkedin.com/in/${HANDLE}`,
  },
  {
    label: "github",
    card: `github/${HANDLE}`,
    href: `https://github.com/${HANDLE}`,
  },
  { label: "resume", card: "view resume", href: "/resume.pdf" }, // file in /public
];

/* -------------------------------------------------------------------------- */
/*  Sketch underline: one big hand-drawn curve.                               */
/*  A faint line is always there; on hover/focus a blue one draws itself      */
/*  over it from left to right. Use %23 instead of # in the colours.          */
/* -------------------------------------------------------------------------- */

const curve = (hex: string) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 6' preserveAspectRatio='none'%3E%3Cpath d='M1 4 C30 1.2 62 6 99 2.2' fill='none' stroke='${hex}' stroke-width='1.6' stroke-linecap='round' vector-effect='non-scaling-stroke'/%3E%3C/svg%3E")`;

// Change the colours here.
const UNDERLINE_VARS = {
  "--u-bl": curve("%23d4d4d8"), // resting line, light mode (zinc-300)
  "--u-bd": curve("%233f3f46"), // resting line, dark mode  (zinc-700)
  "--u-hl": curve("%230ea5e9"), // hover line, light mode   (sky-500)
  "--u-hd": curve("%2338bdf8"), // hover line, dark mode    (sky-400)
} as MotionStyle;

// Layer 1 (top) = the blue hover line that grows. Layer 2 = the resting line.
const underline =
  "[background-image:var(--u-hl),var(--u-bl)] dark:[background-image:var(--u-hd),var(--u-bd)] " +
  "bg-[length:0%_7px,100%_7px] bg-left-bottom bg-no-repeat pb-[4px] box-decoration-clone " +
  "transition-[background-size,color] duration-300 ease-out " +
  "hover:bg-[length:100%_7px,100%_7px] focus-visible:bg-[length:100%_7px,100%_7px] focus:outline-none";

/* -------------------------------------------------------------------------- */
/*  Blue hover card                                                           */
/* -------------------------------------------------------------------------- */

const TIP_WOBBLE = { filter: "url(#tip-sketch)" } as const;

// The pencil wobble for the popups. Render <TipDefs /> once inside the section.
function TipDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id="tip-sketch" x="-10%" y="-20%" width="120%" height="140%">
          <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="2" seed="5" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.7" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

function Tip({
  text,
  forceOpen = false,
  done = false,
  children,
}: {
  text: string;
  forceOpen?: boolean;
  /** The "copied!" state: blue, with a check. */
  done?: boolean;
  children: React.ReactNode;
}) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState(false);
  const open = hover || forceOpen;

  return (
    <span
      className="relative inline-block"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
    >
      {children}

      <span className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2.5 -translate-x-1/2">
        <AnimatePresence>
          {open && (
            <motion.span
              key="tip"
              role="tooltip"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 5, scale: 0.92, rotate: -3 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: -1.2 }}
              exit={{ opacity: 0, y: 4, scale: 0.94 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="relative block whitespace-nowrap px-3.5 py-0.5"
            >
              {/* the paper and its pencil outline (only this layer wobbles) */}
              <span
                aria-hidden="true"
                style={TIP_WOBBLE}
                className={`absolute inset-0 rounded-[9px_12px_10px_13px/12px_9px_13px_10px] border-[1.5px] bg-white shadow-[2px_2px_0_0_rgba(24,24,27,0.2)] dark:bg-zinc-900 dark:shadow-[2px_2px_0_0_rgba(228,228,231,0.15)] ${
                  done
                    ? "border-sky-600 dark:border-sky-400"
                    : "border-zinc-700 dark:border-zinc-300"
                }`}
              />

              {/* the drawn pointer */}
              <svg
                aria-hidden="true"
                viewBox="0 0 16 11"
                width={16}
                height={11}
                className={`absolute left-1/2 top-full -ml-2 -mt-[3px] overflow-visible ${
                  done ? "text-sky-600 dark:text-sky-400" : "text-zinc-700 dark:text-zinc-300"
                }`}
                style={TIP_WOBBLE}
              >
                <path
                  d="M2 0 L8.4 9.2 L14 0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="fill-white dark:fill-zinc-900"
                />
              </svg>

              <span
                className={`${handwriting.className} relative flex items-center gap-1 text-lg font-bold leading-6 ${
                  done
                    ? "text-sky-700 dark:text-sky-300"
                    : "text-zinc-800 dark:text-zinc-100"
                }`}
              >
                {done && (
                  <svg viewBox="0 0 16 16" width={14} height={14} aria-hidden="true" style={TIP_WOBBLE}>
                    <path
                      d="M2.5 8.6 L6.4 12.4 L13.6 3.6"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
                {text}
              </span>
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  Section                                                                   */
/* -------------------------------------------------------------------------- */

export default function ConnectSection() {
  const reduce = useReducedMotion();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(EMAIL);
    } catch {
      // Fallback for browsers/contexts without the clipboard API
      const ta = document.createElement("textarea");
      ta.value = EMAIL;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {
        /* nothing else to try */
      }
      ta.remove();
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <motion.section
      id="connect"
      style={UNDERLINE_VARS}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.55, ease: EASE }}
      className="relative mt-8 scroll-mt-24"
    >
      <TipDefs />
      <p
        className={`${handwriting.className} select-none text-md font-bold leading-none text-zinc-500 dark:text-zinc-400`}
      >
        my inbox is always open
      </p>

      {/* Email: click to copy */}
      <div className="mt-3">
        <Tip text={copied ? "copied!" : "click to copy"} forceOpen={copied} done={copied}>
          <button
            type="button"
            onClick={copyEmail}
            aria-label={`Copy email address ${EMAIL}`}
            className={`cursor-pointer text-sm font-medium text-zinc-800 dark:text-zinc-100 ${underline}`}
          >
            {EMAIL}
          </button>
        </Tip>
      </div>

      {/* Quick DM links */}
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2 text-sm">
        <span className="text-zinc-600">quick dm</span>

        {LINKS.map((l) => (
          <Tip key={l.label} text={l.card}>
            <a
              href={l.href}
              target="_blank"
              rel="noopener noreferrer"
              className={`text-black hover:text-blue-500 dark:text-zinc-300 dark:hover:text-white ${underline}`}
            >
              {l.label}
            </a>
          </Tip>
        ))}
      </div>
      <ChristmasGift />
    </motion.section>
  );
}