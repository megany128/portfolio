/*
  Sound — a handful of small, quiet sounds, synthesised on the spot (there
  are no audio files). Nothing plays until the visitor has clicked, tapped or
  pressed a key, and everything goes through one master volume and a limiter.

  `play(name)` is safe to call anywhere: it does nothing on the server,
  before the first gesture, while the tab is hidden, or when sound is off
  (`localStorage["site:sound"] = "off"`).
*/

export type SoundName =
  | "peel" // a sticker lifting off the card
  | "stick" // a sticker pressed down
  | "chime" // a sticker found: the notification
  | "fanfare" // every sticker found
  | "hat" // a hat collected or put on
  | "shot" // invaders: a laser
  | "hit" // invaders: a ship destroyed
  | "power" // invaders: a power-up collected
  | "hurt" // invaders: a life lost
  | "over" // a game ending
  | "paddle" // sprout pong: off a paddle
  | "wall" // sprout pong: off the top or bottom
  | "point" // sprout pong: a point scored
  | "miss" // sprout pong: the ball got past your paddle
  | "return" // sprout pong: the other paddle sends it back
  | "serve" // sprout pong: the ball is let go
  | "win" // sprout pong: the game is yours
  | "lamp" // the 404 maze: a sprout widens his light
  | "skitter" // the 404 maze: a bug close by, and after him
  | "locked"; // the party switch tried before every sticker is found

const KEY = "site:sound";
const MASTER = 0.26;
/** The games play a step louder than the page: they are the thing in front, and often over the music. */
const GAME_LIFT = 1.5;
const GAME: ReadonlySet<SoundName> = new Set<SoundName>([
  "shot",
  "hit",
  "power",
  "hurt",
  "over",
  "paddle",
  "return",
  "wall",
  "serve",
  "point",
  "miss",
  "win",
  "lamp",
  "skitter",
]);
/** The least time between two plays of the same sound, so nothing machine-guns. */
const GAP_MS: Partial<Record<SoundName, number>> = { shot: 320, hit: 60, peel: 320, stick: 120, paddle: 60, return: 60, wall: 60, skitter: 900 };

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let loud: GainNode | null = null;
let unlocked = false;
let noise: AudioBuffer | null = null;
const lastAt = new Map<SoundName, number>();

export function soundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    /* No storage: the choice lasts for this page only. */
  }
}

/** Browsers only allow sound after a gesture: the first one opens the context. */
function unlock() {
  if (unlocked) return;
  unlocked = true;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return;
  try {
    ctx = new Ctor();
    out = ctx.createGain();
    out.gain.value = MASTER;
    // A limiter last, so a pile-up of effects never clips.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -6;
    limit.knee.value = 6;
    limit.ratio.value = 12;
    limit.attack.value = 0.003;
    limit.release.value = 0.12;
    out.connect(limit).connect(ctx.destination);
    loud = ctx.createGain();
    loud.gain.value = GAME_LIFT;
    loud.connect(out);
  } catch {
    ctx = null;
  }
}

if (typeof window !== "undefined") {
  for (const type of ["pointerdown", "keydown", "touchend"] as const) {
    window.addEventListener(type, unlock, { once: true, capture: true, passive: true });
  }
}

/* ── Building blocks ─────────────────────────────────────────────────── */

interface Tone {
  /** Hz at the start, and at the end if it glides. */
  from: number;
  to?: number;
  /** Seconds after the sound starts. */
  at?: number;
  /** Seconds it rings for. */
  for: number;
  gain?: number;
  type?: OscillatorType;
}

function tone(c: AudioContext, dest: AudioNode, t0: number, n: Tone) {
  const start = t0 + (n.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = n.type ?? "sine";
  osc.frequency.setValueAtTime(n.from, start);
  if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, start + n.for);
  // A quick, soft attack and a long tail: nothing clicks.
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(n.gain ?? 1, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + n.for);
  osc.connect(g).connect(dest);
  osc.start(start);
  osc.stop(start + n.for + 0.02);
}

interface Hiss {
  at?: number;
  for: number;
  gain?: number;
  /** Band the noise is heard through, Hz: start, and end if it sweeps. */
  from: number;
  to?: number;
  q?: number;
}

/** A second of white noise, made once. */
function grit(c: AudioContext): AudioBuffer {
  if (!noise) {
    noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

function hiss(c: AudioContext, dest: AudioNode, t0: number, n: Hiss) {
  const start = t0 + (n.at ?? 0);
  const src = c.createBufferSource();
  src.buffer = grit(c);
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = n.q ?? 1.2;
  band.frequency.setValueAtTime(n.from, start);
  if (n.to) band.frequency.exponentialRampToValueAtTime(n.to, start + n.for);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(n.gain ?? 1, start + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, start + n.for);
  src.connect(band).connect(g).connect(dest);
  src.start(start, Math.random() * 0.5, n.for + 0.05);
}

/** One grain of noise: a tick a few milliseconds long, heard through a band at `freq`. */
function tick(c: AudioContext, dest: AudioNode, t0: number, n: { at?: number; freq: number; for?: number; gain?: number; q?: number }) {
  const start = t0 + (n.at ?? 0);
  const len = n.for ?? 0.008;
  const src = c.createBufferSource();
  src.buffer = grit(c);
  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = n.q ?? 1.6;
  band.frequency.value = n.freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(n.gain ?? 1, start + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, start + len);
  src.connect(band).connect(g).connect(dest);
  src.start(start, Math.random() * 0.9, len + 0.02);
}

/* ── The sounds ──────────────────────────────────────────────────────── */

const SOUNDS: Record<SoundName, (c: AudioContext, dest: AudioNode, t: number) => void> = {
  // Glue letting go: a dry run of tiny crackles, unevenly spaced and each at its own pitch, with
  // a last slightly firmer one as the corner lifts. No air in it, and nothing that rises. No two alike.
  peel: (c, d, t) => {
    const GRAINS = 14;
    let at = 0;
    for (let i = 0; i < GRAINS; i++) {
      const last = i === GRAINS - 1;
      tick(c, d, t, {
        at,
        freq: last ? 2100 : 1900 + Math.random() * 2200,
        for: last ? 0.009 : 0.004 + Math.random() * 0.005,
        gain: last ? 0.36 : 0.12 + Math.random() * 0.24,
        q: 2.2,
      });
      at += 0.007 + Math.random() * 0.016;
    }
  },
  // Pressed flat: a light papery tap, barely any weight under it, and the sticker smoothed down.
  stick: (c, d, t) => {
    tick(c, d, t, { freq: 1700, for: 0.016, gain: 0.42, q: 0.8 });
    tick(c, d, t, { at: 0.012, freq: 3400, for: 0.01, gain: 0.16 });
    tone(c, d, t, { from: 300, to: 180, for: 0.05, gain: 0.22 });
    hiss(c, d, t, { at: 0.025, for: 0.12, from: 3600, to: 1400, gain: 0.08, q: 0.9 });
  },
  // Two soft bell notes, a fourth apart.
  chime: (c, d, t) => {
    tone(c, d, t, { from: 659.25, for: 0.5, gain: 0.5 });
    tone(c, d, t, { from: 880, at: 0.11, for: 0.7, gain: 0.5 });
  },
  // A rising major arpeggio that rings out.
  fanfare: (c, d, t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(c, d, t, { from: f, at: i * 0.1, for: 0.9 - i * 0.1, gain: 0.45 }));
    tone(c, d, t, { from: 1318.51, at: 0.46, for: 1.1, gain: 0.3 });
  },
  // A small pop.
  hat: (c, d, t) => tone(c, d, t, { from: 520, to: 880, for: 0.09, gain: 0.5, type: "triangle" }),
  // The games are pixelled, so their sounds are square, but kept very quiet.
  shot: (c, d, t) => tone(c, d, t, { from: 880, to: 440, for: 0.07, gain: 0.1, type: "square" }),
  hit: (c, d, t) => hiss(c, d, t, { for: 0.1, from: 900, to: 300, gain: 0.4 }),
  power: (c, d, t) => {
    tone(c, d, t, { from: 523.25, for: 0.1, gain: 0.22, type: "square" });
    tone(c, d, t, { from: 783.99, at: 0.08, for: 0.1, gain: 0.22, type: "square" });
    tone(c, d, t, { from: 1046.5, at: 0.16, for: 0.2, gain: 0.22, type: "square" });
  },
  hurt: (c, d, t) => tone(c, d, t, { from: 220, to: 70, for: 0.28, gain: 0.3, type: "square" }),
  over: (c, d, t) => {
    [392, 329.63, 261.63].forEach((f, i) => tone(c, d, t, { from: f, at: i * 0.16, for: 0.4, gain: 0.4, type: "triangle" }));
  },
  // Sprout pong: a higher blip off a paddle, a lower one off the top or bottom.
  // Sprout pong is heard as much as seen: a bright knock off your paddle, a duller one off
  // the other, and a low one off the top and bottom.
  paddle: (c, d, t) => {
    tone(c, d, t, { from: 740, to: 587.33, for: 0.08, gain: 0.5, type: "triangle" });
    hiss(c, d, t, { for: 0.03, from: 2400, to: 1200, gain: 0.25 });
  },
  return: (c, d, t) => {
    tone(c, d, t, { from: 494, to: 392, for: 0.08, gain: 0.45, type: "triangle" });
    hiss(c, d, t, { for: 0.03, from: 1800, to: 900, gain: 0.2 });
  },
  wall: (c, d, t) => tone(c, d, t, { from: 247, to: 196, for: 0.07, gain: 0.45, type: "triangle" }),
  serve: (c, d, t) => tone(c, d, t, { from: 392, to: 587.33, for: 0.12, gain: 0.35, type: "triangle" }),
  // Small dry feet on a hard floor, not far off.
  skitter: (c, d, t) => {
    [0, 0.055, 0.1, 0.165].forEach((at, i) => hiss(c, d, t, { at, for: 0.03, from: 3400 - i * 220, gain: 0.2, q: 3 }));
  },
  // A small light coming up brighter.
  lamp: (c, d, t) => {
    hiss(c, d, t, { for: 0.03, from: 2000, to: 800, gain: 0.25 });
    tone(c, d, t, { from: 165, to: 247, at: 0.02, for: 0.45, gain: 0.35, type: "triangle" });
  },
  // A latch tried and holding: two short, low knocks.
  locked: (c, d, t) => {
    tone(c, d, t, { from: 196, to: 165, for: 0.05, gain: 0.4, type: "triangle" });
    tone(c, d, t, { from: 165, to: 139, at: 0.09, for: 0.07, gain: 0.4, type: "triangle" });
    hiss(c, d, t, { for: 0.02, from: 1400, to: 700, gain: 0.15 });
  },
  win: (c, d, t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
      tone(c, d, t, { from: f, at: i * 0.1, for: i === 3 ? 0.45 : 0.16, gain: 0.4, type: "triangle" }),
    );
  },
  point: (c, d, t) => {
    tone(c, d, t, { from: 392, for: 0.12, gain: 0.45, type: "triangle" });
    tone(c, d, t, { from: 587.33, at: 0.1, for: 0.28, gain: 0.45, type: "triangle" });
  },
  // The same two notes turned over and sagging: the point went the other way.
  miss: (c, d, t) => {
    tone(c, d, t, { from: 293.66, for: 0.14, gain: 0.45, type: "triangle" });
    tone(c, d, t, { from: 196, to: 147, at: 0.12, for: 0.36, gain: 0.45, type: "triangle" });
  },
};

export function play(name: SoundName) {
  if (!ctx || !out || document.hidden || !soundOn()) return;
  const now = performance.now();
  if (now - (lastAt.get(name) ?? -1e9) < (GAP_MS[name] ?? 0)) return;
  lastAt.set(name, now);
  try {
    if (ctx.state === "suspended") void ctx.resume();
    SOUNDS[name](ctx, GAME.has(name) && loud ? loud : out, ctx.currentTime + 0.005);
  } catch {
    /* Sound is never worth an error. */
  }
}
