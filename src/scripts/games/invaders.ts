/*
  Invaders — shake the pet dizzy and ships march in from the top. He follows
  the pointer along the bottom (the pet does that himself in "invaders" mode);
  this file reads where he is each frame, fires lasers up from his head, and
  runs the ships. Everything is drawn on a low-resolution canvas scaled up
  into chunky pixels, in ink and the visitor's accent.
*/
import { findSticker } from "../../lib/club";
import { openResults } from "./leaderboard";
import { announceGameOver, claim, pet, reducedMotion, release, setQuit, token } from "./session";

/** CSS pixels per game pixel: one game pixel is about one of the pet's eyes. */
const SCALE = 4;

/* All distances below are in game pixels, speeds in game pixels per second. */
const CELL_W = 14;
const CELL_H = 11;
const SHIP_H = 7;
const ROWS = 4;
const MIN_COLS = 4;
const MAX_COLS = 8;
/** The ships march inside a centred column no wider than this. */
const FIELD_MAX = 176;
const FIELD_PAD = 2;
/** Clear air between the HUD bar and the first row. */
const TOP_GAP = 4;
const STEP_X = 3;
const STEP_DOWN = 8;

const LASER_W = 2;
const LASER_H = 4;
const LASER_SPEED = 200;
const FIRE_MS = 300;
const SHOT_W = 1;
const SHOT_H = 3;

const LIVES = 3;
const SAFE_MS = 1200;
const SHAKE_MS = 220;
const WAVE_PAUSE_MS = 900;
const OVER_PAUSE_MS = 700;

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
/** Which ship flies in each row, top to bottom. */
const ROW_KIND = [2, 0, 0, 1] as const;

interface Ship {
  kind: number;
  col: number;
  row: number;
}
interface Shot {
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

  const find = (name: string) => root.querySelector<HTMLElement>(`[data-invaders-${name}]`)!;
  const scoreEl = find("score");
  const waveEl = find("wave");
  const livesEl = find("lives");
  const quitButton = find("quit");
  const hudBar = find("hud");

  const ink = token("--color-ink");
  const accent = token("--accent");
  const sprites = SHIPS.map((s) => s.frames.map((f) => sprite(f, ink)));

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
  let total = 0;
  let cols = MIN_COLS;
  let fx = 0;
  let fy = 0;
  let dir = 1;
  let frameNo = 0;
  let stepIn = 0;
  let fireIn = 0;
  let shootIn = 0;
  let pauseIn = 0;
  let safeFor = 0;
  let shakeFor = 0;
  let lasers: Shot[] = [];
  let shots: Shot[] = [];
  let bits: Bit[] = [];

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
    const field = Math.min(W, FIELD_MAX);
    fieldLeft = Math.round((W - field) / 2) + FIELD_PAD;
    fieldRight = fieldLeft + field - FIELD_PAD * 2;
    fx = Math.max(fieldLeft, Math.min(fx, fieldRight - cols * CELL_W));
  }

  /** The pet's box in game pixels. Without a pet, a spot at the bottom centre. */
  function petBox() {
    const r = pet()?.rect();
    if (!r || !r.width) return { left: W / 2 - 4, right: W / 2 + 4, top: H - 12, bottom: H - 2 };
    return { left: r.left / SCALE, right: r.right / SCALE, top: r.top / SCALE, bottom: r.bottom / SCALE };
  }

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

  function spawnWave() {
    cols = Math.max(MIN_COLS, Math.min(MAX_COLS, Math.floor((Math.min(W, FIELD_MAX) * 0.66) / CELL_W)));
    ships = [];
    for (let row = 0; row < ROWS; row++) {
      for (let col = 0; col < cols; col++) ships.push({ kind: ROW_KIND[row]!, col, row });
    }
    total = ships.length;
    fx = Math.round((W - cols * CELL_W) / 2);
    // Each wave starts a little lower, and never inside the pet's half.
    fy = top + Math.min((wave - 1) * 6, Math.max(0, Math.floor(H / 2) - top - ROWS * CELL_H));
    dir = 1;
    stepIn = stepGap();
    shootIn = shotGap();
    lasers = [];
    shots = [];
    state = "play";
  }

  /** Milliseconds between steps: quicker each wave, and as the ships thin out. */
  function stepGap() {
    const base = Math.max(170, 460 - (wave - 1) * 50);
    return base * (0.18 + 0.82 * (ships.length / Math.max(1, total)));
  }
  function shotGap() {
    const base = Math.max(400, 1500 - (wave - 1) * 150);
    return base * (0.7 + Math.random() * 0.6);
  }
  function shotSpeed() {
    return Math.min(110, 48 + wave * 6);
  }

  function shipBox(s: Ship) {
    const w = SHIPS[s.kind]!.frames[0][0].length;
    const x = fx + s.col * CELL_W + Math.floor((CELL_W - w) / 2);
    const y = fy + s.row * CELL_H;
    return { x, y, w };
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

  function step() {
    let minCol = cols;
    let maxCol = -1;
    for (const s of ships) {
      if (s.col < minCol) minCol = s.col;
      if (s.col > maxCol) maxCol = s.col;
    }
    const left = fx + minCol * CELL_W;
    const right = fx + (maxCol + 1) * CELL_W;
    if ((dir > 0 && right + STEP_X > fieldRight) || (dir < 0 && left - STEP_X < fieldLeft)) {
      fy += STEP_DOWN;
      dir = -dir;
    } else {
      fx += dir * STEP_X;
    }
    frameNo ^= 1;
  }

  /** One of the front ships fires, often the one above the pet. */
  function enemyFire(box: ReturnType<typeof petBox>) {
    const front = new Map<number, Ship>();
    for (const s of ships) {
      const f = front.get(s.col);
      if (!f || s.row > f.row) front.set(s.col, s);
    }
    const options = [...front.values()];
    if (!options.length) return;
    let shooter = options[Math.floor(Math.random() * options.length)]!;
    if (Math.random() < 0.3) {
      const cx = (box.left + box.right) / 2;
      let best = Infinity;
      for (const s of options) {
        const b = shipBox(s);
        const d = Math.abs(b.x + b.w / 2 - cx);
        if (d < best) {
          best = d;
          shooter = s;
        }
      }
    }
    const b = shipBox(shooter);
    shots.push({ x: Math.floor(b.x + b.w / 2), y: b.y + SHIP_H });
  }

  function loseLife(box: ReturnType<typeof petBox>) {
    lives -= 1;
    shots = [];
    safeFor = SAFE_MS;
    if (!reducedMotion()) shakeFor = SHAKE_MS;
    burst((box.left + box.right) / 2, box.top, 8, false);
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
    window.clearTimeout(faceTimer);
    pet()?.face("sad");
    pet()?.say("Game over");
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
      pauseIn -= dt;
      if (pauseIn <= 0) finish();
      return;
    }

    // Lasers leave his head on a steady beat.
    fireIn -= dt;
    if (fireIn <= 0) {
      fireIn += FIRE_MS;
      if (fireIn < 0) fireIn = 0;
      lasers.push({ x: Math.round((box.left + box.right) / 2) - LASER_W / 2, y: Math.floor(box.top) - LASER_H });
    }
    for (const l of lasers) l.y -= LASER_SPEED * sec;
    lasers = lasers.filter((l) => l.y + LASER_H > 0);

    if (state === "between") {
      pauseIn -= dt;
      if (pauseIn <= 0) spawnWave();
      return;
    }

    stepIn -= dt;
    while (stepIn <= 0) {
      step();
      stepIn += stepGap();
    }

    // Lasers against ships.
    for (const l of lasers) {
      const hit = ships.find((s) => {
        const b = shipBox(s);
        return l.x < b.x + b.w && l.x + LASER_W > b.x && l.y < b.y + SHIP_H && l.y + LASER_H > b.y;
      });
      if (!hit) continue;
      const b = shipBox(hit);
      ships.splice(ships.indexOf(hit), 1);
      l.y = -LASER_H * 2;
      score += SHIPS[hit.kind]!.points;
      burst(b.x + b.w / 2, b.y + SHIP_H / 2, 6, false);
      scoreEl.textContent = String(score);
    }
    lasers = lasers.filter((l) => l.y + LASER_H > 0);

    if (!ships.length) {
      wave += 1;
      state = "between";
      pauseIn = WAVE_PAUSE_MS;
      shots = [];
      hud();
      react("happy");
      pet()?.say(`Wave ${wave}!`);
      return;
    }

    // A ship reaching his row ends it, whatever lives are left.
    const lowest = ships.reduce((y, s) => Math.max(y, fy + s.row * CELL_H + SHIP_H), 0);
    if (lowest >= box.top) {
      lives = 0;
      hud();
      if (!reducedMotion()) shakeFor = SHAKE_MS;
      end();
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
      if (struck) loseLife(box);
    }
  }

  function draw() {
    ctx!.clearRect(0, 0, W, H);
    for (const s of ships) {
      const b = shipBox(s);
      ctx!.drawImage(sprites[s.kind]![frameNo]!, b.x, b.y);
    }
    ctx!.fillStyle = ink;
    for (const s of shots) ctx!.fillRect(s.x, Math.round(s.y), SHOT_W, SHOT_H);
    for (const b of bits) if (!b.accent) ctx!.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);
    ctx!.fillStyle = accent;
    for (const l of lasers) ctx!.fillRect(l.x, Math.round(l.y), LASER_W, LASER_H);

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
    bits = [];
    safeFor = 0;
    shakeFor = 0;
    fireIn = FIRE_MS;
    frameNo = 0;

    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    root!.hidden = false;
    root!.focus({ preventScroll: true });
    resize();
    spawnWave();
    hud();

    window.addEventListener("keydown", onKeydown);
    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", onVisibility);
    root!.addEventListener("wheel", onWheel, { passive: false });
    quitButton.addEventListener("click", onQuitClick);

    const p = pet();
    p?.setMode("invaders");
    p?.face("normal");
    p?.say("Here they come!");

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

  /** Lives ran out, or a ship landed. */
  function finish() {
    const final = score;
    findSticker("invaders");
    announceGameOver("invaders", final);
    stop();
    const close = openResults({
      game: "invaders",
      score: final,
      onAgain: begin,
      onClose: () => release("invaders"),
    });
    setQuit("invaders", close);
  }

  begin();
}
