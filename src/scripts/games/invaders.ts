/*
  Invaders — shake the pet dizzy and ships fly in from the top while he is
  still in the hand. He does not move himself: he is carried around the
  screen (or pushed with the arrow keys) and drops when let go. This file
  reads where he is each frame, fires lasers up from his head, and runs the
  ships. They come singly and in loose groups, each kind on its own path, and
  some leave a power-up behind. Everything is drawn on a low-resolution canvas
  scaled up into chunky pixels, in ink and the visitor's accent.
*/
import { findSticker } from "../../lib/club";
import { openResults } from "./leaderboard";
import { announceGameOver, claim, pet, played, reducedMotion, release, setQuit, token } from "./session";
import { play } from "../../lib/sound";
import { fill, petLine } from "../../lib/pet-lines";

/** One call per moment worth hearing. */
const sfx = (name: "shot" | "hit" | "power" | "hurt" | "over") => play(name);

/** CSS pixels per game pixel: one game pixel is about one of the pet's eyes. */
const SCALE = 4;

/* All distances below are in game pixels, speeds in game pixels per second. */
const SHIP_H = 7;
/** The ships fly inside a centred column no wider than this. */
const FIELD_MAX = 200;
const FIELD_PAD = 4;
/** Clear air between the HUD bar and the play area. */
const TOP_GAP = 4;

const LASER_W = 2;
const LASER_H = 4;
const LASER_SPEED = 200;
const FIRE_MS = 300;
const RAPID_MS = 140;
/** Sideways speed of the two outer lasers of a triple shot. */
const SPREAD_VX = 42;
const SHOT_W = 1;
const SHOT_H = 3;

const LIVES = 3;
const MAX_LIVES = 5;
const SAFE_MS = 1200;
const SHAKE_MS = 220;
const WAVE_PAUSE_MS = 900;
const OVER_PAUSE_MS = 700;
const FLAP_MS = 380;

const POWER_MS = 4500;
const POWER_FALL = 16;
/** A pickup is its mark in a frame, so it reads as something to catch. */
const POWER_ART_SIZE = 7;
const POWER_SIZE = 11;
/** About one ship in fourteen leaves one, and never while another is falling. */
const POWER_CHANCE = 0.07;
/** The first is promised by this many ships, so everyone meets one. */
const POWER_FIRST = 12;
/** Steps in the HUD's countdown bar. */
const POWER_STEPS = 10;

/** Three ships, two frames each: square bodies and square eyes, like the pet. */
const SHIPS = [
  {
    points: 20,
    frames: [
      ["..#...#..", "#########", "#########", "##.###.##", "#########", ".#.....#.", "#.......#"],
      ["..#...#..", "#########", "#########", "##.###.##", "#########", ".#.....#.", "..#...#.."],
    ],
  },
  {
    points: 10,
    frames: [
      [
        "...#####...",
        ".#########.",
        "###########",
        "###.###.###",
        "###########",
        "..##...##..",
        ".##.....##.",
      ],
      [
        "...#####...",
        ".#########.",
        "###########",
        "###.###.###",
        "###########",
        "..##...##..",
        "...##.##...",
      ],
    ],
  },
  {
    points: 30,
    frames: [
      ["..###..", ".#####.", "#######", "##.#.##", "#######", ".#.#.#.", "#.#.#.#"],
      ["..###..", ".#####.", "#######", "##.#.##", "#######", "#.#.#.#", ".#.#.#."],
    ],
  },
] as const;

/**
 * How a ship flies. `sway` drifts down in a slow weave, `zig` cuts across
 * its lane, `dive` hangs near the top and then swoops at him, and `heavy` is
 * twice the size, slow, and takes three hits.
 */
type Path = "sway" | "zig" | "dive" | "heavy";
const PATHS: Record<Path, { kind: number; scale: number; hp: number; points: number }> = {
  sway: { kind: 1, scale: 1, hp: 1, points: SHIPS[1].points },
  zig: { kind: 0, scale: 1, hp: 1, points: SHIPS[0].points },
  dive: { kind: 2, scale: 1, hp: 1, points: SHIPS[2].points },
  heavy: { kind: 1, scale: 2, hp: 3, points: 50 },
};

type Power = "spread" | "rapid" | "shield" | "life";
const POWER_ART: Record<Power, readonly string[]> = {
  spread: ["#..#..#", "#..#..#", ".#.#.#.", ".#.#.#.", "..###..", "..###..", "...#..."],
  rapid: ["...#...", "..#.#..", ".#...#.", "...#...", "..#.#..", ".#...#.", "......."],
  shield: ["#######", "#.....#", "#.....#", "#.....#", ".#...#.", "..#.#..", "...#..."],
  life: ["#######", "#######", "##.#.##", "#######", "#######", ".#...#.", ".#...#."],
};
const POWER_LINE: Record<Power, string> = {
  spread: petLine("invaders-spread"),
  rapid: petLine("invaders-rapid"),
  shield: petLine("invaders-shield"),
  life: petLine("invaders-life"),
};
/** The powers he can be carrying, as the HUD names them. */
const POWER_NAME = { spread: "Triple", rapid: "Rapid", shield: "Shield" } as const;
type Held = keyof typeof POWER_NAME;

interface Ship {
  path: Path;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  /** Seconds in the air. */
  t: number;
  /** The line it weaves around. */
  x0: number;
  amp: number;
  freq: number;
  phase: number;
  vx: number;
  vy: number;
  diving: boolean;
  /** Milliseconds until a hanging ship swoops. */
  diveIn: number;
  /** Which hat it wears while the party is on; given the first time it is drawn. */
  hat?: number;
}
interface Shot {
  x: number;
  y: number;
  vx: number;
}
interface Drop {
  kind: Power;
  x: number;
  y: number;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  accent: boolean;
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Draws a bitmap once, so each frame is a single drawImage per ship. */
function sprite(rows: readonly string[], colour: string): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = rows[0]!.length;
  c.height = rows.length;
  const g = c.getContext("2d")!;
  g.fillStyle = colour;
  rows.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) if (line[x] === "#") g.fillRect(x, y, 1, 1);
  });
  return c;
}

export function startInvaders() {
  const root = document.querySelector<HTMLElement>("[data-invaders]");
  const canvas = root?.querySelector<HTMLCanvasElement>("canvas");
  const ctx = canvas?.getContext("2d");
  if (!root || !canvas || !ctx) return;
  if (!claim("invaders", () => {})) return;
  played("invaders");

  const find = (name: string) => root.querySelector<HTMLElement>(`[data-invaders-${name}]`)!;
  const scoreEl = find("score");
  const waveEl = find("wave");
  const livesEl = find("lives");
  const quitButton = find("quit");
  const hudBar = find("hud");
  const powersEl = find("powers");

  const ink = token("--color-ink");
  const accent = token("--accent");
  const paper = token("--color-paper");
  const sprites = SHIPS.map((s) => s.frames.map((f) => sprite(f, ink)));
  /** The pet's three hats at a ship's size, as [x from the middle, rows above the ship, width, colour]. */
  const hatPink = token("--color-pink");
  const hatTeal = token("--color-teal");
  const hatYellow = token("--color-hat-yellow");
  const hatLeaf = token("--color-hat-leaf");
  const hatStem = token("--color-hat-stem");
  const HATS: [number, number, number, string][][] = [
    [
      [0, 4, 1, hatTeal],
      [0, 3, 1, hatPink],
      [-1, 2, 3, hatPink],
      [-2, 1, 5, hatPink],
    ],
    [
      [-2, 3, 5, hatYellow],
      [-2, 2, 5, hatYellow],
      [-4, 1, 9, hatYellow],
    ],
    [
      [-2, 3, 2, hatLeaf],
      [1, 3, 2, hatLeaf],
      [0, 2, 1, hatStem],
      [0, 1, 1, hatStem],
    ],
  ];
  let hatNo = 0;
  /** Each pickup twice over: its mark in accent, and in paper for the filled frame. */
  const icons = Object.fromEntries(
    (Object.keys(POWER_ART) as Power[]).map((k) => [k, [sprite(POWER_ART[k], accent), sprite(POWER_ART[k], paper)]]),
  ) as Record<Power, HTMLCanvasElement[]>;

  /** What he is carrying, named in the HUD beside the score, each with the time it has left. */
  const marks = {} as Record<Held, { el: HTMLElement; bar: HTMLElement | null; step: number }>;
  powersEl.textContent = "";
  for (const kind of Object.keys(POWER_NAME) as Held[]) {
    const el = document.createElement("span");
    el.className = "game-invaders__power";
    el.hidden = true;
    el.append(POWER_NAME[kind]);
    let bar: HTMLElement | null = null;
    if (kind !== "shield") {
      const track = document.createElement("span");
      track.className = "game-invaders__power-bar";
      bar = document.createElement("span");
      track.append(bar);
      el.append(track);
    }
    powersEl.append(el);
    marks[kind] = { el, bar, step: -1 };
  }

  let W = 0;
  let H = 0;
  let fieldLeft = 0;
  let fieldRight = 0;
  let top = 0;

  let running = false;
  let raf = 0;
  let last = 0;
  let returnFocus: HTMLElement | null = null;
  let faceTimer = 0;

  let state: "play" | "between" | "over" = "play";
  let score = 0;
  let wave = 1;
  let lives = LIVES;
  let ships: Ship[] = [];
  // With the party on the ships hop on every beat of the music. It is only how they are
  // drawn: where a ship is, and what hits it, does not change.
  let beatAt = -Infinity;
  let beatSide = 1;
  document.addEventListener("party:beat", (e) => {
    beatAt = performance.now();
    beatSide = e.detail.beat % 2 ? 1 : -1;
  });
  /** Ships of this wave still to fly in. */
  let toSpawn = 0;
  let spawnIn = 0;
  let frameNo = 0;
  let flapIn = FLAP_MS;
  let fireIn = 0;
  let shootIn = 0;
  let pauseIn = 0;
  let safeFor = 0;
  let shakeFor = 0;
  let lasers: Shot[] = [];
  let shots: Shot[] = [];
  let drops: Drop[] = [];
  let bits: Bit[] = [];
  let spreadFor = 0;
  let rapidFor = 0;
  let shield = false;
  let kills = 0;
  /** This run found the sticker: the results panel says so. */
  let earned = false;
  let dropped = false;
  let lastShotSfx = 0;

  function resize() {
    // The HUD stands in for the site header, so it takes the header's height.
    const header = document.querySelector<HTMLElement>(".site-header");
    hudBar.style.minHeight = header ? `${header.offsetHeight}px` : "";
    top = Math.ceil(hudBar.offsetHeight / SCALE) + TOP_GAP;
    W = Math.ceil(window.innerWidth / SCALE);
    H = Math.ceil(window.innerHeight / SCALE);
    canvas!.width = W;
    canvas!.height = H;
    // Whole multiples of the scale, so every game pixel is the same size.
    canvas!.style.width = `${W * SCALE}px`;
    canvas!.style.height = `${H * SCALE}px`;
    ctx!.imageSmoothingEnabled = false;
    const field = Math.min(W, FIELD_MAX);
    fieldLeft = Math.round((W - field) / 2) + FIELD_PAD;
    fieldRight = fieldLeft + field - FIELD_PAD * 2;
  }

  /** The pet's box in game pixels. Without a pet, a spot at the bottom centre. */
  function petBox() {
    const r = pet()?.rect();
    if (!r || !r.width) return { left: W / 2 - 4, right: W / 2 + 4, top: H - 12, bottom: H - 2 };
    return { left: r.left / SCALE, right: r.right / SCALE, top: r.top / SCALE, bottom: r.bottom / SCALE };
  }
  type Box = ReturnType<typeof petBox>;

  function react(face: "happy" | "sad", ms = 700) {
    pet()?.face(face);
    window.clearTimeout(faceTimer);
    faceTimer = window.setTimeout(() => pet()?.face("normal"), ms);
  }

  function hud() {
    scoreEl.textContent = String(score);
    waveEl.textContent = String(wave);
    livesEl.textContent = String(lives);
  }

  /** Shows what he is carrying; the bars run down in steps, like everything else here. */
  function showPowers() {
    const left: Record<Held, number> = { spread: spreadFor, rapid: rapidFor, shield: shield ? 1 : 0 };
    for (const kind of Object.keys(marks) as Held[]) {
      const m = marks[kind];
      const on = state !== "over" && left[kind] > 0;
      if (m.el.hidden === on) m.el.hidden = !on;
      if (!on || !m.bar) continue;
      const step = Math.ceil((left[kind] / POWER_MS) * POWER_STEPS);
      if (step === m.step) continue;
      m.step = step;
      m.bar.style.transform = `scaleX(${step / POWER_STEPS})`;
    }
  }

  /* ── Ships ─────────────────────────────────────────────────────────── */

  function startWave() {
    toSpawn = Math.min(30, 10 + wave * 4);
    spawnIn = 300;
    shootIn = shotGap();
    lasers = [];
    shots = [];
    state = "play";
  }

  /** How many ships share the sky at once: a few more each wave. */
  const crowd = () => Math.min(14, 5 + wave);
  /** Everything flies a little faster each wave. */
  const pace = () => 1 + Math.min(8, wave - 1) * 0.1;

  function spawnGap() {
    return Math.max(650, 2000 - (wave - 1) * 170) * rand(0.7, 1.3);
  }
  function shotGap() {
    const base = Math.max(400, 1500 - (wave - 1) * 150);
    return base * rand(0.7, 1.3);
  }
  function shotSpeed() {
    return Math.min(110, 48 + wave * 6);
  }

  /** The later the wave, the more of the awkward ones. */
  function pickPath(): Path {
    const r = Math.random();
    if (wave >= 3 && r < 0.12) return "heavy";
    if (wave >= 2 && r < 0.36) return "dive";
    return r < 0.7 ? "sway" : "zig";
  }

  /** One to three ships of a kind, loosely together, from under the HUD. */
  function spawnGroup() {
    const path = pickPath();
    const def = PATHS[path];
    const w = SHIPS[def.kind]!.frames[0][0].length * def.scale;
    const h = SHIP_H * def.scale;
    const n = path === "heavy" ? 1 : Math.min(toSpawn, 1 + Math.floor(Math.random() * 3));
    const reach = path === "zig" ? 22 : path === "sway" ? 14 : 6;
    const gap = w + 5;
    const left = fieldLeft + reach;
    const right = Math.max(left, fieldRight - reach - n * gap);
    const gx = rand(left, right);
    const k = pace();
    // A group weaves as one, so its ships keep their distance from each other.
    const amp = path === "sway" ? rand(8, 14) : path === "heavy" ? 4 : 5;
    const freq = path === "sway" ? rand(1.4, 2.4) : rand(0.8, 1.2);
    const phase = rand(0, Math.PI * 2);
    const vx = path === "zig" ? (Math.random() < 0.5 ? -1 : 1) * rand(26, 34) * k : 0;
    for (let i = 0; i < n; i++) {
      const x = gx + i * gap + rand(-2, 2);
      const ship: Ship = {
        path,
        x,
        y: top - h - i * rand(3, 8),
        w,
        h,
        hp: def.hp,
        t: 0,
        x0: x,
        amp,
        freq,
        phase,
        vx,
        vy: (path === "sway" ? 10 : path === "zig" ? 12 : path === "heavy" ? 7 : 9) * k,
        diving: false,
        diveIn: rand(1600, 3400),
      };
      ships.push(ship);
    }
    toSpawn -= n;
  }

  function moveShip(s: Ship, sec: number, dt: number, box: Box) {
    s.t += sec;
    if (s.path === "zig") {
      s.x += s.vx * sec;
      const lo = Math.max(fieldLeft, s.x0 - 22);
      const hi = Math.min(fieldRight - s.w, s.x0 + 22);
      if (s.x <= lo) s.vx = Math.abs(s.vx);
      else if (s.x >= hi) s.vx = -Math.abs(s.vx);
      s.y += s.vy * sec;
      return;
    }
    if (s.path === "dive" && s.diving) {
      s.x += s.vx * sec;
      s.y += s.vy * sec;
      // Missed him: round again from the top.
      if (s.y > H || s.x < -s.w || s.x > W) {
        s.diving = false;
        s.diveIn = rand(1400, 3000);
        s.x0 = rand(fieldLeft + 6, fieldRight - 6 - s.w);
        s.x = s.x0;
        s.y = top - s.h;
        s.t = 0;
      }
      return;
    }
    s.x = s.x0 + Math.sin(s.t * s.freq + s.phase) * s.amp;
    if (s.path === "dive") {
      // Hangs just under the HUD until it picks its moment.
      if (s.y < top + 14) s.y += s.vy * sec;
      s.diveIn -= dt;
      if (s.diveIn <= 0 && s.y >= top) {
        const dx = (box.left + box.right) / 2 - (s.x + s.w / 2);
        const dy = Math.max(24, (box.top + box.bottom) / 2 - (s.y + s.h / 2));
        const len = Math.hypot(dx, dy);
        const speed = (56 + wave * 4) * (reducedMotion() ? 0.8 : 1);
        s.vx = (dx / len) * speed;
        s.vy = (dy / len) * speed;
        s.diving = true;
      }
      return;
    }
    s.y += s.vy * sec;
  }

  function burst(x: number, y: number, count: number, inAccent: boolean) {
    if (reducedMotion()) return;
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const v = 30 + Math.random() * 30;
      bits.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 220 + Math.random() * 120,
        size: Math.random() < 0.4 ? 2 : 1,
        accent: inAccent,
      });
    }
  }

  /** Shot down (scored) or flown into (not). */
  function destroy(s: Ship, scored: boolean) {
    const at = ships.indexOf(s);
    if (at >= 0) ships.splice(at, 1);
    burst(s.x + s.w / 2, s.y + s.h / 2, s.path === "heavy" ? 10 : 6, false);
    sfx("hit");
    if (!scored) return;
    score += PATHS[s.path].points;
    scoreEl.textContent = String(score);
    maybeDrop(s);
  }

  /** One of the ships in view fires, often the one nearest above the pet. */
  function enemyFire(box: Box) {
    const options = ships.filter((s) => s.y >= top - 2 && s.y + s.h < H - 20 && !s.diving);
    if (!options.length) return;
    let shooter = options[Math.floor(Math.random() * options.length)]!;
    if (Math.random() < 0.3) {
      const cx = (box.left + box.right) / 2;
      let best = Infinity;
      for (const s of options) {
        const d = Math.abs(s.x + s.w / 2 - cx);
        if (d < best) {
          best = d;
          shooter = s;
        }
      }
    }
    shots.push({ x: Math.floor(shooter.x + shooter.w / 2), y: shooter.y + shooter.h, vx: 0 });
  }

  /* ── Power-ups ─────────────────────────────────────────────────────── */

  function maybeDrop(s: Ship) {
    kills += 1;
    if (drops.length) return;
    const promised = !dropped && kills >= POWER_FIRST;
    if (!promised && Math.random() > POWER_CHANCE) return;
    // Nothing he is already carrying, and an extra life only once in a long while.
    const pool: Power[] = [];
    if (spreadFor <= 0) pool.push("spread", "spread", "spread", "spread", "spread", "spread");
    if (rapidFor <= 0) pool.push("rapid", "rapid", "rapid", "rapid", "rapid", "rapid");
    if (!shield) pool.push("shield", "shield", "shield", "shield", "shield", "shield");
    if (lives < MAX_LIVES && !promised) pool.push("life");
    if (!pool.length) return;
    dropped = true;
    drops.push({
      kind: pool[Math.floor(Math.random() * pool.length)]!,
      x: Math.round(Math.max(1, Math.min(W - POWER_SIZE - 1, s.x + s.w / 2 - POWER_SIZE / 2))),
      y: s.y,
    });
  }

  function collect(kind: Power) {
    if (kind === "spread") spreadFor = POWER_MS;
    else if (kind === "rapid") rapidFor = POWER_MS;
    else if (kind === "shield") shield = true;
    else {
      lives = Math.min(MAX_LIVES, lives + 1);
      hud();
    }
    sfx("power");
    react("happy");
    pet()?.say(POWER_LINE[kind]);
  }

  /* ── Getting hurt ──────────────────────────────────────────────────── */

  /** A shot or a ship reached him: the shield takes it if he has one. */
  function strike(box: Box) {
    if (shield) {
      shield = false;
      shots = [];
      safeFor = SAFE_MS / 2;
      burst((box.left + box.right) / 2, (box.top + box.bottom) / 2, 8, true);
      sfx("hit");
      return;
    }
    loseLife(box);
  }

  function loseLife(box: Box) {
    lives -= 1;
    shots = [];
    safeFor = SAFE_MS;
    if (!reducedMotion()) shakeFor = SHAKE_MS;
    burst((box.left + box.right) / 2, box.top, 8, false);
    sfx("hurt");
    react("sad");
    hud();
    if (lives <= 0) end();
  }

  function end() {
    if (state === "over") return;
    state = "over";
    pauseIn = OVER_PAUSE_MS;
    lasers = [];
    shots = [];
    drops = [];
    sfx("over");
    window.clearTimeout(faceTimer);
    pet()?.face("sad");
    pet()?.say(petLine("invaders-over"));
  }

  /* ── Every frame ───────────────────────────────────────────────────── */

  function fire(box: Box) {
    const x = Math.round((box.left + box.right) / 2) - LASER_W / 2;
    const y = Math.floor(box.top) - LASER_H;
    lasers.push({ x, y, vx: 0 });
    if (spreadFor > 0) lasers.push({ x: x - 2, y: y + 1, vx: -SPREAD_VX }, { x: x + 2, y: y + 1, vx: SPREAD_VX });
    // The beat is heard at most three times a second, however fast he fires.
    const now = performance.now();
    if (now - lastShotSfx >= 340) {
      lastShotSfx = now;
      sfx("shot");
    }
  }

  function update(dt: number) {
    const sec = dt / 1000;
    const box = petBox();

    for (const b of bits) {
      b.x += b.vx * sec;
      b.y += b.vy * sec;
      b.life -= dt;
    }
    bits = bits.filter((b) => b.life > 0);
    shakeFor = Math.max(0, shakeFor - dt);
    safeFor = Math.max(0, safeFor - dt);

    if (state === "over") {
      showPowers();
      pauseIn -= dt;
      if (pauseIn <= 0) finish();
      return;
    }

    spreadFor = Math.max(0, spreadFor - dt);
    rapidFor = Math.max(0, rapidFor - dt);
    showPowers();
    flapIn -= dt;
    if (flapIn <= 0) {
      flapIn += FLAP_MS;
      frameNo ^= 1;
    }

    // Lasers leave his head on a steady beat.
    fireIn -= dt;
    if (fireIn <= 0) {
      fireIn += rapidFor > 0 ? RAPID_MS : FIRE_MS;
      if (fireIn < 0) fireIn = 0;
      fire(box);
    }
    for (const l of lasers) {
      l.y -= LASER_SPEED * sec;
      l.x += l.vx * sec;
    }
    lasers = lasers.filter((l) => l.y + LASER_H > 0 && l.x + LASER_W > 0 && l.x < W);

    // Power-ups keep falling between waves, and he takes them by touch.
    for (const d of drops) d.y += POWER_FALL * sec;
    drops = drops.filter((d) => {
      if (d.x < box.right && d.x + POWER_SIZE > box.left && d.y < box.bottom && d.y + POWER_SIZE > box.top) {
        collect(d.kind);
        return false;
      }
      return d.y < H;
    });

    if (state === "between") {
      pauseIn -= dt;
      if (pauseIn <= 0) startWave();
      return;
    }

    spawnIn -= dt;
    if (toSpawn > 0 && spawnIn <= 0) {
      if (ships.length < crowd()) {
        spawnGroup();
        spawnIn = spawnGap();
      } else {
        spawnIn = 250;
      }
    }

    for (const s of ships) moveShip(s, sec, dt, box);

    // Lasers against ships.
    for (const l of lasers) {
      const hit = ships.find((s) => l.x < s.x + s.w && l.x + LASER_W > s.x && l.y < s.y + s.h && l.y + LASER_H > s.y);
      if (!hit) continue;
      l.y = -LASER_H * 2;
      hit.hp -= 1;
      if (hit.hp <= 0) destroy(hit, true);
      else burst(l.x, hit.y + hit.h, 3, false);
    }
    lasers = lasers.filter((l) => l.y + LASER_H > 0);

    // A ship that gets past the bottom costs a life.
    const through = ships.filter((s) => s.y >= H);
    if (through.length) {
      ships = ships.filter((s) => s.y < H);
      loseLife(box);
      if (lives <= 0) return;
    }

    if (!ships.length && toSpawn <= 0) {
      // The first wave cleared finds the sticker, whatever happens next.
      if (findSticker("invaders")) earned = true;
      wave += 1;
      state = "between";
      pauseIn = WAVE_PAUSE_MS;
      shots = [];
      hud();
      react("happy");
      pet()?.say(fill(petLine("invaders-wave"), { n: wave }));
      return;
    }

    shootIn -= dt;
    if (shootIn <= 0) {
      enemyFire(box);
      shootIn = shotGap();
    }
    const fall = shotSpeed() * sec;
    for (const s of shots) s.y += fall;
    shots = shots.filter((s) => s.y < H);
    if (safeFor <= 0) {
      const struck = shots.some(
        (s) => s.x < box.right && s.x + SHOT_W > box.left && s.y < box.bottom && s.y + SHOT_H > box.top,
      );
      // Carried into a ship, or caught by one, he is hurt just the same.
      const rammed = ships.find(
        (s) => s.x < box.right && s.x + s.w > box.left && s.y < box.bottom && s.y + s.h > box.top,
      );
      if (rammed && rammed.path !== "heavy") destroy(rammed, false);
      if (struck || rammed) strike(box);
    }
  }

  function draw() {
    ctx!.clearRect(0, 0, W, H);
    const hop = !reducedMotion() && performance.now() - beatAt < 130;
    const party = document.documentElement.hasAttribute("data-party");
    for (const s of ships) {
      const img = sprites[PATHS[s.path].kind]![frameNo]!;
      const x = Math.round(s.x) + (hop ? beatSide : 0);
      const y = Math.round(s.y) - (hop ? 2 : 0);
      ctx!.drawImage(img, x, y, s.w, s.h);
      if (!party) continue;
      // Everyone at the party has a hat on.
      s.hat ??= hatNo++ % HATS.length;
      const mid = x + Math.floor(s.w / 2);
      for (const [dx, up, w, colour] of HATS[s.hat]!) {
        ctx!.fillStyle = colour;
        ctx!.fillRect(mid + dx, y - up, w, 1);
      }
    }
    ctx!.fillStyle = ink;
    for (const s of shots) ctx!.fillRect(s.x, Math.round(s.y), SHOT_W, SHOT_H);
    for (const b of bits) if (!b.accent) ctx!.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);

    ctx!.fillStyle = accent;
    for (const b of bits) if (b.accent) ctx!.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);
    for (const l of lasers) ctx!.fillRect(Math.round(l.x), Math.round(l.y), LASER_W, LASER_H);
    // A pickup is a framed mark that blinks between outlined and filled as it falls.
    const inset = (POWER_SIZE - POWER_ART_SIZE) / 2;
    const filled = frameNo === 1 && !reducedMotion();
    for (const d of drops) {
      const y = Math.round(d.y);
      if (filled) {
        ctx!.fillRect(d.x, y, POWER_SIZE, POWER_SIZE);
      } else {
        // Paper behind the mark, so it reads over whatever the page has there.
        ctx!.fillStyle = paper;
        ctx!.fillRect(d.x, y, POWER_SIZE, POWER_SIZE);
        ctx!.fillStyle = accent;
        ctx!.fillRect(d.x, y, POWER_SIZE, 1);
        ctx!.fillRect(d.x, y + POWER_SIZE - 1, POWER_SIZE, 1);
        ctx!.fillRect(d.x, y, 1, POWER_SIZE);
        ctx!.fillRect(d.x + POWER_SIZE - 1, y, 1, POWER_SIZE);
      }
      ctx!.drawImage(icons[d.kind][filled ? 1 : 0]!, d.x + inset, y + inset);
    }

    // The shield is a frame around him, a pixel clear of his sides.
    if (shield && state !== "over") {
      const b = petBox();
      // Over a visitor card or the footer the accent would be lost on it: there the frame is paper.
      const under = document.elementsFromPoint(((b.left + b.right) / 2) * SCALE, ((b.top + b.bottom) / 2) * SCALE);
      if (under.some((el) => el.matches('[data-sticker-card], [data-surface="accent"]'))) ctx!.fillStyle = paper;
      const x = Math.floor(b.left) - 2;
      const y = Math.floor(b.top) - 2;
      const w = Math.ceil(b.right) + 2 - x;
      const h = Math.ceil(b.bottom) + 2 - y;
      ctx!.fillRect(x, y, w, 1);
      ctx!.fillRect(x, y + h - 1, w, 1);
      ctx!.fillRect(x, y, 1, h);
      ctx!.fillRect(x + w - 1, y, 1, h);
    }

    // A hit jolts the whole field by a pixel or two.
    const jolt = shakeFor > 0;
    const dx = jolt ? (Math.random() < 0.5 ? -SCALE : SCALE) : 0;
    const dy = jolt ? (Math.random() < 0.5 ? -SCALE : SCALE) : 0;
    canvas!.style.transform = jolt ? `translate(${dx}px, ${dy}px)` : "";
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(50, now - last);
    last = now;
    update(dt);
    if (running) draw();
  }

  /* ── Lifecycle ─────────────────────────────────────────────────────── */

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      quit();
      return;
    }
    // The arrows steer the pet (he listens himself); keep them from scrolling.
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"].includes(e.key)) {
      e.preventDefault();
    } else if (e.key === " " && e.target !== quitButton) {
      e.preventDefault();
    } else if (e.key === "Tab") {
      // The quit button is the only control while playing.
      e.preventDefault();
      quitButton.focus();
    }
  }
  function onVisibility() {
    if (!running) return;
    if (document.hidden) {
      cancelAnimationFrame(raf);
      raf = 0;
    } else if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }
  const onWheel = (e: Event) => e.preventDefault();
  const onQuitClick = () => quit();

  function begin() {
    setQuit("invaders", quit);
    running = true;
    score = 0;
    wave = 1;
    lives = LIVES;
    ships = [];
    drops = [];
    bits = [];
    safeFor = 0;
    shakeFor = 0;
    fireIn = FIRE_MS;
    frameNo = 0;
    flapIn = FLAP_MS;
    spreadFor = 0;
    rapidFor = 0;
    shield = false;
    kills = 0;
    earned = false;
    dropped = false;
    showPowers();

    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root!.hidden = false;
    root!.focus({ preventScroll: true });
    resize();
    startWave();
    hud();

    window.addEventListener("keydown", onKeydown);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    root!.addEventListener("wheel", onWheel, { passive: false });
    quitButton.addEventListener("click", onQuitClick);

    const p = pet();
    p?.setMode("invaders");
    p?.face("normal");
    p?.say(petLine("invaders-start"));

    last = performance.now();
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }

  /** Stops the loop and puts the page back. The pet goes back to roaming. */
  function stop() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    window.clearTimeout(faceTimer);
    window.removeEventListener("keydown", onKeydown);
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVisibility);
    root!.removeEventListener("wheel", onWheel);
    quitButton.removeEventListener("click", onQuitClick);
    ctx!.clearRect(0, 0, W, H);
    canvas!.style.transform = "";
    for (const m of Object.values(marks)) m.el.hidden = true;
    hudBar.style.minHeight = "";
    root!.hidden = true;
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const p = pet();
    p?.face("normal");
    p?.setMode("roam");
  }

  /** Escape, the quit button, or leaving the page: no score, no panel. */
  function quit() {
    stop();
    release("invaders");
  }

  /** The lives ran out. */
  function finish() {
    const final = score;
    // A run that ends before a wave is cleared still finds it.
    if (findSticker("invaders")) earned = true;
    announceGameOver("invaders", final);
    stop();
    const close = openResults({
      game: "invaders",
      score: final,
      sticker: earned,
      onAgain: begin,
      onClose: () => release("invaders"),
    });
    setQuit("invaders", close);
  }

  begin();
}
