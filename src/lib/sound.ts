/*
  Sound — a handful of small, quiet sounds, synthesised on the spot (there
  are no audio files). Nothing plays until the visitor has clicked, tapped or
  pressed a key, and everything goes through one master volume and a limiter.

  `play(name)` is safe to call anywhere: it does nothing on the server,
  before the first gesture, while the tab is hidden, or when sound is off
  (`localStorage["site:sound"] = "off"`, which the switch in the header sets;
  <html data-sound-off> says the same to CSS and to anything that lasts).

  `scratch()` is the one sound that is held rather than played: a pen on the
  card, heard for as long as it moves.
*/

export type SoundName =
  | "peel" // a sticker lifting off the card
  | "stick" // a sticker pressed down
  | "chime" // a sticker found: the notification
  | "fanfare" // every sticker found
  | "sunrise" // a visitor's first card coming up
  | "spill" // stickers falling out of the footer's quote
  | "hat" // a hat collected or put on
  | "poke" // the pet clicked
  | "land" // the pet let go, coming down on the floor or on a tile
  | "bump" // the pet thrown into the side of the screen
  | "dizzy" // the pet shaken until he sees stars
  | "flick" // a visitor card passing the middle of the row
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
const GAP_MS: Partial<Record<SoundName, number>> = {
  shot: 320,
  hit: 60,
  peel: 320,
  stick: 120,
  spill: 120,
  paddle: 60,
  return: 60,
  wall: 60,
  skitter: 900,
  poke: 70,
  land: 80,
  bump: 80,
  dizzy: 600,
  flick: 35,
};

/** How a sound is played, for the few that have more than one way of sounding. */
export interface How {
  /** How hard or fast: a fall, a throw, the cards going by. 0 to 1. */
  v?: number;
  /** A landing on a tile or a card, not on the floor. */
  tile?: boolean;
}

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let loud: GainNode | null = null;
let unlocked = false;
let noise: AudioBuffer | null = null;
const lastAt = new Map<SoundName, number>();

/** What the visitor chose on this visit. Storage only carries it to the next one, and may not be there at all. */
let chosen: boolean | null = null;

export function soundOn(): boolean {
  if (chosen !== null) return chosen;
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSound(on: boolean) {
  chosen = on;
  try {
    if (on) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "off");
  } catch {
    /* No storage: the choice lasts for this visit only. */
  }
  // Off is off at once: whatever is sounding or held (a pen on the card, a bell's tail) goes with it.
  if (ctx && out) out.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.01);
  document.documentElement.toggleAttribute("data-sound-off", !on);
  document.dispatchEvent(new CustomEvent("sound:change", { detail: { on } }));
}

declare global {
  interface DocumentEventMap {
    /** Sound was switched on or off. */
    "sound:change": CustomEvent<{ on: boolean }>;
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
    out.gain.value = soundOn() ? MASTER : 0;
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

export function tone(c: AudioContext, dest: AudioNode, t0: number, n: Tone) {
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

/** A note that comes up slowly and fades: `rise` seconds to its fullest, gone by `for`. */
export function swell(c: AudioContext, dest: AudioNode, t0: number, n: { from: number; at?: number; rise: number; for: number; gain: number; type?: OscillatorType }) {
  const start = t0 + (n.at ?? 0);
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = n.type ?? "sine";
  osc.frequency.value = n.from;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(n.gain, start + n.rise);
  g.gain.exponentialRampToValueAtTime(0.0001, start + n.for);
  osc.connect(g).connect(dest);
  osc.start(start);
  osc.stop(start + n.for + 0.05);
}

/* ── The sounds ──────────────────────────────────────────────────────── */

/** A pitch within a few percent of the one written, so a sound heard often is never quite the same twice. */
const near = (f: number, by = 0.06) => f * (1 - by + Math.random() * by * 2);

const SOUNDS: Record<SoundName, (c: AudioContext, dest: AudioNode, t: number, how: Required<How>) => void> = {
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
  // A small sunrise: a warm chord that comes up a note at a time and opens as it does, and a
  // bell over the top of it once it is up.
  sunrise: (c, d, t) => {
    const open = c.createBiquadFilter();
    open.type = "lowpass";
    open.Q.value = 0.5;
    open.frequency.setValueAtTime(500, t);
    open.frequency.exponentialRampToValueAtTime(3400, t + 1);
    open.connect(d);
    [196, 293.66, 392, 493.88, 587.33].forEach((f, i) => {
      swell(c, open, t, { from: f, at: i * 0.11, rise: 0.5, for: 2 - i * 0.08, gain: 0.2, type: "triangle" });
      swell(c, open, t, { from: f * 1.003, at: i * 0.11, rise: 0.6, for: 2 - i * 0.08, gain: 0.1 });
    });
    swell(c, d, t, { from: 1174.66, at: 0.7, rise: 0.012, for: 1.5, gain: 0.16 });
    swell(c, d, t, { from: 1567.98, at: 0.82, rise: 0.012, for: 1.2, gain: 0.08 });
  },
  // A handful of stickers shaken loose: a soft pop, and the paper of them flicking past.
  spill: (c, d, t) => {
    tone(c, d, t, { from: 420, to: 250, for: 0.08, gain: 0.3 });
    let at = 0.02;
    for (let i = 0; i < 6; i++) {
      tick(c, d, t, { at, freq: 1400 + Math.random() * 1600, for: 0.012 + Math.random() * 0.01, gain: 0.1 + Math.random() * 0.12, q: 1.1 });
      at += 0.03 + Math.random() * 0.05;
    }
  },
  // A small pop.
  hat: (c, d, t) => tone(c, d, t, { from: 520, to: 880, for: 0.09, gain: 0.5, type: "triangle" }),
  // A poke: one round, soft note, falling.
  poke: (c, d, t) => tone(c, d, t, { from: near(520), to: near(390), for: 0.09, gain: 0.5 }),
  // He comes down: a thud with a spring in it, lower and louder for a longer fall, and on a
  // tile or a card the paper of it under him.
  land: (c, d, t, { v, tile }) => {
    tone(c, d, t, { from: 160 - 30 * v, to: 80, for: 0.09 + 0.05 * v, gain: 0.3 + 0.4 * v, type: "triangle" });
    tone(c, d, t, { from: 110, to: 165, at: 0.1 + 0.03 * v, for: 0.08, gain: 0.08 + 0.2 * v, type: "triangle" });
    if (tile) {
      tick(c, d, t, { freq: 1700, for: 0.016, gain: 0.22 + 0.2 * v, q: 0.8 });
      tick(c, d, t, { at: 0.012, freq: 3400, for: 0.01, gain: 0.09 + 0.08 * v });
    }
  },
  // The side of the screen, met in the air: hollow, and a little comic.
  bump: (c, d, t, { v }) => {
    tone(c, d, t, { from: 260, to: 140, for: 0.09, gain: 0.3 + 0.3 * v, type: "triangle" });
    tick(c, d, t, { freq: 800, for: 0.012, gain: 0.2 + 0.2 * v, q: 0.9 });
  },
  // Dizzy: a note that staggers on its way down.
  dizzy: (c, d, t) => {
    const osc = c.createOscillator();
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.exponentialRampToValueAtTime(300, t + 0.9);
    const sway = c.createOscillator();
    sway.frequency.setValueAtTime(11, t);
    sway.frequency.linearRampToValueAtTime(5, t + 0.9);
    const depth = c.createGain();
    depth.gain.value = 45;
    sway.connect(depth).connect(osc.frequency);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    osc.connect(g).connect(d);
    osc.start(t);
    sway.start(t);
    osc.stop(t + 0.95);
    sway.stop(t + 0.95);
  },
  // The edge of a card going by: quieter and higher the quicker the row.
  flick: (c, d, t, { v }) => {
    let at = 0;
    for (let i = 0; i < 3; i++) {
      tick(c, d, t, { at, freq: 1500 + 1500 * v + Math.random() * 500, for: 0.006, gain: (0.55 - 0.25 * v) * (i === 2 ? 1 : 0.6), q: 1.6 });
      at += 0.006 + Math.random() * 0.006;
    }
    hiss(c, d, t, { for: 0.05, from: 2600, to: 1200, gain: 0.06, q: 0.9 });
  },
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

export function play(name: SoundName, how: How = {}) {
  if (!ctx || !out || document.hidden || !soundOn()) return;
  const now = performance.now();
  if (now - (lastAt.get(name) ?? -1e9) < (GAP_MS[name] ?? 0)) return;
  lastAt.set(name, now);
  try {
    if (ctx.state === "suspended") void ctx.resume();
    SOUNDS[name](ctx, GAME.has(name) && loud ? loud : out, ctx.currentTime + 0.005, { v: how.v ?? 0.5, tile: how.tile ?? false });
  } catch {
    /* Sound is never worth an error. */
  }
}

/** For anything that lasts (the maze's music): the context and the way out of it. Null when there is no sound to be had. */
export function line(): { ctx: AudioContext; out: AudioNode } | null {
  if (!ctx || !out || !soundOn()) return null;
  if (ctx.state === "suspended") void ctx.resume();
  return { ctx, out };
}

/* ── A pen on the card ───────────────────────────────────────────────── */

export interface Scratch {
  /** How quick the pen is right now: 0 is still, 1 is as quick as a hand goes. */
  move(speed: number): void;
  /** The pen is lifted. */
  stop(): void;
}

/** The pen's voice: the band it is heard through (Hz), how far that band rises with speed, how much the paper's tooth shows, and the most it is heard at. */
const PEN = { low: 500, band: 1700, q: 0.6, high: 4200, rise: 900, tooth: 0.12, peak: 0.125 };

/**
  A pen put down on the card: a soft, dry brush of sound, a little louder and a little
  brighter the quicker the pen, and nothing sharp in it. It follows the hand smoothly, not
  move by move, and dies away by itself when the pen rests, so it only has to be told when
  the pen moves. Null when there is no sound to be had.
*/
export function scratch(): Scratch | null {
  if (!ctx || !out || document.hidden || !soundOn()) return null;
  try {
    const c = ctx;
    if (c.state === "suspended") void c.resume();
    const t0 = c.currentTime + 0.005;

    const src = c.createBufferSource();
    src.buffer = grit(c);
    src.loop = true;
    /* Nothing low and nothing shrill: the body of the sound is in the middle. */
    const low = c.createBiquadFilter();
    low.type = "highpass";
    low.frequency.value = PEN.low;
    const band = c.createBiquadFilter();
    band.type = "bandpass";
    band.Q.value = PEN.q;
    band.frequency.value = PEN.band;
    const high = c.createBiquadFilter();
    high.type = "lowpass";
    high.frequency.value = PEN.high;
    /* The tooth of the paper: the same noise played very slowly is a gentle unevenness. A
       little of it keeps the sound from being a flat hiss; much of it rattles. */
    const tooth = c.createBufferSource();
    tooth.buffer = grit(c);
    tooth.loop = true;
    tooth.playbackRate.value = 0.01;
    const depth = c.createGain();
    depth.gain.value = PEN.tooth;
    const grain = c.createGain();
    grain.gain.value = 1;
    const level = c.createGain();
    level.gain.value = 0;
    tooth.connect(depth).connect(grain.gain);
    src.connect(low).connect(band).connect(high).connect(grain).connect(level).connect(out);
    src.start(t0, Math.random() * 0.9);
    tooth.start(t0, Math.random() * 0.9);

    let done = false;
    /* The speed as it is heard: eased, so one quick or slow reading does not jump out. */
    let eased = 0;
    return {
      move(speed) {
        if (done) return;
        eased += (Math.min(1, Math.max(0, speed)) - eased) * 0.35;
        const t = c.currentTime;
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(PEN.peak * eased, t, 0.045);
        /* No word of the pen for a moment means it has stopped. */
        level.gain.setTargetAtTime(0, t + 0.09, 0.07);
        band.frequency.setTargetAtTime(PEN.band + PEN.rise * eased, t, 0.08);
      },
      stop() {
        if (done) return;
        done = true;
        const t = c.currentTime;
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(0, t, 0.05);
        src.stop(t + 0.4);
        tooth.stop(t + 0.4);
      },
    };
  } catch {
    return null;
  }
}
