"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Caveat } from "next/font/google";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  type Variants,
} from "framer-motion";
import { BookMarked, ChevronLeft, Link2 } from "lucide-react";
import {
  Comments,
  CommentsToggle,
} from "@/components/case-study/comments";
import type { Block, LinkItem, Project } from "@/types/project";
import { goBackOrHome } from "@/lib/nav-history";
import { goWithTransition } from "@/components/page-transition";

const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: ["500", "700"] });

/* -------------------------------------------------------------------------- */
/*  Which blocks can be commented on (select text inside them)                */
/* -------------------------------------------------------------------------- */

const COMMENTABLE = new Set<Block["type"]>(["text", "list", "callout"]);

/* -------------------------------------------------------------------------- */
/*  Animation helpers                                                         */
/* -------------------------------------------------------------------------- */

const EASE = [0.22, 1, 0.36, 1] as const;

const parentVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.05 } },
};

const childVariants: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

const VIEWPORT = { once: true, margin: "0px 0px -8% 0px" } as const;

/* Framer Motion's `pathLength` in `initial`/`whileInView` only accepts
   CustomValueType/MotionValue, not plain numbers, in this version. Cast the
   two pathLength targets once here so the JSX below stays clean. */
const PATH_FROM = { pathLength: 0 } as any;
const PATH_TO = { pathLength: 1 } as any;

// Fades up once when it scrolls into view.
function Reveal({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEWPORT}
      transition={{ duration: 0.55, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}

// Children appear one after another when the group scrolls into view.
function Stagger({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      variants={parentVariants}
      initial={reduce ? "show" : "hidden"}
      whileInView="show"
      viewport={VIEWPORT}
    >
      {children}
    </motion.div>
  );
}

function StaggerItem({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <motion.div className={className} variants={childVariants}>
      {children}
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Sketch helpers. The wobble is only ever applied to border/line layers,    */
/*  never to text, so everything stays easy to read.                          */
/* -------------------------------------------------------------------------- */

const WOBBLE = { filter: "url(#doc-sketch)" } as const;
const ROUGH = "rounded-[10px_14px_11px_13px/13px_10px_14px_11px]";

function DocDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id="doc-sketch" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

// A box with a hand-drawn border. The content sits on top, un-distorted.
function SketchBox({
  children,
  className = "",
  tone = "default",
}: {
  children: React.ReactNode;
  className?: string;
  tone?: "default" | "blue";
}) {
  return (
    <div className={`relative ${className}`}>
      <span
        aria-hidden="true"
        style={WOBBLE}
        className={`pointer-events-none absolute inset-0 border-[1.5px] ${ROUGH} ${
          tone === "blue"
            ? "border-sky-500 bg-sky-500/5"
            : "border-zinc-400 dark:border-zinc-600"
        }`}
      />
      <div className="relative">{children}</div>
    </div>
  );
}

// Wavy dashed line between sections.
function Divider() {
  return (
    <svg
      viewBox="0 0 100 4"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="h-1 w-full text-zinc-300 dark:text-zinc-700"
      style={WOBBLE}
    >
      <path
        d="M1 2 Q25 0.5 50 2.2 T99 1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeDasharray="3 5"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// Squiggle that draws itself under section titles.
function Squiggle() {
  const reduce = useReducedMotion();
  return (
    <svg
      viewBox="0 0 100 6"
      preserveAspectRatio="none"
      aria-hidden="true"
      className="mt-0.5 h-1.5 w-20 text-black dark:text-white"
      style={WOBBLE}
    >
      <motion.path
        d="M2 3.4 Q9 0.6 16 3.2 T30 3 T44 3.4 T58 2.8 T72 3.3 T86 3 T98 3.2"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        initial={reduce ? false : PATH_FROM}
        whileInView={PATH_TO}
        viewport={VIEWPORT}
        transition={{ duration: 0.7, ease: "easeOut" }}
      />
    </svg>
  );
}

/* -------------------------------------------------------------------------- */
/*  The string: a helicopter at the top, a stickman sliding down it           */
/* -------------------------------------------------------------------------- */

const STRING_GAP = 10; // px between the text column and the string
const STRING_W = 30;
const MAN_H = 50;
const HOOK_Y = 15; // where the string leaves the helicopter

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

function ScrollString() {
  const reduce = useReducedMotion();
  const wrap = useRef<HTMLDivElement>(null);
  const man = useRef<HTMLDivElement>(null);
  const body = useRef<SVGGElement>(null);
  const legL = useRef<SVGPolylineElement>(null);
  const legR = useRef<SVGPolylineElement>(null);
  const heli = useRef<SVGGElement>(null);
  const rotorA = useRef<SVGGElement>(null);
  const rotorB = useRef<SVGGElement>(null);
  const tailR = useRef<SVGGElement>(null);
  const [h, setH] = useState(0);

  // The string is as tall as the content.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const measure = () => setH(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Follow the scroll position. No React renders here, just attribute updates.
  useEffect(() => {
    if (h < 120) return;
    let raf = 0;
    let last = 0;
    let cur = -1;
    let prev = 0;
    let vel = 0;

    const frame = (ms: number) => {
      const t = ms / 1000;
      const dt = Math.min(0.05, last ? t - last : 0.016);
      last = t;

      const max = document.documentElement.scrollHeight - window.innerHeight;
      const p = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
      const target = 12 + p * (h - 60); // from just under the helicopter to the knot

      if (cur < 0) {
        cur = target;
        prev = target;
      } else if (reduce) cur = target;
      else cur += (target - cur) * Math.min(1, dt * 9);

      vel += ((cur - prev) / dt - vel) * Math.min(1, dt * 10);
      prev = cur;

      const idle = reduce ? 0 : Math.sin(t * 1.3) * 2.2;
      const tilt = reduce ? 0 : clamp(-vel * 0.012, -14, 14) + idle;
      const spread = reduce ? 0 : clamp(Math.abs(vel) * 0.03, 0, 24);
      const dang = reduce ? 0 : Math.sin(t * 2.6) * 3;

      if (man.current) man.current.style.transform = `translate3d(0, ${cur.toFixed(1)}px, 0)`;
      // he swings from his hands on the string
      body.current?.setAttribute("transform", `rotate(${tilt.toFixed(2)} 15 6.5)`);
      legL.current?.setAttribute("transform", `rotate(${(spread + dang).toFixed(1)} 13 32)`);
      legR.current?.setAttribute("transform", `rotate(${(-spread + dang).toFixed(1)} 13 32)`);

      if (!reduce) {
        // the helicopter: spinning rotors and a tiny hover
        heli.current?.setAttribute(
          "transform",
          `translate(0 ${(Math.sin(t * 3.1) * 0.7).toFixed(2)}) rotate(${(Math.sin(t * 1.7) * 1.4).toFixed(2)} 16 7)`,
        );
        rotorA.current?.setAttribute(
          "transform",
          `translate(16 -5.5) scale(${Math.cos(t * 13).toFixed(3)} 1) translate(-16 5.5)`,
        );
        rotorB.current?.setAttribute(
          "transform",
          `translate(16 -5.5) scale(${Math.cos(t * 13 + 1.9).toFixed(3)} 1) translate(-16 5.5)`,
        );
        tailR.current?.setAttribute(
          "transform",
          `translate(48 1.5) scale(1 ${Math.cos(t * 17).toFixed(3)}) translate(-48 -1.5)`,
        );
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [h, reduce]);

  return (
    <div
      ref={wrap}
      aria-hidden="true"
      className="pointer-events-none absolute bottom-96 top-0 hidden lg:block"
      style={{ left: `calc(100% + ${STRING_GAP}px)`, width: STRING_W }}
    >
      {/* the string, hanging from the helicopter, with a knot at the bottom */}
      {h > 0 && (
        <svg
          width={STRING_W}
          height={h}
          viewBox={`0 0 ${STRING_W} ${h}`}
          className="absolute inset-0 overflow-visible text-zinc-500 dark:text-zinc-400"
        >
          <g
            style={WOBBLE}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={`M15 ${HOOK_Y} L15 ${h - 8}`} strokeWidth={1.5} />
            <circle cx={15} cy={h - 5} r={3.2} />

            {/* the helicopter (it faces right) */}
            <g ref={heli} className="text-zinc-800 dark:text-zinc-100" strokeWidth={1.6}>
              {/* main rotor */}
              <path d="M16 -0.5 L16 -5.5" />
              <g ref={rotorA}>
                <path d="M-8 -5.5 L40 -5.5" strokeWidth={1.8} />
              </g>
              <g ref={rotorB}>
                <path d="M-2 -5.5 L34 -5.5" strokeWidth={1.1} opacity={0.5} />
              </g>
              {/* tail */}
              <path d="M27 5.5 L46 2.5 M27 9 L46 4.2" />
              <path d="M44.5 2.6 L47.4 -3.6 L50 -2.6 L47.6 4" />
              <g ref={tailR}>
                <path d="M48 -3.5 L48 6.5" strokeWidth={1.3} />
              </g>
              {/* body, window, skids */}
              <path
                d="M4 8 Q4 -0.5 16 -0.5 Q28.5 -0.5 29 8 Q29 14.5 21 14.5 L9 14.5 Q4 14.5 4 8 Z"
                className="fill-white dark:fill-zinc-900"
              />
              <path d="M18 2.6 Q25.5 2.2 27.2 7.5 L18 7.8 Z" strokeWidth={1.2} />
              <path d="M5 18 L28 18 M10 14.5 L9.4 18 M22 14.5 L22.6 18" />
              <circle cx={15} cy={15.4} r={1.3} fill="currentColor" stroke="none" />
            </g>
          </g>
        </svg>
      )}

      {/* the stickman: hands on the string, legs wrapped around it */}
      <div ref={man} className="absolute left-0 top-0" style={{ width: STRING_W, height: MAN_H }}>
        <svg
          viewBox="0 0 30 50"
          width={STRING_W}
          height={MAN_H}
          className="overflow-visible text-zinc-800 dark:text-zinc-100"
        >
          <g
            style={WOBBLE}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <g ref={body}>
              {/* arms: both hands gripping the string above his head */}
              <path d="M13 19.5 L7.5 12.5 L14.2 7.2" />
              <path d="M13 19.5 L19.5 12.5 L15.8 5.8" />
              <circle cx={14.2} cy={7.2} r={1.5} fill="currentColor" stroke="none" />
              <circle cx={15.8} cy={5.8} r={1.5} fill="currentColor" stroke="none" />

              {/* head + body */}
              <circle cx={13} cy={14.5} r={3.6} className="fill-white dark:fill-zinc-900" />
              <path d="M13 18.1 L13 32" />

              {/* legs: crossing over the string, wrapped around it */}
              <polyline ref={legL} points="13,32 8.5,37.5 16.2,41.5 11.5,47" />
              <polyline ref={legR} points="13,32 18.5,36.5 12,41 17.5,46" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Lightbox                                                                  */
/* -------------------------------------------------------------------------- */

type LightboxItem = { src: string; caption: string };
const LightboxContext = createContext<(item: LightboxItem) => void>(() => {});

function Lightbox({
  item,
  onClose,
}: {
  item: LightboxItem | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [item, onClose]);

  return (
    <AnimatePresence>
      {item && (
        <motion.div
          key="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={item.caption}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          onClick={onClose}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-black/85 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close image"
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-lg text-white transition-colors hover:bg-white/20 focus:outline-none"
          >
            ✕
          </button>

          <motion.img
            src={item.src}
            alt={item.caption}
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ duration: 0.2, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80vh] max-w-[92vw] rounded-xl object-contain shadow-2xl"
          />

          <p
            onClick={(e) => e.stopPropagation()}
            className={`${hand.className} max-w-[92vw] text-center text-xl text-zinc-300`}
          >
            {item.caption}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* -------------------------------------------------------------------------- */
/*  Building blocks                                                           */
/* -------------------------------------------------------------------------- */

// Supports `inline code` inside any text from the JSON.
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
          <code
            key={i}
            className="rounded bg-zinc-200/70 px-1 py-0.5 font-mono text-[0.85em] text-zinc-800 dark:bg-zinc-800 dark:text-zinc-100"
          >
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </>
  );
}

function ZoomImage({ src, caption }: { src: string; caption: string }) {
  const open = useContext(LightboxContext);
  return (
    <button
      type="button"
      onClick={() => open({ src, caption })}
      aria-label={`Open image: ${caption}`}
      className="group relative block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
    >
      <span className="block overflow-hidden rounded-[9px]">
        <img
          src={src}
          alt={caption}
          className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </span>
      <span
        aria-hidden="true"
        style={WOBBLE}
        className={`pointer-events-none absolute -inset-px border-[1.5px] border-zinc-500 dark:border-zinc-500 ${ROUGH}`}
      />
    </button>
  );
}

function Figure({ src, caption }: { src: string; caption: string }) {
  return (
    <figure className="my-4">
      <ZoomImage src={src} caption={caption} />
      <figcaption
        className={`${hand.className} mt-2 text-center text-lg leading-5 text-zinc-500 dark:text-zinc-400`}
      >
        {caption}
      </figcaption>
    </figure>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span
      className={`${hand.className} rounded-[7px_4px_8px_4px] border-[1.5px] border-zinc-400 px-2 text-base font-bold leading-5 text-zinc-600 dark:border-zinc-600 dark:text-zinc-300`}
    >
      {children}
    </span>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <SketchBox className="h-full">
      <div className="p-3">
        <div
          className={`${hand.className} text-3xl font-bold leading-8 text-zinc-800 dark:text-zinc-100`}
        >
          {value}
        </div>
        <div className="text-xs text-zinc-500 dark:text-zinc-400">{label}</div>
      </div>
    </SketchBox>
  );
}

function StatGrid({ items }: { items: { value: string; label: string }[] }) {
  const cols =
    items.length === 1
      ? "grid-cols-1"
      : items.length === 2 || items.length === 4
        ? "grid-cols-2"
        : "grid-cols-3";
  return (
    <Stagger className={`grid gap-2 ${cols}`}>
      {items.map((s) => (
        <StaggerItem key={s.label}>
          <Stat value={s.value} label={s.label} />
        </StaggerItem>
      ))}
    </Stagger>
  );
}

function CodeBlock({ label, code }: { label?: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard not available */
    }
  };

  return (
    <SketchBox>
      <div className="overflow-hidden rounded-[10px]">
        <div className="flex items-center justify-between border-b border-dashed border-zinc-300 bg-zinc-100/70 px-3 py-0.5 dark:border-zinc-700 dark:bg-zinc-900/70">
          <span
            className={`${hand.className} text-lg font-bold leading-6 text-zinc-500 dark:text-zinc-400`}
          >
            {label ?? "code"}
          </span>
          <button
            type="button"
            onClick={copy}
            className={`${hand.className} cursor-pointer text-lg font-bold leading-6 text-zinc-500 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-400 dark:hover:text-sky-400`}
          >
            {copied ? "copied!" : "copy"}
          </button>
        </div>
        <pre className="overflow-x-auto bg-zinc-100/50 p-3 font-mono text-[13px] leading-relaxed text-zinc-800 dark:bg-zinc-900/50 dark:text-zinc-200">
          <code>{code}</code>
        </pre>
      </div>
    </SketchBox>
  );
}

/* -------------------------------------------------------------------------- */
/*  Link preview cards (one style per platform). Unchanged on purpose.        */
/* -------------------------------------------------------------------------- */

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  "C++": "#f34b7d",
  C: "#555555",
  Rust: "#dea584",
  Go: "#00add8",
  Java: "#b07219",
  HTML: "#e34c26",
  CSS: "#563d7c",
};

function getHostname(href: string) {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return "External link";
  }
}

function isCaseStudy(link: LinkItem) {
  return link.kind === "case-study";
}

function isWideLink(link: LinkItem) {
  return /github\.com/i.test(link.href);
}

/* ----------------------------- YouTube card ------------------------------ */

function YouTubeCard({ link }: { link: LinkItem }) {
  const thumbnail = (() => {
    if (link.image) return link.image;
    try {
      const url = new URL(link.href);
      const id =
        url.hostname === "youtu.be"
          ? url.pathname.slice(1)
          : url.searchParams.get("v");
      return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : null;
    } catch {
      return null;
    }
  })();

  const meta = [link.views, link.posted].filter(Boolean).join(" · ");

  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${link.label} — opens in a new tab`}
      className="group block h-full rounded-3xl border border-zinc-200 bg-white p-2.5 transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-zinc-200 dark:bg-zinc-800">
        {thumbnail && (
          <img
            src={thumbnail}
            alt={`${link.label} thumbnail`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        )}
        {link.duration && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white">
            {link.duration}
          </span>
        )}
      </div>

      <div className="mt-3 flex gap-2.5 px-1 pb-1">
        <div className="min-w-0">
          <h4 className="line-clamp-2 text-sm font-medium leading-5 text-zinc-900 dark:text-zinc-100">
            {link.label}
          </h4>

          {meta && (
            <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
              {meta}
            </p>
          )}
        </div>
      </div>
    </a>
  );
}

/* ------------------------------ GitHub card ------------------------------ */

function GitHubCard({ link }: { link: LinkItem }) {
  const langColor =
    link.languageColor ??
    (link.language ? LANGUAGE_COLORS[link.language] : undefined) ??
    "#8b949e";

  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${link.label} — opens in a new tab`}
      className="group flex h-full flex-col rounded-xl border border-zinc-300 bg-white p-4 transition-colors hover:border-zinc-400 dark:border-[#30363d] dark:bg-[#0d1117] dark:hover:border-[#8b949e]"
    >
      <div className="flex items-center gap-2">
        <BookMarked
          className="h-4 w-4 shrink-0 text-zinc-500 dark:text-[#8b949e]"
          aria-hidden="true"
        />
        <h4 className="truncate text-sm font-semibold text-blue-600 group-hover:underline dark:text-[#4493f8]">
          {link.label}
        </h4>
        <span className="shrink-0 rounded-full border border-zinc-300 px-2 py-px text-[10px] font-medium text-zinc-500 dark:border-[#3d444d] dark:text-[#9198a1]">
          {link.visibility ?? "Public"}
        </span>
      </div>

      {link.description && (
        <p className="mt-2 line-clamp-3 text-xs leading-5 text-zinc-500 dark:text-[#9198a1]">
          {link.description}
        </p>
      )}

      {link.language && (
        <div className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-zinc-500 dark:text-[#9198a1]">
          <span
            aria-hidden="true"
            className="h-3 w-3 rounded-full"
            style={{ background: langColor }}
          />
          {link.language}
        </div>
      )}
    </a>
  );
}

/* -------------------------- Case study card (internal) -------------------- */

function CaseStudyCard({ link }: { link: LinkItem }) {
  return (
    <Link
      href={link.href}
      aria-label={`Read case study: ${link.label}`}
      className="group flex h-full flex-col rounded-3xl border border-zinc-200 bg-white p-2 transition-colors hover:border-zinc-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
    >
      {link.image && (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-zinc-200 dark:bg-zinc-800">
          <img
            src={link.image}
            alt={`${link.label} cover`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </div>
      )}

      <div className="flex flex-col items-start gap-2 p-2.5">
        <span className="rounded-md bg-blue-500/10 px-2 py-0.5 text-xs font-medium text-blue-500">
          Case study
        </span>
        <h4 className="line-clamp-2 text-sm font-medium leading-5 text-zinc-900 dark:text-zinc-100">
          {link.label}
        </h4>
      </div>
    </Link>
  );
}

/* --------------------- X / Twitter + generic summary card ---------------- */

function SummaryCard({ link, isX }: { link: LinkItem; isX: boolean }) {
  const hostname = getHostname(link.href);

  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${link.label} — opens in a new tab`}
      className="group block h-full rounded-3xl border border-zinc-200 bg-white p-2 transition-colors hover:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-zinc-200 dark:bg-zinc-800">
        {link.image ? (
          <img
            src={link.image}
            alt={`${link.label} thumbnail`}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-4xl font-bold text-white">
            {isX ? "𝕏" : hostname.charAt(0).toUpperCase()}
          </div>
        )}
      </div>

      <div className="flex flex-col border-t border-zinc-300 p-2.5 dark:border-zinc-800">
        <h4 className="line-clamp-1 text-sm font-medium text-zinc-900 dark:text-zinc-100">
          {link.label}
        </h4>

        <div className="mt-auto flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{link.metadata || hostname}</span>
        </div>
      </div>
    </a>
  );
}

/* --------------------------------- Router -------------------------------- */

function LinkPreviewCard({ link }: { link: LinkItem }) {
  const { href } = link;
  if (isCaseStudy(link)) return <CaseStudyCard link={link} />;
  if (/youtube\.com|youtu\.be/i.test(href)) return <YouTubeCard link={link} />;
  if (/github\.com/i.test(href)) return <GitHubCard link={link} />;
  return <SummaryCard link={link} isX={/twitter\.com|x\.com/i.test(href)} />;
}

/* -------------------------------------------------------------------------- */
/*  Block renderer                                                            */
/* -------------------------------------------------------------------------- */

function BlockView({ block }: { block: Block }) {
  switch (block.type) {
    case "text":
      return (
        <p>
          <Inline text={block.text} />
        </p>
      );

    case "list": {
      const ListTag = block.ordered ? "ol" : "ul";
      return (
        <ListTag
          className={`space-y-1.5 pl-5 marker:text-sky-500 ${
            block.ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {block.items.map((item) => (
            <li key={item}>
              <Inline text={item} />
            </li>
          ))}
        </ListTag>
      );
    }

    case "figure":
      return <Figure src={block.src} caption={block.caption} />;

    case "images":
      return (
        <div>
          <Stagger className="grid grid-cols-2 gap-2">
            {block.items.map((img) => (
              <StaggerItem key={img.src}>
                <ZoomImage src={img.src} caption={img.caption} />
              </StaggerItem>
            ))}
          </Stagger>
          {block.caption && (
            <p
              className={`${hand.className} mt-2 text-center text-lg leading-5 text-zinc-500 dark:text-zinc-400`}
            >
              {block.caption}
            </p>
          )}
        </div>
      );

    case "equation":
      return (
        <SketchBox>
          <div className="px-3 py-3 text-center">
            <div className="font-mono text-sm text-zinc-900 dark:text-zinc-100">
              {block.text}
            </div>
            {block.note && (
              <div
                className={`${hand.className} mt-1 text-lg leading-5 text-zinc-500 dark:text-zinc-400`}
              >
                {block.note}
              </div>
            )}
          </div>
        </SketchBox>
      );

    case "code":
      return (
        <CodeBlock
          label={block.label}
          code={Array.isArray(block.code) ? block.code.join("\n") : block.code}
        />
      );

    case "stats":
      return <StatGrid items={block.items} />;

    case "table":
      return (
        <SketchBox>
          <div className="overflow-x-auto rounded-[10px]">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-zinc-100/70 dark:bg-zinc-900/70">
                <tr>
                  {block.headers.map((h) => (
                    <th
                      key={h}
                      className={`${hand.className} px-3 py-1 text-lg font-bold leading-6 text-zinc-600 dark:text-zinc-300`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-zinc-700 dark:text-zinc-300">
                {block.rows.map((row, i) => (
                  <tr
                    key={i}
                    className="border-t border-dashed border-zinc-300 dark:border-zinc-700"
                  >
                    {row.map((cell, j) => (
                      <td key={j} className="px-3 py-2">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SketchBox>
      );

    case "callout":
      return (
        <SketchBox tone="blue">
          <div className="px-4 py-3">
            <div
              className={`${hand.className} text-xl font-bold leading-6 text-sky-500`}
            >
              {block.label ?? "Key insight"}
            </div>
            <div className="mt-1 text-[15px] leading-7 text-zinc-700 dark:text-zinc-200">
              <Inline text={block.text} />
            </div>
          </div>
        </SketchBox>
      );

    case "links":
      return (
        <Stagger className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {block.items.map((link) => (
            <StaggerItem
              key={link.href + link.label}
              className={`h-full ${isWideLink(link) ? "sm:col-span-2" : ""}`}
            >
              <LinkPreviewCard link={link} />
            </StaggerItem>
          ))}
        </Stagger>
      );
  }
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export function ProjectView({
  project,
  slug,
}: {
  project: Project;
  /** Pass this from your [slug]/page.tsx. Falls back to the end of `eyebrow`. */
  slug?: string;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);
  const [showComments, setShowComments] = useState(true);

  // "project:" prefix so a project and a case study with the same slug never share comments
  const commentKey = `project:${slug ?? project.eyebrow?.split("/").pop() ?? ""}`;

  // Scroll progress bar
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });

  // Menu entries come straight from the JSON sections.
  const items = useMemo(
    () => [
      { id: "overview", label: "Overview" },
      ...project.sections.map((s) => ({ id: s.id, label: s.title })),
    ],
    [project],
  );
  const [active, setActive] = useState("overview");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(entry.target.id);
        }
      },
      { rootMargin: "-25% 0px -65% 0px" },
    );
    items.forEach(({ id }) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [items]);

  const goTo = (id: string) => {
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
    setActive(id);
  };

  const goBack = () => goBackOrHome(router);

  const backClass = `${hand.className} flex cursor-pointer items-center gap-1 text-lg font-bold leading-5 text-zinc-500 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-400 dark:hover:text-sky-400`;

  return (
    <LightboxContext.Provider value={setLightbox}>
      <DocDefs />

      {/* Scroll progress */}
      <motion.div
        aria-hidden="true"
        style={{ scaleX }}
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-blue-500"
      />

      <div className="flex min-h-screen w-full flex-col items-center justify-between pt-24">
        {/* No transform on <main>, so the fixed menu inside it stays pinned to the screen. */}
        <main className="relative w-full max-w-lg px-4 pb-96 sm:px-0">
          {/* Contents menu (desktop) */}
          <aside className="absolute right-full top-0 mr-10 hidden h-full w-36 lg:block">
            <motion.nav
              aria-label="On this page"
              className="fixed top-26"
              initial={reduce ? false : { opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.25, ease: EASE }}
            >
              <button
                type="button"
                onClick={() => goWithTransition("/")}
                className={`${backClass} mb-3 text-sm`}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>

              <ul className="space-y-0.5 border-l border-zinc-300 dark:border-zinc-800">
                {items.map(({ id, label }) => {
                  const isActive = active === id;
                  return (
                    <li key={id}>
                      <a
                        href={`#${id}`}
                        onClick={(e) => {
                          e.preventDefault();
                          goTo(id);
                        }}
                        className={` -ml-px block border-l-2 py-0.5 pl-3 text-xs leading-5 transition-colors ${
                          isActive
                            ? "border-sky-500 font-bold text-zinc-900 dark:text-zinc-50"
                            : "border-transparent font-medium text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        }`}
                      >
                        {label}
                      </a>
                    </li>
                  );
                })}
              </ul>

              <CommentsToggle
                show={showComments}
                onChange={setShowComments}
              />
            </motion.nav>
          </aside>

          {/* Overview / header: staggered load animation */}
          <motion.section
            id="overview"
            className="scroll-mt-24"
            variants={parentVariants}
            initial={reduce ? "show" : "hidden"}
            animate="show"
          >
            <motion.div variants={childVariants} className="lg:hidden">
              <button
                type="button"
                onClick={goBack}
                className={`${backClass} mb-6`}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                Back
              </button>
            </motion.div>

            {project.eyebrow && (
              <motion.span
                variants={childVariants}
                className={`${hand.className} block text-md font-bold leading-5 text-zinc-400`}
              >
                {project.eyebrow}
              </motion.span>
            )}

            <motion.h1
              variants={childVariants}
              className={`${hand.className} mt-2 text-xl font-bold leading-tight text-zinc-900 sm:text-4xl dark:text-zinc-50`}
            >
              {project.title}
            </motion.h1>

            {/* Plain wrapper carries the comment attributes, so the bubble
                position isn't thrown off by the load animation on the <p>. */}
            <div
              data-comment-block=""
              data-section="summary"
              data-block={0}
              className="mt-2"
            >
              <motion.p
                variants={childVariants}
                className="text-[15px] leading-7 text-zinc-600 dark:text-zinc-300"
              >
                {project.description}
              </motion.p>
            </div>

            {project.tags && project.tags.length > 0 && (
              <motion.div
                variants={childVariants}
                className="mt-3 flex flex-wrap gap-1.5"
              >
                {project.tags.map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
              </motion.div>
            )}

            {project.cover && (
              <motion.div variants={childVariants}>
                <Figure
                  src={project.cover.src}
                  caption={project.cover.caption}
                />
              </motion.div>
            )}

            {project.stats && project.stats.length > 0 && (
              <motion.div variants={childVariants}>
                <StatGrid items={project.stats} />
              </motion.div>
            )}
          </motion.section>

          {/* Sections: each block fades up as it scrolls into view */}
          {project.sections.map((section, i) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 pt-10"
            >
              <Divider />

              <Reveal className="mt-8">
                <span
                  className={`${hand.className} text-xl font-bold leading-5 text-zinc-600 dark:text-zinc-300`}
                >
                  /{String(i + 1).padStart(2, "0")}
                </span>
                <h2
                  className={`${hand.className} mt-0.5 text-3xl font-bold leading-8 text-zinc-800 dark:text-zinc-100`}
                >
                  {section.title}
                </h2>
                <Squiggle />
              </Reveal>

              <div className="mt-4 space-y-4 text-[15px] leading-7 text-zinc-600 dark:text-zinc-300">
                {section.blocks.map((block, j) => (
                  <div
                    key={j}
                    {...(COMMENTABLE.has(block.type)
                      ? {
                          "data-comment-block": "",
                          "data-section": section.id,
                          "data-block": j,
                        }
                      : {})}
                  >
                    <Reveal>
                      <BlockView block={block} />
                    </Reveal>
                  </div>
                ))}
              </div>
            </section>
          ))}

          {/* Text-selection comments: bubbles + thread boxes in the right margin */}
          <Comments
            slug={commentKey}
            show={showComments}
            onShowChange={setShowComments}
          />

          {/* The string with the sliding stickman */}
          <ScrollString />
        </main>
      </div>

      <Lightbox item={lightbox} onClose={closeLightbox} />
    </LightboxContext.Provider>
  );
}