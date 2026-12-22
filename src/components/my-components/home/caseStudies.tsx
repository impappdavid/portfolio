"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { caseStudies, type CaseStudyEntry } from "@/app/data/case-study";
import { useViews } from "@/lib/views";

/* -------------------------------------------------------------------------- */
/*  Tweak these                                                               */
/* -------------------------------------------------------------------------- */

/** Show this many before "view more" appears. */
const COLLAPSED_COUNT = 6;
/** Above this many total, the expanded grid uses 3 columns instead of 2. */
const THREE_COL_THRESHOLD = 30;

const resizeTransition = {
  duration: 0.55,
  ease: [0.22, 1, 0.36, 1] as const,
};

// Full class names so Tailwind can see them. Always 1 column on phones.
const GRID_CLASS = {
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
} as const;

const MAX_WIDTH = { 1: 512, 2: 896, 3: 1280 } as const;

const slugs = caseStudies.map((s) => s.slug);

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

function Views({ count }: { count: number }) {
  return (
    <span
      className="flex shrink-0 items-center gap-1 text-xs font-medium text-zinc-500"
      aria-label={`${count} views`}
      title="Views"
    >
      <svg
        viewBox="0 0 24 24"
        width="14"
        height="14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
      <span className="tabular-nums">{formatCount(count)}</span>
    </span>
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
    <div
      onMouseEnter={onEnter}
      className="relative flex items-center rounded-lg px-2 py-1.5"
    >
      {/* Sliding background hover box */}
      {isHovered && (
        <motion.div
          layoutId="hoverHighlight"
          initial={false}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ type: "spring", stiffness: 400, damping: 30 }}
          className="absolute inset-0 rounded-md bg-zinc-300/60 dark:bg-zinc-800/60"
        />
      )}

      <div className="relative z-10 flex w-full items-center gap-2">
        <Link
          href={study.href}
          className="flex min-w-0 flex-1 items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
        >
          {year !== undefined && (
            <span className="w-16 shrink-0 select-none font-mono text-xs text-zinc-500">
              {year}
            </span>
          )}

          <span
            className={`truncate text-sm transition-colors duration-150 ${
              isHovered
                ? "text-zinc-900 dark:text-white"
                : "text-zinc-900 dark:text-zinc-400"
            }`}
          >
            {study.title}
          </span>
        </Link>

        <Views count={views} />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Section                                                                   */
/* -------------------------------------------------------------------------- */

export default function CaseStudiesSection() {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const views = useViews(slugs);

  const total = caseStudies.length;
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
      className="mx-auto mt-12 w-full px-4 py-6 sm:px-0"
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs font-medium tracking-wider text-zinc-400">
          /writings
        </span>

        {canExpand && (
          <button
            onClick={() => setIsExpanded((prev) => !prev)}
            className="cursor-pointer text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-600 focus:outline-none"
          >
            {isExpanded ? "collapse ⤴" : "view more ⤵"}
          </button>
        )}
      </div>

      <div className="relative" onMouseLeave={() => setHoveredId(null)}>
        {isExpanded ? (
          /* Expanded: one heading per year, grid underneath */
          <div className="flex flex-col gap-4">
            {groupByYear(caseStudies).map((group) => (
              <div key={group.year}>
                <div className="select-none px-2 pb-1 font-mono text-xs text-zinc-500">
                  {group.year}
                </div>
                <div
                  className={`grid gap-x-4 gap-y-1 ${GRID_CLASS[expandedCols]}`}
                >
                  {group.items.map((study) => renderRow(study))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          /* Collapsed: single column, year only when it changes */
          <div className="flex flex-col gap-y-1">
            {caseStudies.slice(0, COLLAPSED_COUNT).map((study, i, arr) => {
              const showYear = i === 0 || study.year !== arr[i - 1].year;
              return renderRow(study, showYear ? study.year : "");
            })}
          </div>
        )}
      </div>
    </motion.div>
  );
}