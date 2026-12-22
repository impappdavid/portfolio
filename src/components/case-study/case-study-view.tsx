"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  type Variants,
} from "framer-motion";
import { ChevronLeft } from "lucide-react";
import Footer from "@/components/my-components/home/footer";
import { Comments, CommentsToggle, } from "@/components/case-study/comments";
import type { CaseStudy, CaseStudyBlock } from "@/types/case-study";

/* -------------------------------------------------------------------------- */
/*  Which blocks can be commented on (select text inside them)                */
/* -------------------------------------------------------------------------- */

const COMMENTABLE = new Set<CaseStudyBlock["type"]>([
  "text",
  "list",
  "callout",
  "timeline",
  "decision-log",
]);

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
            className="max-w-[92vw] text-center text-xs text-zinc-300"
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

function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/(`[^`]+`)/g).map((part, i) =>
        part.length > 2 && part.startsWith("`") && part.endsWith("`") ? (
          <code
            key={i}
            className="rounded bg-zinc-200/70 px-1 py-0.5 text-[0.85em] text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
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
      className="group block w-full overflow-hidden rounded-xl border border-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-800"
    >
      <img
        src={src}
        alt={caption}
        className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </button>
  );
}

function Figure({ src, caption }: { src: string; caption: string }) {
  return (
    <figure className="my-4">
      <ZoomImage src={src} caption={caption} />
      <figcaption className="mt-2 text-center text-xs text-zinc-400">
        {caption}
      </figcaption>
    </figure>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md bg-zinc-200/70 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
      {children}
    </span>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="rounded-xl border border-zinc-300 p-3 dark:border-zinc-800">
      <div className="text-xs text-zinc-400">{label}</div>
      <div className="mt-0.5 text-sm font-medium text-zinc-800 dark:text-zinc-100">
        {value}
      </div>
    </div>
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

function MetricGrid({
  items,
}: {
  items: { value: string; label: string; before?: string; change?: string }[];
}) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.map((m) => (
        <div
          key={m.label}
          className="rounded-xl border border-zinc-300 p-3 dark:border-zinc-800"
        >
          <div className="text-xs text-zinc-400">{m.label}</div>
          {m.before ? (
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="text-xs text-zinc-400 line-through">
                {m.before}
              </span>
              <span className="text-xs text-zinc-400">→</span>
              <span className="text-base font-semibold text-zinc-800 dark:text-zinc-100">
                {m.value}
              </span>
            </div>
          ) : (
            <div className="mt-0.5 text-base font-semibold text-zinc-800 dark:text-zinc-100">
              {m.value}
            </div>
          )}
          {m.change && (
            <div className="mt-0.5 text-xs font-medium text-emerald-500">
              {m.change}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function BeforeAfterSlider({
  before,
  after,
  caption,
}: {
  before: string;
  after: string;
  caption: string;
}) {
  const [pos, setPos] = useState(50);
  return (
    <figure className="my-4">
      <div className="relative aspect-[4/3] w-full select-none overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-800">
        <img
          src={after}
          alt="After"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
        />
        <img
          src={before}
          alt="Before"
          draggable={false}
          className="absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
        />
        <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">
          Before
        </span>
        <span className="absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-medium text-white">
          After
        </span>
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]"
          style={{ left: `${pos}%`, transform: "translateX(-50%)" }}
        >
          <div className="absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[10px] text-zinc-700 shadow-lg">
            ↔
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Compare before and after"
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
      <figcaption className="mt-2 text-center text-xs text-zinc-400">
        {caption}
      </figcaption>
    </figure>
  );
}

function BlockView({ block }: { block: CaseStudyBlock }) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  switch (block.type) {
    case "text":
      return (
        <p>
          <Inline text={block.text} />
        </p>
      );

    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag
          className={`space-y-1 pl-5 ${
            block.ordered ? "list-decimal" : "list-disc"
          }`}
        >
          {block.items.map((item) => (
            <li key={item}>
              <Inline text={item} />
            </li>
          ))}
        </Tag>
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
            <p className="mt-2 text-center text-xs text-zinc-400">
              {block.caption}
            </p>
          )}
        </div>
      );

    case "equation":
      return (
        <div className="rounded-xl border border-zinc-300 bg-zinc-100/60 px-3 py-3 text-center dark:border-zinc-800 dark:bg-zinc-900/60">
          <div className="font-mono text-sm text-zinc-800 dark:text-zinc-100">
            {block.text}
          </div>
          {block.note && (
            <div className="mt-1 text-xs text-zinc-400">{block.note}</div>
          )}
        </div>
      );

    case "code":
      return (
        <div className="overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-800">
          {block.label && (
            <div className="border-b border-zinc-300 bg-zinc-100 px-3 py-1.5 text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
              {block.label}
            </div>
          )}
          <pre className="overflow-x-auto bg-zinc-100/60 p-3 text-xs leading-relaxed text-zinc-700 dark:bg-zinc-900/60 dark:text-zinc-300">
            <code>
              {Array.isArray(block.code) ? block.code.join("\n") : block.code}
            </code>
          </pre>
        </div>
      );

    case "stats":
      return <StatGrid items={block.items} />;

    case "table":
      return (
        <div className="overflow-x-auto rounded-xl border border-zinc-300 dark:border-zinc-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-100 text-zinc-500 dark:bg-zinc-900">
              <tr>
                {block.headers.map((h) => (
                  <th key={h} className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="text-zinc-600 dark:text-zinc-300">
              {block.rows.map((row, i) => (
                <tr
                  key={i}
                  className="border-t border-zinc-300 dark:border-zinc-800"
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
      );

    case "callout":
      return (
        <div className="rounded-xl border-l-2 border-blue-500 bg-blue-500/5 px-4 py-3">
          <div className="text-xs font-medium tracking-wider text-blue-500">
            {block.label ?? "Key insight"}
          </div>
          <div className="mt-1 text-sm text-zinc-700 dark:text-zinc-200">
            <Inline text={block.text} />
          </div>
        </div>
      );

    case "timeline":
      return (
        <ol className="relative ml-1.5 border-l border-zinc-300 dark:border-zinc-800">
          {block.items.map((step) => (
            <li key={step.when} className="relative pb-5 pl-5 last:pb-0">
              <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-blue-500" />
              <div className="text-xs text-zinc-400">{step.when}</div>
              <div className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
                {step.title}
              </div>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                {step.text}
              </p>
            </li>
          ))}
        </ol>
      );

    case "decision-log":
      return (
        <div className="space-y-2">
          {block.items.map((d) => (
            <div
              key={d.title}
              className="rounded-xl border border-zinc-300 p-3 dark:border-zinc-800"
            >
              <div className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
                {d.title}
              </div>
              <dl className="mt-2 space-y-1 text-xs">
                <div className="flex gap-2">
                  <dt className="w-16 shrink-0 text-emerald-500">Chose</dt>
                  <dd className="text-zinc-600 dark:text-zinc-300">
                    {d.chose}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-16 shrink-0 text-zinc-400">Rejected</dt>
                  <dd className="text-zinc-600 dark:text-zinc-300">
                    {d.rejected}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-16 shrink-0 text-zinc-400">Why</dt>
                  <dd className="text-zinc-600 dark:text-zinc-300">{d.why}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      );

    case "before-after":
      return (
        <BeforeAfterSlider
          before={block.before}
          after={block.after}
          caption={block.caption}
        />
      );

    case "links":
      return (
        <div
          className="relative flex flex-col space-y-4"
          onMouseLeave={() => setHoveredId(null)}
        >
          {block.items.map((group) => (
            <div key={group.topic} className="flex flex-col space-y-1">
              {group.links.map((l, idx) => {
                const id = `${group.topic}|${l.href}|${l.label}`;
                const external = /^https?:\/\//i.test(l.href);
                const isHovered = hoveredId === id;

                return (
                  <a
                    key={id}
                    href={l.href}
                    {...(external && {
                      target: "_blank",
                      rel: "noopener noreferrer",
                    })}
                    onMouseEnter={() => setHoveredId(id)}
                    className="relative flex items-start rounded-lg px-2 py-1.5 transition-colors"
                  >
                    {/* Sliding background hover box */}
                    {isHovered && (
                      <motion.div
                        layoutId="hoverHighlight"
                        initial={false}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{
                          type: "spring",
                          stiffness: 400,
                          damping: 30,
                        }}
                        className="absolute inset-0 rounded-md bg-zinc-300/60 dark:bg-zinc-800/60"
                      />
                    )}

                    <div className="relative z-10 flex w-full items-start">
                      {/* Topic column (replaces the year) */}
                      <span className="w-28 shrink-0 select-none pr-3 font-mono text-xs leading-5 text-zinc-500">
                        {idx === 0 ? group.topic : ""}
                      </span>

                      {/* Source title */}
                      <span
                        className={`text-sm transition-colors duration-150 ${
                          isHovered
                            ? "text-zinc-900 dark:text-white"
                            : "text-zinc-900 dark:text-zinc-400"
                        }`}
                      >
                        {l.label}
                        {external ? " ↗" : ""}
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          ))}
        </div>
      );
  }
}

/* -------------------------------------------------------------------------- */
/*  Page                                                                      */
/* -------------------------------------------------------------------------- */

export function CaseStudyView({
  caseStudy,
  slug,
}: {
  caseStudy: CaseStudy;
  /** Pass this from your [slug]/page.tsx. Falls back to the end of `eyebrow`. */
  slug?: string;
}) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);

  const [showComments, setShowComments] = useState(true);

  const resolvedSlug = slug ?? caseStudy.eyebrow?.split("/").pop() ?? "";

  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 30,
    restDelta: 0.001,
  });

  const items = useMemo(
    () => [
      { id: "summary", label: "Summary" },
      ...caseStudy.sections.map((s) => ({ id: s.id, label: s.title })),
    ],
    [caseStudy],
  );
  const [active, setActive] = useState("summary");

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

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const backClass =
    "flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 focus:outline-none dark:hover:text-zinc-100";

  return (
    <LightboxContext.Provider value={setLightbox}>
      <motion.div
        aria-hidden="true"
        style={{ scaleX }}
        className="fixed inset-x-0 top-0 z-50 h-0.5 origin-left bg-blue-500"
      />

      <div className="flex min-h-screen w-full flex-col items-center justify-between pt-24">
        <main className="relative w-full max-w-lg px-4 pb-96 sm:px-0">
          <aside className="absolute right-full top-0 mr-8 hidden h-full w-36 lg:block">
            <motion.nav
              aria-label="On this page"
              className="fixed top-26"
              initial={reduce ? false : { opacity: 0, x: -12 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.5, delay: 0.25, ease: EASE }}
            >
              <button
                type="button"
                onClick={goBack}
                className={`${backClass} mb-3`}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>

              <ul className="space-y-1.5 border-l border-zinc-300 dark:border-zinc-800">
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
                        className={`-ml-px block border-l py-0.5 pl-3 text-xs transition-colors ${
                          isActive
                            ? "border-blue-500 font-medium text-zinc-900 dark:text-zinc-50"
                            : "border-transparent text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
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

          {/* Summary / Header */}
          <motion.section
            id="summary"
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
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
            </motion.div>

            {caseStudy.eyebrow && (
              <motion.span
                variants={childVariants}
                className="block text-xs font-medium tracking-wider text-zinc-400"
              >
                {caseStudy.eyebrow}
              </motion.span>
            )}

            <motion.h1
              variants={childVariants}
              className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50"
            >
              {caseStudy.title}
            </motion.h1>

            <motion.p
              variants={childVariants}
              data-comment-block=""
              data-section="summary"
              data-block={0}
              className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400"
            >
              {caseStudy.description}
            </motion.p>

            {caseStudy.tags && caseStudy.tags.length > 0 && (
              <motion.div
                variants={childVariants}
                className="mt-3 flex flex-wrap gap-1.5"
              >
                {caseStudy.tags.map((t) => (
                  <Tag key={t}>{t}</Tag>
                ))}
              </motion.div>
            )}

            {caseStudy.cover && (
              <motion.div variants={childVariants}>
                <Figure
                  src={caseStudy.cover.src}
                  caption={caseStudy.cover.caption}
                />
              </motion.div>
            )}

            {caseStudy.stats && caseStudy.stats.length > 0 && (
              <motion.div variants={childVariants} className="mt-3">
                <StatGrid items={caseStudy.stats} />
              </motion.div>
            )}
          </motion.section>

          {/* Sections */}
          {caseStudy.sections.map((section, i) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 pt-12"
            >
              <Reveal>
                <span className="text-xs font-medium tracking-wider text-zinc-400">
                  /{String(i + 1).padStart(2, "0")}
                </span>
                <h2 className="mt-1 text-lg font-semibold text-zinc-800 dark:text-zinc-100">
                  {section.title}
                </h2>
              </Reveal>

              <div className="mt-3 space-y-3 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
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

          {/* Text-selection comments: margin card, bubbles, thread boxes */}
           <Comments
            slug={resolvedSlug}
            show={showComments}
            onShowChange={setShowComments}
          />
        </main>

        <div className="w-full">
          <Footer />
        </div>
      </div>

      <Lightbox item={lightbox} onClose={closeLightbox} />
    </LightboxContext.Provider>
  );
}