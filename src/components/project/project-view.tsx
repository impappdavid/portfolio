"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useSpring,
  type Variants,
} from "framer-motion";
import { BookMarked, ChevronLeft, Link2 } from "lucide-react";
import Footer from "@/components/my-components/home/footer";
import type { Block, LinkItem, Project } from "@/types/project";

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

// Supports `inline code` inside any text from the JSON.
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
      <div className="text-lg font-semibold text-zinc-800 dark:text-zinc-100">
        {value}
      </div>
      <div className="text-xs text-zinc-400">{label}</div>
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

/* -------------------------------------------------------------------------- */
/*  Link preview cards (one style per platform)                               */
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
          className={`space-y-1 pl-5 ${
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

export function ProjectView({ project }: { project: Project }) {
  const router = useRouter();
  const reduce = useReducedMotion();
  const [lightbox, setLightbox] = useState<LightboxItem | null>(null);
  const closeLightbox = useCallback(() => setLightbox(null), []);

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

  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const backClass =
    "flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 focus:outline-none dark:hover:text-zinc-100";

  return (
    <LightboxContext.Provider value={setLightbox}>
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
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
            </motion.div>

            {project.eyebrow && (
              <motion.span
                variants={childVariants}
                className="block text-xs font-medium tracking-wider text-zinc-400"
              >
                {project.eyebrow}
              </motion.span>
            )}

            <motion.h1
              variants={childVariants}
              className="mt-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50"
            >
              {project.title}
            </motion.h1>

            <motion.p
              variants={childVariants}
              className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400"
            >
              {project.description}
            </motion.p>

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
                  <Reveal key={j}>
                    <BlockView block={block} />
                  </Reveal>
                ))}
              </div>
            </section>
          ))}
        </main>

        <div className="w-full">
          <Footer />
        </div>
      </div>

      <Lightbox item={lightbox} onClose={closeLightbox} />
    </LightboxContext.Provider>
  );
}