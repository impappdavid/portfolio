"use client";

import { useEffect, useState } from "react";
import { Caveat } from "next/font/google";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

const hand = Caveat({ subsets: ["latin"], weight: "700" });

const SHOW_AFTER = 480; // px scrolled before it appears

export default function GoUp() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);
  const [hot, setHot] = useState(false);

  useEffect(() => {
    let raf = 0;
    const check = () => {
      raf = 0;
      setShow(window.scrollY > SHOW_AFTER);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="go-up"
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.8 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] right-5 z-[25] flex items-center gap-2"
        >
          <span
            aria-hidden="true"
            className={`${hand.className} pointer-events-none select-none text-xl font-bold leading-none text-sky-500 transition-opacity duration-150 ${
              hot ? "opacity-100" : "opacity-0"
            }`}
          >
            go up
          </span>

          <button
            type="button"
            data-cursor-hover
            aria-label="Scroll back to the top"
            onClick={() =>
              window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })
            }
            onPointerEnter={() => setHot(true)}
            onPointerLeave={() => setHot(false)}
            onFocus={() => setHot(true)}
            onBlur={() => setHot(false)}
            className={`block cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
              hot ? "text-sky-500" : "text-zinc-700 dark:text-zinc-200"
            }`}
          >
            <svg viewBox="0 0 48 48" width={46} height={46} className="overflow-visible">
              <defs>
                <filter id="goup-sketch" x="-15%" y="-15%" width="130%" height="130%">
                  <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="6" result="n" />
                  <feDisplacementMap in="SourceGraphic" in2="n" scale="2" xChannelSelector="R" yChannelSelector="G" />
                </filter>
              </defs>
              <g
                filter="url(#goup-sketch)"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {/* a slightly lopsided hand-drawn circle, drawn twice */}
                <path
                  d="M24 4.4 C35.5 3.8 44.4 12.6 44 24.4 C43.6 36 35 44.6 23.6 44.2 C12.2 43.8 3.6 35.4 4 23.8 C4.4 12.6 12.6 4.6 24.6 4.6"
                  className="fill-white dark:fill-zinc-900"
                />
                <path
                  d="M25.4 3.8 C36 5 43.4 14 42.8 25 C42.2 36 34 43.4 24 43"
                  strokeWidth={1}
                  opacity={0.5}
                />
                {/* the arrow */}
                <motion.g
                  animate={{ y: hot && !reduce ? -2.5 : 0 }}
                  transition={{ type: "spring", stiffness: 400, damping: 14 }}
                >
                  <path d="M24 34.5 C24.4 29 23.6 23 24 15.5" />
                  <path d="M16.4 22.4 L24 14.6 L31.8 22" />
                </motion.g>
              </g>
            </svg>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}