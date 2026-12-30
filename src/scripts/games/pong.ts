/*
  Sprout pong — the pet is thrown hard at the side of the screen and comes back
  as the ball: legs in, a square that spins. The side he hit belongs to the
  wall, which plays by itself; the other paddle is the visitor's, a slider that
  follows the pointer, a finger, or the arrow keys. First to three.

  Everything runs on one clock that only advances in the frame loop, in fixed
  steps of 1/120s, so a fast ball never passes through a paddle and the game
  simply holds still while the tab is hidden.

  The pet is driven through `window.pet` (src/lib/pet-api.ts): setMode("pong")
  and ball(). The layer and its styles are in src/components/games/Games.astro.
*/
import { findSticker } from "../../lib/club";
import { play } from "../../lib/sound";
import { petLine, petLines } from "../../lib/pet-lines";
import { announceGameOver, claim, pet, played, reducedMotion, release, setQuit, token } from "./session";

type Side = "left" | "right";
const other = (s: Side): Side => (s === "left" ? "right" : "left");

/** The sticker a win would award. None yet: set an id here and it is found on the first win. */

const WIN = 3;
/** Seconds of physics per step. */
const STEP = 1 / 120;
/** The steepest he ever leaves a paddle, and the steepest he may fly at all. */
const MAX_ANGLE = (55 * Math.PI) / 180;
const MAX_FLIGHT = (65 * Math.PI) / 180;
/** Each paddle hit is this much faster than the last, up to a cap. */
const SPEED_UP = 1.07;
/** And each point played starts a little faster than the one before. */
const POINT_UP = 0.07;
/** How quickly he is drawn to the middle of the court after coming off the wall. */
const ENTER = 5.5;
const MAX_SPIN = 30; // rad/s
/** How strongly spin bends his flight (radians of turn per second, per rad/s of spin). */
const CURVE = 0.0042;
/** Spin fades in the air. */
const SPIN_FADE = 0.4;
/** The player's paddle: a critically damped spring to where the pointer is. */
const FOLLOW = 42;
const KEY_SPEED = 900; // px/s while an arrow key is held
const POINT_PAUSE = 0.7;
const SERVE_HOLD = 0.45;
/** He speaks at most this often, seconds. */
const SAY_EVERY = 3;

const START = ["sprout pong!!", "not the wall—", "oh. we're doing this"];
const RALLY = petLines("pong-rally");
const WON_POINT = petLines("pong-won-point");
const LOST_POINT = petLines("pong-lost-point");
const WON_GAME = petLines("pong-won-game");
const LOST_GAME = petLines("pong-lost-game");

const pick = <T,>(list: T[]) => list[Math.floor(Math.random() * list.length)]!;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function startPong(hit: { side: Side; y: number; speed: number; vy?: number }) {
  const root = document.querySelector<HTMLElement>("[data-pong]");
  const p = pet();
  if (!root || !p) return;
  if (!claim("pong", () => {})) return;
  played("pong");

  const find = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const paddleEls: Record<Side, HTMLElement> = {
    left: find('[data-pong-paddle="left"]'),
    right: find('[data-pong-paddle="right"]'),
  };
  const scoreEls: Record<Side, HTMLElement> = {
    left: find('[data-pong-score="left"]'),
    right: find('[data-pong-score="right"]'),
  };
  const whoEls: Record<Side, HTMLElement> = {
    left: find('[data-pong-who="left"]'),
    right: find('[data-pong-who="right"]'),
  };
  const hud = find("[data-pong-hud]");
  const live = find("[data-pong-live]");
  const quitButton = find<HTMLButtonElement>("[data-pong-quit]");
  const end = find("[data-pong-end]");
  const endTitle = find("[data-pong-end-title]");
  const endNote = find("[data-pong-end-note]");
  const againButton = find<HTMLButtonElement>("[data-pong-again]");
  const closeButton = find<HTMLButtonElement>("[data-pong-close]");

  /** The wall plays the side he was thrown at; the visitor has the other. */
  const cpu: Side = hit.side;
  const you: Side = other(cpu);
  const calm = reducedMotion();

  /* ── The court, measured on start and on resize ──────────────────── */
  let W = 0;
  let H = 0;
  let top = 0;
  let pw = 8;
  let ph = 96;
  let r = 16; // half his side
  let face: Record<Side, number> = { left: 0, right: 0 };
  let serveSpeed = 0;
  let maxSpeed = 0;
  let cpuMax = 0;

  function measure() {
    W = document.documentElement.clientWidth;
    H = window.innerHeight;
    top = hud.getBoundingClientRect().bottom;
    const pad = parseFloat(token("--page-pad")) || 24;
    pw = parseFloat(token("--space-2")) || 8;
    // A paddle about a seventh of the court, on the 8 grid.
    ph = clamp(Math.round(((H - top) * 0.14) / 8) * 8, 64, 96);
    r = (p!.rect().width || 32) / 2;
    face = { left: pad + pw, right: W - pad - pw };
    serveSpeed = clamp(W * 0.5, 300, 640);
    // Never so fast that a narrow court leaves no time to react.
    maxSpeed = Math.min(serveSpeed * 2.1, Math.max(serveSpeed * 1.4, W / 0.7));
    // The wall can just cross its side in the time a served ball crosses the court,
    // whatever the court's shape; as he speeds up, it falls behind.
    cpuMax = clamp(((H - top) * serveSpeed) / W, serveSpeed * 0.5, serveSpeed * 2.2);
    root!.style.setProperty("--pong-top", `${top}px`);
    for (const s of ["left", "right"] as const) {
      paddleEls[s].style.height = `${ph}px`;
      pad_[s].y = clamp(pad_[s].y || (top + H) / 2, top + ph / 2, H - ph / 2);
    }
    target = clamp(target || (top + H) / 2, top + ph / 2, H - ph / 2);
  }

  /* ── State ───────────────────────────────────────────────────────── */
  const pad_: Record<Side, { y: number; v: number; nudge: number }> = {
    left: { y: 0, v: 0, nudge: 0 },
    right: { y: 0, v: 0, nudge: 0 },
  };
  const score: Record<Side, number> = { left: 0, right: 0 };
  /** Where the visitor wants their paddle. */
  let target = 0;
  const keys = { up: false, down: false };

  const ball = { x: 0, y: 0, vx: 0, vy: 0, spin: 0, turn: 0 };
  let speed = 0;
  let rally = 0;

  let phase: "enter" | "hold" | "play" | "point" | "over" = "hold";
  /** Coming off the wall he was thrown at: how fast he is still moving and turning. */
  const entry = { vx: 0, vy: 0, turnV: 0, turnTo: 0 };
  /** Who lost the last point: the next serve goes to them. */
  let loser: Side = you;
  /** Seconds left in a hold or a pause. */
  let wait = 0;
  /** The first serve is the visitor's: he stays put until they have moved their paddle. */
  let awaiting = false;
  let awaitFrom = 0;
  let stop = 0;
  let clock = 0;
  let saidAt = -SAY_EVERY;

  /** The wall's aim: where it thinks he will arrive, read a moment late and a little wrong. */
  let aim = 0;
  let aimIn = 0;
  let aimOff = 0;

  let running = false;
  let over = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let announced = false;
  let returnFocus: HTMLElement | null = null;
  let ariaAt = 0;

  function say(lines: string[], force = false) {
    if (!force && clock - saidAt < SAY_EVERY) return;
    saidAt = clock;
    p!.say(pick(lines), 1600);
  }

  /* ── Serving ─────────────────────────────────────────────────────── */
  function serve(to: Side, from?: { x: number; y: number }, gentle = false) {
    speed = serveSpeed * (gentle ? 0.8 : 1) * (1 + POINT_UP * (score.left + score.right));
    const a = (Math.random() * 2 - 1) * (gentle ? 0.26 : 0.38);
    const dir = to === "left" ? -1 : 1;
    ball.x = from?.x ?? W / 2;
    ball.y = from?.y ?? (top + H) / 2;
    ball.vx = dir * speed * Math.cos(a);
    ball.vy = speed * Math.sin(a);
    ball.spin = 0;
    ball.turn = 0;
    rally = 0;
    phase = "hold";
    wait = SERVE_HOLD;
    newAim();
  }

  /** Where a straight flight from here meets a paddle's face, folding off the top and bottom. */
  function landing(side: Side) {
    const plane = side === "left" ? face.left + r : face.right - r;
    if (!ball.vx || Math.sign(plane - ball.x) !== Math.sign(ball.vx)) return (top + H) / 2;
    const t = (plane - ball.x) / ball.vx;
    const lo = top + r;
    const span = H - r - lo;
    if (span <= 0) return lo;
    let rel = (ball.y + ball.vy * t - lo) % (2 * span);
    if (rel < 0) rel += 2 * span;
    return lo + (rel > span ? 2 * span - rel : rel);
  }

  function newAim() {
    // It needs a moment to read him, and reads a fast ball worse.
    aimIn = 0.16 + Math.random() * 0.1;
    const wide = 14 + speed * 0.075;
    aimOff = (Math.random() + Math.random() + Math.random() - 1.5) * wide * 1.4;
  }

  /* ── One step of the world ───────────────────────────────────────── */
  function stepPaddles(h: number) {
    // Yours: a tight spring to the pointer, or pushed by the keys.
    if (keys.up !== keys.down) target += (keys.down ? 1 : -1) * KEY_SPEED * h;
    target = clamp(target, top + ph / 2, H - ph / 2);
    const mine = pad_[you];
    mine.v += (FOLLOW * FOLLOW * (target - mine.y) - 2 * FOLLOW * mine.v) * h;
    mine.y += mine.v * h;

    // The wall's: towards its aim while he is coming, back to the middle while he is leaving.
    const wall = pad_[cpu];
    const coming = phase === "play" && Math.sign(ball.vx) === (cpu === "left" ? -1 : 1);
    if (coming) {
      aimIn -= h;
      if (aimIn <= 0) aim = landing(cpu) + aimOff;
    } else {
      aim += ((top + H) / 2 - aim) * Math.min(1, 1.6 * h);
    }
    const limit = coming ? cpuMax : cpuMax * 0.6;
    const want = clamp((aim - wall.y) * 9, -limit, limit);
    wall.v += (want - wall.v) * Math.min(1, 14 * h);
    wall.y += wall.v * h;

    for (const s of ["left", "right"] as const) {
      const pd = pad_[s];
      const y = clamp(pd.y, top + ph / 2, H - ph / 2);
      if (y !== pd.y) {
        pd.y = y;
        pd.v = 0;
      }
      pd.nudge *= Math.max(0, 1 - 14 * h);
    }
  }

  /** Keeps his flight from going steeper than MAX_FLIGHT, at the same speed and heading. */
  function level() {
    const v = Math.hypot(ball.vx, ball.vy) || 1;
    const dir = ball.vx < 0 ? -1 : 1;
    const a = clamp(Math.atan2(ball.vy, Math.abs(ball.vx)), -MAX_FLIGHT, MAX_FLIGHT);
    ball.vx = dir * v * Math.cos(a);
    ball.vy = v * Math.sin(a);
  }

  function bounceOffWall(atTop: boolean) {
    const v = Math.hypot(ball.vx, ball.vy);
    const heading = ball.vx < 0 ? -1 : 1;
    ball.vy = atTop ? Math.abs(ball.vy) : -Math.abs(ball.vy);
    // The wall grips him: how fast his edge slides along it becomes part spin, part change of angle.
    const s = atTop ? 1 : -1;
    const slip = ball.vx + s * ball.spin * r;
    ball.vx -= 0.1 * slip;
    ball.spin = clamp(ball.spin - (s * 0.25 * slip) / r, -MAX_SPIN, MAX_SPIN);
    // Nothing is lost in speed, and he never turns back the way he came.
    if (Math.sign(ball.vx) !== heading) ball.vx = heading * 1;
    const now = Math.hypot(ball.vx, ball.vy) || 1;
    ball.vx *= v / now;
    ball.vy *= v / now;
    level();
    play("wall");
  }

  function bounceOffPaddle(side: Side, yAt: number) {
    const pd = pad_[side];
    const rel = clamp((yAt - pd.y) / (ph / 2 + r), -1, 1);
    // Where he lands on the paddle sets the angle; a moving paddle drags it further.
    const a = clamp(rel * MAX_ANGLE + clamp(pd.v / 900, -1, 1) * 0.21, -MAX_ANGLE, MAX_ANGLE);
    // His edge slides against the paddle: that is where the spin comes from.
    const sign = side === "left" ? 1 : -1;
    const slip = ball.vy - sign * ball.spin * r - pd.v;
    ball.spin = clamp(ball.spin * 0.5 + (sign * 0.5 * slip) / r, -MAX_SPIN, MAX_SPIN);
    speed = Math.min(maxSpeed, speed * SPEED_UP + 6);
    ball.vx = sign * speed * Math.cos(a);
    ball.vy = speed * Math.sin(a);
    ball.x = side === "left" ? face.left + r : face.right - r;
    rally++;
    if (!calm) pd.nudge = -sign * 4;
    play(side === you ? "paddle" : "return");
    if (side === you) newAim();
    if (rally === 6 || rally === 12 || rally === 20) say(RALLY);
  }

  function stepBall(h: number) {
    // Spin bends the flight a little, and fades.
    if (ball.spin) {
      const d = CURVE * ball.spin * h;
      const c = Math.cos(d);
      const s = Math.sin(d);
      const vx = ball.vx * c - ball.vy * s;
      ball.vy = ball.vx * s + ball.vy * c;
      // A curve never turns him round.
      ball.vx = Math.sign(ball.vx) === Math.sign(vx) ? vx : ball.vx;
      level();
      ball.spin *= Math.max(0, 1 - SPIN_FADE * h);
    }
    ball.turn += ball.spin * h;

    const px = ball.x;
    const py = ball.y;
    let nx = px + ball.vx * h;
    let ny = py + ball.vy * h;

    if (ny - r < top) {
      ny = top + r + (top + r - ny);
      ball.x = nx;
      ball.y = ny;
      bounceOffWall(true);
      nx = ball.x;
    } else if (ny + r > H) {
      ny = H - r - (ny + r - H);
      ball.x = nx;
      ball.y = ny;
      bounceOffWall(false);
      nx = ball.x;
    }

    // Paddles: the leading edge of his square against the paddle's face, swept over the step.
    for (const side of ["left", "right"] as const) {
      const sign = side === "left" ? -1 : 1; // the way he must be going to meet it
      if (Math.sign(ball.vx) !== sign) continue;
      const plane = face[side];
      const before = px + sign * r;
      const after = nx + sign * r;
      const crossed = sign < 0 ? before >= plane && after < plane : before <= plane && after > plane;
      // Already just past the face, but the paddle got there: still a save.
      const depth = (after - plane) * sign;
      const late = !crossed && depth > 0 && depth < pw + 12;
      if (!crossed && !late) continue;
      const t = crossed ? clamp((plane - before) / (after - before || 1), 0, 1) : 1;
      const yAt = py + (ny - py) * t;
      if (Math.abs(yAt - pad_[side].y) > ph / 2 + r) continue;
      ball.y = yAt;
      bounceOffPaddle(side, yAt);
      return;
    }

    ball.x = nx;
    ball.y = ny;
    if (ball.x + r < 0) point("right");
    else if (ball.x - r > W) point("left");
  }

  function point(to: Side) {
    score[to]++;
    showScore(to);
    const mine = to === you;
    play(mine ? "point" : "miss");
    p!.face(mine ? "happy" : "sad");
    live.textContent = `You ${score[you]}, Sproutie ${score[cpu]}`;
    // He comes back to the middle, still, for the next serve.
    ball.x = W / 2;
    ball.y = (top + H) / 2;
    ball.vx = ball.vy = ball.spin = ball.turn = 0;
    if (score[to] >= WIN) {
      phase = "over";
      wait = POINT_PAUSE;
      say(mine ? WON_GAME : LOST_GAME, true);
      return;
    }
    phase = "point";
    wait = POINT_PAUSE;
    loser = other(to);
    say(mine ? WON_POINT : LOST_POINT);
  }

  /** Off the wall and to the middle of the court in one motion, turning as he goes, to rest
      there upright. */
  function stepEntry(h: number) {
    const cx = W / 2;
    const cy = (top + H) / 2;
    entry.vx += (ENTER * ENTER * (cx - ball.x) - 2 * ENTER * entry.vx) * h;
    entry.vy += (ENTER * ENTER * (cy - ball.y) - 2 * ENTER * entry.vy) * h;
    entry.turnV += (ENTER * ENTER * (entry.turnTo - ball.turn) - 2 * ENTER * entry.turnV) * h;
    ball.x += entry.vx * h;
    ball.y += entry.vy * h;
    ball.turn += entry.turnV * h;
    if (Math.abs(cx - ball.x) < 0.5 && Math.abs(cy - ball.y) < 0.5 && Math.hypot(entry.vx, entry.vy) < 6) {
      // There, and the serve is the visitor's: it goes the moment their paddle has moved.
      serve(you);
      wait = 0;
    }
  }

  function step(h: number) {
    clock += h;
    stepPaddles(h);
    if (awaiting) {
      // The hand that threw him is still moving for a moment: that does not count.
      if (clock < 0.5) awaitFrom = pad_[you].y;
      else if (Math.abs(pad_[you].y - awaitFrom) > 16) awaiting = false;
    }
    if (phase === "play") {
      stepBall(h);
    } else if (phase === "enter") {
      stepEntry(h);
    } else if (phase === "hold") {
      if (awaiting) return;
      wait -= h;
      if (wait <= 0) {
        phase = "play";
        play("serve");
      }
    } else if (phase === "point") {
      wait -= h;
      if (wait <= 0) {
        p!.face("normal");
        serve(loser);
      }
    } else if (phase === "over") {
      wait -= h;
      if (wait <= 0) finish();
    }
  }

  /* ── Drawing ─────────────────────────────────────────────────────── */
  function showScore(popped?: Side) {
    for (const s of ["left", "right"] as const) scoreEls[s].textContent = String(score[s]);
    if (!popped || calm) return;
    const el = scoreEls[popped];
    el.removeAttribute("data-pop");
    void el.offsetWidth;
    el.setAttribute("data-pop", "");
  }

  function draw() {
    for (const s of ["left", "right"] as const) {
      const pd = pad_[s];
      const x = (s === "left" ? face.left - pw : face.right) + pd.nudge;
      paddleEls[s].style.transform = `translate3d(${x.toFixed(1)}px, ${(pd.y - ph / 2).toFixed(1)}px, 0)`;
    }
    p!.ball(ball.x, ball.y, calm ? 0 : (ball.turn * 180) / Math.PI);
    if (clock - ariaAt > 0.15) {
      ariaAt = clock;
      const span = H - top - ph || 1;
      paddleEls[you].setAttribute("aria-valuenow", String(Math.round(((pad_[you].y - top - ph / 2) / span) * 100)));
    }
  }

  function frame(now: number) {
    raf = 0;
    if (!running) return;
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (stop > 0) {
      // The hit holds for a beat: nothing moves.
      stop -= dt;
    } else {
      acc += dt;
      while (acc >= STEP && running) {
        step(STEP);
        acc -= STEP;
        if (stop > 0) {
          acc = 0;
          break;
        }
      }
    }
    if (running) {
      draw();
      raf = requestAnimationFrame(frame);
    }
  }

  /* ── Input ───────────────────────────────────────────────────────── */
  function onPointer(e: PointerEvent) {
    if (!running) return;
    target = e.clientY;
  }
  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      quit();
      return;
    }
    if (!running) return;
    const up = e.key === "ArrowUp" || e.key === "w" || e.key === "W";
    const down = e.key === "ArrowDown" || e.key === "s" || e.key === "S";
    if (!up && !down) return;
    e.preventDefault();
    // The keys start from where the paddle is, not from where the pointer was left.
    if (!keys.up && !keys.down) target = pad_[you].y;
    if (up) keys.up = true;
    else keys.down = true;
  }
  function onKeyup(e: KeyboardEvent) {
    if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") keys.up = false;
    if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") keys.down = false;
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
  const onResize = () => {
    measure();
    ball.y = clamp(ball.y, top + r, H - r);
  };

  /* ── Starting and stopping ───────────────────────────────────────── */
  function begin(first: boolean) {
    setQuit("pong", quit);
    over = false;
    announced = false;
    running = true;
    score.left = score.right = 0;
    keys.up = keys.down = false;
    clock = 0;
    saidAt = -SAY_EVERY;
    stop = 0;
    acc = 0;

    // He has just hit the side of the screen.
    if (first) play("wall");
    end.hidden = true;
    root!.removeAttribute("data-over");
    // The site's cursor dot shrinks while the paddle is what the pointer moves.
    root!.dataset.cursorMode = "play";
    root!.hidden = false;
    whoEls[you].textContent = "You";
    whoEls[cpu].textContent = "Sproutie";
    for (const s of ["left", "right"] as const) {
      const mine = s === you;
      const el = paddleEls[s];
      if (mine) {
        el.setAttribute("role", "slider");
        el.setAttribute("tabindex", "0");
        el.setAttribute("aria-label", "Your paddle");
        el.setAttribute("aria-orientation", "vertical");
        el.setAttribute("aria-valuemin", "0");
        el.setAttribute("aria-valuemax", "100");
        el.removeAttribute("aria-hidden");
      } else {
        for (const a of ["role", "tabindex", "aria-label", "aria-orientation", "aria-valuemin", "aria-valuemax", "aria-valuenow"])
          el.removeAttribute(a);
        el.setAttribute("aria-hidden", "true");
      }
      pad_[s].v = 0;
      pad_[s].nudge = 0;
    }
    measure();
    pad_.left.y = pad_.right.y = aim = target = (top + H) / 2;
    showScore();
    live.textContent = "Sprout pong. First to three. Move your paddle with the pointer or the arrow keys.";

    if (first) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    paddleEls[you].focus({ preventScroll: true });

    window.addEventListener("keydown", onKeydown);
    window.addEventListener("keyup", onKeyup);
    window.addEventListener("resize", onResize);
    window.addEventListener("pointermove", onPointer);
    window.addEventListener("pointerdown", onPointer);
    document.addEventListener("visibilitychange", onVisibility);
    root!.addEventListener("wheel", onWheel, { passive: false });
    quitButton.addEventListener("click", onQuitClick);

    p!.setMode("pong");
    p!.face("normal");
    if (first) {
      // He carries on from where he is, off the wall he was thrown at, with no break in his flight.
      const at = p!.rect();
      const away = cpu === "left" ? 1 : -1;
      ball.x = at.width ? at.left + at.width / 2 : cpu === "left" ? r : W - r;
      ball.y = at.width ? at.top + at.width / 2 : clamp(hit.y, top + r, H - r);
      ball.vx = ball.vy = ball.spin = ball.turn = 0;
      entry.vx = away * clamp(hit.speed * 0.6, 240, 900);
      entry.vy = clamp(hit.vy ?? 0, -600, 600);
      entry.turnV = calm ? 0 : away * clamp(hit.speed / 60, 4, 14);
      entry.turnTo = Math.round(((entry.turnV / ENTER) * 1.2) / (Math.PI * 2)) * Math.PI * 2 || away * Math.PI * 2 * (calm ? 0 : 1);
      rally = 0;
      phase = "enter";
      awaiting = true;
      awaitFrom = pad_[you].y;
      p!.say(petLine("pong-how"), 3200);
      saidAt = clock;
    } else {
      serve(you);
    }
    draw();
    last = performance.now();
    if (!document.hidden) raf = requestAnimationFrame(frame);
  }

  /** Stops the loop and gives the pet back. The layer stays up only for the result. */
  function halt() {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    raf = 0;
    window.removeEventListener("keydown", onKeydown);
    window.removeEventListener("keyup", onKeyup);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("pointerdown", onPointer);
    document.removeEventListener("visibilitychange", onVisibility);
    root!.removeEventListener("wheel", onWheel);
    quitButton.removeEventListener("click", onQuitClick);
    delete root!.dataset.cursorMode;
    if (!announced) {
      announced = true;
      announceGameOver("pong", score[you]);
    }
    p!.face("normal");
    p!.setMode("roam");
  }

  function restoreFocus() {
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** Escape, the quit button, or leaving the page: no result. */
  function quit() {
    halt();
    closeEnd(false);
    root!.hidden = true;
    restoreFocus();
    release("pong");
  }

  /* ── The result ──────────────────────────────────────────────────── */
  function onEndKey(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      quit();
    } else if (e.key === "Tab") {
      // Two buttons: Tab goes round them.
      e.preventDefault();
      (document.activeElement === againButton ? closeButton : againButton).focus();
    }
  }
  const onAgain = () => {
    closeEnd(true);
    begin(false);
  };

  function closeEnd(keepLayer: boolean) {
    if (!over) return;
    over = false;
    end.hidden = true;
    root!.removeAttribute("data-over");
    window.removeEventListener("keydown", onEndKey);
    againButton.removeEventListener("click", onAgain);
    closeButton.removeEventListener("click", onQuitClick);
    if (!keepLayer) root!.hidden = true;
  }

  function finish() {
    const won = score[you] > score[cpu];
    const earned = won && findSticker("pong");
    play(won ? "win" : "over");
    halt();
    over = true;
    endTitle.textContent = `${won ? "You won" : "You lost"} ${score[you]}–${score[cpu]}`;
    endNote.hidden = !earned;
    live.textContent = endTitle.textContent;
    root!.setAttribute("data-over", "");
    end.hidden = false;
    window.addEventListener("keydown", onEndKey);
    againButton.addEventListener("click", onAgain);
    closeButton.addEventListener("click", onQuitClick);
    againButton.focus({ preventScroll: true });
    setQuit("pong", quit);
  }

  begin(true);
}
