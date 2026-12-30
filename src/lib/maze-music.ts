/*
  Music for the 404 maze — a low hum, and a slow bell now and then. It has no
  tune and does not loop: the bells wander by a step or two through a scale
  whose second note is flat, so it is never heard to repeat and never quite
  settles. It comes in slowly, tightens when a bug is after him (a heartbeat
  under it, the bells closer together, the sound opening up), and goes when
  told to.

  Like every sound on the site it is synthesised here and heard through the one
  volume in lib/sound, so it sits under the maze's own sounds and is silent
  when sound is off.
*/
import { line, swell, tone } from "./sound";

export interface MazeMusic {
  /** How close a bug that is after him has got: 0 is alone, 1 is on his heels. */
  chase(v: number): void;
  /** Fades out over `fade` seconds and is gone. */
  stop(fade?: number): void;
}

/** How loud the music sits against the page's other sounds. */
const LEVEL = 1.25;
/** D, with the note next to home a half step above it: that one is the uneasy one. */
const BELLS = [293.66, 311.13, 349.23, 392, 440, 466.16, 523.25, 587.33];
/** The hum: D and the A above it, and a little of each an octave up for small speakers. */
const HUM: [hz: number, gain: number, type?: OscillatorType][] = [
  [73.42, 0.16],
  [110, 0.12],
  [146.83, 0.07, "triangle"],
  [220.6, 0.03],
];
/** How far the sound is closed in when he is alone (Hz), and how much further it opens in a chase. */
const VEIL = 1400;
const VEIL_OPEN = 2200;

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;

/** Starts the music. Null when there is no sound to be had (sound is off, or nothing has been pressed yet). */
export function mazeMusic(): MazeMusic | null {
  const l = line();
  if (!l) return null;
  const { ctx: c, out } = l;
  const t0 = c.currentTime + 0.05;

  /* Everything meets at `bus`, is heard through `veil`, and goes out by `shade`, which closes
     while the tab is out of sight. The bells also go to an echo: that is the large dark place. */
  const bus = c.createGain();
  bus.gain.setValueAtTime(0, t0);
  bus.gain.linearRampToValueAtTime(LEVEL, t0 + 2.5);
  const veil = c.createBiquadFilter();
  veil.type = "lowpass";
  veil.Q.value = 0.4;
  veil.frequency.value = VEIL;
  const shade = c.createGain();
  shade.gain.value = document.hidden ? 0 : 1;
  bus.connect(veil).connect(shade).connect(out);
  const echo = c.createDelay(1);
  echo.delayTime.value = 0.42;
  const again = c.createGain();
  again.gain.value = 0.38;
  echo.connect(again).connect(echo);
  echo.connect(bus);
  const voice = c.createGain();
  const send = c.createGain();
  send.gain.value = 0.5;
  voice.connect(bus);
  voice.connect(send).connect(echo);

  /* The hum, breathing very slowly. */
  const hum = c.createGain();
  hum.gain.value = 0.7;
  hum.connect(bus);
  const held: OscillatorNode[] = [];
  const breath = c.createOscillator();
  breath.frequency.value = 0.07;
  const depth = c.createGain();
  depth.gain.value = 0.25;
  breath.connect(depth).connect(hum.gain);
  breath.start(t0);
  held.push(breath);
  for (const [hz, gain, type] of HUM) {
    const osc = c.createOscillator();
    osc.type = type ?? "sine";
    osc.frequency.value = hz;
    const g = c.createGain();
    g.gain.value = gain;
    osc.connect(g).connect(hum);
    osc.start(t0);
    held.push(osc);
  }

  let chase = 0;
  let at = BELLS.length >> 1; // where the bells are in their scale
  let nextBell = t0 + 1.8;
  let nextBeat = t0;

  const bell = (t: number, f: number, gain: number) => {
    swell(c, voice, t, { from: f, rise: 0.01, for: 3.2, gain });
    swell(c, voice, t, { from: f * 2, rise: 0.01, for: 1.6, gain: gain * 0.2 });
    swell(c, voice, t, { from: f * 3.01, rise: 0.01, for: 0.9, gain: gain * 0.08 });
  };

  /** Schedules whatever falls in the next half second. */
  const pump = () => {
    const now = c.currentTime;
    if (document.hidden) {
      nextBell = Math.max(nextBell, now + 0.4);
      nextBeat = Math.max(nextBeat, now + 0.4);
      return;
    }
    const soon = now + 0.5;
    while (nextBell < soon) {
      const t = Math.max(nextBell, now + 0.02);
      at = Math.max(0, Math.min(BELLS.length - 1, at + pick([-2, -1, -1, 1, 1, 2])));
      const f = BELLS[at]!;
      bell(t, f, 0.2);
      // Now and then a second bell answers from below.
      if (Math.random() < 0.25) bell(t + 0.35, f / pick([1.5, 1.335, 2]), 0.11);
      nextBell = t + rand(2.4, 5) * (1 - 0.55 * chase);
    }
    // A bug after him: a heartbeat, quicker and louder the closer it is.
    if (chase < 0.15) nextBeat = Math.max(nextBeat, now + 0.1);
    while (chase >= 0.15 && nextBeat < soon) {
      const t = Math.max(nextBeat, now + 0.02);
      const g = 0.15 + 0.3 * chase;
      for (const [off, k] of [
        [0, 1],
        [0.16, 0.7],
      ] as const) {
        tone(c, bus, t, { from: 62, to: 44, at: off, for: 0.14, gain: g * k });
        tone(c, bus, t, { from: 124, to: 88, at: off, for: 0.1, gain: g * k * 0.45, type: "triangle" });
      }
      nextBeat = t + 1.15 - 0.65 * chase;
    }
  };
  const timer = window.setInterval(pump, 120);
  pump();

  const onSight = () => shade.gain.setTargetAtTime(document.hidden ? 0 : 1, c.currentTime, 0.15);
  document.addEventListener("visibilitychange", onSight);

  let done = false;
  return {
    chase(v) {
      const to = Math.max(0, Math.min(1, v));
      // Told every frame: only a change worth hearing is acted on.
      if (done || (Math.abs(to - chase) < 0.03 && (to > 0 || chase === 0))) return;
      chase = to;
      veil.frequency.setTargetAtTime(VEIL + VEIL_OPEN * chase, c.currentTime, 0.4);
    },
    stop(fade = 1.2) {
      if (done) return;
      done = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onSight);
      const now = c.currentTime;
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + fade);
      for (const osc of held) osc.stop(now + fade + 0.1);
      window.setTimeout(() => shade.disconnect(), (fade + 4) * 1000);
    },
  };
}
