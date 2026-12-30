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
import { tally } from "./club-tally";
import { soundOn } from "./sound";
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
  /** The band that plays it: which instruments, and how they are struck. */
  style: Style;
  /** How late the off sixteenths fall, as a part of a sixteenth: 0 is straight. */
  swing: number;
  /** The drums of the drop, which are this tune's own. */
  drop: { kick: number[]; hat: number[]; clap: number[] };
  palette: readonly string[];
  dance: Dance;
}

/**
 * chip: square waves, a broken chord running under the tune, a snappy snare.
 * disco: a plucked saw bass, chord stabs off the beat, open hats, strings on the tune.
 * lofi: a soft low kick, a rim click, held pads and a bell that rings on.
 */
type Style = "chip" | "disco" | "lofi";
/** Where the disco chords stab. */
const STABS = [3, 6, 11, 14];
const EVERY = Array.from({ length: STEPS }, (_, i) => i);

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
    style: "chip",
    swing: 0.3,
    drop: { kick: [0, 3, 6, 8, 11, 14], hat: EVERY, clap: [4, 12, 15] },
    palette: ["--color-pink-soft", "--color-teal-soft", "--color-orange-soft", "--color-green-soft"],
    dance: "hop",
  },
  {
    title: "Sticker Disco",
    bpm: 122,
    bars: [
      { chord: ["F#3", "A3", "C#4"], bass: "F#1", lead: "F#5 - - A5 - - C#6 - B5 - A5 - - - F#5 -" },
      { chord: ["D3", "F#3", "A3"], bass: "D2", lead: "D5 - - F#5 - - A5 - F#5 - - - D5 - - -" },
      { chord: ["A3", "C#4", "E4"], bass: "A1", lead: "E5 - - A5 - - C#6 - E6 - C#6 - - - A5 -" },
      { chord: ["E3", "G#3", "B3"], bass: "E2", lead: "G#5 - - B5 - - E6 - - - B5 - G#5 - - -" },
    ],
    kick: [0, 4, 8, 12],
    hat: [2, 6, 10, 14],
    clap: [4, 12],
    bassline: [0, R, 1, R, 0, R, 1, R, 0, R, 1, R, 0, R, 1, 1],
    style: "disco",
    swing: 0,
    drop: { kick: [0, 4, 8, 12], hat: [2, 6, 10, 14], clap: [4, 10, 12, 14] },
    palette: ["--color-pink", "--color-teal-soft", "--color-pink-soft", "--color-teal"],
    dance: "wave",
  },
  {
    title: "Tiny Legs",
    bpm: 92,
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
    style: "lofi",
    swing: 0.2,
    drop: { kick: [0, 3, 10], hat: [0, 2, 4, 6, 8, 10, 12, 14], clap: [8] },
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
/** The filter everything passes through: it closes before a drop and opens wide in it. */
let soften: BiquadFilterNode | null = null;
const TONE_HZ = 5200;
const TONE_SHUT_HZ = 700;
const TONE_OPEN_HZ = 11000;
/** How much louder the band is in the drop. */
const DROP_LIFT = 1.18;

function audio(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    out = ctx.createGain();
    out.gain.value = 0;
    // A soft top end, so nothing is ever sharp.
    soften = ctx.createBiquadFilter();
    soften.type = "lowpass";
    soften.frequency.value = TONE_HZ;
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

/** A note with more say over it than `tone`: a slow start, two strings a little apart, a filter that closes. */
function voice(o: {
  type: OscillatorType;
  freq: number;
  at: number;
  len: number;
  gain: number;
  to: AudioNode;
  attack?: number;
  detune?: number;
  cutoff?: [number, number];
}) {
  if (!ctx || !o.freq) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = o.type;
  osc.frequency.setValueAtTime(o.freq, o.at);
  if (o.detune) osc.detune.setValueAtTime(o.detune, o.at);
  g.gain.setValueAtTime(0.0001, o.at);
  g.gain.exponentialRampToValueAtTime(o.gain, o.at + Math.min(o.attack ?? 0.012, o.len * 0.5));
  g.gain.exponentialRampToValueAtTime(0.0001, o.at + o.len);
  if (o.cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.Q.value = 3;
    f.frequency.setValueAtTime(o.cutoff[0], o.at);
    f.frequency.exponentialRampToValueAtTime(o.cutoff[1], o.at + o.len);
    osc.connect(f).connect(g);
  } else {
    osc.connect(g);
  }
  g.connect(o.to);
  osc.start(o.at);
  osc.stop(o.at + o.len + 0.02);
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
  // In the drop each band plays its own busier drums, and the tune is doubled.
  const drop = barIndex >= dropFrom && barIndex < dropTo;
  const withLead = drop || pass % 4 !== 0;
  const style = t.style;
  const drums = drop ? t.drop : t;
  /* The bar before the drop: the drums fall away and the band goes dull, as if heard through a wall. */
  const build = barIndex === dropFrom - 1;
  if (soften && s === 0) {
    const f = soften.frequency;
    if (build) {
      f.cancelScheduledValues(at);
      f.setValueAtTime(TONE_HZ, at);
      f.exponentialRampToValueAtTime(TONE_SHUT_HZ, at + sixteenth * 12);
      // The wall comes down over the last beat.
      f.exponentialRampToValueAtTime(TONE_OPEN_HZ, at + sixteenth * 16);
    } else if (barIndex === dropFrom) {
      // It lands: a boom underneath, a crash on top, and everything a notch louder and brighter.
      f.cancelScheduledValues(at);
      f.setValueAtTime(TONE_OPEN_HZ, at);
      out.gain.setValueAtTime(MASTER * DROP_LIFT, at);
      tone("sine", 82, at, 1.3, 1, out, 30);
      hiss(at, 1.5, 0.2, 5200);
    } else if (barIndex === dropTo && dropTo >= 0) {
      f.cancelScheduledValues(at);
      f.setValueAtTime(TONE_OPEN_HZ, at);
      f.exponentialRampToValueAtTime(TONE_HZ, at + sixteenth * 16);
      out.gain.setValueAtTime(MASTER * DROP_LIFT, at);
      out.gain.linearRampToValueAtTime(MASTER, at + sixteenth * 16);
    }
  }
  // A crash marks every fourth bar of the drop.
  if (drop && s === 0 && barIndex > dropFrom && (barIndex - dropFrom) % 4 === 0) hiss(at, 0.9, 0.12, 5600);
  const beatAt = at;
  // A shuffle: the off sixteenths fall late.
  if (s % 2 === 1) at += sixteenth * t.swing;

  if (!build && drums.kick.includes(s)) {
    if (style === "chip") tone("triangle", 170, at, 0.11, 0.85, out, 48);
    else if (style === "disco") {
      tone("sine", 118, at, 0.16, 0.9, out, 44);
      hiss(at, 0.008, 0.07, 3000);
    } else tone("sine", 92, at, 0.26, 0.8, out, 38);
  }
  if (drums.hat.includes(s)) {
    if (style === "chip") hiss(at, 0.02, drop ? 0.07 : 0.09, 9000);
    else if (style === "disco") hiss(at, 0.09, drop ? 0.13 : 0.11, 6500);
    else hiss(at, 0.05, 0.07, 4500, "bandpass");
  }
  // Disco keeps a quiet tick on every off sixteenth under its open hats.
  if (style === "disco" && s % 2 === 1) hiss(at, 0.02, drop ? 0.06 : 0.035, 9500);
  if (!build && drums.clap.includes(s)) {
    if (style === "chip") {
      hiss(at, 0.06, 0.2, 2600);
      tone("square", 230, at, 0.05, 0.1, out, 120);
    } else if (style === "disco") {
      hiss(at, 0.11, 0.16, 1700, "bandpass");
      hiss(at + 0.013, 0.09, 0.1, 1500, "bandpass");
    } else {
      tone("triangle", 820, at, 0.035, 0.2, out);
      hiss(at, 0.03, 0.08, 2800, "bandpass");
    }
  }
  // The bar before it: a rising rush, and a roll on the last two beats.
  if (barIndex === dropFrom - 1) {
    if (s === 0) hiss(at, sixteenth * 16, 0.0001, 900, "bandpass", 0.2, 6000);
    if (s >= 8) tone("sine", 150 + s * 9, at, 0.09, 0.5, out, 70);
  }

  const b = t.bassline[s];
  if (b !== null && b !== undefined) {
    const low = hz(bar.bass) * (b ? 2 : 1);
    if (style === "chip") voice({ type: "square", freq: low * 2, at, len: sixteenth * 0.9, gain: 0.15, to: out });
    else if (style === "disco") {
      voice({ type: "sawtooth", freq: low, at, len: sixteenth * 1.4, gain: 0.36, to: out, cutoff: [1100, 160] });
      voice({ type: "sine", freq: low, at, len: sixteenth * 1.4, gain: 0.3, to: out });
    } else {
      voice({ type: "sine", freq: low, at, len: sixteenth * 3.6, gain: 0.55, to: out, attack: 0.03 });
      voice({ type: "triangle", freq: low * 2, at, len: sixteenth * 3, gain: 0.07, to: out, attack: 0.03 });
    }
  }

  // The chord: run as a broken chord, stabbed off the beat, or held under everything.
  if (style === "chip") {
    if (s % 2 === 0) {
      const note = bar.chord[(s / 2) % bar.chord.length]!;
      voice({ type: "square", freq: hz(note) * 2, at, len: sixteenth * 0.8, gain: 0.03, to: out });
    }
  } else if (style === "disco") {
    if (STABS.includes(s)) {
      for (const note of bar.chord) {
        for (const detune of [-8, 8]) {
          voice({ type: "sawtooth", freq: hz(note) * 2, at, len: sixteenth * 1.5, gain: 0.028, to: out, detune, cutoff: [2600, 500] });
        }
      }
    }
  } else if (s === 0) {
    for (const note of bar.chord) {
      voice({ type: "sine", freq: hz(note), at, len: sixteenth * 16, gain: 0.07, to: out, attack: 0.35 });
      voice({ type: "triangle", freq: hz(note) * 2, at, len: sixteenth * 16, gain: 0.018, to: out, attack: 0.5 });
    }
  }

  // In the drop a high run of the chord glitters over everything.
  if (drop) {
    const note = bar.chord[(s * 2 + Math.floor(s / 4)) % bar.chord.length]!;
    voice({ type: "triangle", freq: hz(note) * (s % 4 === 3 ? 8 : 4), at, len: sixteenth * 0.9, gain: 0.03, to: out });
  }

  const lead = LEADS[track]![barIndex % t.bars.length]![s];
  if (withLead && lead) {
    echo.delayTime.setValueAtTime(sixteenth * 3, at);
    const g = ctx.createGain();
    g.gain.value = 1;
    g.connect(out);
    // How much of it rings on: a dry blip, a little air, a long tail.
    const send = ctx.createGain();
    send.gain.value = style === "chip" ? 0.3 : style === "disco" ? 0.6 : 1;
    g.connect(send).connect(echo);
    if (style === "chip") {
      voice({ type: "square", freq: lead, at, len: sixteenth * 0.9, gain: 0.1, to: g });
      if (drop) voice({ type: "square", freq: lead * 2, at, len: sixteenth * 0.6, gain: 0.04, to: g });
    } else if (style === "disco") {
      for (const detune of [-7, 7]) {
        voice({ type: "sawtooth", freq: lead, at, len: sixteenth * 2.2, gain: 0.06, to: g, detune, cutoff: [3400, 900] });
      }
      if (drop) voice({ type: "sawtooth", freq: lead * 2, at, len: sixteenth * 1.4, gain: 0.025, to: g, cutoff: [5000, 1500] });
    } else {
      voice({ type: "sine", freq: lead, at, len: sixteenth * 5, gain: 0.17, to: g });
      voice({ type: "sine", freq: lead * 3, at, len: sixteenth * 1.4, gain: 0.02, to: g });
      if (drop) voice({ type: "triangle", freq: lead * 2, at, len: sixteenth * 2.5, gain: 0.04, to: g });
    }
  }
  at = beatAt;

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
  // With the site's sound off the party goes on without its music, however it was asked for.
  if (!soundOn()) return;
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
  if (ctx && soften) {
    soften.frequency.cancelScheduledValues(ctx.currentTime);
    soften.frequency.setValueAtTime(TONE_HZ, ctx.currentTime);
  }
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
  if (on) tally(["party-on"]);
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
  } else if (on && soundOn()) {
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
  // A party turned on before the counting began is counted now.
  if (partyTried()) tally(["party-on"]);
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
  // The sound switch in the header is the party's too: off stops the music, and back on
  // picks it up again unless the visitor had paused it themselves.
  document.addEventListener("sound:change", (e) => {
    if (!e.detail.on) stop();
    else if (on && !playing && !paused) start();
  });
}
