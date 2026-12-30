/*
  The 404 maze — the page that isn't there is a maze, and somewhere in it is a
  sticker.

  The 404 page (src/pages/404.astro) is ink, with its few words in paper in
  the middle. This builds a maze around those words as soon as the page is
  up: they sit in a clearing with no walls inside it, sized from the real
  text, the pet stands in it under them, and corridors lead off from its
  doors to every edge of the screen. Nothing has to be pressed to begin.

  The walls are paper lines. The whole maze can be made out faintly, but only
  what falls inside the soft round light he carries is bright, and only there
  can anything in the corridors be seen. Walls he has passed stay a little
  clearer than the rest. The clearing itself is always plain: it is home.

  He is not alone out there. This is a page full of bugs: small square ones
  that wander the corridors until they see his light down a passage or hear
  him close by, and then come after him, a little faster than he walks. He can
  run, for as long as his breath lasts, and that is how he gets away. In the
  dark all that shows of a bug is its two eyes. Caught, he is knocked back to
  the clearing, dizzy, with all his breath again, and each bug turns up
  somewhere new in the maze: none of them keeps guard on the way to the sticker. The
  clearing is safe: no bug notices him there, or follows him in. Sprouts
  growing here and there widen his light for a few seconds.

  Walking onto the sticker finds it. A new one he picks up, and the maze is
  over: paper opens out from where he stands until the page is ink on paper
  with no walls left on it. He can still be walked about, anywhere on the
  screen, the sticker held up, and the button there goes to the Sticker Club,
  where the page (src/pages/sticker-club.astro) has him walk in and put it on
  the card. If the visitor has it already, the light opens out
  over the whole maze, then the dark closes in again on a new one with another
  sticker hidden in it, for as long as they like.

  The arrow keys or WASD walk him, and Shift makes him run; a press held
  anywhere on the page walks him toward it, and runs him when it is held far
  off. Leaving the page is the way out: the header and the link in the
  clearing work as they always do.

  The pet is driven through `window.pet` (src/lib/pet-api.ts): setMode("maze")
  holds him against the screen above the maze, and stand() puts him where the
  game says, walking, running or still.
*/
import { findSticker } from "../../lib/club";
import { play } from "../../lib/sound";
import { mazeMusic, type MazeMusic } from "../../lib/maze-music";
import { petLine, petLines } from "../../lib/pet-lines";
import { claim, pet, played, reducedMotion, release, token } from "./session";

const STICKER_ART = "/images/stickers-club/lost.svg";
/** Drawn width over height of the sticker art. */
const STICKER_RATIO = 80.7092 / 92.4172;
const STICKER_TILT = (5.03 * Math.PI) / 180;
/** Tells the Sticker Club a sticker is on its way in the pet's hands. The page reads the same key. */
const CARRY_KEY = "club:carry";

const WALL = 2;
const CELL_MIN = 42;
const CELL_MAX = 72;
const MAX_COLS = 15;
/** The most squares of corridor a maze has, so it is a minute's walk and not ten. */
const MAX_CELLS = 120;
/** The share of dead ends opened up into loops: ways round whatever is coming. */
const BRAID = 0.45;
/** Room left around the words in their clearing. */
const ROOM_PAD = 12;

/** Running: how much faster than walking, how many seconds of it he has in him, and how long
    it takes to get all of it back. Out of breath, he walks until a third of it has returned. */
const SPRINT = 1.7;
const BREATH_S = 2.8;
const RECOVER_S = 4.5;
const SECOND_WIND = 0.34;

/* The bugs, measured against his walking pace: they gain on a walk and lose to a run. */
const BUG_WANDER = 0.4;
const BUG_CHASE = 1.08;
/** How much faster a chase has become by the time RAMP_S seconds have been played. */
const BUG_RAMP = 0.14;
const RAMP_S = 70;
/** How many squares down a clear passage one sees his light, and how close it hears him walk. */
const BUG_SEES = 7;
const BUG_HEARS = 4;
const BUG_HEARS_RUN = 5;
/** How long one keeps after him once he is out of sight and earshot, in seconds. */
const BUG_KEEPS = 3.5;
/** A third bug turns up in a large maze after this long. */
const LATE_BUG_S = 40;
/** After being caught (and at the very start), how long before he can be caught. */
const GRACE_S = 1.6;
/** A sprout's extra light: how much, and for how long. */
const BOOST = 1.55;
const BOOST_S = 7;

/** How plainly the walls show outside his light: ones he has not been near, and ones he has. */
const UNSEEN = 0.1;
const SEEN = 0.26;

const HINT = petLine("maze-hint");
const AGAIN = petLines("maze-again");
const WANDER = petLines("maze-wander");
const BUG_SEEN = petLine("maze-bugs");
const CHASED = petLines("maze-chased");
const CAUGHT = petLines("maze-caught");
const SPROUT = petLines("maze-sprout");
const NEAR = petLine("maze-near");
const FOUND = petLines("maze-found");
const WANDER_EVERY = 13; // seconds of walking between remarks, at least

const pick = <T,>(pool: T[]) => pool[Math.floor(Math.random() * pool.length)]!;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** "#2f2f2f" (or any colour the token holds) with an alpha, for the canvas. */
function withAlpha(colour: string, a: number): string {
  const hex = colour.trim().match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const n = parseInt(hex, 16);
    return `rgb(${n >> 16} ${(n >> 8) & 255} ${n & 255} / ${a})`;
  }
  return `color-mix(in srgb, ${colour} ${Math.round(a * 100)}%, transparent)`;
}

interface Wall {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Which wall of the maze this is, so what has been seen survives a resize. */
  key: number;
  /** One of the clearing's own walls: always in view. */
  home: boolean;
}

/** A bug. Where it is and where it is headed are in squares, so a resize does not disturb it. */
interface Bug {
  gx: number;
  gy: number;
  /** The square it last stood in the middle of, the one before that, and the one it is walking to. */
  c: number;
  r: number;
  pc: number;
  pr: number;
  tc: number;
  tr: number;
  home: { c: number; r: number };
  /** Which hat it wears while the party is on; given the first time it is drawn in one. */
  hat?: number;
  /** Seconds of chase left in it. */
  alert: number;
  /** Which way it last went, for its eyes. */
  look: -1 | 0 | 1;
}

/* A bug, on a 9 by 8 grid of its own pixels: a square body, two feelers, legs that step. */
const BUG_BODY: [number, number, number, number] = [2, 2, 5, 5];
/** The row its back is on, and the column down its middle: where a hat sits. */
const BUG_BACK = 2;
const BUG_MID = 4;
const BUG_FEELERS: [number, number][] = [
  [2, 0],
  [3, 1],
  [6, 0],
  [5, 1],
];
const BUG_LEGS: [number, number][][] = [
  [
    [1, 3],
    [0, 2],
    [7, 3],
    [8, 2],
    [1, 5],
    [0, 6],
    [7, 5],
    [8, 6],
  ],
  [
    [1, 3],
    [0, 4],
    [7, 3],
    [8, 4],
    [1, 5],
    [0, 5],
    [7, 5],
    [8, 5],
  ],
];
const BUG_EYES: [number, number][] = [
  [3, 4],
  [5, 4],
];
/* A sprout, on a 7 by 5 grid: two leaves on a stem. */
const SPROUT_LEAF: [number, number, number, number][] = [
  [0, 0, 3, 1],
  [4, 0, 3, 1],
  [1, 1, 5, 1],
];
const SPROUT_STEM: [number, number, number, number] = [3, 2, 1, 3];

let art: HTMLImageElement | null = null;
/** The page's maze is up. */
let running = false;

/** Builds the maze on the 404 page and puts the pet in it. False when it could not start yet
    (the pet has not loaded): worth asking again. */
export function startMaze(): boolean {
  if (running) return true;
  const root = document.querySelector<HTMLElement>("[data-maze]");
  const canvas = root?.querySelector<HTMLCanvasElement>("canvas");
  const ctx = canvas?.getContext("2d");
  const words = document.querySelector<HTMLElement>("[data-lost]");
  const header = document.querySelector<HTMLElement>(".site-header");
  const p = pet();
  if (!root || !canvas || !ctx || !p) return false;
  // A page change is what ends it, and the maze goes with the page: see teardown().
  if (!claim("maze", () => letGo())) return false;
  running = true;

  const live = root.querySelector<HTMLElement>("[data-maze-live]");
  const reduce = reducedMotion();
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const ink = token("--color-ink") || "#2f2f2f";
  const paper = token("--color-paper") || "#ffffff";
  const bugColour = token("--accent-soft") || token("--color-pink-soft") || paper;
  const leaf = token("--color-hat-leaf") || paper;
  const stem = token("--color-hat-stem") || leaf;
  /* With the party on the bugs come dressed for it and hop on every beat of the music: the
     pet's three hats at a bug's size, as [column from the middle, rows above its back, width,
     colour]. It is only how they are drawn. */
  const hatPink = token("--color-pink") || paper;
  const hatTeal = token("--color-teal") || paper;
  const hatYellow = token("--color-hat-yellow") || paper;
  const BUG_HATS: [number, number, number, string][][] = [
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
      [-2, 3, 2, leaf],
      [1, 3, 2, leaf],
      [0, 2, 1, stem],
      [0, 1, 1, stem],
    ],
  ];
  let hatNo = 0;
  let beatAt = -Infinity;
  const onBeat = () => {
    beatAt = performance.now();
  };
  const abort = new AbortController();
  const { signal } = abort;

  if (!art) {
    art = new Image();
    art.src = STICKER_ART;
  }
  /* ── The pet's size ───────────────────────────────────────────────── */
  const box = p.rect();
  const petW = box.width || 32;
  const petH = box.height || 38;
  /** Half of what bumps into walls: a little inside his outline, so corners forgive. */
  const hw = petW / 2 - 2;
  const hh = petH / 2 - 2;
  /** The strip of clearing under the words. He stands in the middle of it: above him there is
      room for his hat and two lines of something to say without talking over the button, and
      as much below. */
  const STRIP = petH + 160;

  /* ── The maze ─────────────────────────────────────────────────────── */
  let cols = 0;
  let rows = 0;
  let cell = CELL_MAX;
  let cellPlanned = CELL_MAX;
  let ox = 0;
  let oy = 0;
  /** The clearing: its first square, and how many across and down. */
  let rc0 = 0;
  let rr0 = 0;
  let rw = 2;
  let rh = 2;
  /** A wall on the right of [r][c], and one below it. */
  let east: boolean[][] = [];
  let south: boolean[][] = [];
  let walls: Wall[] = [];
  /** Walls his light has fallen on: they stay faintly marked. */
  const known = new Set<number>();
  let start = { c: 0, r: 0 };
  let goal = { c: 0, r: 0 };

  const inRoom = (c: number, r: number) => c >= rc0 && c < rc0 + rw && r >= rr0 && r < rr0 + rh;
  const inside = (c: number, r: number) => c >= 0 && r >= 0 && c < cols && r < rows;

  /** How much of the screen the maze may use: under the header, a margin in from the edges. */
  function stage() {
    const narrow = window.innerWidth < 600;
    const pad = narrow ? 8 : parseFloat(token("--page-pad")) || 24;
    const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0) + (narrow ? 8 : pad / 2);
    const bottom = window.innerHeight - (narrow ? 8 : pad / 2);
    return { left: pad, top, right: window.innerWidth - pad, bottom };
  }

  /** Where the middle of the clearing belongs: over the words, and the strip under them. */
  function anchor() {
    const at = words?.getBoundingClientRect();
    if (!at || !at.width) {
      const w = Math.min(280, window.innerWidth - 96);
      return { cx: window.innerWidth / 2, cy: window.innerHeight / 2, w, h: 160 + STRIP };
    }
    return { cx: at.left + at.width / 2, cy: at.top + (at.height + STRIP) / 2, w: at.width, h: at.height + STRIP };
  }

  /** How many squares this screen gets, and which of them are the clearing. */
  function planned() {
    const area = stage();
    const a = anchor();
    const wide = area.right - area.left;
    const size = clamp(Math.floor(wide / (wide < 600 ? 7 : MAX_COLS)), CELL_MIN, CELL_MAX);
    const w = Math.max(2, Math.ceil((a.w + ROOM_PAD * 2) / size));
    const h = Math.max(2, Math.ceil((a.h + ROOM_PAD * 2) / size));
    const fits = (span: number) => Math.max(0, Math.floor(span / size));
    const side = Math.max(1, Math.ceil((MAX_COLS - w) / 2));
    let left = Math.min(side, fits(a.cx - (w * size) / 2 - area.left));
    let right = Math.min(side, fits(area.right - a.cx - (w * size) / 2));
    let up = fits(a.cy - (h * size) / 2 - area.top);
    let down = fits(area.bottom - a.cy - (h * size) / 2);
    // No more corridor than makes a good minute of it: the longer sides give way first.
    while ((left + w + right) * (up + h + down) - w * h > MAX_CELLS) {
      if (down >= up && down > 1) down--;
      else if (up > 1) up--;
      else if (left >= right && left > 1) left--;
      else if (right > 1) right--;
      else break;
    }
    return { size, cols: left + w + right, rows: up + h + down, rc0: left, rr0: up, rw: w, rh: h };
  }
  function plan() {
    const to = planned();
    cell = cellPlanned = to.size;
    ({ cols, rows, rc0, rr0, rw, rh } = to);
  }

  /** Sizes the squares to the screen and lays the maze out around the words. After a resize
      the same maze is kept, as large as still fits. */
  function fit() {
    const area = stage();
    const a = anchor();
    const spans = [
      rc0 ? (a.cx - area.left) / (rc0 + rw / 2) : Infinity,
      cols - rc0 - rw ? (area.right - a.cx) / (cols - rc0 - rw / 2) : Infinity,
      rr0 ? (a.cy - area.top) / (rr0 + rh / 2) : Infinity,
      rows - rr0 - rh ? (area.bottom - a.cy) / (rows - rr0 - rh / 2) : Infinity,
    ];
    cell = clamp(Math.floor(Math.min(cellPlanned, ...spans)), petH + WALL + 2, CELL_MAX);
    ox = Math.round(a.cx - (rc0 + rw / 2) * cell);
    oy = Math.round(a.cy - (rr0 + rh / 2) * cell);
    walls = [];
    const t = WALL;
    // The outside: along the top and down the left, square by square.
    for (let c = 0; c < cols; c++)
      walls.push({ x: ox + c * cell - t / 2, y: oy - t / 2, w: cell + t, h: t, key: -1 - c, home: inRoom(c, 0) });
    for (let r = 0; r < rows; r++)
      walls.push({ x: ox - t / 2, y: oy + r * cell - t / 2, w: t, h: cell + t, key: -1000 - r, home: inRoom(0, r) });
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const k = (r * cols + c) * 2;
        if (east[r]![c])
          walls.push({
            x: ox + (c + 1) * cell - t / 2,
            y: oy + r * cell - t / 2,
            w: t,
            h: cell + t,
            key: k,
            home: inRoom(c, r) !== inRoom(c + 1, r),
          });
        if (south[r]![c])
          walls.push({
            x: ox + c * cell - t / 2,
            y: oy + (r + 1) * cell - t / 2,
            w: cell + t,
            h: t,
            key: k + 1,
            home: inRoom(c, r) !== inRoom(c, r + 1),
          });
      }
  }

  const open = (c: number, r: number, dc: number, dr: number) => {
    if (!inside(c + dc, r + dr)) return false;
    if (dc === 1) return !east[r]![c];
    if (dc === -1) return !east[r]![c - 1];
    if (dr === 1) return !south[r]![c];
    return !south[r - 1]![c];
  };
  const knock = (c: number, r: number, dc: number, dr: number) => {
    if (dc === 1) east[r]![c] = false;
    else if (dc === -1) east[r]![c - 1] = false;
    else if (dr === 1) south[r]![c] = false;
    else south[r - 1]![c] = false;
  };
  const STEPS: [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const exits = (c: number, r: number) => STEPS.filter(([dc, dr]) => open(c, r, dc, dr));

  /** Steps along the passages to every square, from one square or from several. */
  function distances(from: [number, number][]) {
    const dist = new Int16Array(cols * rows).fill(-1);
    const queue = from.slice();
    for (const [c, r] of queue) dist[r * cols + c] = 0;
    for (let i = 0; i < queue.length; i++) {
      const [c, r] = queue[i]!;
      for (const [dc, dr] of STEPS) {
        if (!open(c, r, dc, dr)) continue;
        const k = (r + dr) * cols + c + dc;
        if (dist[k] !== -1) continue;
        dist[k] = dist[r * cols + c]! + 1;
        queue.push([c + dc, r + dr]);
      }
    }
    return dist;
  }

  /** The clearing left open, corridors carved through everything else, doors between the two,
      and some dead ends opened into loops. */
  function carve() {
    east = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
    south = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
    const seen = new Uint8Array(cols * rows);
    for (let r = rr0; r < rr0 + rh; r++)
      for (let c = rc0; c < rc0 + rw; c++) {
        seen[r * cols + c] = 1;
        if (inRoom(c + 1, r)) east[r]![c] = false;
        if (inRoom(c, r + 1)) south[r]![c] = false;
      }
    // One winding path through each stretch of ground outside the clearing.
    for (let k0 = 0; k0 < seen.length; k0++) {
      if (seen[k0]) continue;
      const stack: [number, number][] = [[k0 % cols, Math.floor(k0 / cols)]];
      seen[k0] = 1;
      while (stack.length) {
        const [c, r] = stack[stack.length - 1]!;
        const ways = STEPS.filter(([dc, dr]) => inside(c + dc, r + dr) && !seen[(r + dr) * cols + c + dc]);
        if (!ways.length) {
          stack.pop();
          continue;
        }
        const [dc, dr] = pick(ways);
        knock(c, r, dc, dr);
        seen[(r + dr) * cols + c + dc] = 1;
        stack.push([c + dc, r + dr]);
      }
    }
    // Doors: one or two in every side of the clearing that has ground beyond it.
    type Door = [number, number, number, number];
    const doors: Door[] = [];
    for (let r = rr0; r < rr0 + rh; r++)
      for (let c = rc0; c < rc0 + rw; c++)
        for (const [dc, dr] of STEPS) if (inside(c + dc, r + dr) && !inRoom(c + dc, r + dr)) doors.push([c, r, dc, dr]);
    for (const [dc, dr] of STEPS) {
      const side = doors.filter((d) => d[2] === dc && d[3] === dr);
      if (!side.length) continue;
      const first = pick(side);
      knock(...first);
      const second = side.filter((d) => Math.abs(d[0] - first[0]) + Math.abs(d[1] - first[1]) >= 3);
      if (second.length && Math.random() < 0.6) knock(...pick(second));
    }
    // Every square has to be reachable from the clearing.
    for (let guard = 0; guard < cols * rows; guard++) {
      const dist = distances([[rc0, rr0]]);
      if (!dist.includes(-1)) break;
      const door = doors.find((d) => dist[(d[1] + d[3]) * cols + d[0] + d[2]] === -1);
      if (door) {
        knock(...door);
        continue;
      }
      let joined = false;
      for (let k = 0; k < dist.length && !joined; k++) {
        if (dist[k] !== -1) continue;
        const c = k % cols;
        const r = Math.floor(k / cols);
        for (const [dc, dr] of STEPS) {
          if (!inside(c + dc, r + dr) || dist[(r + dr) * cols + c + dc] === -1) continue;
          knock(c, r, dc, dr);
          joined = true;
          break;
        }
      }
      if (!joined) break;
    }
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (inRoom(c, r) || exits(c, r).length !== 1 || Math.random() > BRAID) continue;
        const shut = STEPS.filter(
          ([dc, dr]) => inside(c + dc, r + dr) && !inRoom(c + dc, r + dr) && !open(c, r, dc, dr),
        );
        if (shut.length) knock(c, r, ...pick(shut));
      }
  }

  /** A good walk away and well out of sight of the clearing, but not the very far end every time. */
  function hide(dist: Int16Array) {
    const far = Math.max(...dist);
    const outside = (k: number) => !inRoom(k % cols, Math.floor(k / cols));
    if (import.meta.env.DEV && new URLSearchParams(location.search).get("maze") === "near") {
      let k = dist.findIndex((d, i) => d === 2 && outside(i));
      if (k < 0) k = dist.findIndex((d, i) => d > 0 && outside(i));
      return { c: k % cols, r: Math.floor(k / cols) };
    }
    const want = clamp(far * 0.75, Math.min(far, 12), 30);
    const mid = { c: rc0 + rw / 2 - 0.5, r: rr0 + rh / 2 - 0.5 };
    const clear = Math.max(rw, rh) / 2 + 2.5;
    let best = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < dist.length; k++) {
      const d = dist[k]!;
      if (d < 1 || !outside(k)) continue;
      const away = Math.hypot((k % cols) - mid.c, Math.floor(k / cols) - mid.r);
      // Never where it could be seen from the clearing; then close to the walk wanted, and far off.
      const score = (away < clear ? -100 : 0) - Math.abs(d - want) + away * 0.6 + Math.random();
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return { c: best % cols, r: Math.floor(best / cols) };
  }

  /* ── Where he is, and the light ───────────────────────────────────── */
  /** The middle of him, on screen. */
  let x = 0;
  let y = 0;
  let vx = 0;
  let vy = 0;
  let facing: -1 | 1 = 1;
  let walking = false;
  let speed = 220;
  /** The light: how far it reaches now, and how far it should. */
  let light = 0;
  let lightTo = 0;
  /** Seconds of a sprout's extra light left. */
  let boost = 0;
  /** 0 to 1: the dark lifting off the whole maze once the sticker is found, and where it is headed. */
  let flood = 0;
  let floodTo = 0;
  /** Running now; how much breath he has left, 0 to 1; and out of it until some comes back. */
  let sprinting = false;
  let breath = 1;
  let winded = false;

  /* "found" with a new sticker goes on to "open" (the paper about to open out over the maze)
     and "free" (the page is paper, and he walks wherever he is sent). */
  type Phase = "play" | "caught" | "found" | "open" | "free" | "leave";
  let phase: Phase = "play";
  let phaseAt = performance.now();
  /** Being put back in the clearing: knocked there by a bug (dizzy first), or walked there for a new maze. */
  let dazed = false;
  /** Seconds played, and seconds spent walking. */
  let clock = 0;
  let walked = 0;
  let saidAt = 0;
  let saidNear = false;
  let saidBugs = false;
  let saidSprout = false;
  let warnedAt = -10;
  let cuedAt = -10;
  let grace = GRACE_S;
  let catches = 0;
  /** The sticker is new, and he has picked it up. */
  let carrying = false;
  /** The maze is over: the page is paper, with the way on to the Sticker Club. */
  let over = false;
  let knock0 = { x: 0, y: 0 };
  let dirty = true;
  let raf = 0;
  let last = performance.now();
  let ended = false;

  const keys = { l: false, r: false, u: false, d: false };
  let shift = false;
  let steer: { id: number; x: number; y: number } | null = null;

  const cellOf = (px: number, py: number) => ({
    c: clamp(Math.floor((px - ox) / cell), 0, cols - 1),
    r: clamp(Math.floor((py - oy) / cell), 0, rows - 1),
  });
  const centre = (c: number, r: number) => ({ x: ox + (c + 0.5) * cell, y: oy + (r + 0.5) * cell });
  const reach = () => clamp(cell * 2.9, 140, 215) * (boost > 0 ? BOOST : 1);
  /** The clearing on screen. */
  const roomBox = () => ({ x: ox + rc0 * cell, y: oy + rr0 * cell, w: rw * cell, h: rh * cell });
  /** Where he stands in the clearing: under the words, halfway between them and the wall below. */
  const spot = () => {
    const b = roomBox();
    const lowest = b.y + b.h - WALL / 2 - hh - 6;
    const under = words?.getBoundingClientRect().bottom ?? 0;
    const floor = b.y + b.h - WALL / 2;
    return { x: b.x + b.w / 2, y: under > b.y && under < floor ? Math.min((under + floor) / 2, lowest) : lowest };
  };

  const hits = (px: number, py: number) => {
    for (const w of walls)
      if (px + hw > w.x && px - hw < w.x + w.w && py + hh > w.y && py - hh < w.y + w.h) return w;
    return null;
  };

  /** One axis at a time, stopped flush against whatever is in the way. */
  function move(dx: number, dy: number, wantX: number, wantY: number, dt: number, pace: number) {
    let blockedX = false;
    let blockedY = false;
    const x0 = x;
    const y0 = y;
    if (dx) {
      const w = hits(x + dx, y);
      if (w) {
        x = dx > 0 ? w.x - hw : w.x + w.w + hw;
        blockedX = true;
      } else x += dx;
    }
    if (dy) {
      const w = hits(x, y + dy);
      if (w) {
        y = dy > 0 ? w.y - hh : w.y + w.h + hh;
        blockedY = true;
      } else y += dy;
    }
    // Caught on the end of a wall while heading straight: he slips round it.
    const slip = Math.min(14, cell * 0.24);
    const ease = pace * dt * 0.8;
    if (blockedX && Math.abs(wantY) < 0.35) {
      const ahead = Math.sign(dx) * 2;
      for (let s = 1; s <= slip; s++) {
        const up = !hits(x + ahead, y - s) && !hits(x, y - Math.min(s, ease));
        const down = !hits(x + ahead, y + s) && !hits(x, y + Math.min(s, ease));
        if (up || down) {
          y += (up ? -1 : 1) * Math.min(s, ease);
          break;
        }
      }
    }
    if (blockedY && Math.abs(wantX) < 0.35) {
      const ahead = Math.sign(dy) * 2;
      for (let s = 1; s <= slip; s++) {
        const left = !hits(x - s, y + ahead) && !hits(x - Math.min(s, ease), y);
        const right = !hits(x + s, y + ahead) && !hits(x + Math.min(s, ease), y);
        if (left || right) {
          x += (left ? -1 : 1) * Math.min(s, ease);
          break;
        }
      }
    }
    // Stopped dead on an axis, he carries no speed along it.
    if (blockedX && x === x0) vx = 0;
    if (blockedY && y === y0) vy = 0;
  }

  /** Which way he is being asked to go, as a unit vector or nothing, and whether at a run. */
  function wanted() {
    let wx = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
    let wy = (keys.d ? 1 : 0) - (keys.u ? 1 : 0);
    let run = shift;
    if (!wx && !wy && steer) {
      const dx = steer.x - x;
      const dy = steer.y - y;
      const far = Math.hypot(dx, dy);
      if (far < 10) return { x: 0, y: 0, run: false };
      // Nearly along one axis counts as along it, so a held press runs down a corridor cleanly.
      wx = Math.abs(dx) < Math.abs(dy) * 0.2 ? 0 : dx / far;
      wy = Math.abs(dy) < Math.abs(dx) * 0.2 ? 0 : dy / far;
      // A press held well away from him is a run.
      run = far > Math.max(cell * 2.2, 130);
    }
    const n = Math.hypot(wx, wy);
    return n ? { x: wx / n, y: wy / n, run } : { x: 0, y: 0, run: false };
  }

  function stickerBox() {
    const at = centre(goal.c, goal.r);
    const h = cell * 0.66;
    const w = h * STICKER_RATIO;
    return { x: at.x - w / 2, y: at.y - h / 2, w, h, cx: at.x, cy: at.y };
  }

  /* ── The bugs ─────────────────────────────────────────────────────── */
  const bugs: Bug[] = [];
  /** Steps from every square to the one he is in: what a chasing bug walks down. */
  let toPet = new Int16Array(0);
  let petCell = -1;
  let fromStart = new Int16Array(0);
  /** The squares on the shortest way from where he starts to the sticker. */
  const route = new Set<number>();
  /** How many steps from his start a bug's place has to be, at least. */
  let lairLeast = 5;
  /** Steps from every square to the nearest one outside the clearing: the way out of it. */
  let toOut = new Int16Array(0);

  const bugAt = (c: number, r: number): Bug => ({
    gx: c + 0.5,
    gy: r + 0.5,
    c,
    r,
    pc: c,
    pr: r,
    tc: c,
    tr: r,
    home: { c, r },
    alert: 0,
    look: 0,
  });

  /** Somewhere outside the clearing, well away from him and from the other bugs. Off the way
      to the sticker for choice, and away from `avoid` (where the bugs were last time), so
      that none of them is ever a guard on the one road he has to take. */
  function lair(from: Int16Array, least: number, avoid: { c: number; r: number }[] = []) {
    let best = -1;
    let bestScore = -Infinity;
    for (let k = 0; k < from.length; k++) {
      if (from[k]! < least) continue;
      const c = k % cols;
      const r = Math.floor(k / cols);
      if (inRoom(c, r) || (c === goal.c && r === goal.r)) continue;
      let apart = 99;
      for (const b of bugs) apart = Math.min(apart, Math.hypot(b.home.c - c, b.home.r - r));
      let moved = 99;
      for (const a of avoid) moved = Math.min(moved, Math.hypot(a.c - c, a.r - r));
      const score =
        Math.min(apart, 8) +
        Math.min(from[k]!, 14) * 0.3 +
        Math.min(moved, 6) * 0.8 -
        (route.has(k) ? 4 : 0) +
        Math.random() * 4;
      if (score > bestScore) {
        bestScore = score;
        best = k;
      }
    }
    return best < 0 ? null : { c: best % cols, r: Math.floor(best / cols) };
  }

  /** A clear straight passage between a bug and him, and not too long a one. */
  function sees(b: Bug, pc: number, pr: number) {
    if (b.c !== pc && b.r !== pr) return false;
    const dc = Math.sign(pc - b.c);
    const dr = Math.sign(pr - b.r);
    const n = Math.abs(pc - b.c) + Math.abs(pr - b.r);
    if (n > BUG_SEES) return false;
    for (let i = 0, c = b.c, r = b.r; i < n; i++, c += dc, r += dr) if (!open(c, r, dc, dr)) return false;
    return true;
  }

  /** At the middle of a square: which one next. */
  function choose(b: Bug) {
    const ways = exits(b.c, b.r);
    if (!ways.length) return;
    let next: [number, number];
    if (b.alert > 0 && toPet.length) {
      // After him as far as the clearing's doors, and no further.
      const ranked = ways
        .filter((w) => inRoom(b.c, b.r) || !inRoom(b.c + w[0], b.r + w[1]))
        .map((w) => ({ w, d: toPet[(b.r + w[1]) * cols + b.c + w[0]]! }))
        .filter((o) => o.d >= 0)
        .sort((a, z) => a.d - z.d);
      if (!ranked.length) return;
      // Two after him do not walk in each other's footsteps if there is another way nearly as short.
      const taken = (w: [number, number]) =>
        bugs.some((o) => o !== b && o.alert > 0 && o.tc === b.c + w[0] && o.tr === b.r + w[1]);
      const other = ranked.find((o) => !taken(o.w) && o.d <= ranked[0]!.d + 2);
      next = (taken(ranked[0]!.w) && other ? other : ranked[0]!).w;
    } else if (inRoom(b.c, b.r)) {
      // Nothing to do in the clearing: the shortest way out of it.
      next = ways.slice().sort((a, z) => toOut[(b.r + a[1]) * cols + b.c + a[0]]! - toOut[(b.r + z[1]) * cols + b.c + z[0]]!)[0]!;
    } else {
      // Wandering keeps to the corridors, and does not turn back unless it has to.
      const corridor = ways.filter(([dc, dr]) => !inRoom(b.c + dc, b.r + dr));
      const onward = corridor.filter(([dc, dr]) => b.c + dc !== b.pc || b.r + dr !== b.pr);
      next = pick(onward.length ? onward : corridor.length ? corridor : ways);
    }
    b.tc = b.c + next[0];
    b.tr = b.r + next[1];
    if (next[0]) b.look = next[0] as -1 | 1;
  }

  function stepBugs(dt: number, moved: boolean) {
    const earshot = sprinting ? BUG_HEARS_RUN : BUG_HEARS;
    // In the clearing he is home: nothing out there sees or hears him.
    const home = inRoom(cellOf(x, y).c, cellOf(x, y).r);
    const here = cellOf(x, y);
    const key = here.r * cols + here.c;
    if (key !== petCell) {
      petCell = key;
      toPet = distances([[here.c, here.r]]);
    }
    const pace = speed / cell; // his own, in squares a second
    const chase = pace * (BUG_CHASE + BUG_RAMP * Math.min(1, clock / RAMP_S)) * (coarse ? 0.9 : 1);
    const gxPet = (x - ox) / cell;
    const gyPet = (y - oy) / cell;
    for (const b of bugs) {
      const was = b.alert;
      if (grace <= 0 && !home) {
        const heard = toPet[b.r * cols + b.c]!;
        if (sees(b, here.c, here.r)) b.alert = BUG_KEEPS;
        else if (moved && heard >= 0 && heard <= earshot) b.alert = Math.max(b.alert, BUG_KEEPS * 0.7);
      }
      b.alert = Math.max(0, b.alert - dt);
      // It has just noticed him: if he is behind it, it turns round at once.
      if (was <= 0 && b.alert > 0 && (b.tc !== b.c || b.tr !== b.r)) {
        const onward = toPet[b.tr * cols + b.tc]!;
        const back = toPet[b.r * cols + b.c]!;
        if (back >= 0 && back < onward) [b.pc, b.pr, b.c, b.r, b.tc, b.tr] = [b.tc, b.tr, b.tc, b.tr, b.c, b.r];
      }
      let step = (b.alert > 0 ? chase : pace * BUG_WANDER) * dt;
      // In his square there is nothing between them: straight at him.
      if (b.alert > 0 && Math.floor(b.gx) === here.c && Math.floor(b.gy) === here.r) {
        const d = Math.hypot(gxPet - b.gx, gyPet - b.gy);
        if (d > 0.001) {
          const k = Math.min(1, step / d);
          if (Math.abs(gxPet - b.gx) > 0.02) b.look = gxPet > b.gx ? 1 : -1;
          b.gx += (gxPet - b.gx) * k;
          b.gy += (gyPet - b.gy) * k;
        }
        b.c = b.tc = here.c;
        b.r = b.tr = here.r;
        continue;
      }
      for (let guard = 0; step > 0 && guard < 4; guard++) {
        const tx = b.tc + 0.5;
        const ty = b.tr + 0.5;
        const d = Math.hypot(tx - b.gx, ty - b.gy);
        if (d > step) {
          b.gx += ((tx - b.gx) / d) * step;
          b.gy += ((ty - b.gy) / d) * step;
          break;
        }
        b.gx = tx;
        b.gy = ty;
        step -= d;
        if (b.tc !== b.c || b.tr !== b.r) {
          b.pc = b.c;
          b.pr = b.r;
          b.c = b.tc;
          b.r = b.tr;
        }
        choose(b);
        if (b.tc === b.c && b.tr === b.r) break;
      }
    }
  }

  /* Music, for as long as he is in the dark: it starts with the first key or tap (a browser
     plays nothing before one), gives way to the party's own, and stops as the sticker is
     found, so that the bell for it rings in the quiet. */
  let music: MazeMusic | null = null;
  function tune() {
    const html = document.documentElement;
    const want =
      (phase === "play" || phase === "caught") && !html.hasAttribute("data-party-playing") && !html.hasAttribute("data-sound-off");
    if (want && !music) music = mazeMusic();
    else if (!want && music) {
      music.stop(phase === "found" ? 0.5 : 1.2);
      music = null;
    }
  }
  signal.addEventListener("abort", () => {
    music?.stop(0.4);
    music = null;
  });

  /** How far the nearest bug is, on screen, and whether it is after him. */
  function nearestBug() {
    let best = Infinity;
    let hunting = false;
    for (const b of bugs) {
      const d = Math.hypot(ox + b.gx * cell - x, oy + b.gy * cell - y);
      if (d < best) {
        best = d;
        hunting = b.alert > 0;
      }
    }
    return { d: best, hunting };
  }

  /** He was caught: the bugs are gone from where they were, each to a new place in the maze. */
  function scatterBugs() {
    const was = bugs.splice(0);
    const old = was.map((b) => b.home);
    for (const b of was) {
      const at = lair(fromStart, lairLeast, old) ?? b.home;
      const next = bugAt(at.c, at.r);
      next.hat = b.hat;
      bugs.push(next);
    }
    for (const b of bugs) choose(b);
  }

  /* ── Sprouts ──────────────────────────────────────────────────────── */
  let sprouts: { c: number; r: number; taken: boolean }[] = [];
  function plant() {
    const spots: { c: number; r: number; score: number }[] = [];
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        const d = fromStart[r * cols + c]!;
        if (inRoom(c, r) || d < 4 || (c === goal.c && r === goal.r)) continue;
        // Dead ends first: something for going the wrong way.
        spots.push({ c, r, score: (exits(c, r).length === 1 ? 10 : 0) + Math.random() * 6 });
      }
    spots.sort((a, z) => z.score - a.score);
    const want = clamp(Math.round((cols * rows - rw * rh) / 30), 2, 4);
    sprouts = [];
    for (const s of spots) {
      if (sprouts.length >= want) break;
      if (sprouts.some((o) => Math.hypot(o.c - s.c, o.r - s.r) < 3.5)) continue;
      sprouts.push({ c: s.c, r: s.r, taken: false });
    }
  }

  /* ── A frame ──────────────────────────────────────────────────────── */
  function step(dt: number, now: number) {
    tune();
    const lightWas = light;
    if (reduce) light = lightTo;
    else light += (lightTo - light) * Math.min(1, dt * (phase === "found" ? 3.2 : 7));
    if (Math.abs(light - lightWas) > 0.05) dirty = true;
    if (flood !== floodTo) {
      flood = reduce || Math.abs(floodTo - flood) < 0.004 ? floodTo : flood + (floodTo - flood) * Math.min(1, dt * 5);
      dirty = true;
    }

    if (phase === "found") {
      // A beat for the find itself, then the paper opens out from where he stands.
      if (carrying && now - phaseAt > 400) unfold();
      else if (!carrying && now - phaseAt > 2000) again(now);
      return;
    }
    if (phase === "open") return;
    if (phase === "free") {
      // No walls, no bugs, no dark: he goes where he is sent, as far as the edges of the screen.
      const want = wanted();
      sprinting = want.run;
      const pace = speed * (sprinting ? SPRINT : 1);
      const k = reduce ? 1 : Math.min(1, dt * 14);
      vx += (want.x * pace - vx) * k;
      vy += (want.y * pace - vy) * k;
      if (Math.abs(vx) < 1 && !want.x) vx = 0;
      if (Math.abs(vy) < 1 && !want.y) vy = 0;
      const x0 = x;
      const y0 = y;
      ({ x, y } = kept(x + vx * dt, y + vy * dt));
      const moved = Math.abs(x - x0) > 0.01 || Math.abs(y - y0) > 0.01;
      if (moved && Math.abs(x - x0) > 0.2) facing = x > x0 ? 1 : -1;
      if (moved || walking) p!.stand(x, y + petH / 2, moved ? facing : 0, sprinting);
      walking = moved;
      return;
    }
    if (phase === "caught") {
      // Dizzy where he stands, then swept back to the clearing.
      const t = now - phaseAt;
      const wait = dazed ? 500 : 0;
      const back = spot();
      const k = reduce ? (t > wait ? 1 : 0) : clamp((t - wait) / 450, 0, 1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      x = knock0.x + (back.x - knock0.x) * e;
      y = knock0.y + (back.y - knock0.y) * e;
      p!.stand(x, y + petH / 2, 0);
      dirty = true;
      if (t > wait + 450 + (dazed ? 300 : 0)) {
        phase = "play";
        phaseAt = now;
        grace = GRACE_S;
        p!.face("normal");
        lightTo = reach();
      }
      return;
    }
    if (phase !== "play") return;
    clock += dt;
    grace = Math.max(0, grace - dt);
    if (boost > 0) {
      boost = Math.max(0, boost - dt);
      lightTo = reach();
    }

    const want = wanted();
    sprinting = want.run && !winded && breath > 0;
    const pace = speed * (sprinting ? SPRINT : 1);
    const k = reduce ? 1 : Math.min(1, dt * 14);
    vx += (want.x * pace - vx) * k;
    vy += (want.y * pace - vy) * k;
    if (Math.abs(vx) < 1 && !want.x) vx = 0;
    if (Math.abs(vy) < 1 && !want.y) vy = 0;
    const x0 = x;
    const y0 = y;
    if (vx || vy) move(vx * dt, vy * dt, want.x, want.y, dt, pace);
    const moved = Math.abs(x - x0) > 0.01 || Math.abs(y - y0) > 0.01;
    if (moved) {
      // Landing on the page is not playing: walking him into the maze is.
      played("maze");
      walked += dt;
      if (Math.abs(x - x0) > 0.2) facing = x > x0 ? 1 : -1;
    }
    if (moved || walking) p!.stand(x, y + petH / 2, moved ? facing : 0, sprinting);
    walking = moved;
    // Running spends his breath; anything else gives it back.
    if (sprinting && moved) {
      breath = Math.max(0, breath - dt / BREATH_S);
      if (!breath) winded = true;
    } else if (breath < 1) {
      breath = Math.min(1, breath + dt / RECOVER_S);
      if (breath >= SECOND_WIND) winded = false;
    }

    // What his light falls on is remembered.
    const near = light * 0.74;
    for (const w of walls) {
      if (w.home || known.has(w.key)) continue;
      const dx = Math.max(w.x - x, 0, x - (w.x + w.w));
      const dy = Math.max(w.y - y, 0, y - (w.y + w.h));
      if (dx * dx + dy * dy < near * near) known.add(w.key);
    }

    // A third bug comes looking, in a maze with the room for it.
    if (bugs.length === 2 && clock > LATE_BUG_S && cols * rows - rw * rh >= 80) {
      const at = lair(toPet.length ? toPet : fromStart, 8);
      if (at) {
        bugs.push(bugAt(at.c, at.r));
        choose(bugs[2]!);
      }
    }
    stepBugs(dt, moved);
    dirty = true; // the bugs never stand still

    const bug = nearestBug();
    // One after him is heard in the music from two lights off, and more the nearer it gets.
    music?.chase(bug.hunting ? 1 - bug.d / (light * 2) : 0);
    if (bug.d < light * 0.8 && !saidBugs) {
      saidBugs = true;
      saidAt = walked;
      p!.say(BUG_SEEN, 1800);
    } else if (bug.hunting && bug.d < light && clock - warnedAt > 7) {
      warnedAt = clock;
      saidAt = walked;
      p!.say(pick(CHASED), 1400);
    }
    // One close by and after him can be heard before it is seen.
    if (bug.hunting && bug.d < light * 1.5 && clock - cuedAt > 1.3) {
      cuedAt = clock;
      play("skitter");
    }

    for (const s of sprouts) {
      if (s.taken) continue;
      const at = centre(s.c, s.r);
      if (Math.abs(at.x - x) < hw + cell * 0.14 && Math.abs(at.y - y) < hh + cell * 0.14) {
        s.taken = true;
        boost = BOOST_S;
        lightTo = reach();
        play("lamp");
        if (!saidSprout) {
          saidSprout = true;
          saidAt = walked;
          p!.say(pick(SPROUT), 1600);
        }
      }
    }

    const s = stickerBox();
    const toSticker = Math.hypot(s.cx - x, s.cy - y);
    if (!saidNear && toSticker < light * 0.62) {
      saidNear = true;
      saidAt = walked;
      p!.say(NEAR, 1800);
    } else if (moved && walked - saidAt > WANDER_EVERY) {
      saidAt = walked;
      p!.say(pick(WANDER), 2200);
    }
    if (x + hw > s.x && x - hw < s.x + s.w && y + hh > s.y && y - hh < s.y + s.h) return found(now);

    if (grace <= 0 && !inRoom(cellOf(x, y).c, cellOf(x, y).r)) {
      const half = cell * 0.22;
      for (const b of bugs) {
        const bx = ox + b.gx * cell;
        const by = oy + b.gy * cell;
        if (Math.abs(bx - x) < (hw + half) * 0.8 && Math.abs(by - y) < (hh + half) * 0.8) return caught(now);
      }
    }
  }

  function caught(now: number) {
    phase = "caught";
    phaseAt = now;
    music?.chase(0);
    dazed = true;
    catches++;
    vx = vy = 0;
    letGo();
    walking = false;
    knock0 = { x, y };
    // What a sprout gave him is his to keep: the light dips while he is dizzy, and the time
    // left on it only runs while he is on his feet.
    lightTo = reach() * 0.6;
    // He starts over with all his breath.
    breath = 1;
    winded = sprinting = false;
    scatterBugs();
    p!.stand(x, y + petH / 2, 0);
    p!.face("dizzy");
    p!.say(pick(CAUGHT), 1700);
    play("hurt");
    if (live) live.textContent = "A bug caught him. Back at the start.";
  }

  function found(now: number) {
    phase = "found";
    phaseAt = now;
    vx = vy = 0;
    steer = null;
    p!.stand(x, y + petH / 2, 0);
    p!.face("happy");
    p!.say(pick(FOUND), 1800);
    // A sticker newly found rings its own bell, and he picks it up to take it to the card.
    // One he already has stays where it is.
    carrying = findSticker("maze");
    if (carrying) {
      p!.carry(STICKER_ART);
      if (live) live.textContent = "Sticker found. The button on this page now goes to the Sticker Club.";
      return;
    }
    play("chime");
    if (live) live.textContent = "Sticker found.";
    lightTo = Math.hypot(window.innerWidth, window.innerHeight) * 1.1;
    floodTo = 1;
    dirty = true;
  }

  /** A point kept on the screen: under the header with room for what he holds up, and a
      margin in from the other edges. */
  function kept(px: number, py: number) {
    const area = stage();
    return {
      x: clamp(px, area.left + hw, Math.max(area.left + hw, area.right - hw)),
      y: clamp(py, area.top + hh + petH, Math.max(area.top + hh + petH, area.bottom - hh)),
    };
  }

  /** The page as it is once the sticker is found: paper, the maze gone, the words and the
      button for the Sticker Club. The pet and the header follow the page (404.astro, Pet.astro).
      He stays where he found it, and from here on walks free. */
  function turn() {
    over = true;
    phase = "free";
    document.querySelector('main[data-page="404"]')?.setAttribute("data-found", "");
    // The browser's own bars turn with the page.
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", token("--color-paper") || "#ffffff");
    root!.hidden = true;
    const note = document.querySelector<HTMLElement>("[data-lost-note]");
    if (note?.dataset.found) note.textContent = note.dataset.found;
    const back = document.querySelector<HTMLAnchorElement>("[data-lost-back]");
    if (back?.dataset.found) back.textContent = back.dataset.found;
    if (back?.dataset.foundHref) back.href = back.dataset.foundHref;
  }

  /** A new sticker found: paper opens out in a circle from where he stands until it has the
      whole screen, the header included, and the page under it is the one turn() leaves. The
      browser draws the two pages; only the circle is ours. Where it cannot, or motion is to
      be spared, the page just changes. */
  function unfold() {
    phase = "open";
    const html = document.documentElement;
    const cx = x;
    const cy = y;
    const r = Math.max(
      Math.hypot(cx, cy),
      Math.hypot(window.innerWidth - cx, cy),
      Math.hypot(cx, window.innerHeight - cy),
      Math.hypot(window.innerWidth - cx, window.innerHeight - cy),
    );
    if (reduce || typeof document.startViewTransition !== "function") return turn();
    // Unhurried: it gathers round him first, then takes the screen.
    const ms = clamp(r * 1.7, 1400, 2000);
    html.setAttribute("data-lost-reveal", "");
    const change = document.startViewTransition(turn);
    change.ready
      .then(() => {
        html.animate(
          { clipPath: [`circle(0px at ${cx}px ${cy}px)`, `circle(${Math.ceil(r)}px at ${cx}px ${cy}px)`] },
          {
            duration: ms,
            easing: token("--ease-in-out") || "ease-in-out",
            fill: "both",
            pseudoElement: "::view-transition-new(root)",
          },
        );
      })
      // No picture to open (the tab is out of sight, say): the page changes all the same.
      .catch(() => {});
    change.finished.finally(() => html.removeAttribute("data-lost-reveal"));
  }

  /** He had that one already: the dark comes back over a new maze, and he is walked home to start on it. */
  function again(now: number) {
    knock0 = { x, y };
    build();
    phase = "caught";
    phaseAt = now;
    dazed = false;
    floodTo = 0;
    lightTo = reach();
    p!.face("normal");
    p!.say(pick(AGAIN), 2000);
    if (live) live.textContent = "A new maze, with another sticker in it.";
  }

  /* ── Drawing ──────────────────────────────────────────────────────── */
  let dpr = 1;
  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas!.width = Math.round(window.innerWidth * dpr);
    canvas!.height = Math.round(window.innerHeight * dpr);
    dirty = true;
  }

  /** Square pixels, `u` on a side, from a grid whose top-left is at (left, top). */
  const px = (c: CanvasRenderingContext2D, left: number, top: number, u: number, col: number, row: number, w = 1, h = 1) =>
    c.fillRect(Math.round(left + col * u), Math.round(top + row * u), Math.ceil(w * u), Math.ceil(h * u));

  function drawBug(c: CanvasRenderingContext2D, b: Bug, eyesOnly: boolean, alpha: number) {
    const u = Math.max(2, Math.round(cell / 20));
    const party = document.documentElement.hasAttribute("data-party");
    const hop = party && !reduce && performance.now() - beatAt < 130 ? 2 * u : 0;
    const left = ox + b.gx * cell - 4.5 * u;
    const top = oy + b.gy * cell - 4 * u - hop;
    c.globalAlpha = alpha;
    if (!eyesOnly) {
      c.fillStyle = bugColour;
      px(c, left, top, u, ...BUG_BODY);
      for (const [col, row] of BUG_FEELERS) px(c, left, top, u, col, row);
      // Legs step as it goes, quicker when it is after him.
      const legs = BUG_LEGS[Math.floor(clock * (b.alert > 0 ? 9 : 5)) % 2]!;
      for (const [col, row] of legs) px(c, left, top, u, col, row);
      if (party) {
        b.hat ??= hatNo++ % BUG_HATS.length;
        for (const [col, up, w, colour] of BUG_HATS[b.hat]!) {
          c.fillStyle = colour;
          px(c, left, top, u, BUG_MID + col, BUG_BACK - up, w);
        }
      }
      c.fillStyle = ink;
    } else c.fillStyle = paper;
    for (const [col, row] of BUG_EYES) px(c, left + b.look * u * 0.5, top, u, col, row);
    c.globalAlpha = 1;
  }

  function draw() {
    if (over) return;
    const c = ctx!;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const room = roomBox();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    // The page under the canvas is the ink, and its words show through in the clearing.
    c.clearRect(0, 0, vw, vh);

    const R = light;
    const dim = 1 - flood;
    if (R > 1) {
      c.save();
      c.beginPath();
      c.arc(x, y, R, 0, Math.PI * 2);
      c.clip();
      // The light itself: the ink lifted a little, most where he stands.
      if (dim > 0.001) {
        const glow = c.createRadialGradient(x, y, 0, x, y, R);
        glow.addColorStop(0, withAlpha(paper, 0.13 * dim));
        glow.addColorStop(0.55, withAlpha(paper, 0.06 * dim));
        glow.addColorStop(0.92, withAlpha(paper, 0));
        glow.addColorStop(1, withAlpha(paper, 0));
        c.fillStyle = glow;
        c.fillRect(x - R - 2, y - R - 2, R * 2 + 4, R * 2 + 4);
      }
      // The clearing is plain as it is: nothing in it is drawn here, or dimmed.
      c.beginPath();
      c.rect(0, 0, vw, vh);
      c.rect(room.x, room.y, room.w, room.h);
      c.clip("evenodd");
      c.fillStyle = paper;
      for (const w of walls) {
        if (w.home || w.x > x + R || w.x + w.w < x - R || w.y > y + R || w.y + w.h < y - R) continue;
        c.fillRect(w.x, w.y, w.w, w.h);
      }
      const u = Math.max(2, Math.round(cell / 18));
      for (const s of sprouts) {
        if (s.taken) continue;
        const at = centre(s.c, s.r);
        if (Math.hypot(at.x - x, at.y - y) > R + cell) continue;
        const left = at.x - 3.5 * u;
        const top = at.y - 2.5 * u;
        c.fillStyle = leaf;
        for (const part of SPROUT_LEAF) px(c, left, top, u, ...part);
        c.fillStyle = stem;
        px(c, left, top, u, ...SPROUT_STEM);
      }
      const s = stickerBox();
      if (!carrying && art?.complete && art.naturalWidth && Math.hypot(s.cx - x, s.cy - y) < R + s.h) {
        c.save();
        c.translate(s.cx, s.cy);
        c.rotate(STICKER_TILT);
        c.drawImage(art, -s.w / 2, -s.h / 2, s.w, s.h);
        c.restore();
      }
      for (const b of bugs) if (Math.hypot(ox + b.gx * cell - x, oy + b.gy * cell - y) < R + cell) drawBug(c, b, false, 1);
      // All of it dims away to the ink at the edge. Found, the dark lifts off the whole maze.
      if (dim > 0.001) {
        const g = c.createRadialGradient(x, y, 0, x, y, R);
        g.addColorStop(0, withAlpha(ink, 0));
        g.addColorStop(0.42, withAlpha(ink, 0));
        g.addColorStop(0.6, withAlpha(ink, 0.3 * dim));
        g.addColorStop(0.76, withAlpha(ink, 0.68 * dim));
        g.addColorStop(0.88, withAlpha(ink, 0.92 * dim));
        // Fully dark a little inside the rim, so the edge of the circle itself never shows.
        g.addColorStop(0.94, withAlpha(ink, dim));
        g.addColorStop(1, withAlpha(ink, dim));
        c.fillStyle = g;
        c.fillRect(x - R - 2, y - R - 2, R * 2 + 4, R * 2 + 4);
      }
      c.restore();
    }

    if (dim > 0.001) {
      // Outside his light the maze is only just there, and a little clearer where he has been.
      c.fillStyle = withAlpha(paper, UNSEEN * dim);
      for (const w of walls) if (!w.home && !known.has(w.key)) c.fillRect(w.x, w.y, w.w, w.h);
      c.fillStyle = withAlpha(paper, SEEN * dim);
      for (const w of walls) if (!w.home && known.has(w.key)) c.fillRect(w.x, w.y, w.w, w.h);
    }
    // The clearing's own walls, doors and all, are always there to head back to.
    c.fillStyle = paper;
    for (const w of walls) if (w.home) c.fillRect(w.x, w.y, w.w, w.h);
    // A bug that has come into the clearing is in plain sight.
    for (const b of bugs) if (inRoom(Math.floor(b.gx), Math.floor(b.gy))) drawBug(c, b, false, 1);
    if (dim > 0.001) {
      // And out past the light, a bug close by is two eyes.
      const span = cell * 3.4;
      for (const b of bugs) {
        if (inRoom(Math.floor(b.gx), Math.floor(b.gy))) continue;
        const d = Math.hypot(ox + b.gx * cell - x, oy + b.gy * cell - y);
        if (d > R * 0.86 && d < R + span) drawBug(c, b, true, clamp(1 - (d - R) / span, 0, 1) * dim);
      }
    }
    // His breath, under his feet, while any of it is spent.
    if (breath < 0.999 && phase === "play") {
      const w = 24;
      const left = Math.round(x - w / 2);
      const top = Math.round(y + petH / 2 + 5);
      c.fillStyle = withAlpha(paper, 0.25);
      c.fillRect(left, top, w, 2);
      c.fillStyle = withAlpha(paper, winded ? 0.5 : 1);
      c.fillRect(left, top, Math.round(w * breath), 2);
    }
  }

  function frame(now: number) {
    raf = 0;
    if (ended) return;
    const dt = clamp((now - last) / 1000, 0.001, 0.034);
    last = now;
    step(dt, now);
    if (ended) return;
    if (dirty) {
      dirty = false;
      draw();
    }
    raf = requestAnimationFrame(frame);
  }
  const wake = () => {
    if (raf || ended || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  /* ── Input ────────────────────────────────────────────────────────── */
  const KEYS: Record<string, keyof typeof keys> = {
    ArrowLeft: "l",
    ArrowRight: "r",
    ArrowUp: "u",
    ArrowDown: "d",
    a: "l",
    d: "r",
    w: "u",
    s: "d",
  };
  const FIELDS = "input, textarea, select, [contenteditable]";
  window.addEventListener(
    "keydown",
    (e) => {
      shift = e.shiftKey;
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest?.(FIELDS)) return;
      const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (!k) return;
      // The arrows walk him: they do not move the page. Tab and the rest are left alone.
      e.preventDefault();
      if (phase === "play" || phase === "free") keys[k] = true;
    },
    { signal },
  );
  window.addEventListener(
    "keyup",
    (e) => {
      shift = e.shiftKey;
      const k = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
      if (k) keys[k] = false;
    },
    { signal },
  );
  function letGo() {
    keys.l = keys.r = keys.u = keys.d = false;
    shift = false;
    steer = null;
  }
  window.addEventListener("blur", letGo, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      letGo();
      if (!document.hidden) wake();
    },
    { signal },
  );

  // A press held on the page (not on the header, a link or a button) walks him toward it.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (steer || e.button !== 0 || (phase !== "play" && phase !== "free")) return;
      const t = e.target as Element;
      const onPage = t === document.documentElement || t === document.body || !!t.closest?.(".page");
      if (!onPage || t.closest("a, button, label, " + FIELDS)) return;
      steer = { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    { signal },
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (steer && e.pointerId === steer.id) {
        steer.x = e.clientX;
        steer.y = e.clientY;
      }
    },
    { signal },
  );
  const lift = (e: PointerEvent) => {
    if (steer && e.pointerId === steer.id) steer = null;
  };
  for (const type of ["pointerup", "pointercancel"] as const) window.addEventListener(type, lift, { signal });
  // A finger held still to steer is not asking for a menu.
  document.addEventListener("contextmenu", (e) => steer && e.preventDefault(), { signal });

  /** The screen changed. The same maze is laid out again around the words and he keeps his
      place in it, unless it no longer suits the screen: then a new one is built. */
  const relay = () => {
    if (over) {
      // No maze to lay out again: he is only kept on the screen.
      ({ x, y } = kept(x, y));
      p.stand(x, y + petH / 2, 0);
      return;
    }
    const to = planned();
    const area = stage();
    const a = anchor();
    const gx = (x - ox) / cell;
    const gy = (y - oy) / cell;
    const kx = (knock0.x - ox) / cell;
    const ky = (knock0.y - oy) / cell;
    size();
    fit();
    const holds = rw * cell >= a.w + 8 && rh * cell >= a.h + 8;
    const within =
      ox >= area.left - 1 && ox + cols * cell <= area.right + 1 && oy >= area.top - 1 && oy + rows * cell <= area.bottom + 1;
    const outgrown = to.cols >= cols + 2 || to.rows >= rows + 2;
    if (!holds || !within || outgrown) {
      // Whatever was going on, it starts over from the clearing.
      build();
      ({ x, y } = spot());
      if (phase === "caught") phase = "play";
      if (phase === "play") lightTo = reach();
      p.face("normal");
    } else {
      x = ox + gx * cell;
      y = oy + gy * cell;
      knock0 = { x: ox + kx * cell, y: oy + ky * cell };
      const at = cellOf(x, y);
      if (hits(x, y)) ({ x, y } = centre(at.c, at.r));
      speed = clamp(cell * 3.4, 150, 250);
      if (phase === "play") lightTo = reach();
    }
    vx = vy = 0;
    if (phase !== "leave") p.stand(x, y + petH / 2, 0);
  };
  window.addEventListener("resize", relay, { signal });
  window.addEventListener("scroll", relay, { signal, passive: true });

  /* ── A maze ───────────────────────────────────────────────────────── */
  /** A new maze for this screen, with everything in it where it starts. He is not moved. */
  function build() {
    plan();
    carve();
    fit();
    known.clear();
    speed = clamp(cell * 3.4, 150, 250);
    const s = spot();
    start = cellOf(s.x, s.y);
    fromStart = distances([[start.c, start.r]]);
    const ground: [number, number][] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!inRoom(c, r)) ground.push([c, r]);
    toOut = distances(ground);
    goal = hide(fromStart);
    plant();
    bugs.length = 0;
    petCell = -1;
    toPet = new Int16Array(0);
    // The way to the sticker, walked back from it a step at a time.
    route.clear();
    for (let c = goal.c, r = goal.r, d = fromStart[r * cols + c]!; d > 0; d--) {
      route.add(r * cols + c);
      const back = exits(c, r).find(([dc, dr]) => fromStart[(r + dr) * cols + c + dc] === d - 1);
      if (!back) break;
      c += back[0];
      r += back[1];
    }
    const far = Math.max(...fromStart);
    lairLeast = Math.max(5, Math.round(far * 0.4));
    for (let i = 0; i < (ground.length < 50 ? 1 : 2); i++) {
      const at = lair(fromStart, lairLeast);
      if (at) bugs.push(bugAt(at.c, at.r));
    }
    for (const b of bugs) choose(b);
    clock = walked = saidAt = 0;
    warnedAt = cuedAt = -10;
    saidNear = false;
    grace = GRACE_S;
    boost = 0;
    breath = 1;
    winded = sprinting = carrying = false;
    letGo();
    dirty = true;
  }

  if (import.meta.env.DEV) {
    // For looking at a game in progress from the console while developing.
    (window as unknown as { __maze?: unknown }).__maze = () => ({
      phase,
      catches,
      cell,
      cols,
      rows,
      origin: { x: ox, y: oy },
      room: { c: rc0, r: rr0, w: rw, h: rh },
      pet: { x, y, ...cellOf(x, y) },
      goal,
      light,
      boost,
      breath,
      sprinting,
      bugs,
      sprouts,
      exits,
      steps: (c: number, r: number) => distances([[c, r]]),
      route: [...route],
      /** Has a bug catch him where he stands. */
      catch: () => phase === "play" && caught(performance.now()),
      /** Finds the sticker where he stands, to look at what follows. */
      find: () => phase === "play" && found(performance.now()),
    });
  }

  art.addEventListener("load", () => (dirty = true), { signal });
  build();
  size();
  p.setMode("maze");
  p.face("normal");
  ({ x, y } = spot());
  p.stand(x, y + petH / 2, 0);
  light = lightTo = reach();
  root.setAttribute("data-on", "");
  if (live)
    live.textContent =
      "This page is a maze. Use the arrow keys to walk through it and find the sticker; hold Shift to run. Keep away from the bugs.";
  // Once he is settled, he says what there is to look for.
  window.setTimeout(() => !ended && phase === "play" && p.say(HINT, 3600), 700);
  draw();
  wake();

  // The maze goes with its page. The pet finds his own way on the next one (Pet.astro, arrive()).
  document.addEventListener("astro:before-swap", teardown, { signal });
  document.addEventListener("party:beat", onBeat, { signal });
  function teardown() {
    if (ended) return;
    ended = true;
    phase = "leave";
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    abort.abort();
    release("maze");
  }

  /* He has the sticker, and the page is on its way to the Sticker Club (by the button here, or
     any other link to it): the page there is told he is bringing it in himself. */
  document.addEventListener(
    "astro:before-preparation",
    (e) => {
      const to = (e as Event & { to?: URL }).to;
      if (!over || !carrying || to?.pathname.replace(/\/$/, "") !== "/sticker-club") return;
      try {
        sessionStorage.setItem(CARRY_KEY, JSON.stringify({ id: "maze", at: Date.now() }));
      } catch {
        /* No storage: the page shows the sticker as it would any new one. */
      }
    },
    { signal },
  );

  return true;
}
