"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Caveat } from "next/font/google";
import { MessageSquarePlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  fetchComments,
  getReported,
  markReported,
  postComment as postCommentApi,
  reportComment,
  subscribeToComments,
  type Anchor,
  type Comment,
} from "@/lib/comments";

const hand = Caveat({ subsets: ["latin", "latin-ext"], weight: ["500", "700"] });

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

const MAX_QUOTE = 200;
const NAME_MAX = 60;
const BODY_MAX = 1000;
const BUBBLE_GAP = 30;
const PAGE_SIZE = 5;

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// UTC on purpose, so server and client render the same text (no hydration mismatch).
function formatDate(iso: string) {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

const byDate = (a: Comment, b: Comment) =>
  Date.parse(a.createdAt) - Date.parse(b.createdAt);

const upsert = (list: Comment[], c: Comment) =>
  list.some((p) => p.id === c.id)
    ? list.map((p) => (p.id === c.id ? { ...c, isNew: c.isNew ?? p.isNew } : p))
    : [...list, c];

const blockKey = (a: { sectionId: string; blockIndex: number }) =>
  `${a.sectionId}:${a.blockIndex}`;

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

const hideScrollbar =
  "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

/* ---- Sketch styling. The wobble only ever goes on border layers, never on  */
/*      text, so the comments stay easy to read.                              */

const WOBBLE = { filter: "url(#cm-sketch)" } as const;
const ROUGH = "rounded-[10px_14px_11px_13px/13px_10px_14px_11px]";
const ROUGH_S = "rounded-[8px_5px_9px_5px]";

function CommentDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true" focusable="false">
      <defs>
        <filter id="cm-sketch" x="-12%" y="-12%" width="124%" height="124%">
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="11" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

const inputClass =
  "peer block w-full bg-transparent px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 focus:outline-none dark:text-zinc-100 lg:px-2.5 lg:py-1.5 lg:text-[13px]";

// Wrap an <input className="peer ..."> or <textarea className="peer ...">.
function Field({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <span
        aria-hidden="true"
        style={WOBBLE}
        className={`pointer-events-none absolute inset-0 border-[1.5px] border-zinc-400 transition-colors peer-hover:border-zinc-500 peer-focus:border-sky-500 dark:border-zinc-600 dark:peer-hover:border-zinc-500 dark:peer-focus:border-sky-500 ${ROUGH}`}
      />
    </div>
  );
}

// Highlights painted on the article text. Wavy underline = pencil, yellow = highlighter.
const HIGHLIGHT_CSS = `
::highlight(comment-quote) { background-color: rgba(14, 165, 233, 0.12); text-decoration: underline wavy rgba(14, 165, 233, 0.55); }
::highlight(comment-quote-active) { background-color: rgba(14, 165, 233, 0.28); text-decoration: underline wavy rgba(14, 165, 233, 0.9); }
::highlight(comment-draft) { background-color: rgba(234, 179, 8, 0.38); }
`;

/* ---- DOM helpers (only ever called in the browser) ----------------------- */

function closestBlock(node: Node): HTMLElement | null {
  const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
  return el?.closest<HTMLElement>("[data-comment-block]") ?? null;
}

function getBlockEl(a: { sectionId: string; blockIndex: number }) {
  return document.querySelector<HTMLElement>(
    `[data-comment-block][data-section="${CSS.escape(a.sectionId)}"][data-block="${a.blockIndex}"]`,
  );
}

const BLOCK_TAGS = "p,li,div,dd,dt,td,th,tr,ul,ol,pre,h1,h2,h3,h4,h5,h6";

/**
 * Finds the quote inside a block and returns a Range for it. Whitespace is
 * normalized the same way the browser does when you select text, so quotes
 * that cross list items or lines still match.
 */
function findRange(root: Element, quote: string): Range | null {
  const q = normalize(quote);
  if (!q) return null;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const chars: string[] = [];
  const map: { node: Text; offset: number }[] = [];
  let prevBlock: Element | null = null;
  let lastNode: Text | null = null;
  let current: Node | null;

  while ((current = walker.nextNode())) {
    const text = current as Text;
    const data = text.data;
    if (!data) continue;

    // Selecting across elements joins them with whitespace, so mirror that.
    const block = text.parentElement?.closest(BLOCK_TAGS) ?? null;
    if (
      lastNode &&
      block !== prevBlock &&
      chars.length &&
      chars[chars.length - 1] !== " "
    ) {
      chars.push(" ");
      map.push({ node: lastNode, offset: lastNode.length });
    }

    for (let i = 0; i < data.length; i++) {
      const ch = data[i];
      if (/\s/.test(ch)) {
        if (!chars.length || chars[chars.length - 1] === " ") continue;
        chars.push(" ");
      } else {
        chars.push(ch);
      }
      map.push({ node: text, offset: i });
    }

    prevBlock = block;
    lastNode = text;
  }

  const idx = chars.join("").indexOf(q);
  if (idx === -1) return null;

  const start = map[idx];
  const end = map[idx + q.length - 1];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

/* ---- CSS Custom Highlight API (no DOM changes; silently skipped if missing) */

type HighlightRegistry = {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
};

function setHighlight(name: string, ranges: Range[]) {
  const registry = (CSS as unknown as { highlights?: HighlightRegistry })
    .highlights;
  const Ctor = (
    window as unknown as { Highlight?: new (...r: Range[]) => unknown }
  ).Highlight;
  if (!registry || !Ctor) return;
  if (ranges.length) registry.set(name, new Ctor(...ranges));
  else registry.delete(name);
}

const samePositions = (
  a: Record<string, number>,
  b: Record<string, number>,
) => {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return (
    ka.length === kb.length &&
    ka.every((k) => k in b && Math.abs(a[k] - b[k]) < 0.5)
  );
};

/* -------------------------------------------------------------------------- */
/*  Small UI pieces                                                           */
/* -------------------------------------------------------------------------- */

function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className="relative h-6 w-10 shrink-0 cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
    >
      <span
        aria-hidden="true"
        style={WOBBLE}
        className={`absolute inset-0 rounded-full border-[1.5px] transition-colors ${
          checked
            ? "border-sky-500 bg-sky-500/15"
            : "border-zinc-400 dark:border-zinc-600"
        }`}
      />
      <span
        aria-hidden="true"
        className={`absolute left-1 top-1 h-4 w-4 rounded-full border-[1.5px] transition-all ${
          checked
            ? "translate-x-4 border-sky-500 bg-sky-500"
            : "border-zinc-500 bg-white dark:bg-zinc-900"
        }`}
      />
    </button>
  );
}

/**
 * Plain-text switch + hint for the left nav (no box, so it can't cover any
 * bubble). Put it under the section list.
 */
export function CommentsToggle({
  show,
  onChange,
}: {
  show: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="mt-5 pl-3">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`${hand.className} text-lg font-bold leading-5 text-zinc-500 dark:text-zinc-400`}
        >
          comments
        </span>
        <Switch checked={show} onChange={onChange} label="Show comments" />
      </div>
      <p
        className={`${hand.className} mt-1 text-base leading-4 text-zinc-400`}
      >
        select text to comment
      </p>
    </div>
  );
}

function PanelHeader({
  title,
  onClose,
}: {
  title: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span
        className={`${hand.className} text-xl font-bold leading-6 text-zinc-800 dark:text-zinc-100`}
      >
        {title}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:text-sky-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Positions a box next to the article. Desktop: in the right margin, level
 * with `y`, and clear of the scroll string. Below lg: a bottom sheet. The
 * header stays fixed and only the content scrolls.
 */
function Floating({
  y,
  label,
  title,
  onClose,
  children,
}: {
  y: number;
  label: string;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Make sure the whole box is on screen when it opens
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);

  return (
    <div
      ref={ref}
      data-comments-ui
      role="dialog"
      aria-label={label}
      style={{ "--y": `${y}px` } as React.CSSProperties}
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[70] lg:absolute lg:inset-x-auto lg:bottom-auto lg:left-full lg:top-[var(--y)] lg:z-30 lg:ml-[4.25rem] lg:w-44 xl:w-64"
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="relative flex max-h-[60vh] flex-col lg:max-h-[min(26rem,calc(100vh-9rem))]"
      >
        {/* Hand-drawn paper behind the content */}
        <span
          aria-hidden="true"
          style={WOBBLE}
          className="pointer-events-none absolute inset-0 rounded-t-[18px_14px_0_0] border-[1.5px] border-b-0 border-zinc-500 bg-white shadow-[3px_3px_0_0_rgba(24,24,27,0.15)] dark:border-zinc-500 dark:bg-zinc-950 dark:shadow-[3px_3px_0_0_rgba(228,228,231,0.1)] lg:rounded-[10px_14px_11px_13px/13px_10px_14px_11px] lg:border-b-[1.5px]"
        />

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-t-[16px] lg:rounded-[9px]">
          {/* Fixed header */}
          <div className="shrink-0 border-b border-dashed border-zinc-300 px-3 py-1.5 dark:border-zinc-700">
            <PanelHeader title={title} onClose={onClose} />
          </div>

          {/* Scrolling content */}
          <div
            className={`min-h-0 flex-1 overflow-y-auto p-3 ${hideScrollbar}`}
          >
            {children}
          </div>
        </div>
      </motion.div>
    </div>
  );
}

/**
 * `onSubmit` resolves to an error message to show under the form, or null on
 * success (the parent then closes the form).
 */
function Form({
  defaultName,
  submitLabel,
  rows,
  asAuthor,
  onSubmit,
  onCancel,
}: {
  defaultName: string;
  submitLabel: string;
  rows: number;
  asAuthor: boolean;
  onSubmit: (name: string, body: string) => Promise<string | null>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit =
    !busy && name.trim().length > 0 && body.trim().length > 0;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    const err = await onSubmit(name.trim(), body.trim());
    setBusy(false);
    if (err) setError(err);
  };

  return (
    <div className="space-y-2">
      {asAuthor && (
        <p
          className={`${hand.className} text-base font-bold leading-4 text-sky-500`}
        >
          posting as author
        </p>
      )}

      <Field>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={NAME_MAX}
          placeholder="Your name"
          aria-label="Your name"
          autoFocus={!defaultName}
          className={inputClass}
        />
      </Field>

      <Field>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={BODY_MAX}
          rows={rows}
          placeholder="Your message…"
          aria-label="Your message"
          autoFocus={!!defaultName}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submit();
          }}
          className={`${inputClass} resize-none`}
        />
      </Field>

      {error && (
        <p role="alert" className="text-xs text-red-500">
          {error}
        </p>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-zinc-400">
          {body.length}/{BODY_MAX}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className={`${hand.className} cursor-pointer px-1.5 text-lg font-bold leading-6 text-zinc-500 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-400`}
          >
            cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className={`${hand.className} ${ROUGH_S} cursor-pointer bg-zinc-900 px-3.5 py-0.5 text-lg font-bold leading-6 text-white transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900`}
          >
            {busy ? "posting…" : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  onReply,
  onReport,
  active,
  reported,
}: {
  comment: Comment;
  /** Leave undefined to hide the Reply button (used for replies). */
  onReply?: () => void;
  /** Leave undefined to hide the Report button. */
  onReport?: () => void;
  active?: boolean;
  reported?: boolean;
}) {
  const showReport = !!onReport && !comment.isAuthor && !comment.isNew;

  return (
    <div className="flex gap-2.5">
      <div
        aria-hidden="true"
        className={`${hand.className} flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full border-[1.5px] border-zinc-400 text-lg font-bold leading-none text-zinc-600 dark:border-zinc-600 dark:text-zinc-300 lg:hidden`}
      >
        {comment.name.trim().charAt(0).toUpperCase() || "?"}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span
            className={`${hand.className} text-lg font-bold leading-5 text-zinc-800 dark:text-zinc-100`}
          >
            {comment.name}
          </span>
          {comment.isAuthor && (
            <span
              className={`${hand.className} rounded-[5px_3px_6px_3px] border-[1.5px] border-sky-500 px-1.5 text-base font-bold leading-4 text-sky-500`}
            >
              author
            </span>
          )}
          <span className="text-xs text-zinc-400 lg:text-[11px]">
            {comment.isNew ? "just now" : formatDate(comment.createdAt)}
          </span>
        </div>

        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-700 dark:text-zinc-300 lg:text-[13px]">
          {comment.body}
        </p>

        {(onReply || showReport) && (
          <div className="mt-1 flex items-center gap-3">
            {onReply && (
              <button
                type="button"
                onClick={onReply}
                aria-expanded={active}
                className={`${hand.className} cursor-pointer text-base font-bold leading-5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                  active
                    ? "text-sky-500"
                    : "text-zinc-400 hover:text-sky-500"
                }`}
              >
                reply
              </button>
            )}
            {showReport &&
              (reported ? (
                <span
                  className={`${hand.className} text-base font-bold leading-5 text-zinc-400`}
                >
                  reported
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onReport}
                  className={`${hand.className} cursor-pointer text-base font-bold leading-5 text-zinc-400 transition-colors hover:text-red-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500`}
                >
                  report
                </button>
              ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Thread panel (all comments on one paragraph)                              */
/* -------------------------------------------------------------------------- */

function ThreadPanel({
  y,
  comments,
  savedName,
  asAuthor,
  reported,
  initialVisible,
  onClose,
  onReply,
  onReport,
}: {
  y: number;
  comments: Comment[];
  savedName: string;
  asAuthor: boolean;
  reported: Set<string>;
  /** How many threads to show at first (Infinity = all). */
  initialVisible: number;
  onClose: () => void;
  onReply: (
    parent: Comment,
    name: string,
    body: string,
  ) => Promise<string | null>;
  onReport: (comment: Comment) => void;
}) {
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [visible, setVisible] = useState(initialVisible);

  // Threads oldest first, replies oldest first, so it reads top to bottom.
  const { threads, repliesByParent } = useMemo(() => {
    const sorted = [...comments].sort(byDate);
    const map = new Map<string, Comment[]>();
    sorted
      .filter((c) => c.parentId)
      .forEach((c) => {
        const list = map.get(c.parentId!) ?? [];
        list.push(c);
        map.set(c.parentId!, list);
      });
    return { threads: sorted.filter((c) => !c.parentId), repliesByParent: map };
  }, [comments]);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Right after posting: show the new comment, it's at the end of the thread
    if (initialVisible === Infinity) {
      endRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [initialVisible]);

  const shown = threads.slice(0, visible);
  const remaining = threads.length - shown.length;

  return (
    <Floating
      y={y}
      label="Comments on this passage"
      title={`${comments.length} ${comments.length === 1 ? "comment" : "comments"}`}
      onClose={onClose}
    >
      <div className="space-y-5">
        {shown.map((t) => {
          const replies = repliesByParent.get(t.id) ?? [];
          return (
            <div key={t.id}>
              <p className="mb-2 line-clamp-2 border-l-2 border-dashed border-sky-500/60 pl-2 text-xs text-zinc-400">
                {t.quote}
              </p>

              <CommentItem
                comment={t}
                active={replyingTo === t.id}
                reported={reported.has(t.id)}
                onReply={() =>
                  setReplyingTo((cur) => (cur === t.id ? null : t.id))
                }
                onReport={() => onReport(t)}
              />

              {(replies.length > 0 || replyingTo === t.id) && (
                <div className="ml-3.5 mt-3 space-y-3 border-l border-dashed border-zinc-300 pl-3 dark:border-zinc-700 lg:ml-1">
                  {replies.map((r) => (
                    <CommentItem
                      key={r.id}
                      comment={r}
                      reported={reported.has(r.id)}
                      onReport={() => onReport(r)}
                    />
                  ))}

                  {replyingTo === t.id && (
                    <Form
                      defaultName={savedName}
                      submitLabel="reply"
                      rows={3}
                      asAuthor={asAuthor}
                      onSubmit={async (name, body) => {
                        const err = await onReply(t, name, body);
                        if (!err) setReplyingTo(null);
                        return err;
                      }}
                      onCancel={() => setReplyingTo(null)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + PAGE_SIZE)}
          className="group relative mt-4 w-full cursor-pointer py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        >
          <span
            aria-hidden="true"
            style={WOBBLE}
            className={`absolute inset-0 border-[1.5px] border-dashed border-zinc-400 transition-colors group-hover:border-sky-500 dark:border-zinc-600 ${ROUGH_S}`}
          />
          <span
            className={`${hand.className} relative text-lg font-bold leading-5 text-zinc-500 transition-colors group-hover:text-sky-500 dark:text-zinc-400`}
          >
            show {Math.min(PAGE_SIZE, remaining)} more
            <span className="ml-1 text-zinc-400">· {remaining} left</span>
          </span>
        </button>
      )}

      <p
        className={`${hand.className} mt-4 text-base leading-4 text-zinc-400`}
      >
        select other text in the article to add a new comment
      </p>
    </Floating>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main component                                                            */
/* -------------------------------------------------------------------------- */

type Pending = { anchor: Anchor; x: number; y: number; below: boolean };

/**
 * Text-selection comments, stored in Supabase. Render once inside <main>
 * (which must be `relative`). The article needs these attributes on every
 * commentable block:
 *   data-comment-block  data-section={sectionId}  data-block={blockIndex}
 *
 * `slug` identifies the page, e.g. "case-study:test" or "project:orbit".
 * `show` / `onShowChange` are controlled from outside so the switch can live
 * in the left nav (see CommentsToggle).
 */
export function Comments({
  slug,
  show,
  onShowChange,
}: {
  slug: string;
  show: boolean;
  onShowChange: (value: boolean) => void;
}) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [openBlock, setOpenBlock] = useState<string | null>(null);
  const [composer, setComposer] = useState<Anchor | null>(null);
  const [composerY, setComposerY] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [savedName, setSavedName] = useState("");
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [justPosted, setJustPosted] = useState(false);
  const [fallbackY, setFallbackY] = useState(0);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [isAuthorSession, setIsAuthorSession] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const layerRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const composerRef = useRef<Anchor | null>(null);
  const holdRef = useRef(false); // true while the Comment button is being pressed
  const mouseDown = useRef(false);
  const refreshRef = useRef<() => void>(() => {});
  const noticeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    composerRef.current = composer;
  }, [composer]);

  /* ---- load comments from Supabase -------------------------------------- */
  useEffect(() => {
    let cancelled = false;
    setComments([]);

    const load = () =>
      fetchComments(slug)
        .then((list) => {
          if (cancelled) return;
          // Keep existing objects (so "just now" stays), add new ones,
          // drop ones that are gone
          setComments((prev) => {
            const old = new Map(prev.map((c) => [c.id, c]));
            return list.map((c) => old.get(c.id) ?? c);
          });
        })
        .catch((err) => console.warn("[comments] failed to load:", err));

    load();

    const unsubscribe = subscribeToComments(slug, {
      onUpsert: (c) => setComments((prev) => upsert(prev, c)),
      onRemove: (id) =>
        setComments((prev) =>
          prev.filter((p) => p.id !== id && p.parentId !== id),
        ),
    });

    // Catch up after the tab was in the background
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [slug]);

  // Reports this browser already sent
  useEffect(() => {
    setReported(new Set(getReported()));
  }, []);

  // Logged in = you (signups are off), only used to show "Posting as author".
  // The database decides who is really the author.
  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data }) => setIsAuthorSession(!!data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, session) =>
      setIsAuthorSession(!!session),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(null), 6000);
  }, []);

  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);

  /* ---- comments grouped per block --------------------------------------- */

  const byBlock = useMemo(() => {
    const map = new Map<string, Comment[]>();
    for (const c of comments) {
      const key = blockKey(c);
      const list = map.get(key);
      if (list) list.push(c);
      else map.set(key, [c]);
    }
    return map;
  }, [comments]);

  /* ---- measure bubble positions + paint highlights ---------------------- */

  const refresh = useCallback(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const layerTop = layer.getBoundingClientRect().top;

    const soft: Range[] = [];
    const active: Range[] = [];
    const next: Record<string, number> = {};

    byBlock.forEach((list, key) => {
      const el = getBlockEl(list[0]);
      if (!el) return;

      // Reveal animations nudge the text by a few px. Measuring the text
      // relative to the animated element, then adding the (unanimated)
      // wrapper's position, keeps the bubble correct either way.
      const elTop = el.getBoundingClientRect().top;
      const innerTop = (el.firstElementChild ?? el).getBoundingClientRect().top;

      let y = Infinity;
      for (const c of list) {
        if (c.parentId) continue;
        const r = findRange(el, c.quote);
        if (!r) continue;
        (key === openBlock ? active : soft).push(r);
        y = Math.min(
          y,
          elTop - layerTop + (r.getBoundingClientRect().top - innerTop),
        );
      }
      next[key] = Number.isFinite(y) ? y : elTop - layerTop;
    });

    setHighlight("comment-quote", show ? soft : []);
    setHighlight("comment-quote-active", show ? active : []);
    setHighlight(
      "comment-draft",
      composer && rangeRef.current ? [rangeRef.current] : [],
    );

    setPositions((prev) => (samePositions(prev, next) ? prev : next));
  }, [byBlock, openBlock, show, composer]);

  useEffect(() => {
    refreshRef.current = refresh;
    refresh();
  }, [refresh]);

  // Re-measure when the layout changes (images loading, resize, animations ending)
  useEffect(() => {
    const run = () => refreshRef.current();
    const main = layerRef.current?.parentElement;
    const ro = main ? new ResizeObserver(run) : undefined;
    if (main) ro?.observe(main);
    window.addEventListener("resize", run);
    const timers = [400, 1000, 2000].map((ms) => window.setTimeout(run, ms));
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", run);
      timers.forEach(window.clearTimeout);
    };
  }, []);

  // Clean up highlights on unmount
  useEffect(
    () => () => {
      setHighlight("comment-quote", []);
      setHighlight("comment-quote-active", []);
      setHighlight("comment-draft", []);
    },
    [],
  );

  /* ---- bubbles: sorted, with a minimum gap ------------------------------ */

  const bubbles = useMemo(() => {
    const items = [...byBlock.keys()]
      .filter((key) => key in positions)
      .map((key) => ({
        key,
        y: positions[key],
        count: byBlock.get(key)!.length,
      }))
      .sort((a, b) => a.y - b.y);

    let last = -Infinity;
    for (const item of items) {
      item.y = Math.max(item.y, last + BUBBLE_GAP);
      last = item.y;
    }
    return items;
  }, [byBlock, positions]);

  /* ---- selection -> "Comment" button ------------------------------------ */

  const place = useCallback((anchor?: Anchor) => {
    const range = rangeRef.current;
    if (!range) return;
    const rect = range.getBoundingClientRect();
    const desktop = window.matchMedia("(min-width: 1024px)").matches;
    const below = !desktop || rect.top < 56;
    const x = Math.min(
      Math.max(rect.left + rect.width / 2, 56),
      window.innerWidth - 56,
    );
    const y = below ? rect.bottom + (desktop ? 10 : 44) : rect.top - 10;

    setPending((prev) =>
      anchor
        ? { anchor, x, y, below }
        : prev
          ? { ...prev, x, y, below }
          : prev,
    );
  }, []);

  const readSelection = useCallback(() => {
    if (composerRef.current || holdRef.current) return;

    const clear = () => {
      rangeRef.current = null;
      setPending(null);
    };

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return clear();

    let range = sel.getRangeAt(0);
    const startBlock = closestBlock(range.startContainer);
    if (!startBlock) return clear();

    // A triple-click often ends at the very start of the next block.
    if (!startBlock.contains(range.endContainer)) {
      if (range.endOffset !== 0) return clear();
      range = range.cloneRange();
      range.setEnd(startBlock, startBlock.childNodes.length);
    }

    const quote = normalize(range.toString());
    if (quote.length < 3) return clear();

    rangeRef.current = range.cloneRange();
    place({
      sectionId: startBlock.dataset.section ?? "",
      blockIndex: Number(startBlock.dataset.block ?? 0),
      quote: quote.slice(0, MAX_QUOTE).trim(),
    });
  }, [place]);

  useEffect(() => {
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!mouseDown.current) readSelection();
      }, 120);
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType === "mouse") mouseDown.current = true;
    };
    const up = () => {
      if (mouseDown.current) {
        mouseDown.current = false;
        schedule();
      }
    };

    document.addEventListener("selectionchange", schedule);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerup", up);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("selectionchange", schedule);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
    };
  }, [readSelection]);

  // Keep the button attached to the selection while scrolling
  const hasPending = pending !== null;
  useEffect(() => {
    if (!hasPending) return;
    const onScroll = () => place();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [hasPending, place]);

  /* ---- open / close / submit -------------------------------------------- */

  const openComposer = () => {
    if (!pending || !rangeRef.current || !layerRef.current) return;
    const layerTop = layerRef.current.getBoundingClientRect().top;
    setComposerY(rangeRef.current.getBoundingClientRect().top - layerTop);
    setComposer(pending.anchor);
    setPending(null);
    setOpenBlock(null);
    window.getSelection()?.removeAllRanges();
    holdRef.current = false;
  };

  const closeComposer = () => {
    rangeRef.current = null;
    setComposer(null);
  };

  const HELD_MESSAGE =
    "Thanks! Your comment is waiting for review and will appear once it's approved.";

  const submitComment = async (
    name: string,
    body: string,
  ): Promise<string | null> => {
    if (!composer) return null;

    const res = await postCommentApi({
      ...composer,
      slug,
      parentId: null,
      name,
      body,
    });
    if (!res.ok) return res.error;

    setSavedName(name);

    if (res.held) {
      showNotice(HELD_MESSAGE);
      closeComposer();
      return null;
    }

    setComments((prev) => upsert(prev, res.comment));
    // Open the thread where the comment was written, not at the top of the page
    setFallbackY(composerY);
    onShowChange(true);
    setJustPosted(true);
    setOpenBlock(blockKey(composer));
    closeComposer();
    return null;
  };

  const submitReply = async (
    parent: Comment,
    name: string,
    body: string,
  ): Promise<string | null> => {
    const res = await postCommentApi({
      sectionId: parent.sectionId,
      blockIndex: parent.blockIndex,
      quote: parent.quote,
      slug,
      parentId: parent.id,
      name,
      body,
    });
    if (!res.ok) return res.error;

    setSavedName(name);

    if (res.held) showNotice(HELD_MESSAGE);
    else setComments((prev) => upsert(prev, res.comment));
    return null;
  };

  const report = (comment: Comment) => {
    markReported(comment.id);
    setReported((prev) => new Set(prev).add(comment.id));
    reportComment(comment.id).catch((err) =>
      console.warn("[comments] report failed:", err),
    );
  };

  // Turning comments off also closes any open thread
  useEffect(() => {
    if (!show) setOpenBlock(null);
  }, [show]);

  // Escape closes the composer first, then the thread
  useEffect(() => {
    if (!composer && !openBlock) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (composer) closeComposer();
      else setOpenBlock(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [composer, openBlock]);

  // Clicking anywhere outside the comment UI closes an open thread
  useEffect(() => {
    if (!openBlock) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-comments-ui]")) {
        setOpenBlock(null);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [openBlock]);

  /* ---- render ----------------------------------------------------------- */

  const openY = openBlock
    ? (bubbles.find((b) => b.key === openBlock)?.y ??
      positions[openBlock] ??
      fallbackY)
    : 0;
  const openComments = openBlock ? (byBlock.get(openBlock) ?? []) : [];

  return (
    <>
      <style>{HIGHLIGHT_CSS}</style>
      <CommentDefs />

      {/* Bubbles + panels. Same coordinate space as the article. */}
      <div
        ref={layerRef}
        data-slug={slug}
        className="pointer-events-none absolute inset-0"
      >
        <AnimatePresence>
          {show &&
            bubbles.map(
              (b) =>
                b.key !== openBlock && (
                  <motion.button
                    key={b.key}
                    data-comments-ui
                    type="button"
                    onClick={() => {
                      closeComposer();
                      setJustPosted(false);
                      setOpenBlock(b.key);
                    }}
                    aria-label={`${b.count} ${b.count === 1 ? "comment" : "comments"} on this passage`}
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.6 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    style={{ top: b.y }}
                    // lg:ml-[4.25rem] keeps the bubble clear of the scroll string
                    className="group pointer-events-auto absolute right-0 z-10 flex h-7 min-w-7 cursor-pointer items-center justify-center px-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 sm:left-full sm:right-auto sm:ml-1 lg:ml-[3.5rem]"
                  >
                    <span
                      aria-hidden="true"
                      style={WOBBLE}
                      className="absolute inset-0 rounded-full rounded-bl-[4px] border-[1.5px] border-black dark:border-white bg-white transition-colors group-hover:bg-black dark:bg-zinc-950 dark:group-hover:bg-white"
                    />
                    <span
                      className={`${hand.className} relative text-lg font-bold leading-none tabular-nums text-black dark:text-white transition-colors group-hover:text-white dark:group-hover:text-black`}
                    >
                      {b.count}
                    </span>
                  </motion.button>
                ),
            )}
        </AnimatePresence>

        <AnimatePresence>
          {show && openBlock && openComments.length > 0 && (
            <ThreadPanel
              key={`thread-${openBlock}`}
              y={openY}
              comments={openComments}
              savedName={savedName}
              asAuthor={isAuthorSession}
              reported={reported}
              initialVisible={justPosted ? Infinity : PAGE_SIZE}
              onClose={() => setOpenBlock(null)}
              onReply={submitReply}
              onReport={report}
            />
          )}

          {composer && (
            <Floating
              key="composer"
              y={composerY}
              label="New comment"
              title="new comment"
              onClose={closeComposer}
            >
              <p className="mb-3 line-clamp-3 border-l-2 border-dashed border-yellow-500/70 pl-2 text-xs text-zinc-400">
                {composer.quote}
              </p>
              <Form
                defaultName={savedName}
                submitLabel="post"
                rows={4}
                asAuthor={isAuthorSession}
                onSubmit={submitComment}
                onCancel={closeComposer}
              />
            </Floating>
          )}
        </AnimatePresence>
      </div>

      {/* "Comment" button next to the selected text */}
      <AnimatePresence>
        {pending && !composer && (
          <motion.button
            key="selection-button"
            data-comments-ui
            type="button"
            // Keep the text selected while the button is pressed
            onMouseDown={(e) => e.preventDefault()}
            onPointerDown={() => {
              holdRef.current = true;
              window.setTimeout(() => (holdRef.current = false), 600);
            }}
            onClick={openComposer}
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
            transition={{ duration: 0.15 }}
            style={{
              left: pending.x,
              top: pending.y,
              x: "-50%",
              y: pending.below ? 0 : "-100%",
            }}
            className="group fixed z-[60] flex cursor-pointer items-center gap-1.5 px-3.5 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <span
              aria-hidden="true"
              style={WOBBLE}
              className="absolute inset-0 rounded-full border-[1.5px] border-zinc-700 bg-white shadow-[2px_2px_0_0_rgba(24,24,27,0.25)] transition-colors group-hover:border-sky-500 dark:border-zinc-300 dark:bg-zinc-900 dark:shadow-[2px_2px_0_0_rgba(228,228,231,0.2)] dark:group-hover:border-sky-500"
            />
            <MessageSquarePlus
              className="relative h-4 w-4 text-zinc-700 transition-colors group-hover:text-sky-500 dark:text-zinc-200"
              aria-hidden="true"
            />
            <span
              className={`${hand.className} relative text-lg font-bold leading-5 text-zinc-700 transition-colors group-hover:text-sky-500 dark:text-zinc-200`}
            >
              comment
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* "Waiting for review" message */}
      <AnimatePresence>
        {notice && (
          <motion.div
            key="notice"
            role="status"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            style={{ x: "-50%" }}
            className="fixed bottom-20 left-1/2 z-[80] max-w-[90vw] px-4 py-2.5 lg:bottom-6 lg:max-w-sm"
          >
            <span
              aria-hidden="true"
              style={WOBBLE}
              className={`absolute inset-0 border-[1.5px] border-zinc-500 bg-white shadow-[3px_3px_0_0_rgba(24,24,27,0.15)] dark:border-zinc-500 dark:bg-zinc-900 dark:shadow-[3px_3px_0_0_rgba(228,228,231,0.1)] ${ROUGH}`}
            />
            <p
              className={`${hand.className} relative text-lg font-medium leading-5 text-zinc-700 dark:text-zinc-200`}
            >
              {notice}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hint + switch (below lg, where the left nav isn't shown) */}
      <div
        data-comments-ui
        className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 py-1.5 pl-4 pr-2.5 lg:hidden"
      >
        <span
          aria-hidden="true"
          style={WOBBLE}
          className="absolute inset-0 rounded-full border-[1.5px] border-zinc-500 bg-white shadow-[2px_2px_0_0_rgba(24,24,27,0.15)] dark:border-zinc-500 dark:bg-zinc-900 dark:shadow-[2px_2px_0_0_rgba(228,228,231,0.1)]"
        />
        <span
          className={`${hand.className} relative whitespace-nowrap text-lg font-bold leading-5 text-zinc-500 dark:text-zinc-400`}
        >
          select text to comment
        </span>
        <span className="relative">
          <Switch checked={show} onChange={onShowChange} label="Show comments" />
        </span>
      </div>
    </>
  );
}