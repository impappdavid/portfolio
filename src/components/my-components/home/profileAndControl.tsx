"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Caveat } from "next/font/google";
import RocketLaunch from "./rocket-launch";
import AnimationMenu, { type SceneId } from "./animation-menu";
import BandStage from "./animations/band-stage";
import GarageScene from "./animations/garage-scene";
import OrbitScene from "./animations/orbit-scene";
import DominoScene from "./animations/domino-scene";
import DanceScene from "./animations/dance-scene";
import JumpGame from "./animations/jump-game";
import RunnerGame from "./animations/runner-game";
import AmbientScene from "./animations/ambient-scene";
import FishingStickman from "./animations/clock-fisher";

const handwriting = Caveat({ subsets: ["latin"], weight: "500" });
const menuFont = Caveat({ subsets: ["latin"], weight: "700" });

/* Edit these */
const NAME = "David";
const ROLE = "Software Engineer";
const LOCATION = "Hungary";
const TIMEZONE = "Europe/Budapest";
const AVATAR_SRC = "/avatar.png"; // put your image in /public

const KONAMI = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

/* -------------------------------------------------------------------------- */
/*  Live clock (renders after mount to avoid hydration mismatch)              */
/* -------------------------------------------------------------------------- */

function useClock(timeZone: string) {
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => {
    const fmt = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone,
    });
    const tick = () => {
      const next = fmt.format(new Date()).toLowerCase();
      setTime((p) => (p === next ? p : next));
    };
    tick();
    const id = setInterval(tick, 1_000);
    return () => clearInterval(id);
  }, [timeZone]);

  return time;
}

/* -------------------------------------------------------------------------- */
/*  Small decorations                                                         */
/* -------------------------------------------------------------------------- */

// Seasonal hat next to the greeting. Delete <SantaHat /> below to remove it.
function SantaHat() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="absolute -right-2 -top-2.5 h-4 w-4 rotate-[14deg]"
    >
      <path d="M4 18 C5 9 10 4 19 5 C17 8 17 12 20 18 Z" fill="#dc2626" />
      <rect x="3" y="16.5" width="18" height="4" rx="2" fill="#fafafa" />
      <circle cx="20" cy="5" r="2.4" fill="#fafafa" />
    </svg>
  );
}

function HandArrow() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 28 26"
      className="ml-3 h-6 w-7 text-zinc-700 dark:text-zinc-300"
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

/* -------------------------------------------------------------------------- */
/*  Header                                                                    */
/* -------------------------------------------------------------------------- */

function ClockFisher({ time }: { time: string | null }) {
  if (!time) return <span className="tabular-nums">{"\u00A0"}</span>;
  const [hm, ap] = time.split(" ");
  return (
    <span className="tabular-nums" suppressHydrationWarning>
      <span data-hm>{hm}</span>{" "}
      <span className="relative inline-block">
        {ap}
        <FishingStickman ap={ap} timeZone={TIMEZONE} />
      </span>
    </span>
  );
}

export default function ProfileAndControl() {
  const reduce = useReducedMotion();
  const time = useClock(TIMEZONE);

  const [scene, setScene] = useState<SceneId | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [danceMsg, setDanceMsg] = useState("let’s dance!");

  // Ref, so event listeners always see the latest value and a repeated
  // call in the same tick can never slip through.
  const sceneRef = useRef<SceneId | null>(null);
  const konami = useRef(0);

  const start = useCallback(
    (id: SceneId) => {
      if (sceneRef.current) return; // one animation at a time
      if (id === "rocket" && reduce) return;
      sceneRef.current = id;
      setMenuOpen(false);
      setScene(id);
    },
    [reduce],
  );

  // Switch straight from one scene to another (jump game → dance).
  const swap = useCallback((id: SceneId) => {
    sceneRef.current = id;
    setScene(id);
  }, []);

  const end = useCallback(() => {
    sceneRef.current = null;
    setScene(null);
  }, []);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (
        t &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;

      // Konami code: ↑ ↑ ↓ ↓ ← → ← → B A  →  dance party
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === KONAMI[konami.current]) {
        konami.current++;
        if (konami.current === KONAMI.length) {
          konami.current = 0;
          setDanceMsg("konami!");
          start("dance");
        }
      } else {
        konami.current = key === KONAMI[0] ? 1 : 0;
      }

      // "r" launches the rocket
      if (e.key.toLowerCase() === "r" && !e.repeat) start("rocket");
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [start]);

  return (
    <>
      {/* The cars leave whenever an animation runs, and come back after */}
      <GarageScene away={scene !== null} />
      <AmbientScene away={scene !== null} />

      <motion.header
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1, ease: "easeOut" }}
        className="relative z-30 mt-4 flex w-full items-center justify-between gap-4 pt-10 select-none"
      >
        {/* Left: text stays in the box */}
        <div className="flex min-w-0 items-center">
          {/* Avatar + hint + menu: outside the box on sm and up (inline on mobile) */}
          <div className="relative mr-3 shrink-0 sm:absolute sm:-left-12 ">
            {/* Handwritten hint (hidden on touch devices, which have no "r" key) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-3 bottom-full mb-0.5 hidden w-max select-none flex-col items-start [@media(hover:hover)]:flex"
            >
              <span
                className={`${handwriting.className} -rotate-3 text-[15px] leading-none text-zinc-500 dark:text-zinc-300`}
              >
                press for more
              </span>
              <HandArrow />
            </div>

            <button
              type="button"
              data-anim-trigger
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Choose an animation (or press R for the rocket)"
              className="block cursor-pointer overflow-hidden rounded-full outline-none ring-1 ring-zinc-300 transition-transform duration-200 hover:scale-105 focus-visible:ring-2 focus-visible:ring-blue-500 active:scale-95 dark:ring-zinc-800"
            >
              <div
                role="img"
                aria-label="My avatar"
                className="w-10 h-10 bg-black dark:bg-zinc-300"
                style={{
                  maskImage: "url('/stickman-avatar.svg')",
                  WebkitMaskImage: "url('/stickman-avatar.svg')",
                  maskRepeat: "no-repeat",
                  WebkitMaskRepeat: "no-repeat",
                  maskPosition: "center",
                  WebkitMaskPosition: "center",
                  maskSize: "contain",
                  WebkitMaskSize: "contain",
                }}
              />
            </button>

            <AnimationMenu
              open={menuOpen}
              onClose={closeMenu}
              onPick={start}
              fontClass={menuFont.className}
            />
          </div>

          <div className="min-w-0">
            <h1 className="relative inline-block text-sm font-medium leading-5 text-zinc-900 dark:text-zinc-50">
              Hey, I&apos;m {NAME}
              <SantaHat />
            </h1>
            <p className="truncate text-sm leading-5 text-zinc-500 dark:text-zinc-400">
              {ROLE}
            </p>
          </div>
        </div>

        {/* Right: location | time, aligned with the role line */}
        <div className={`${handwriting.className} flex shrink-0 items-center gap-2.5 self-end text-md leading-5 text-zinc-500 dark:text-zinc-400`}>
          
          <span className="hidden sm:inline">{LOCATION}</span>
          <span
            aria-hidden="true"
            className="hidden h-3.5 w-px bg-zinc-300 sm:block dark:bg-zinc-700"
          />
          <ClockFisher time={time} />
        </div>
      </motion.header>

      {/* Scenes */}
      {scene === "rocket" && <RocketLaunch onDone={end} />}
      {scene === "band" && <BandStage onDone={end} />}
      {scene === "orbit" && <OrbitScene onDone={end} />}
      {scene === "domino" && <DominoScene onDone={end} />}
      {scene === "runner" && <RunnerGame onDone={end} />}
      {scene === "jump" && (
        <JumpGame
          onDone={end}
          onWin={() => {
            setDanceMsg("you made it!");
            swap("dance");
          }}
        />
      )}
      {scene === "dance" && <DanceScene message={danceMsg} onDone={end} />}
    </>
  );
}
