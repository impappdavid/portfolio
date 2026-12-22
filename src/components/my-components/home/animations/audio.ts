/* Tiny synth: no audio files needed. */

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function getCtx() {
  if (!ctx) {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function noiseBuffer(c: AudioContext) {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function tone(o: {
  freq: number;
  dur: number;
  type?: OscillatorType;
  vol?: number;
  cutoff?: number;
  sweepTo?: number;
}) {
  const c = getCtx();
  const t = c.currentTime;
  const osc = c.createOscillator();
  const filter = c.createBiquadFilter();
  const gain = c.createGain();

  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.freq, t);
  if (o.sweepTo) osc.frequency.exponentialRampToValueAtTime(o.sweepTo, t + o.dur);

  filter.type = "lowpass";
  filter.frequency.value = o.cutoff ?? 8000;

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(o.vol ?? 0.3, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);

  osc.connect(filter).connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + o.dur + 0.05);
}

function hit(dur: number, vol: number, highpass: number) {
  const c = getCtx();
  const t = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);

  const filter = c.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = highpass;

  const gain = c.createGain();
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  src.connect(filter).connect(gain).connect(c.destination);
  src.start(t);
  src.stop(t + dur + 0.05);
}

export type InstrumentId = "drums" | "guitar" | "bass" | "keys";

// A minor pentatonic, so any order of presses sounds fine.
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];
const BASS = [55, 65.41, 73.42, 82.41, 98];
const DRUMS = ["kick", "hat", "snare", "hat"] as const;

const GUITAR_RIFF = [0, 2, 4, 3, 5, 4, 2, 1];
const BASS_RIFF = [0, 0, 2, 3, 0, 0, 4, 3];
const KEYS_RIFF = [4, 5, 6, 5, 3, 4, 2, 0];

const counters: Record<InstrumentId, number> = {
  drums: 0,
  guitar: 0,
  bass: 0,
  keys: 0,
};

/** Each press plays the next note/hit of that instrument's little pattern. */
export function play(id: InstrumentId) {
  const n = counters[id]++;

  switch (id) {
    case "drums": {
      const d = DRUMS[n % DRUMS.length];
      if (d === "kick") tone({ freq: 150, sweepTo: 45, dur: 0.28, vol: 0.9 });
      else if (d === "snare") {
        hit(0.18, 0.5, 1500);
        tone({ freq: 190, type: "triangle", dur: 0.12, vol: 0.25 });
      } else hit(0.05, 0.25, 7000);
      break;
    }
    case "guitar": {
      const f = SCALE[GUITAR_RIFF[n % GUITAR_RIFF.length]];
      tone({ freq: f, type: "sawtooth", dur: 0.7, vol: 0.18, cutoff: 2200 });
      tone({ freq: f * 1.005, type: "square", dur: 0.5, vol: 0.05, cutoff: 1800 });
      break;
    }
    case "bass": {
      const f = BASS[BASS_RIFF[n % BASS_RIFF.length]];
      tone({ freq: f, type: "triangle", dur: 0.5, vol: 0.55, cutoff: 600 });
      break;
    }
    case "keys": {
      const f = SCALE[KEYS_RIFF[n % KEYS_RIFF.length]];
      tone({ freq: f, type: "sine", dur: 1.1, vol: 0.22 });
      tone({ freq: f * 2, type: "sine", dur: 0.6, vol: 0.08 });
      break;
    }
  }
}

export function boing() {
  tone({ freq: 240, sweepTo: 560, dur: 0.12, type: "square", vol: 0.07, cutoff: 1600 });
}

export function clack(i = 0) {
  hit(0.03, 0.22, 3000);
  tone({ freq: 620 + (i % 6) * 55, dur: 0.05, type: "triangle", vol: 0.1 });
}

export function sparkle() {
  [523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => tone({ freq: f, dur: 0.35, type: "sine", vol: 0.14 }), i * 90),
  );
}