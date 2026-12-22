"use client";

import { useEffect, useState } from "react";

/* -------------------------------------------------------------------------- */
/*  Storage layer: localStorage for now, replace with Supabase later          */
/* -------------------------------------------------------------------------- */

const VIEW_COUNTS_KEY = "views:counts";
const VIEWED_KEY = "views:viewed";

function read<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable (private mode, quota): ignore */
  }
}

/** Total view count for each slug. */
async function fetchViewCounts(
  slugs: string[]
): Promise<Record<string, number>> {
  const stored = read<Record<string, number>>(VIEW_COUNTS_KEY, {});
  return Object.fromEntries(slugs.map((s) => [s, stored[s] ?? 0]));

  /* Supabase version:
  const { data, error } = await supabase
    .from("case_study_views")
    .select("slug, count")
    .in("slug", slugs);
  if (error) throw error;
  const map = Object.fromEntries((data ?? []).map((r) => [r.slug, r.count]));
  return Object.fromEntries(slugs.map((s) => [s, map[s] ?? 0]));
  */
}

/** Has this browser already been counted for this slug? */
function hasViewed(slug: string): boolean {
  return !!read<Record<string, boolean>>(VIEWED_KEY, {})[slug];
}

function setViewed(slug: string, value: boolean) {
  const map = read<Record<string, boolean>>(VIEWED_KEY, {});
  write(VIEWED_KEY, { ...map, [slug]: value });
}

/** Add one view for a slug. */
async function sendView(slug: string): Promise<void> {
  const counts = read<Record<string, number>>(VIEW_COUNTS_KEY, {});
  write(VIEW_COUNTS_KEY, { ...counts, [slug]: (counts[slug] ?? 0) + 1 });

  /* Supabase version (using the SQL function from the notes below):
  const { error } = await supabase.rpc("increment_view", { p_slug: slug });
  if (error) throw error;
  */
}

/* -------------------------------------------------------------------------- */
/*  Hooks                                                                     */
/* -------------------------------------------------------------------------- */

/** Read-only view counts, for the home list. */
export function useViews(slugs: string[]) {
  const [views, setViews] = useState<Record<string, number>>({});

  const key = slugs.join("|");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const counts = await fetchViewCounts(key ? key.split("|") : []);
        if (!cancelled) setViews(counts);
      } catch (err) {
        console.warn("[views] failed to load:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  return views;
}

/**
 * Call once on the case study detail page. Counts one view per browser per
 * slug. The flag is set before sending, so React strict mode's double effect
 * run in dev can't count twice.
 */
export function useTrackView(slug: string) {
  useEffect(() => {
    if (!slug || hasViewed(slug)) return;

    setViewed(slug, true);
    sendView(slug).catch((err) => {
      console.warn("[views] failed to save:", err);
      setViewed(slug, false); // allow a retry on the next visit
    });
  }, [slug]);
}