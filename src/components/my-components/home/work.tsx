"use client";

import { useEffect, useRef } from "react";
import { useState } from "react";
import Link from "next/link";
import { Caveat } from "next/font/google";
import {
  motion,
  useMotionValue,
  useSpring,
  type MotionValue,
} from "framer-motion";
import { projects, getPreview } from "@/app/data/project";
import { useReportWide } from "@/lib/wide-content";

// Handwriting font for the section label and the toggle button.
const handwriting = Caveat({ subsets: ["latin"], weight: ["500", "700"] });

const COLLAPSED_COUNT = 6;

// Put any image in /public, e.g. public/soon.jpg
// Tip: keep it around 1200px wide and under ~200 KB for a smooth hover.
const SOON_IMAGE = "/soon.jpg";

const resizeTransition = {
  duration: 0.55,
  ease: [0.22, 1, 0.36, 1] as const,
};

const isGif = (src: string) => /\.gif($|\?)/i.test(src);
const isExternal = (href: string) => /^https?:\/\//i.test(href);

/* -------------------------------------------------------------------------- */
/*  Image cache (load + decode once)                                          */
/* -------------------------------------------------------------------------- */

const imageCache = new Map<string, Promise<HTMLImageElement>>();

function loadImage(src: string) {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        (img.decode ? img.decode().catch(() => {}) : Promise.resolve()).then(
          () => resolve(img),
        );
      };
      img.onerror = () => {
        imageCache.delete(src);
        reject(new Error("image failed to load"));
      };
      img.src = src;
    });
    imageCache.set(src, p);
  }
  return p;
}

const whenIdle = (fn: () => void) => {
  const w = window as Window & {
    requestIdleCallback?: (
      cb: () => void,
      opts?: { timeout: number },
    ) => number;
  };
  if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 2000 });
  else setTimeout(fn, 200);
};

/* -------------------------------------------------------------------------- */
/*  Liquid shader                                                             */
/* -------------------------------------------------------------------------- */

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const FRAG = `
precision mediump float;
varying vec2 vUv;

uniform sampler2D uTex;
uniform vec2  uMouse;     // 0..1, origin bottom-left
uniform vec2  uVel;       // smoothed-cursor lag, in uv units
uniform vec2  uCover;     // object-cover scale
uniform float uAspect;    // canvas width / height
uniform float uTime;
uniform float uStrength;  // 0..1 fade in/out

vec2 cover(vec2 uv) { return (uv - 0.5) * uCover + 0.5; }

void main() {
  // Work in aspect-corrected space so the blob is circular.
  vec2 p = vec2(vUv.x * uAspect, vUv.y);
  vec2 m = vec2(uMouse.x * uAspect, uMouse.y);
  vec2 diff = p - m;
  float d = length(diff);
  vec2 dir = diff / (d + 0.0001);

  // Edge0 < edge1 keeps smoothstep well-defined on every GPU.
  float fall = (1.0 - smoothstep(0.0, 0.38, d)) * uStrength;

  // Concentric ripples + a soft lens pull toward the cursor.
  float wave = sin(d * 36.0 - uTime * 3.5);
  vec2 off = dir * wave * 0.02 * fall;
  off += dir * fall * fall * -0.05;
  off.x /= uAspect;

  // Drag the image along with fast cursor movement.
  off -= uVel * fall * 1.6;

  vec2 uv = vUv - off;

  // Slight chromatic split for a glassy look.
  vec2 ab = dir * 0.006 * fall;
  ab.x /= uAspect;

  float r = texture2D(uTex, cover(uv + ab)).r;
  float g = texture2D(uTex, cover(uv)).g;
  float b = texture2D(uTex, cover(uv - ab)).b;
  vec3 col = vec3(r, g, b);

  // Subtle specular sheen on the wave crests.
  col += pow(max(wave, 0.0), 6.0) * fall * 0.06;

  gl_FragColor = vec4(col, 1.0);
}
`;

/* -------------------------------------------------------------------------- */
/*  Shared liquid renderer                                                    */
/*  One WebGL context for the whole page. It is created while the browser is  */
/*  idle, and on hover the canvas is simply moved into the hovered card.      */
/* -------------------------------------------------------------------------- */

type Driver = {
  mx: MotionValue<number>;
  my: MotionValue<number>;
  sx: MotionValue<number>;
  sy: MotionValue<number>;
  strength: MotionValue<number>;
};

type Tex = { tex: WebGLTexture; aspect: number };

const liquid = (() => {
  let canvas: HTMLCanvasElement | null = null;
  let gl: WebGLRenderingContext | null = null;
  let program: WebGLProgram | null = null;
  let U: Record<string, WebGLUniformLocation | null> = {};
  const textures = new Map<string, Tex>();
  const failed = new Set<string>();

  let wanted: { host: HTMLElement; src: string } | null = null;
  let raf = 0;
  let ro: ResizeObserver | null = null;

  const teardown = () => {
    cancelAnimationFrame(raf);
    ro?.disconnect();
    ro = null;
    canvas?.remove();
    canvas = null;
    gl = null;
    program = null;
    textures.clear();
  };

  const init = (): boolean => {
    if (gl && !gl.isContextLost()) return true;
    teardown();

    const c = document.createElement("canvas");
    Object.assign(c.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      opacity: "0",
      transition: "opacity 150ms",
      pointerEvents: "none",
    });

    const ctx = c.getContext("webgl", { antialias: false, alpha: false });
    if (!ctx || ctx.isContextLost()) {
      console.warn("[liquid] WebGL not available");
      return false;
    }

    const compile = (type: number, source: string) => {
      const s = ctx.createShader(type);
      if (!s) return null;
      ctx.shaderSource(s, source);
      ctx.compileShader(s);
      if (!ctx.getShaderParameter(s, ctx.COMPILE_STATUS)) {
        console.error("[liquid] shader error:", ctx.getShaderInfoLog(s));
        return null;
      }
      return s;
    };

    const vs = compile(ctx.VERTEX_SHADER, VERT);
    const fs = compile(ctx.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;

    const prog = ctx.createProgram()!;
    ctx.attachShader(prog, vs);
    ctx.attachShader(prog, fs);
    ctx.linkProgram(prog);
    if (!ctx.getProgramParameter(prog, ctx.LINK_STATUS)) {
      console.error("[liquid] link error:", ctx.getProgramInfoLog(prog));
      return false;
    }
    ctx.useProgram(prog);

    const buffer = ctx.createBuffer();
    ctx.bindBuffer(ctx.ARRAY_BUFFER, buffer);
    ctx.bufferData(
      ctx.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      ctx.STATIC_DRAW,
    );
    const aPos = ctx.getAttribLocation(prog, "aPos");
    ctx.enableVertexAttribArray(aPos);
    ctx.vertexAttribPointer(aPos, 2, ctx.FLOAT, false, 0, 0);

    U = {};
    for (const n of [
      "uTex",
      "uMouse",
      "uVel",
      "uCover",
      "uAspect",
      "uTime",
      "uStrength",
    ]) {
      U[n] = ctx.getUniformLocation(prog, n);
    }
    ctx.uniform1i(U.uTex, 0);

    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      teardown();
    });

    canvas = c;
    gl = ctx;
    program = prog;
    return true;
  };

  const ensureTexture = (src: string, img: HTMLImageElement): Tex | null => {
    const cached = textures.get(src);
    if (cached) return cached;
    if (failed.has(src)) return null;
    if (!init() || !gl) return null;

    try {
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      // Throws a SecurityError if the image is not CORS-enabled.
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      const entry = { tex, aspect: img.naturalWidth / img.naturalHeight };
      textures.set(src, entry);
      return entry;
    } catch (err) {
      console.warn("[liquid] texture upload failed:", err);
      failed.add(src);
      return null; // plain <img> stays visible
    }
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    ro?.disconnect();
    ro = null;
    if (canvas) {
      canvas.style.opacity = "0";
      canvas.remove();
    }
  };

  return {
    /** Create context + shader + texture ahead of time (call when idle). */
    warm(src: string, img: HTMLImageElement) {
      ensureTexture(src, img);
    },

    attach(host: HTMLElement, src: string, d: Driver) {
      stop();
      wanted = { host, src };

      loadImage(src)
        .then((img) => {
          if (!wanted || wanted.host !== host || wanted.src !== src) return;
          const entry = ensureTexture(src, img);
          if (!entry || !gl || !canvas || !program) return;

          const g = gl;
          const c = canvas;

          host.appendChild(c);
          c.style.opacity = "0";
          g.useProgram(program);
          g.activeTexture(g.TEXTURE0);
          g.bindTexture(g.TEXTURE_2D, entry.tex);

          const resize = () => {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const w = c.clientWidth;
            const h = c.clientHeight;
            if (!w || !h) return;
            c.width = Math.round(w * dpr);
            c.height = Math.round(h * dpr);
            g.viewport(0, 0, c.width, c.height);

            const ca = w / h;
            g.uniform1f(U.uAspect, ca);
            // Same math as CSS object-fit: cover.
            if (ca > entry.aspect) {
              g.uniform2f(U.uCover, 1, entry.aspect / ca);
            } else {
              g.uniform2f(U.uCover, ca / entry.aspect, 1);
            }
          };

          resize();
          ro = new ResizeObserver(resize);
          ro.observe(c);

          const start = performance.now();
          let first = true;
          const frame = () => {
            const x = d.sx.get();
            const y = d.sy.get();
            g.uniform2f(U.uMouse, x, y);
            g.uniform2f(U.uVel, d.mx.get() - x, d.my.get() - y);
            g.uniform1f(
              U.uStrength,
              Math.min(Math.max(d.strength.get(), 0), 1),
            );
            g.uniform1f(U.uTime, (performance.now() - start) / 1000);
            g.drawArrays(g.TRIANGLE_STRIP, 0, 4);

            if (first) {
              first = false;
              c.style.opacity = "1"; // only show once a frame exists
            }
            raf = requestAnimationFrame(frame);
          };
          frame();
        })
        .catch(() =>
          console.warn("[liquid] image failed to load (CORS or bad URL):", src),
        );
    },

    /** Stop drawing. If a host is given, only stops when it is the active one. */
    detach(host?: HTMLElement | null) {
      if (host && wanted && wanted.host !== host) return;
      wanted = null;
      stop();
    },
  };
})();

/* -------------------------------------------------------------------------- */
/*  Liquid image                                                              */
/* -------------------------------------------------------------------------- */

function LiquidImage({ src, alt }: { src: string; alt: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  const mx = useMotionValue(0.5);
  const my = useMotionValue(0.5);
  const sx = useSpring(mx, { stiffness: 110, damping: 18, mass: 0.6 });
  const sy = useSpring(my, { stiffness: 110, damping: 18, mass: 0.6 });
  const strength = useSpring(0, { stiffness: 90, damping: 20 });

  useEffect(
    () => () => {
      clearTimeout(leaveTimer.current);
      liquid.detach(hostRef.current);
    },
    [],
  );

  // Pre-create the GL context, shader and texture while the browser is idle,
  // so hovering doesn't have to do any of that work.
  useEffect(() => {
    if (!window.matchMedia("(hover: hover)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let cancelled = false;
    loadImage(src)
      .then((img) => {
        if (cancelled) return;
        whenIdle(() => {
          if (!cancelled) liquid.warm(src, img);
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [src]);

  const updatePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - rect.left) / rect.width);
    my.set(1 - (e.clientY - rect.top) / rect.height); // flip Y for GL
  };

  const canHover = (e: React.PointerEvent) =>
    e.pointerType !== "touch" &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div
      ref={hostRef}
      className="relative h-full w-full select-none"
      onDragStart={(e) => e.preventDefault()}
      onPointerEnter={(e) => {
        /* unchanged */
      }}
      onPointerMove={(e) => {
        /* unchanged */
      }}
      onPointerLeave={() => {
        /* unchanged */
      }}
    >
      <img
        src={src}
        alt={alt}
        draggable={false}
        className="h-full w-full select-none object-cover [-webkit-user-drag:none]"
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  "Coming soon" placeholder                                                 */
/* -------------------------------------------------------------------------- */

function SoonCard() {
  return (
    <div className="relative col-span-3 aspect-[16/7] overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-800">
      <LiquidImage src={SOON_IMAGE} alt="Projects coming soon" />

      {/* pointer-events-none so hover still reaches the liquid image below */}
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-black/20" />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Section                                                                   */
/* -------------------------------------------------------------------------- */

export default function WorkSection() {
  // One state drives both: "view more" (many projects) and "zoom in" (few).
  const [isExpanded, setIsExpanded] = useState(false);

  // While expanded, the cars at the sides move out of the way.
  useReportWide("work", isExpanded);

  // Skip projects that have no image to show
  const works = projects
    .map((p) => ({ ...p, image: getPreview(p) }))
    .filter((p): p is typeof p & { image: string } => !!p.image);

  const isEmpty = works.length === 0;
  const canExpand = works.length > COLLAPSED_COUNT;
  const visible = isExpanded ? works : works.slice(0, COLLAPSED_COUNT);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{
        opacity: 1,
        y: 0,
        width: "100%",
        maxWidth: isExpanded ? 1536 : 512,
      }}
      transition={{
        opacity: { duration: 0.4, delay: 0.3, ease: "easeOut" },
        y: { duration: 0.4, delay: 0.3, ease: "easeOut" },
        width: resizeTransition,
        maxWidth: resizeTransition,
      }}
      className="mx-auto mt-10 w-full px-4 sm:px-0"
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between">
        <span
          className={`${handwriting.className} select-none text-md font-bold leading-none text-zinc-500 dark:text-zinc-400`}
        >
          /selected work's
        </span>

        {/* 7+ projects: view more / collapse. 6 or fewer: zoom in / zoom out. */}
        {!isEmpty && (
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={
              canExpand
                ? isExpanded
                  ? "Collapse projects"
                  : "Show more projects"
                : isExpanded
                  ? "Zoom out"
                  : "Zoom in"
            }
            className={`${handwriting.className} select-none cursor-pointer text-lg font-bold leading-none text-zinc-500 transition-colors hover:text-sky-500 focus:outline-none focus-visible:text-sky-500 dark:text-zinc-400 dark:hover:text-sky-400 ${
              canExpand ? "" : "hidden sm:block" // zoom does nothing on phones
            }`}
          >
            {canExpand
              ? isExpanded
                ? "collapse ⤴"
                : "view more ⤵"
              : isExpanded
                ? "zoom out ⤡"
                : "zoom in ⤢"}
          </button>
        )}
      </div>

      {/* Cards: left when zoomed out, centered when zoomed in.
          select-none + no dragging, so holding the mouse never selects covers. */}
      <motion.div
        layout
        onDragStart={(e) => e.preventDefault()}
        className={`flex select-none flex-wrap gap-2 ${
          isExpanded ? "justify-center" : "justify-start"
        }`}
        transition={{ layout: resizeTransition }}
      >
        {isEmpty ? (
          <SoonCard />
        ) : (
          visible.map((work) => {
            const gif = isGif(work.image);
            const external = isExternal(work.href);

            return (
              <motion.div
                key={work.slug}
                layout
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{
                  opacity: { duration: 0.2 },
                  layout: resizeTransition,
                }}
                // One third of the row, minus the two 0.5rem gaps
                className="group relative aspect-[4/3] w-[calc((100%-1rem)/3)] select-none overflow-hidden rounded-xl border border-zinc-300 dark:border-zinc-800"
              >
                <Link
                  href={work.href}
                  aria-label={work.title}
                  draggable={false}
                  {...(external && {
                    target: "_blank",
                    rel: "noopener noreferrer",
                  })}
                  className="block h-full w-full select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
                >
                  {gif ? (
                    <img
                      src={work.image}
                      alt={work.title}
                      draggable={false}
                      className="h-full w-full select-none object-cover transition-transform duration-300 [-webkit-user-drag:none] group-hover:scale-105"
                    />
                  ) : (
                    <LiquidImage src={work.image} alt={work.title} />
                  )}
                </Link>
              </motion.div>
            );
          })
        )}
      </motion.div>
    </motion.div>
  );
}
