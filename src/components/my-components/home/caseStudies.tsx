"use client";

import { useState } from "react";
import { Caveat } from "next/font/google";
import { motion, useReducedMotion, type Variants } from "framer-motion";
import Link from "next/link";
import { caseStudies, type CaseStudyEntry } from "@/app/data/case-study";
import { useViews } from "@/lib/views";
import { ChartNoAxesColumn } from "lucide-react";
import { useReportWide } from "@/lib/wide-content";

const handwriting = Caveat({ subsets: ["latin"], weight: ["500", "700"] });

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

/** Show this many before "view more" appears. */
const COLLAPSED_COUNT = 6;
/** Above this many total, the expanded grid uses 3 columns instead of 2. */
const THREE_COL_THRESHOLD = 30;

const EASE = [0.22, 1, 0.36, 1] as const;
const resizeTransition = { duration: 0.55, ease: EASE };

// Full class names so Tailwind can see them. Always 1 column on phones.
const GRID_CLASS = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
} as const;

const MAX_WIDTH = { 1: 512, 2: 896, 3: 1280 } as const;

const slugs = caseStudies.map((s) => s.slug);

const listVariants: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.05, delayChildren: 0.05 } },
};
const rowVariants: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
};

/** Group an already-sorted list by year, keeping the order. */
function groupByYear(list: CaseStudyEntry[]) {
  const groups: { year: string; items: CaseStudyEntry[] }[] = [];
  for (const item of list) {
    const last = groups[groups.length - 1];
    if (last && last.year === item.year) last.items.push(item);
    else groups.push({ year: item.year, items: [item] });
  }
  return groups;
}

/** 950 -> "950", 1200 -> "1.2k", 15300 -> "15k", 2400000 -> "2.4M" */
function formatCount(n: number) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const k = n / 1000;
    return `${k < 10 ? k.toFixed(1).replace(/\.0$/, "") : Math.round(k)}k`;
  }
  const m = n / 1_000_000;
  return `${m < 10 ? m.toFixed(1).replace(/\.0$/, "") : Math.round(m)}M`;
}

/* -------------------------------------------------------------------------- */
/*  Read-only view counter                                                    */
/* -------------------------------------------------------------------------- */

function Views({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      className={`flex shrink-0 items-center gap-1 text-xs font-medium transition-colors duration-150 ${
        active ? "text-sky-500 dark:text-sky-400" : "text-zinc-400"
      }`}
      aria-label={`${count} views`}
      title="Views"
    >
      <ChartNoAxesColumn className="w-4 h-4"/>
      <span className="tabular-nums">{formatCount(count)}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/*  "Coming soon" placeholder (text only)                                     */
/* -------------------------------------------------------------------------- */

function SoonText() {
  return (
    <div className="flex flex-col  justify-center gap-1 rounded-xl   py-2 ">
      
      <span
        className={`${handwriting.className} select-none text-lg font-bold leading-none text-zinc-400`}
      >
        coming s00n
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  One row                                                                   */
/* -------------------------------------------------------------------------- */

function Row({
  study,
  year,
  isHovered,
  onEnter,
  views,
}: {
  study: CaseStudyEntry;
  /** Text for the year column. Leave undefined to hide the column entirely. */
  year?: string;
  isHovered: boolean;
  onEnter: () => void;
  views: number;
}) {
  return (
    <motion.div
      variants={rowVariants}
      onMouseEnter={onEnter}
      className="relative flex items-center rounded-lg px-2 py-2"
    >
      {/* Sliding background hover box */}
      {isHovered && (
        <motion.div
          layoutId="hoverHighlight"
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
          className="absolute inset-0 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/60"
        />
      )}

      <div className="relative z-10 flex w-full items-center gap-3">
        <Link
          href={study.href}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          {year !== undefined && (
            <span
              className={`${handwriting.className} w-12 shrink-0 select-none text-md font-bold leading-none text-zinc-400`}
            >
              {year}
            </span>
          )}

          <span
            className={`truncate text-[13px] font-medium transition-colors duration-150 ${
              isHovered
                ? "text-zinc-900 dark:text-white"
                : "text-zinc-700 dark:text-zinc-400"
            }`}
          >
            {study.title}
          </span>

          {/* Dotted leader between the title and the views */}
          <span
            aria-hidden="true"
            className={`mt-1 h-px min-w-3 flex-1 border-b border-dotted transition-colors duration-150 ${
              isHovered
                ? "border-sky-400/70"
                : "border-zinc-300 dark:border-zinc-700"
            }`}
          />
        </Link>

        <Views count={views} active={isHovered} />
      </div>
    </motion.div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Section                                                                   */
/* -------------------------------------------------------------------------- */

export default function CaseStudiesSection() {
  const reduce = useReducedMotion();
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const views = useViews(slugs);

  useReportWide("writings", isExpanded);

  const total = caseStudies.length;
  const isEmpty = total === 0;
  const canExpand = total > COLLAPSED_COUNT;
  const expandedCols: 2 | 3 = total > THREE_COL_THRESHOLD ? 3 : 2;
  const maxWidth = isExpanded ? MAX_WIDTH[expandedCols] : MAX_WIDTH[1];

  const renderRow = (study: CaseStudyEntry, year?: string) => (
    <Row
      key={study.slug}
      study={study}
      year={year}
      isHovered={hoveredId === study.slug}
      onEnter={() => setHoveredId(study.slug)}
      views={views[study.slug] ?? 0}
    />
  );

  // Re-run the stagger whenever the layout switches between the two modes.
  const listKey = isExpanded ? "expanded" : "collapsed";

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{
        opacity: 1,
        y: 0,
        width: "100%",
        maxWidth,
      }}
      transition={{
        opacity: { duration: 0.4, delay: 0.4, ease: "easeOut" },
        y: { duration: 0.4, delay: 0.4, ease: "easeOut" },
        width: resizeTransition,
        maxWidth: resizeTransition,
      }}
      className="mx-auto mt-8 w-full px-4 py-6 sm:px-0"
    >
      {/* Header */}
      <div className="mb-3 flex items-center justify-between">
        <span
          className={`${handwriting.className} select-none text-md font-bold leading-none text-zinc-500 dark:text-zinc-400`}
        >
          /writings
        </span>

        {canExpand && (
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            className={`${handwriting.className} select-none cursor-pointer text-md font-bold leading-none text-zinc-500 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-400 dark:hover:text-sky-400`}
          >
            {isExpanded ? "collapse ⤴" : "view more ⤵"}
          </button>
        )}
      </div>

      <div className="relative" onMouseLeave={() => setHoveredId(null)}>
        {isEmpty ? (
          <SoonText />
        ) : isExpanded ? (
          /* Expanded: one heading per year, grid underneath */
          <motion.div
            key={listKey}
            variants={listVariants}
            initial={reduce ? "show" : "hidden"}
            animate="show"
            className="flex flex-col gap-5"
          >
            {groupByYear(caseStudies).map((group) => (
              <div key={group.year}>
                <div className="flex select-none items-center gap-3 px-2 pb-1">
                  <span
                    className={`${handwriting.className} text-md font-bold leading-none text-zinc-500 dark:text-zinc-400`}
                  >
                    {group.year}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-px flex-1 bg-zinc-300 dark:bg-zinc-800"
                  />
                </div>
                <div
                  className={`grid gap-x-4 gap-y-0.5 ${GRID_CLASS[expandedCols]}`}
                >
                  {group.items.map((study) => renderRow(study))}
                </div>
              </div>
            ))}
          </motion.div>
        ) : (
          /* Collapsed: single column, year only when it changes */
          <motion.div
            key={listKey}
            variants={listVariants}
            initial={reduce ? "show" : "hidden"}
            animate="show"
            className="flex flex-col gap-y-0.5"
          >
            {caseStudies.slice(0, COLLAPSED_COUNT).map((study, i, arr) => {
              const showYear = i === 0 || study.year !== arr[i - 1].year;
              return renderRow(study, showYear ? study.year : "");
            })}
          </motion.div>
        )}
      </div>
    </motion.div>
  );
}