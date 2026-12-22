"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

const VIEWED_KEY = "views:viewed";
/** Matches the 12 hour window in the increment_view() SQL function. */
const VIEW_WINDOW_MS = 12 * 60 * 60 * 1000;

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
  slugs: string[],
): Promise<Record<string, number>> {
  if (slugs.length === 0) return {};

  const { data, error } = await supabase
    .from("case_study_views")
    .select("slug, count")
    .in("slug", slugs);
  if (error) throw error;

  const map = Object.fromEntries(
    (data ?? []).map((r) => [r.slug as string, r.count as number]),
  );
  return Object.fromEntries(slugs.map((s) => [s, map[s] ?? 0]));
}

/**
 * Has this browser been counted for this slug in the last 12 hours?
 * Old versions stored `true` here, which is ignored: only a recent
 * timestamp counts.
 */
function hasViewed(slug: string): boolean {
  const at = read<Record<string, unknown>>(VIEWED_KEY, {})[slug];
  return typeof at === "number" && Date.now() - at < VIEW_WINDOW_MS;
}

function setViewed(slug: string, value: boolean) {
  const next = { ...read<Record<string, unknown>>(VIEWED_KEY, {}) };
  if (value) next[slug] = Date.now();
  else delete next[slug];
  write(VIEWED_KEY, next);
}

/** Add one view for a slug. The database ignores repeats from the same visitor. */
async function sendView(slug: string): Promise<void> {
  const { error } = await supabase.rpc("increment_view", { p_slug: slug });
  if (error) throw error;
}

/* -------------------------------------------------------------------------- */
/*  Hooks                                                                     */
/* -------------------------------------------------------------------------- */

/** Read-only view counts for the home list. Updates live. */
export function useViews(slugs: string[]) {
  const [views, setViews] = useState<Record<string, number>>({});

  const key = slugs.join("|");

  useEffect(() => {
    const list = key ? key.split("|") : [];
    if (list.length === 0) return;

    let cancelled = false;

    const load = async () => {
      try {
        const counts = await fetchViewCounts(list);
        if (!cancelled) setViews(counts);
      } catch (err) {
        console.warn("[views] failed to load:", err);
      }
    };
    load();

    // Live updates: a count changed on some other page or tab
    const channel = supabase
      .channel(`views:${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "case_study_views" },
        (payload) => {
          const row = payload.new as { slug?: string; count?: number };
          if (!row.slug || typeof row.count !== "number") return;
          const { slug, count } = row;
          if (!list.includes(slug)) return;
          setViews((prev) => ({ ...prev, [slug]: count }));
        },
      )
      .subscribe();

    // Catch up after the tab was in the background
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [key]);

  return views;
}

/**
 * Call once on the case study detail page. Counts one view per browser per
 * slug every 12 hours. The flag is set before sending, so React strict mode's
 * double effect run in dev can't count twice.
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