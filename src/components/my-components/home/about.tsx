"use client";

import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type Variants,
} from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;

// Hoisted so they are not re-created on every render.
const SPRING = { damping: 30, stiffness: 300, mass: 0.2 } as const;

const MARKER_STYLE: React.CSSProperties = {
  backgroundImage:
    "linear-gradient(rgba(56,189,248,0.45), rgba(56,189,248,0.45))",
};

const hoverItems = {
  cpp: {
    title: "C++ Programming",
    image: "https://media.tenor.com/-BjTGPdDJNAAAAAj/cpp-cplusplus.gif",
    alt: "Programming code on a screen",
  },
  physics: {
    title: "Physics",
    image: "https://i.imgur.com/q8fwi3i.gif",
    alt: "Mathematical equations",
  },
  simulations: {
    title: "Simulations & Embedded Systems",
    image: "https://cdn.mos.cms.futurecdn.net/cwfPWpSeMWWZPSMjNvgjzJ.gif",
    alt: "Embedded systems and circuit boards",
  },
  space: {
    title: "Space Exploration",
    image:
      "https://sociable.co/wp-content/uploads/2012/08/mars-curiosity-animated-gif.gif",
    alt: "Earth from space",
  },
  // New: used in the "yap more" section. Replace these placeholder images.
  fullstack: {
    title: "Full-stack",
    image:
      "https://www.codeable.io/wp-content-new/uploads/2025/08/node_js_vs_react_js_featured-scaled.png",
    alt: "Full-stack web development",
  },
  bigger: {
    title: "Something bigger",
    image:
      "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&q=80",
    alt: "Something bigger",
  },
  realworld: {
    title: "The real world",
    image:
      "https://i.pinimg.com/originals/9b/8e/35/9b8e358a5b4107f6edbd883f4e45fa39.gif",
    alt: "Code meeting the physical world",
  },
  embedded: {
    title: "Embedded programming",
    image: "https://miro.medium.com/1*kosvZzo8LGAR_Affu7Vfog.gif",
    alt: "Microcontroller and circuit board",
  },
  python: {
    title: "Python",
    image:
      "https://images-wixmp-ed30a86b8c4ca887773594c2.wixmp.com/f/da9f8649-8d19-4c2b-b05a-d90030b5379a/dgvsjw9-cf0faf00-135d-4ddf-9aae-e804f3a03dff.gif?token=eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1cm46YXBwOjdlMGQxODg5ODIyNjQzNzNhNWYwZDQxNWVhMGQyNmUwIiwiaXNzIjoidXJuOmFwcDo3ZTBkMTg4OTgyMjY0MzczYTVmMGQ0MTVlYTBkMjZlMCIsIm9iaiI6W1t7InBhdGgiOiIvZi9kYTlmODY0OS04ZDE5LTRjMmItYjA1YS1kOTAwMzBiNTM3OWEvZGd2c2p3OS1jZjBmYWYwMC0xMzVkLTRkZGYtOWFhZS1lODA0ZjNhMDNkZmYuZ2lmIn1dXSwiYXVkIjpbInVybjpzZXJ2aWNlOmZpbGUuZG93bmxvYWQiXX0.6Mxt8I6oaroycEuVyT8rRsQmvYygFKaHX579qI7D_Fw",
    alt: "Python code",
  },
  autonomous: {
    title: "Autonomous systems",
    image: "https://cdn.pixabay.com/animation/2022/08/22/15/52/15-52-25-794_512.gif",
    alt: "Autonomous robot",
  },
};

type HoverKey = keyof typeof hoverItems;

// Images preloaded when the browser is idle, so the first hover is instant.
const PRELOAD: HoverKey[] = ["cpp", "physics", "simulations", "space"];

type HoverWordProps = {
  id: HoverKey;
  children: React.ReactNode;
  onActivate: (id: HoverKey, e: React.PointerEvent<HTMLSpanElement>) => void;
  onTrack: (e: React.PointerEvent<HTMLSpanElement>) => void;
  onDeactivate: () => void;
};

// Marker-style highlight: a thick underline that fills the whole word on hover.
// Memoized: with stable handlers, hovering no longer re-renders every word.
const HoverWord = memo(function HoverWord({
  id,
  children,
  onActivate,
  onTrack,
  onDeactivate,
}: HoverWordProps) {
  return (
    <span
      data-cursor-merge
      style={MARKER_STYLE}
      className="cursor-pointer select-none rounded-sm bg-[length:100%_0.45em] bg-bottom bg-no-repeat px-0.5 font-semibold text-zinc-700 transition-[background-size,color] duration-300 ease-out box-decoration-clone hover:bg-[length:100%_100%] hover:text-zinc-900 dark:text-zinc-200 dark:hover:text-white"
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") onActivate(id, e);
      }}
      onPointerMove={(e) => {
        if (e.pointerType === "mouse") onTrack(e);
      }}
      onPointerLeave={onDeactivate}
    >
      {children}
    </span>
  );
});

const listVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.12 } },
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

export default function AboutMe() {
  const reduce = useReducedMotion();
  const [active, setActive] = useState<HoverKey | null>(null);
  const [open, setOpen] = useState(false);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const cursorX = useSpring(mouseX, SPRING);
  const cursorY = useSpring(mouseY, SPRING);

  const track = useCallback(
    (e: React.PointerEvent) => {
      mouseX.set(e.clientX);
      mouseY.set(e.clientY - 160);
    },
    [mouseX, mouseY],
  );

  // Stable object so memoized HoverWords are not re-rendered on every hover.
  const bind = useMemo(
    () => ({
      onActivate: (id: HoverKey, e: React.PointerEvent<HTMLSpanElement>) => {
        track(e);
        setActive(id);
      },
      onTrack: track,
      onDeactivate: () => setActive(null),
    }),
    [track],
  );

  const toggle = useCallback(() => {
    setActive(null); // never leave a hover image behind when content collapses
    setOpen((prev) => !prev);
  }, []);

  // Warm the cache for the first hover images, only on devices that can hover,
  // and only once the browser is idle.
  useEffect(() => {
  if (!window.matchMedia("(hover: hover)").matches) return;

  const run = () => {
    PRELOAD.forEach((k) => {
      const img = new Image();
      img.decoding = "async";
      img.src = hoverItems[k].image;
    });
  };

  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run);
    return () => window.cancelIdleCallback(id);
  }

  // Fallback for browsers without requestIdleCallback (e.g. older Safari)
  const id = window.setTimeout(run, 1500);
  return () => window.clearTimeout(id);
}, []);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2, ease: "easeOut" }}
      className="relative mt-2 text-zinc-500 dark:text-zinc-400"
      onPointerLeave={bind.onDeactivate}
    >
      <p className="text-sm leading-relaxed">
        Hey there, I’m <span className="text-black dark:text-white">David</span>
        !
      </p>
      <p className="mt-2 text-sm leading-relaxed">
        I'm a developer driven by curiosity and a desire to understand how
        things work. From{" "}
        <HoverWord id="cpp" {...bind}>
          C++ programming
        </HoverWord>{" "}
        to{" "}
        <HoverWord id="physics" {...bind}>
          physics
        </HoverWord>
        , I enjoy turning complex ideas into something tangible.
      </p>

      <p className="mt-2 text-sm leading-relaxed">
        I'm currently building my fundamentals, experimenting with new concepts,
        and exploring{" "}
        <HoverWord id="simulations" {...bind}>
          simulations & embedded systems
        </HoverWord>
        .
      </p>

      <p className="mt-2 text-sm leading-relaxed">
        My long-term ambition is to contribute to something bigger, from
        engineering systems to{" "}
        <HoverWord id="space" {...bind}>
          space exploration
        </HoverWord>
        .
      </p>

      {/* Expandable "yap more" section */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id="about-more"
            key="more"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{
              height: { duration: reduce ? 0 : 0.5, ease: EASE },
              opacity: { duration: reduce ? 0 : 0.3 },
            }}
            className="overflow-hidden"
          >
            <motion.div
              variants={listVariants}
              initial="hidden"
              animate="show"
              className="space-y-2 pt-2"
            >
              <motion.p
                variants={itemVariants}
                className="text-sm leading-relaxed"
              >
                Alongside all of that, I also do{" "}
                <HoverWord id="fullstack" {...bind}>
                  full-stack
                </HoverWord>{" "}
                development. Web apps are where I started, and I still genuinely
                enjoy them: going from an empty folder to something people can
                open and use never gets old.
              </motion.p>

              <motion.p
                variants={itemVariants}
                className="text-sm leading-relaxed"
              >
                But I've always wanted{" "}
                  something bigger
                , something beyond the screen, where code touches{" "}
                <HoverWord id="realworld" {...bind}>
                  the real world
                </HoverWord>
                : hardware, physics and systems that actually move.
              </motion.p>

              <motion.p
                variants={itemVariants}
                className="text-sm leading-relaxed"
              >
                So the plan is simple: I’ll keep building{" "}
                  web projects
                while shifting my main focus toward{" "}
                  C++
                ,{" "}
                <HoverWord id="simulations" {...bind}>
                  simulations
                </HoverWord>
                , and{" "}
                <HoverWord id="embedded" {...bind}>
                  embedded programming
                </HoverWord>
                .
              </motion.p>

              <motion.p
                variants={itemVariants}
                className="text-sm leading-relaxed"
              >
                What is the future? Master{" "}
                  C++
                , tackle{" "}
                <HoverWord id="realworld" {...bind}>
                  real-world engineering challenges
                </HoverWord>
                , and eventually combine it with{" "}
                <HoverWord id="python" {...bind}>
                  Python
                </HoverWord>{" "}
                to build intelligent,{" "}
                <HoverWord id="autonomous" {...bind}>
                  autonomous systems
                </HoverWord>
                .
              </motion.p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="about-more"
        className="mt-3 cursor-pointer text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-700 focus:outline-none dark:hover:text-zinc-300"
      >
        {open ? "yap less ⤴" : "yap more ⤵"}
      </button>

      {/* Hover image */}
      <AnimatePresence>
        {active && (
          <motion.div
            key={active}
            style={{
              x: cursorX,
              y: cursorY,
              translateX: "-50%",
            }}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{
              opacity: { duration: 0.12 },
              scale: { duration: 0.12, ease: "easeOut" },
            }}
            className="pointer-events-none fixed left-0 top-0 z-50 w-48 overflow-hidden rounded-xl shadow-2xl"
          >
            <img
              src={hoverItems[active].image}
              alt={hoverItems[active].alt}
              decoding="async"
              draggable={false}
              className="aspect-[4/3] w-full rounded-xl object-cover"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}