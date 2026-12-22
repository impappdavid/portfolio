import { supabase } from "@/lib/supabase";

/** Where a comment is attached: a section, a block inside it, and the quoted text. */
export type Anchor = {
  /** Section id from your JSON, or "summary" for the description. */
  sectionId: string;
  /** Index of the block inside that section. */
  blockIndex: number;
  /** The selected text. */
  quote: string;
};

export type Comment = Anchor & {
  id: string;
  /** null = top-level comment, otherwise the id of the top-level comment it replies to */
  parentId: string | null;
  name: string;
  body: string;
  createdAt: string; // ISO
  /** Set by the database, only true when you posted while logged in. */
  isAuthor: boolean;
  /** only used to show "just now" for comments posted in this session */
  isNew?: boolean;
};

type Row = {
  id: number;
  parent_id: number | null;
  section_id: string;
  block_index: number;
  quote: string;
  name: string;
  body: string;
  created_at: string;
  is_author: boolean;
};

const toComment = (r: Row): Comment => ({
  id: String(r.id),
  parentId: r.parent_id === null ? null : String(r.parent_id),
  sectionId: r.section_id,
  blockIndex: r.block_index,
  quote: r.quote,
  name: r.name,
  body: r.body,
  createdAt: r.created_at,
  isAuthor: r.is_author,
});

/** All visible comments for a page. `slug` is e.g. "case-study:test" or "project:orbit". */
export async function fetchComments(slug: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from("case_study_comments")
    .select(
      "id, parent_id, section_id, block_index, quote, name, body, created_at, is_author",
    )
    .eq("slug", slug)
    .eq("status", "visible")
    .order("created_at", { ascending: true })
    .limit(1000);

  if (error) throw error;
  return (data as Row[]).map(toComment);
}

/**
 * Live updates for one page. Returns a function that stops listening.
 *
 * - New or newly approved comments arrive through `onUpsert`.
 * - Deleted comments arrive through `onRemove`.
 * - Comments that get hidden (held) are not announced by the database for
 *   privacy rules, so other visitors see those disappear on their next
 *   reload or when they return to the tab.
 */
export function subscribeToComments(
  slug: string,
  handlers: {
    onUpsert: (comment: Comment) => void;
    onRemove: (id: string) => void;
  },
) {
  const channel = supabase
    .channel(`comments:${slug}:${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "case_study_comments" },
      (payload) => {
        if (payload.eventType === "DELETE") {
          const id = (payload.old as { id?: number }).id;
          if (id !== undefined) handlers.onRemove(String(id));
          return;
        }

        const row = payload.new as Row & { slug: string; status: string };
        if (row.slug !== slug) return;

        if (row.status === "visible") handlers.onUpsert(toComment(row));
        else handlers.onRemove(String(row.id));
      },
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export type NewComment = Anchor & {
  slug: string;
  /** null for a new comment, the id of the top-level comment for a reply */
  parentId: string | null;
  name: string;
  body: string;
};

export type PostResult =
  | {
      ok: true;
      /** true = caught by the filter, waiting for your review */
      held: boolean;
      comment: Comment;
    }
  | { ok: false; error: string };

function friendlyError(message: string) {
  if (message.includes("rate_limited"))
    return "You are posting too quickly. Please try again in a few minutes.";
  if (message.includes("name_reserved"))
    return "That name is reserved. Please use a different one.";
  if (message.includes("invalid_parent"))
    return "The comment you replied to is no longer available.";
  return "Couldn't post your comment. Please try again.";
}

export async function postComment(input: NewComment): Promise<PostResult> {
  const { data, error } = await supabase.rpc("post_comment", {
    p_slug: input.slug,
    p_section_id: input.sectionId,
    p_block_index: input.blockIndex,
    p_quote: input.quote,
    p_parent_id: input.parentId === null ? null : Number(input.parentId),
    p_name: input.name,
    p_body: input.body,
  });

  if (error) {
    console.warn("[comments] post failed:", error.message);
    return { ok: false, error: friendlyError(error.message) };
  }

  const r = data as {
    id: number;
    status: "visible" | "held";
    is_author: boolean;
    created_at: string;
  };

  return {
    ok: true,
    held: r.status === "held",
    comment: {
      sectionId: input.sectionId,
      blockIndex: input.blockIndex,
      quote: input.quote,
      id: String(r.id),
      parentId: input.parentId,
      name: input.name,
      body: input.body,
      createdAt: r.created_at,
      isAuthor: r.is_author,
      isNew: true,
    },
  };
}

export async function reportComment(id: string) {
  const { error } = await supabase.rpc("report_comment", { p_id: Number(id) });
  if (error) throw error;
}

/* Reports this browser already sent, so the button says "Reported" next time */

const REPORTED_KEY = "comments:reported";

export function getReported(): string[] {
  try {
    const value = window.localStorage.getItem(REPORTED_KEY);
    const parsed = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function markReported(id: string) {
  try {
    const list = new Set(getReported());
    list.add(id);
    window.localStorage.setItem(REPORTED_KEY, JSON.stringify(Array.from(list)));
  } catch {
    /* storage unavailable: ignore */
  }
}