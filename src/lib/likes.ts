"use client";

import { useCallback, useEffect, useState } from "react";

/* -------------------------------------------------------------------------- */
/*  Storage layer: localStorage for now, replace with Supabase later          */
/* -------------------------------------------------------------------------- */

const LIKE_COUNTS_KEY = "likes:counts";
const LIKED_KEY = "likes:liked";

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

/** Total like count for each slug. */
async function fetchLikeCounts(
  slugs: string[]
): Promise<Record<string, number>> {
  const stored = read<Record<string, number>>(LIKE_COUNTS_KEY, {});
  return Object.fromEntries(slugs.map((s) => [s, stored[s] ?? 0]));

  /* Supabase version:
  const { data, error } = await supabase
    .from("case_study_likes")
    .select("slug, count")
    .in("slug", slugs);
  if (error) throw error;
  const map = Object.fromEntries((data ?? []).map((r) => [r.slug, r.count]));
  return Object.fromEntries(slugs.map((s) => [s, map[s] ?? 0]));
  */
}

/** Which slugs this visitor has already liked (stays in the browser). */
async function fetchLiked(): Promise<Record<string, boolean>> {
  return read<Record<string, boolean>>(LIKED_KEY, {});
}

/** Like or unlike a slug. Returns the new total count. */
async function sendLike(slug: string, liked: boolean): Promise<number> {
  const counts = read<Record<string, number>>(LIKE_COUNTS_KEY, {});
  const next = Math.max(0, (counts[slug] ?? 0) + (liked ? 1 : -1));
  write(LIKE_COUNTS_KEY, { ...counts, [slug]: next });

  const likedMap = read<Record<string, boolean>>(LIKED_KEY, {});
  write(LIKED_KEY, { ...likedMap, [slug]: liked });

  return next;

  /* Supabase version:
  const { data, error } = await supabase.rpc("toggle_like", {
    p_slug: slug,
    p_delta: liked ? 1 : -1,
  });
  if (error) throw error;
  const likedMap = read<Record<string, boolean>>(LIKED_KEY, {});
  write(LIKED_KEY, { ...likedMap, [slug]: liked });
  return data as number;
  */
}

/* -------------------------------------------------------------------------- */
/*  Hooks                                                                     */
/* -------------------------------------------------------------------------- */

/** Read-only like counts for the home list. No way to change anything here. */
export function useEngagement(slugs: string[]) {
  const [likes, setLikes] = useState<Record<string, number>>({});
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  const key = slugs.join("|");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = key ? key.split("|") : [];
        const [l, own] = await Promise.all([
          fetchLikeCounts(list),
          fetchLiked(),
        ]);
        if (cancelled) return;
        setLikes(l);
        setLiked(own);
      } catch (err) {
        console.warn("[engagement] failed to load:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  return { likes, liked };
}

/** Like toggling, for the case study detail page. */
export function useLikes(slugs: string[]) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [liked, setLiked] = useState<Record<string, boolean>>({});

  const key = slugs.join("|");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [c, l] = await Promise.all([
          fetchLikeCounts(key ? key.split("|") : []),
          fetchLiked(),
        ]);
        if (cancelled) return;
        setCounts(c);
        setLiked(l);
      } catch (err) {
        console.warn("[likes] failed to load:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key]);

  const toggle = useCallback(
    async (slug: string) => {
      const nextLiked = !liked[slug];

      // Optimistic update
      setLiked((p) => ({ ...p, [slug]: nextLiked }));
      setCounts((p) => ({
        ...p,
        [slug]: Math.max(0, (p[slug] ?? 0) + (nextLiked ? 1 : -1)),
      }));

      try {
        const total = await sendLike(slug, nextLiked);
        setCounts((p) => ({ ...p, [slug]: total }));
      } catch (err) {
        console.warn("[likes] failed to save, rolling back:", err);
        setLiked((p) => ({ ...p, [slug]: !nextLiked }));
        setCounts((p) => ({
          ...p,
          [slug]: Math.max(0, (p[slug] ?? 0) + (nextLiked ? -1 : 1)),
        }));
      }
    },
    [liked]
  );

  return { counts, liked, toggle };
}