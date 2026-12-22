"use client";

import { useEffect, useState } from "react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Variants,
} from "framer-motion";

const EASE = [0.22, 1, 0.36, 1] as const;
const MAX_MESSAGE = 1000;
const TOAST_MS = 5000;

type Status = "idle" | "sending" | "sent" | "error";
type Field = "name" | "email" | "message";
type Errors = Partial<Record<Field, boolean>>;
type Sent = { name: string; email: string; message: string; time: string };

const ERROR_TEXT: Record<Field, string> = {
  name: "Please enter your name.",
  email: "Please enter a valid email.",
  message: "Please write at least 10 characters.",
};

/* ------------------------------ animations -------------------------------- */

const formParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.08, delayChildren: 0.05 } },
};
const formChild: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE } },
};

const sentParent: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.45 } },
};
const sentChild: Variants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: EASE } },
};

const PARTICLES = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = 30 + (i % 3) * 7;
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, d: i * 0.012 };
});

/* ------------------------------ field styling ----------------------------- */

const inputBase =
  "w-full rounded-xl border bg-zinc-100/60 px-3 py-2 text-sm text-zinc-800 placeholder:text-zinc-400 transition-colors duration-200 focus:outline-none focus-visible:ring-2 dark:bg-zinc-900/60 dark:text-zinc-100";
const inputOk =
  "border-zinc-300 hover:border-zinc-400 focus:border-blue-500 focus-visible:ring-blue-500/30 dark:border-zinc-800 dark:hover:border-zinc-700 dark:focus:border-blue-500";
const inputBad =
  "border-red-400 focus:border-red-500 focus-visible:ring-red-500/30 dark:border-red-500/70";

function FieldWrap({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-zinc-400"
      >
        {label}
      </label>
      {children}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-error`}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-1.5 text-xs text-red-500"
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ----------------------------- success badge ------------------------------ */

function SuccessBadge() {
  const reduce = useReducedMotion();

  return (
    <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
      {!reduce && (
        <motion.span
          aria-hidden="true"
          className="absolute inset-0 rounded-full bg-blue-500/20"
          initial={{ scale: 0.6, opacity: 0.8 }}
          animate={{ scale: 1.9, opacity: 0 }}
          transition={{ duration: 0.9, ease: "easeOut", delay: 0.25 }}
        />
      )}

      {!reduce &&
        PARTICLES.map((p, i) => (
          <motion.span
            key={i}
            aria-hidden="true"
            className="absolute h-1.5 w-1.5 rounded-full bg-sky-400"
            initial={{ x: 0, y: 0, scale: 0, opacity: 1 }}
            animate={{ x: p.x, y: p.y, scale: [0, 1, 0], opacity: [1, 1, 0] }}
            transition={{ duration: 0.75, ease: "easeOut", delay: 0.4 + p.d }}
          />
        ))}

      <motion.svg
        viewBox="0 0 56 56"
        className="relative h-12 w-12"
        initial={reduce ? false : { scale: 0.7 }}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 260, damping: 16, delay: 0.1 }}
        aria-hidden="true"
      >
        <motion.circle
          cx="28"
          cy="28"
          r="26"
          fill="none"
          stroke="#3b82f6"
          strokeWidth="2"
          strokeLinecap="round"
          initial={reduce ? false : { pathLength: 0, rotate: -90 }}
          animate={{ pathLength: 1, rotate: -90 }}
          style={{ originX: "50%", originY: "50%" }}
          transition={{ duration: 0.6, ease: EASE }}
        />
        <motion.circle
          cx="28"
          cy="28"
          r="22"
          fill="#3b82f6"
          initial={reduce ? false : { scale: 0 }}
          animate={{ scale: 1 }}
          style={{ originX: "50%", originY: "50%" }}
          transition={{ type: "spring", stiffness: 300, damping: 20, delay: 0.3 }}
        />
        <motion.path
          d="M18 29.5 L25 36 L38 21"
          fill="none"
          stroke="#fff"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={reduce ? false : { pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.4, ease: "easeOut", delay: 0.5 }}
        />
      </motion.svg>
    </div>
  );
}

/* --------------------------------- toast ---------------------------------- */

function Toast({
  sent,
  onClose,
}: {
  sent: Sent | null;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();

  // Auto-dismiss.
  useEffect(() => {
    if (!sent) return;
    const t = setTimeout(onClose, TOAST_MS);
    return () => clearTimeout(t);
  }, [sent, onClose]);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-[90] flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      aria-live="polite"
    >
      <AnimatePresence>
        {sent && (
          <motion.div
            key="toast"
            role="status"
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, transition: { duration: 0.18 } }}
            transition={{ duration: 0.4, ease: EASE }}
            className="pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-xl border border-zinc-300 bg-white/90 shadow-lg backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90"
          >
            <div className="flex items-start gap-3 p-3.5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5">
                  <path
                    d="M5 12.5 L10 17 L19 7"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                  Message sent
                </p>
                <p className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">
                  I&apos;ll reply to {sent.email}
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Dismiss notification"
                className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                ✕
              </button>
            </div>

            {/* Countdown bar */}
            <motion.div
              aria-hidden="true"
              className="h-0.5 origin-left bg-blue-500"
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: TOAST_MS / 1000, ease: "linear" }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* --------------------------------- form ----------------------------------- */

export default function ConnectForm() {
  const reduce = useReducedMotion();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [sent, setSent] = useState<Sent | null>(null);
  const [toast, setToast] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>("idle");

  const clear = (key: Field) =>
    setErrors((prev) => (prev[key] ? { ...prev, [key]: false } : prev));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;

    const found: Errors = {
      name: name.trim().length < 2,
      email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()),
      message: message.trim().length < 10,
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setStatus("sending");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message, website }),
      });
      if (!res.ok) throw new Error("Request failed");

      setSent({
        name: name.trim().split(/\s+/)[0],
        email: email.trim(),
        message: message.trim(),
        time: new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        }),
      });
      setStatus("sent");
      setToast(true);
      setName("");
      setEmail("");
      setMessage("");
    } catch {
      setStatus("error");
    }
  }

  return (
    <>
      <motion.section
        id="connect"
        initial={reduce ? false : { opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, margin: "0px 0px -8% 0px" }}
        transition={{ duration: 0.55, ease: EASE }}
        className="relative mt-12 scroll-mt-24"
      >
        <span className="text-xs font-medium tracking-wider text-zinc-400">
          /connect
        </span>
        <h2 className="mt-1 text-lg font-semibold text-zinc-800 dark:text-zinc-100">
          Get in touch
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
          Have a project, a question, or just want to say hello? Send me a
          message and I&apos;ll reply by email.
        </p>

        <div className="mt-4">
          <AnimatePresence mode="wait" initial={false}>
            {status === "sent" && sent ? (
              <motion.div
                key="sent"
                variants={sentParent}
                initial="hidden"
                animate="show"
                exit={{ opacity: 0, y: -8, transition: { duration: 0.2 } }}
                className="rounded-xl border border-zinc-300 bg-zinc-100/60 p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
              >
                <div className="flex items-center gap-3">
                  <SuccessBadge />
                  <motion.div variants={sentChild} className="min-w-0">
                    <p className="text-base font-semibold text-zinc-800 dark:text-zinc-100">
                      Thanks {sent.name}, it&apos;s on its way!
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Sent at {sent.time}
                    </p>
                  </motion.div>
                </div>

                {/* Receipt */}
                <motion.div
                  variants={sentChild}
                  className="mt-4 overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-800"
                >
                  <div className="flex items-center justify-between gap-3 border-b border-zinc-300 bg-zinc-100 px-3 py-1.5 text-xs dark:border-zinc-800 dark:bg-zinc-900">
                    <span className="text-zinc-500">Your message</span>
                    <span className="truncate text-zinc-400">{sent.email}</span>
                  </div>
                  <p className="line-clamp-3 whitespace-pre-line px-3 py-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {sent.message}
                  </p>
                </motion.div>

                <motion.p
                  variants={sentChild}
                  className="mt-3 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400"
                >
                  I usually reply within a day or two. Keep an eye on your inbox
                  (and your spam folder, just in case).
                </motion.p>

                <motion.button
                  variants={sentChild}
                  type="button"
                  onClick={() => setStatus("idle")}
                  className="mt-3 cursor-pointer text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 focus:outline-none focus-visible:text-blue-500 dark:hover:text-zinc-100"
                >
                  Write another
                </motion.button>
              </motion.div>
            ) : (
              <motion.form
                key="form"
                onSubmit={onSubmit}
                noValidate
                variants={formParent}
                initial={reduce ? "show" : "hidden"}
                animate="show"
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
                className="space-y-3"
              >
                {/* Honeypot: hidden from people and screen readers */}
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="absolute left-[-9999px] h-0 w-0 opacity-0"
                />

                <motion.div
                  variants={formChild}
                  className="grid grid-cols-1 gap-3 sm:grid-cols-2"
                >
                  <FieldWrap
                    id="cf-name"
                    label="Name"
                    error={errors.name ? ERROR_TEXT.name : undefined}
                  >
                    <input
                      id="cf-name"
                      name="name"
                      type="text"
                      autoComplete="name"
                      placeholder="Your name"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        clear("name");
                      }}
                      aria-invalid={!!errors.name}
                      aria-describedby={
                        errors.name ? "cf-name-error" : undefined
                      }
                      className={`${inputBase} ${errors.name ? inputBad : inputOk}`}
                    />
                  </FieldWrap>

                  <FieldWrap
                    id="cf-email"
                    label="Email"
                    error={errors.email ? ERROR_TEXT.email : undefined}
                  >
                    <input
                      id="cf-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      placeholder="you@email.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        clear("email");
                      }}
                      aria-invalid={!!errors.email}
                      aria-describedby={
                        errors.email ? "cf-email-error" : undefined
                      }
                      className={`${inputBase} ${errors.email ? inputBad : inputOk}`}
                    />
                  </FieldWrap>
                </motion.div>

                <motion.div variants={formChild}>
                  <FieldWrap
                    id="cf-message"
                    label="Message"
                    error={errors.message ? ERROR_TEXT.message : undefined}
                  >
                    <textarea
                      id="cf-message"
                      name="message"
                      rows={5}
                      maxLength={MAX_MESSAGE}
                      placeholder="A project, a question, or just hello..."
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        clear("message");
                      }}
                      aria-invalid={!!errors.message}
                      aria-describedby={
                        errors.message ? "cf-message-error" : undefined
                      }
                      className={`${inputBase} resize-none leading-relaxed ${
                        errors.message ? inputBad : inputOk
                      }`}
                    />
                  </FieldWrap>
                </motion.div>

                <motion.div
                  variants={formChild}
                  className="flex items-center justify-between gap-3 pt-1"
                >
                  <div className="min-w-0 text-xs" aria-live="polite">
                    <AnimatePresence mode="wait" initial={false}>
                      {status === "error" ? (
                        <motion.span
                          key="err"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          transition={{ duration: 0.2 }}
                          className="block text-red-500"
                        >
                          Something went wrong. Please try again.
                        </motion.span>
                      ) : message.length > 800 ? (
                        <span className="tabular-nums text-zinc-400">
                          {message.length}/{MAX_MESSAGE}
                        </span>
                      ) : null}
                    </AnimatePresence>
                  </div>

                  <motion.button
                    type="submit"
                    disabled={status === "sending"}
                    whileTap={{ scale: 0.97 }}
                    className="group flex shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-blue-500 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-default disabled:opacity-70 dark:focus-visible:ring-offset-zinc-950"
                  >
                    {status === "sending" ? (
                      <>
                        <motion.span
                          aria-hidden="true"
                          className="h-3 w-3 rounded-full border-2 border-white/40 border-t-white"
                          animate={{ rotate: 360 }}
                          transition={{
                            repeat: Infinity,
                            duration: 0.7,
                            ease: "linear",
                          }}
                        />
                        Sending
                      </>
                    ) : (
                      <>
                        Send message
                        <span
                          aria-hidden="true"
                          className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
                        >
                          ↗
                        </span>
                      </>
                    )}
                  </motion.button>
                </motion.div>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </motion.section>

      <Toast sent={toast ? sent : null} onClose={() => setToast(false)} />
    </>
  );
}