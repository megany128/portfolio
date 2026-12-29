/*
  Party mode — the reward for finding every sticker. A switch in the header
  turns it on from any page: soft coloured lights, a dancing pet, and a small
  player with a few tunes. The tunes are synthesised here, note by note (there
  are no audio files), and kept quiet.

  State lives on <html> so CSS can read it before any script has run:
    data-party-unlocked   every sticker is found; the switch is shown
    data-party            the party is on
    data-party-playing    music is sounding right now
  and in localStorage ("site:party", "site:party-track") so it follows the
  visitor from page to page and back another day.

    data-party-track      which tune is on (its number), for its lights and dance
    data-party-drop       the drop is on: ten seconds of everything at once

  Events on document:
    party:change   the state changed (detail: PartyState)
    party:beat     a beat of the music is sounding now (detail: PartyBeat)
    party:drop     the drop began or ended (detail: { on, ms }; ms is how long it lasts)
*/
import { getClub } from "./club";
import { STICKER_IDS } from "./stickers";

export interface PartyState {
  unlocked: boolean;
  on: boolean;
  playing: boolean;
  track: number;
  title: string;
  /** The tune's four lights, as colour tokens. */
  palette: readonly string[];
  /** How the pets move to it. */
  dance: Dance;
  dropping: boolean;
}

export type Dance = "hop" | "sway" | "wave";

export interface PartyBeat {
  /** Beats since the tune began. */
  beat: number;
  /** Length of a beat. */
  ms: number;
  /** Bars since the tune began, and whether this beat opens one. */
  bar: number;
  down: boolean;
  drop: boolean;
  /** With a drop on its way: the beats left before it, this one counted. Otherwise -1. */
  toDrop: number;
}

declare global {
  interface DocumentEventMap {
    "party:change": CustomEvent<PartyState>;
    "party:beat": CustomEvent<PartyBeat>;
    "party:drop": CustomEvent<{ on: boolean; ms: number }>;
  }
}

const KEY = "site:party";
const TRACK_KEY = "site:party-track";
/** Set the first time the party is switched on: from then on the visitor knows what it is. */
export const TRIED_KEY = "site:party-tried";
export const partyTried = () => read(TRIED_KEY) !== null;
/** Everything goes through this; the tunes sit under talking volume. */
const MASTER = 0.32;
const STEPS = 16; // sixteenths in a bar

/* ── The tunes ───────────────────────────────────────────────────────── */

interface Track {
  title: string;
  bpm: number;
  /** One per bar: the chord (low to high) and its bass note. */
  bars: { chord: string[]; bass: string; lead: string }[];
  /** Sixteenth-note steps (0–15) each drum sounds on. */
  kick: number[];
  hat: number[];
  clap: number[];
  /** Steps the bass plays on; an entry of 1 plays it an octave up. */
  bassline: (0 | 1 | null)[];
  palette: readonly string[];
  dance: Dance;
}

const R = null;
const TRACKS: Track[] = [
  {
    title: "Sprout Shuffle",
    bpm: 112,
    bars: [
      { chord: ["C4", "E4", "G4"], bass: "C2", lead: "E5 - G5 - C6 - G5 - E5 - G5 - A5 - G5 -" },
      { chord: ["A3", "C4", "E4"], bass: "A1", lead: "E5 - A5 - C6 - A5 - E5 - - - D5 - E5 -" },
      { chord: ["F3", "A3", "C4"], bass: "F1", lead: "F5 - A5 - C6 - A5 - F5 - A5 - G5 - F5 -" },
      { chord: ["G3", "B3", "D4"], bass: "G1", lead: "D5 - G5 - B5 - G5 - D5 - - - - - - -" },
    ],
    kick: [0, 6, 8, 14],
    hat: [2, 6, 10, 14],
    clap: [4, 12],
    bassline: [0, R, R, 0, R, R, 1, R, 0, R, R, 0, R, 1, R, R],
    palette: ["--color-pink-soft", "--color-teal-soft", "--color-orange-soft", "--color-green-soft"],
    dance: "hop",
  },
  {
    title: "Sticker Disco",
    bpm: 120,
    bars: [
      { chord: ["A3", "C4", "E4"], bass: "A1", lead: "A4 - - C5 - - E5 - D5 - C5 - - - A4 -" },
      { chord: ["F3", "A3", "C4"], bass: "F1", lead: "F4 - - A4 - - C5 - A4 - - - F4 - - -" },
      { chord: ["C4", "E4", "G4"], bass: "C2", lead: "G4 - - C5 - - E5 - G5 - E5 - - - C5 -" },
      { chord: ["G3", "B3", "D4"], bass: "G1", lead: "B4 - - D5 - - G5 - - - D5 - B4 - - -" },
    ],
    kick: [0, 4, 8, 12],
    hat: [2, 6, 10, 14],
    clap: [4, 12],
    bassline: [0, R, 1, R, 0, R, 1, R, 0, R, 1, R, 0, R, 1, 1],
    palette: ["--color-pink", "--color-teal-soft", "--color-pink-soft", "--color-teal"],
    dance: "wave",
  },
  {
    title: "Tiny Legs",
    bpm: 96,
    bars: [
      { chord: ["F3", "A3", "C4"], bass: "F1", lead: "C5 - - - A4 - C5 - F5 - - - - - - -" },
      { chord: ["D3", "F3", "A3"], bass: "D2", lead: "D5 - - - A4 - D5 - F5 - - - E5 - D5 -" },
      { chord: ["Bb3", "D4", "F4"], bass: "Bb1", lead: "D5 - - - Bb4 - D5 - F5 - - - - - - -" },
      { chord: ["C4", "E4", "G4"], bass: "C2", lead: "E5 - - - C5 - E5 - G5 - - - C6 - - -" },
    ],
    kick: [0, 7, 8],
    hat: [2, 4, 6, 10, 12, 14],
    clap: [4, 12],
    bassline: [0, R, R, R, R, R, 0, R, 0, R, R, 1, R, R, R, R],
    palette: ["--color-green-soft", "--color-orange-soft", "--color-green", "--color-orange"],
    dance: "sway",
  },
];

const SEMIS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Bb4" → Hz. */
function hz(note: string): number {
  const m = /^([A-G])([b#]?)(\d)$/.exec(note);
  if (!m) return 0;
  const n = SEMIS[m[1]!]! + (m[2] === "b" ? -1 : m[2] === "#" ? 1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * 2 ** ((n - 69) / 12);
}
const LEADS = TRACKS.map((t) => t.bars.map((b) => b.lead.split(" ").map((n) => (n === "-" ? 0 : hz(n)))));

/* ── State ───────────────────────────────────────────────────────────── */

let on = false;
let playing = false;
let track = 0;
/** The visitor pressed pause: don't start the music again on their next click. */
let paused = false;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* No storage: it lasts for this page only. */
  }
}

export function partyUnlocked(): boolean {
  const found = getClub().found;
  return STICKER_IDS.every((id) => found.includes(id));
}

export function partyState(): PartyState {
  const t = TRACKS[track]!;
  return { unlocked: partyUnlocked(), on, playing, track, title: t.title, palette: t.palette, dance: t.dance, dropping };
}

function publish() {
  const root = document.documentElement;
  const s = partyState();
  root.toggleAttribute("data-party-unlocked", s.unlocked);
  root.toggleAttribute("data-party", s.on);
  root.toggleAttribute("data-party-playing", s.playing);
  root.toggleAttribute("data-party-drop", s.on && s.dropping);
  if (s.on) root.setAttribute("data-party-track", String(s.track));
  else root.removeAttribute("data-party-track");
  document.dispatchEvent(new CustomEvent("party:change", { detail: s }));
}

/* ── Sound ───────────────────────────────────────────────────────────── */

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let echo: DelayNode | null = null;
let noise: AudioBuffer | null = null;
let timer = 0;
let nextAt = 0; // when the next step sounds, in context time
let step = 0; // sixteenths since the tune began
const beatTimers = new Set<number>();
/** The drop: the bars it runs over, and whether the page has been told it is on. */
let dropFrom = -1;
let dropTo = -1;
let dropping = false;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    out = ctx.createGain();
    out.gain.value = 0;
    // A soft top end, so nothing is ever sharp.
    const soften = ctx.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = 5200;
    // A limiter last, so the louder mix never clips on a busy bar.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -6;
    limit.knee.value = 6;
    limit.ratio.value = 12;
    limit.attack.value = 0.003;
    limit.release.value = 0.12;
    out.connect(soften).connect(limit).connect(ctx.destination);
    // The lead rings on a little.
    echo = ctx.createDelay(1);
    const back = ctx.createGain();
    back.gain.value = 0.28;
    echo.connect(back).connect(echo);
    back.connect(out);
    const len = Math.floor(ctx.sampleRate * 0.3);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  } catch {
    ctx = null;
  }
  return ctx;
}

function tone(type: OscillatorType, freq: number, at: number, len: number, gain: number, to: AudioNode, glideTo?: number) {
  if (!ctx || !freq) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, at + len);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(g).connect(to);
  osc.start(at);
  osc.stop(at + len + 0.02);
}

/** A burst of noise. With `swellTo` it rises instead of dying away, sweeping up to `sweepTo`. */
function hiss(
  at: number,
  len: number,
  gain: number,
  from: number,
  type: BiquadFilterType = "highpass",
  swellTo?: number,
  sweepTo?: number,
) {
  if (!ctx || !out || !noise) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = len > noise.duration;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, at);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, at + len);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, at);
  g.gain.exponentialRampToValueAtTime(swellTo ?? 0.0001, at + len);
  src.connect(f).connect(g).connect(out);
  src.start(at);
  src.stop(at + len + 0.02);
}

/** Everything that sounds on one sixteenth. */
function sound(n: number, at: number) {
  if (!ctx || !out || !echo) return;
  const t = TRACKS[track]!;
  const sixteenth = 60 / t.bpm / 4;
  const s = n % STEPS;
  const barIndex = Math.floor(n / STEPS);
  const bar = t.bars[barIndex % t.bars.length]!;
  // The tune comes in after four bars of the band alone, then sits out the last of every sixteen.
  const pass = Math.floor(barIndex / t.bars.length);
  // In the drop everybody plays: four on the floor, hats on every offbeat, the tune doubled.
  const drop = barIndex >= dropFrom && barIndex < dropTo;
  const withLead = drop || pass % 4 !== 0;

  if (drop ? s % 4 === 0 : t.kick.includes(s)) tone("sine", 118, at, 0.16, 0.9, out, 44);
  if (drop ? s % 2 === 0 && s % 4 !== 0 : t.hat.includes(s)) hiss(at, 0.035, drop ? 0.13 : 0.1, 7000);
  if (drop && s % 2 === 1) hiss(at, 0.02, 0.05, 9000);
  if (t.clap.includes(s)) hiss(at, 0.11, 0.16, 1700, "bandpass");
  // The bar before it: a rising rush, and a roll on the last two beats.
  if (barIndex === dropFrom - 1) {
    if (s === 0) hiss(at, sixteenth * 16, 0.0001, 900, "bandpass", 0.2, 6000);
    if (s >= 8) tone("sine", 150 + s * 9, at, 0.09, 0.5, out, 70);
  }

  const b = t.bassline[s];
  if (b !== null && b !== undefined) tone("triangle", hz(bar.bass) * (b ? 2 : 1), at, sixteenth * 1.8, 0.5, out);

  // The chord, on the bar and again halfway through it.
  if (s === 0 || s === 8) for (const note of bar.chord) tone("sine", hz(note), at, sixteenth * 7, 0.07, out);

  const lead = LEADS[track]![barIndex % t.bars.length]![s];
  if (withLead && lead) {
    echo.delayTime.setValueAtTime(sixteenth * 3, at);
    const g = ctx.createGain();
    g.gain.value = 1;
    g.connect(out);
    g.connect(echo);
    tone("square", lead, at, sixteenth * 1.6, 0.085, g);
    tone("triangle", lead, at, sixteenth * 1.6, 0.11, g);
    if (drop) tone("triangle", lead * 2, at, sixteenth * 1.2, 0.05, g);
  }

  // Tell the page on every beat, as it sounds.
  if (s % 4 === 0) {
    const beat = n / 4;
    const ms = (60 / t.bpm) * 1000;
    const id = window.setTimeout(
      () => {
        beatTimers.delete(id);
        if (!playing) return;
        if (drop !== dropping) {
          dropping = drop;
          publish();
          // It began on this bar's first beat: what is left of it is whole bars.
          const left = drop ? (dropTo - barIndex) * ms * 4 : 0;
          document.dispatchEvent(new CustomEvent("party:drop", { detail: { on: drop, ms: left } }));
        }
        if (!document.hidden) {
          const toDrop = dropTo >= 0 && barIndex < dropFrom ? (dropFrom - barIndex) * 4 - s / 4 : -1;
          const detail: PartyBeat = { beat, ms, bar: barIndex, down: s === 0, drop, toDrop };
          document.dispatchEvent(new CustomEvent("party:beat", { detail }));
        }
      },
      Math.max(0, (at - ctx.currentTime) * 1000),
    );
    beatTimers.add(id);
  }
}

function pump() {
  if (!ctx || !playing) return;
  const sixteenth = 60 / TRACKS[track]!.bpm / 4;
  // A hidden tab's timers slow to a crawl: schedule much further ahead there.
  const ahead = document.hidden ? 2.5 : 0.2;
  if (nextAt < ctx.currentTime) nextAt = ctx.currentTime + 0.06;
  while (nextAt < ctx.currentTime + ahead) {
    // The drop has run its bars: another can be earned.
    if (dropTo >= 0 && Math.floor(step / STEPS) > dropTo) dropFrom = dropTo = -1;
    sound(step, nextAt);
    step++;
    nextAt += sixteenth;
  }
}

function start() {
  const c = audio();
  if (!c || !out || playing) return;
  void c.resume();
  playing = true;
  paused = false;
  step = 0;
  nextAt = c.currentTime + 0.08;
  out.gain.cancelScheduledValues(c.currentTime);
  out.gain.setValueAtTime(Math.max(0.0001, out.gain.value), c.currentTime);
  out.gain.linearRampToValueAtTime(MASTER, c.currentTime + 0.4);
  window.clearInterval(timer);
  timer = window.setInterval(pump, 50);
  pump();
  publish();
}

function endDrop() {
  dropFrom = dropTo = -1;
  if (!dropping) return;
  dropping = false;
  document.dispatchEvent(new CustomEvent("party:drop", { detail: { on: false, ms: 0 } }));
}

function stop() {
  if (!playing) return;
  playing = false;
  endDrop();
  window.clearInterval(timer);
  beatTimers.forEach((id) => window.clearTimeout(id));
  beatTimers.clear();
  if (ctx && out) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime);
    out.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
    // Whatever is already scheduled dies away under the fade, then the context rests.
    const c = ctx;
    window.setTimeout(() => {
      if (!playing) void c.suspend();
    }, 2800);
  }
  publish();
}

/* ── Controls ────────────────────────────────────────────────────────── */

/** Turn the party on or off. Turning it on from a click starts the music. */
export function setParty(next: boolean) {
  if (next && !partyUnlocked()) return;
  if (next === on) return;
  on = next;
  write(KEY, on ? "on" : null);
  if (on) write(TRIED_KEY, "1");
  if (on) start();
  else stop();
  publish();
}

export function togglePlay() {
  if (!on) return;
  if (playing) {
    paused = true;
    stop();
  } else start();
}

export function skip(by: 1 | -1) {
  track = (track + by + TRACKS.length) % TRACKS.length;
  write(TRACK_KEY, String(track));
  if (playing) {
    // Start the new tune on a clean bar.
    playing = false;
    endDrop();
    window.clearInterval(timer);
    beatTimers.forEach((id) => window.clearTimeout(id));
    beatTimers.clear();
    start();
  } else if (on) {
    start();
  } else publish();
}

/* ── Joining in ──────────────────────────────────────────────────────── */

/** The bar that is sounding now. */
function barNow(): Track["bars"][number] {
  const t = TRACKS[track]!;
  return t.bars[Math.floor(Math.max(0, step - 2) / STEPS) % t.bars.length]!;
}

/** A plucked note from the chord of the moment, so anything the visitor does is in key. */
export function partyNote() {
  if (!ctx || !out || !echo || !playing) return;
  const chord = barNow().chord;
  const freq = hz(chord[Math.floor(Math.random() * chord.length)]!) * (Math.random() < 0.5 ? 2 : 4);
  const g = ctx.createGain();
  g.gain.value = 1;
  g.connect(out);
  g.connect(echo);
  tone("triangle", freq, ctx.currentTime + 0.005, 0.22, 0.16, g);
  tone("sine", freq * 2, ctx.currentTime + 0.005, 0.12, 0.05, g);
}

/** A drum fill: three toms down and a splash. The pet plays these. */
export function partyFill() {
  if (!ctx || !out || !playing) return;
  const sixteenth = 60 / TRACKS[track]!.bpm / 4;
  const at = ctx.currentTime + 0.01;
  [210, 160, 120].forEach((f, i) => tone("sine", f, at + i * sixteenth, 0.16, 0.6, out!, f * 0.6));
  hiss(at + 3 * sixteenth, 0.5, 0.14, 5200);
}

/** Ten seconds or so of everything at once, starting on the bar after next. */
export function startDrop(seconds = 10): boolean {
  if (!playing || dropTo >= 0) return false;
  const bar = (60 / TRACKS[track]!.bpm) * 4;
  dropFrom = Math.ceil(step / STEPS) + 1;
  dropTo = dropFrom + Math.max(4, Math.round(seconds / bar));
  return true;
}

/* ── Start-up ────────────────────────────────────────────────────────── */

let started = false;
/** Reads the saved state. Safe to call on every page load. */
export function initParty() {
  if (started) {
    publish();
    return;
  }
  started = true;
  const saved = Number(read(TRACK_KEY));
  track = Number.isInteger(saved) && saved >= 0 && saved < TRACKS.length ? saved : 0;
  on = read(KEY) === "on" && partyUnlocked();
  if (on) write(TRIED_KEY, "1");
  publish();

  // A browser won't make a sound until the visitor has done something: a
  // party left on from the last page picks its music up at their first click.
  const wake = () => {
    if (on && !playing && !paused) start();
  };
  window.addEventListener("pointerdown", wake, { capture: true, passive: true });
  window.addEventListener("keydown", wake, { capture: true, passive: true });

  // The last sticker turns the switch up.
  document.addEventListener("club:change", () => {
    const now = partyUnlocked();
    if (!now && on) setParty(false);
    if (now !== document.documentElement.hasAttribute("data-party-unlocked")) publish();
  });
  document.addEventListener("visibilitychange", pump);
}
