"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquarePlus, X } from "lucide-react";

/* -------------------------------------------------------------------------- */
/*  Types + example data                                                      */
/* -------------------------------------------------------------------------- */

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
  /** only used to show "just now" for comments posted in this session */
  isNew?: boolean;
};

// Anchored to the Orbit text in test.json. On another case study these simply don't show.
const EXAMPLE_COMMENTS: Comment[] = [
  {
    id: "c1",
    parentId: null,
    sectionId: "goals",
    blockIndex: 0,
    quote: "why simulations drift",
    name: "Marta",
    body: "This is the question I always skip. Most tutorials just make things move.",
    createdAt: "2026-10-28T09:12:00Z",
  },
  {
    id: "c2",
    parentId: "c1",
    sectionId: "goals",
    blockIndex: 0,
    quote: "why simulations drift",
    name: "Author",
    body: "Same here. It only bothered me once the energy started growing.",
    createdAt: "2026-10-28T11:40:00Z",
  },
  {
    id: "c3",
    parentId: null,
    sectionId: "goals",
    blockIndex: 0,
    quote: "make planets move",
    name: "Daniel",
    body: "Ha, guilty. My first version was exactly that.",
    createdAt: "2026-10-29T08:05:00Z",
  },
  {
    id: "c4",
    parentId: null,
    sectionId: "goals",
    blockIndex: 1,
    quote: "independent from rendering",
    name: "Lena",
    body: "Did separating the engine make headless benchmarks easy?",
    createdAt: "2026-10-29T10:20:00Z",
  },
  {
    id: "c5",
    parentId: "c4",
    sectionId: "goals",
    blockIndex: 1,
    quote: "independent from rendering",
    name: "Author",
    body: "Yes, benchmark mode is just the engine and a loop.",
    createdAt: "2026-10-29T12:02:00Z",
  },
  {
    id: "c6",
    parentId: null,
    sectionId: "physics",
    blockIndex: 0,
    quote: "softening term ε",
    name: "Kovács Bence",
    body: "What value of ε did you settle on?",
    createdAt: "2026-10-30T16:22:00Z",
  },
  {
    id: "c7",
    parentId: null,
    sectionId: "decisions",
    blockIndex: 0,
    quote: "energy error stays bounded over long orbital runs",
    name: "Marta",
    body: "Best short explanation of why symplectic matters that I have read.",
    createdAt: "2026-10-31T07:30:00Z",
  },
  {
    id: "c8",
    parentId: null,
    sectionId: "summary",
    blockIndex: 0,
    quote: "how well each one conserves energy",
    name: "Daniel",
    body: "Would love to see this compared with a Barnes-Hut tree.",
    createdAt: "2026-11-01T07:30:00Z",
  },
  {
    id: "c9",
    parentId: null,
    sectionId: "learnings",
    blockIndex: 0,
    quote: "summation order changes results",
    name: "Lena",
    body: "This one bit me in a physics sim too. Took days to find.",
    createdAt: "2026-11-02T09:00:00Z",
  },
];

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

const blockKey = (a: { sectionId: string; blockIndex: number }) =>
  `${a.sectionId}:${a.blockIndex}`;

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

const hideScrollbar =
  "[scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

const inputClass =
  "w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 transition-colors focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:text-zinc-100 lg:px-2.5 lg:py-1.5 lg:text-xs";

const HIGHLIGHT_CSS = `
::highlight(comment-quote) { background-color: rgba(59, 130, 246, 0.14); }
::highlight(comment-quote-active) { background-color: rgba(59, 130, 246, 0.34); }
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
      className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        checked ? "bg-blue-500" : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4" : ""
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
        <span className="text-xs font-medium text-zinc-500">Comments</span>
        <Switch checked={show} onChange={onChange} label="Show comments" />
      </div>
      <p className="mt-1.5 text-[11px] leading-snug text-zinc-400">
        Select text to comment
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
      <span className="text-xs font-medium text-zinc-800 dark:text-zinc-100">
        {title}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

/**
 * Positions a box next to the article. Desktop: in the right margin, level
 * with `y`. Below lg: a bottom sheet.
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
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[70] lg:absolute lg:inset-x-auto lg:bottom-auto lg:left-full lg:top-[var(--y)] lg:z-30 lg:ml-6 lg:w-52 xl:ml-8 xl:w-64"
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 6 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
        className="flex max-h-[60vh] flex-col overflow-hidden rounded-t-2xl border border-zinc-300 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 lg:max-h-[min(26rem,calc(100vh-9rem))] lg:rounded-xl lg:shadow-lg"
      >
        {/* Fixed header */}
        <div className="shrink-0 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
          <PanelHeader title={title} onClose={onClose} />
        </div>

        {/* Scrolling content */}
        <div
          className={`min-h-0 flex-1 overflow-y-auto p-3 ${hideScrollbar}`}
        >
          {children}
        </div>
      </motion.div>
    </div>
  );
}

function Form({
  defaultName,
  submitLabel,
  rows,
  onSubmit,
  onCancel,
}: {
  defaultName: string;
  submitLabel: string;
  rows: number;
  onSubmit: (name: string, body: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(defaultName);
  const [body, setBody] = useState("");

  const canSubmit = name.trim().length > 0 && body.trim().length > 0;
  const submit = () => {
    if (canSubmit) onSubmit(name.trim(), body.trim());
  };

  return (
    <div className="space-y-2">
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
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-zinc-400">
          {body.length}/{BODY_MAX}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            className="cursor-pointer rounded-md px-2 py-1 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:hover:text-zinc-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!canSubmit}
            className="cursor-pointer rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function CommentItem({
  comment,
  onReply,
  active,
}: {
  comment: Comment;
  /** Leave undefined to hide the Reply button (used for replies). */
  onReply?: () => void;
  active?: boolean;
}) {
  const isAuthor = comment.name === "Author";

  return (
    <div className="flex gap-2.5">
      <div
        aria-hidden="true"
        className="flex h-7 w-7 shrink-0 select-none items-center justify-center rounded-full bg-zinc-200 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 lg:hidden"
      >
        {comment.name.trim().charAt(0).toUpperCase() || "?"}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="text-sm font-medium text-zinc-800 dark:text-zinc-100 lg:text-xs">
            {comment.name}
          </span>
          {isAuthor && (
            <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-500">
              Author
            </span>
          )}
          <span className="text-xs text-zinc-400 lg:text-[11px]">
            {comment.isNew ? "just now" : formatDate(comment.createdAt)}
          </span>
        </div>

        <p className="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-zinc-600 dark:text-zinc-300 lg:text-xs">
          {comment.body}
        </p>

        {onReply && (
          <button
            type="button"
            onClick={onReply}
            aria-expanded={active}
            className={`mt-1 cursor-pointer text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 ${
              active
                ? "text-blue-500"
                : "text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            }`}
          >
            Reply
          </button>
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
  initialVisible,
  onClose,
  onReply,
}: {
  y: number;
  comments: Comment[];
  savedName: string;
  /** How many threads to show at first (Infinity = all). */
  initialVisible: number;
  onClose: () => void;
  onReply: (parent: Comment, name: string, body: string) => void;
}) {
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [visible, setVisible] = useState(initialVisible);

  // Threads oldest first, replies oldest first, so it reads top to bottom.
  const { threads, repliesByParent } = useMemo(() => {
    const sorted = [...comments].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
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
              <p className="mb-2 line-clamp-2 border-l-2 border-blue-500/50 pl-2 text-xs text-zinc-400">
                {t.quote}
              </p>

              <CommentItem
                comment={t}
                active={replyingTo === t.id}
                onReply={() =>
                  setReplyingTo((cur) => (cur === t.id ? null : t.id))
                }
              />

              {(replies.length > 0 || replyingTo === t.id) && (
                <div className="ml-3.5 mt-3 space-y-3 border-l border-zinc-300 pl-3 dark:border-zinc-800 lg:ml-1">
                  {replies.map((r) => (
                    <CommentItem key={r.id} comment={r} />
                  ))}

                  {replyingTo === t.id && (
                    <Form
                      defaultName={savedName}
                      submitLabel="Reply"
                      rows={3}
                      onSubmit={(name, body) => {
                        onReply(t, name, body);
                        setReplyingTo(null);
                      }}
                      onCancel={() => setReplyingTo(null)}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {remaining > 0 && (
        <button
          type="button"
          onClick={() => setVisible((v) => v + PAGE_SIZE)}
          className="mt-4 w-full cursor-pointer rounded-lg border border-zinc-300 py-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 dark:border-zinc-800 dark:hover:text-zinc-100"
        >
          Show {Math.min(PAGE_SIZE, remaining)} more
          <span className="ml-1 text-zinc-400">· {remaining} left</span>
        </button>
      )}

      <p className="mt-4 text-[11px] leading-snug text-zinc-400">
        Select other text in the article to add a new comment.
      </p>
    </Floating>
  );
}

/* -------------------------------------------------------------------------- */
/*  Main component                                                            */
/* -------------------------------------------------------------------------- */

type Pending = { anchor: Anchor; x: number; y: number; below: boolean };

/**
 * Text-selection comments. Render once inside <main> (which must be
 * `relative`). The article needs these attributes on every commentable block:
 *   data-comment-block  data-section={sectionId}  data-block={blockIndex}
 *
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
  const [comments, setComments] = useState<Comment[]>(EXAMPLE_COMMENTS);
  const [openBlock, setOpenBlock] = useState<string | null>(null);
  const [composer, setComposer] = useState<Anchor | null>(null);
  const [composerY, setComposerY] = useState(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [savedName, setSavedName] = useState("");
  const [positions, setPositions] = useState<Record<string, number>>({});

  const [justPosted, setJustPosted] = useState(false);

  const layerRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<Range | null>(null);
  const composerRef = useRef<Anchor | null>(null);
  const holdRef = useRef(false); // true while the Comment button is being pressed
  const mouseDown = useRef(false);
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    composerRef.current = composer;
  }, [composer]);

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

  const makeId = () =>
    `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const postComment = (name: string, body: string) => {
    if (!composer) return;
    setComments((prev) => [
      ...prev,
      {
        ...composer,
        id: makeId(),
        parentId: null,
        name,
        body,
        createdAt: new Date().toISOString(),
        isNew: true,
      },
    ]);
    setSavedName(name);
    onShowChange(true);
    setJustPosted(true);
    setOpenBlock(blockKey(composer));
    closeComposer();
  };

  const postReply = (parent: Comment, name: string, body: string) => {
    setComments((prev) => [
      ...prev,
      {
        sectionId: parent.sectionId,
        blockIndex: parent.blockIndex,
        quote: parent.quote,
        id: makeId(),
        parentId: parent.id,
        name,
        body,
        createdAt: new Date().toISOString(),
        isNew: true,
      },
    ]);
    setSavedName(name);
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
    ? (bubbles.find((b) => b.key === openBlock)?.y ?? positions[openBlock] ?? 0)
    : 0;
  const openComments = openBlock ? (byBlock.get(openBlock) ?? []) : [];

  return (
    <>
      <style>{HIGHLIGHT_CSS}</style>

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
                    className="pointer-events-auto absolute right-0 z-10 flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-full rounded-bl-[4px] border border-blue-500/40 bg-white px-1.5 text-[11px] font-medium tabular-nums text-blue-500 shadow-sm transition-colors hover:bg-blue-500 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:bg-zinc-950 dark:hover:bg-blue-500 sm:left-full sm:right-auto sm:ml-1 lg:ml-6 xl:ml-8"
                  >
                    {b.count}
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
              initialVisible={justPosted ? Infinity : PAGE_SIZE}
              onClose={() => setOpenBlock(null)}
              onReply={postReply}
            />
          )}

          {composer && (
            <Floating
              key="composer"
              y={composerY}
              label="New comment"
              title="New comment"
              onClose={closeComposer}
            >
              <p className="mb-3 line-clamp-3 border-l-2 border-yellow-500/70 pl-2 text-xs text-zinc-400">
                {composer.quote}
              </p>
              <Form
                defaultName={savedName}
                submitLabel="Post"
                rows={4}
                onSubmit={postComment}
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
            className="fixed z-[60] flex cursor-pointer items-center gap-1.5 rounded-full border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 shadow-lg transition-colors hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:text-white"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            Comment
          </motion.button>
        )}
      </AnimatePresence>

      {/* Hint + switch (below lg, where the left nav isn't shown) */}
      <div
        data-comments-ui
        className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-zinc-300 bg-white/90 py-1.5 pl-4 pr-2.5 text-xs text-zinc-500 shadow-lg backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90 lg:hidden"
      >
        <span className="whitespace-nowrap">Select text to comment</span>
        <Switch checked={show} onChange={onShowChange} label="Show comments" />
      </div>
    </>
  );
}