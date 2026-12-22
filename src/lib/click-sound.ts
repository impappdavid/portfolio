/* A tiny synthesized click sound: no audio files. */

const VOLUME = 0.5; // 0 – 1
const RELEASE_SOUND = false; // a quieter "tick" when you let go

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let last = 0;

const enabled = () => {
  try {
    return localStorage.getItem("click-sound") !== "off";
  } catch {
    return true;
  }
};

/** setClickSound(false) mutes it for good (it is remembered), setClickSound(true) turns it back on. */
export function setClickSound(on: boolean) {
  try {
    localStorage.setItem("click-sound", on ? "on" : "off");
  } catch {
    /* storage not available */
  }
}

function audio() {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = VOLUME;
    const comp = ctx.createDynamicsCompressor(); // keeps fast double-clicks from clipping
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noiseBuffer(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.2), c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function tone(
  c: AudioContext,
  at: number,
  o: { from: number; to: number; dur: number; vol: number; type?: OscillatorType },
) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), at + o.dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(o.vol, at + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
  osc.connect(g).connect(master!);
  osc.start(at);
  osc.stop(at + o.dur + 0.02);
}

function tick(
  c: AudioContext,
  at: number,
  o: { freq: number; q: number; dur: number; vol: number; type?: BiquadFilterType },
) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  const f = c.createBiquadFilter();
  f.type = o.type ?? "bandpass";
  f.frequency.value = o.freq;
  f.Q.value = o.q;
  const g = c.createGain();
  g.gain.setValueAtTime(o.vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + o.dur);
  src.connect(f).connect(g).connect(master!);
  src.start(at, Math.random() * 0.05);
  src.stop(at + o.dur + 0.02);
}

/** The press: a soft "thock" + a pencil tap. Links and buttons also get a little "ting". */


export function playClick() {
  if (!enabled()) return;

  const c = audio();
  if (!c) return;

  if (c.state === "suspended") void c.resume();

  const now = c.currentTime;
  if (now - last < 0.04) return;
  last = now;

  // Measured from the reference click:
  //  tone ≈ 2.38 kHz, decay time constant ≈ 1.2 ms, start phase ≈ -1.27 rad,
  //  total length ≈ 8 ms, fully dry (no tail)
  const FREQ = 2380;
  const TAU = 0.0012;
  const PHASE = -1.267;
  const PEAK = 0.32;

  // cos(wt + phase) = cos(phase)·cos(wt) - sin(phase)·sin(wt)
  const wave = c.createPeriodicWave(
    new Float32Array([0, Math.cos(PHASE)]),
    new Float32Array([0, -Math.sin(PHASE)]),
  );

  const osc = c.createOscillator();
  osc.setPeriodicWave(wave);
  osc.frequency.setValueAtTime(FREQ, now);

  const gain = c.createGain();
  gain.gain.setValueAtTime(PEAK, now);                 // instant attack
  gain.gain.setTargetAtTime(0, now, TAU);              // exponential decay

  osc.connect(gain);
  gain.connect(master!);

  osc.start(now);
  osc.stop(now + 0.012);
}


/** The release: much quieter and lighter than the press. */
export function playRelease() {
  if (!RELEASE_SOUND || !enabled()) return;

  const c = audio();
  if (!c) return;

  if (c.state === "suspended") void c.resume();

  const t = c.currentTime + 0.002;
  const p = 0.97 + Math.random() * 0.06;

  // Soft return mechanism
  tone(c, t, {
    from: 260 * p,
    to: 175 * p,
    dur: 0.04,
    vol: 0.075,
  });

  // Tiny release tick
  tick(c, t, {
    freq: 2900 * p,
    q: 1,
    dur: 0.012,
    vol: 0.045,
    type: "highpass",
  });
}