/*
  Trivia — drop the pet on the fifth photo's caption on About and it turns
  into a quiz, in place: the question takes the caption's spot, in the
  caption's own style, and the line slides lower to make room for him to
  stand on it (nothing else on the page moves). The two answers take the
  two labels under the line, the seconds left count down between them, and
  the score sits under them. Holding left or right walks him along the line;
  reaching an answer locks it in.

  One clock runs for the whole game: as many right answers as it allows, and
  a wrong one takes a few seconds off it. Nothing is timed until he has been
  walked over to "Ready!".
*/
import { findSticker, getClub } from "../../lib/club";
import { openResults } from "./leaderboard";
import { QUESTIONS, type Question } from "./trivia-questions";
import { announceGameOver, claim, pet, reducedMotion, release, setQuit } from "./session";
import { play } from "../../lib/sound";

/** One clock for the whole run, and what a wrong answer takes off it. */
const TOTAL_MS = 30000;
const WRONG_COST_MS = 4000;

/** Seconds to walk from the middle to an answer, and to walk back. */
const TRAVEL_S = 0.75;
const RETURN_S = 0.5;
/** The last seconds of a question are marked. */
const LOW_S = 5;
/** Matches the caption's own blur swap on About. */
const SWAP_MS = 110;
const READY_PAUSE_MS = 600;
const RIGHT_PAUSE_MS = 550;
const WRONG_PAUSE_MS = 1100;
const OVER_PAUSE_MS = 1200;
/** Right answers in one run that earn the sticker. */
const STICKER_SCORE = 3;

type Side = 0 | 1;
type Phase = "idle" | "entering" | "intro" | "swapping" | "asking" | "judged" | "over";

function shuffled<T>(list: readonly T[]): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function startTrivia(target?: HTMLElement | null) {
  const spots =
    target?.closest<HTMLElement>('[data-pet-drop="spots"]') ??
    document.querySelector<HTMLElement>('[data-pet-drop="spots"]');
  const caption = spots?.closest<HTMLElement>(".about__caption");
  const captionText = caption?.querySelector<HTMLElement>("[data-caption-text]");
  const labels = spots?.querySelector<HTMLElement>(".spots__labels");
  const line = spots?.querySelector<HTMLElement>(".spots__line");
  const first = spots?.querySelector<HTMLElement>('[data-spot="1"]');
  const second = spots?.querySelector<HTMLElement>('[data-spot="2"]');
  if (!spots || !caption || !captionText || !labels || !line || !first || !second) return;
  const text: HTMLElement = captionText;
  // Only while the fifth photo, the one with the spots, is showing.
  if (caption.dataset.special !== "spots") return;
  if (!claim("trivia", () => {})) return;

  const answers = [first, second] as const;
  const original = {
    caption: text.textContent ?? "",
    labels: answers.map((a) => a.textContent ?? ""),
    hidden: spots.getAttribute("aria-hidden"),
  };
  // Under the answers: the score.
  const scoreEl = document.createElement("p");
  scoreEl.className = "t-label game-trivia__score";
  // The time left: a line running down over his line, and the seconds between the answers.
  const timeEl = document.createElement("span");
  timeEl.className = "game-trivia__time";
  const clockEl = document.createElement("span");
  clockEl.className = "t-label game-trivia__clock";
  clockEl.setAttribute("aria-hidden", "true");
  let shownSecs = -1;

  let playing = false;
  let phase: Phase = "idle";
  let score = 0;
  let deck: Question[] = [];
  let current: Question | null = null;
  let rightSide: Side = 0;
  let round = 0;
  /** Where he is on the line: -1 is the left answer, 0 the middle, 1 the right answer. */
  let at = 0;
  /** Walking back to the middle on his own; nothing steers him meanwhile. */
  let returning = false;
  /** The question is up and waiting for him to be back in the middle. */
  let shown = false;
  /** An answer was tapped: he walks to it without a key held. */
  let auto: Side | -1 = -1;
  const keys = { l: false, r: false };
  /** When the run ends, once the clock is running. */
  let endAt = 0;
  let clockOn = false;
  let raf = 0;
  let last = 0;
  const timers = new Set<number>();

  function later(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }

  /** Where a point on the line is in the viewport: the line's top edge is his floor. */
  function spot(where: number) {
    const box = spots!.getBoundingClientRect();
    return { x: box.left + box.width / 2 + where * (box.width / 4), y: box.top };
  }

  /** Stands him where he is on the line; `dir` sets his legs and the way he faces. */
  function put(dir: -1 | 0 | 1) {
    const p = spot(at);
    pet()?.stand(p.x, p.y, dir);
  }

  const steerable = () => !returning && (phase === "intro" || phase === "asking");

  /** Keeps the whole stage on screen: question, line and both answers. */
  function reveal() {
    scoreEl.scrollIntoView({ block: "nearest" });
    caption!.scrollIntoView({ block: "nearest" });
  }

  /* ── The timer runs down over the line ─────────────────────────────── */

  function showSecs(secs: number) {
    if (secs === shownSecs) return;
    shownSecs = secs;
    clockEl.textContent = secs < 0 ? "" : String(secs);
    clockEl.toggleAttribute("data-low", secs >= 0 && secs <= LOW_S);
  }

  /** Draws the time left: the line over his line, and the seconds. */
  function drawClock(left: number) {
    timeEl.style.transform = `scaleX(${Math.max(0, Math.min(1, left / TOTAL_MS))})`;
    showSecs(Math.max(0, Math.ceil(left / 1000)));
  }

  function timeUp() {
    clockOn = false;
    drawClock(0);
    phase = "over";
    returning = false;
    const p = pet();
    p?.face("normal");
    p?.say("Time!");
    play("over");
    later(finish, OVER_PAUSE_MS);
  }

  /* ── Every frame: walk him ─────────────────────────────────────────── */

  function tick(now: number) {
    if (!playing) return;
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000));
    last = now;
    if (clockOn) {
      const left = endAt - now;
      if (left <= 0) {
        timeUp();
        put(0);
        return;
      }
      drawClock(left);
    }
    const instant = reducedMotion();

    let dir: -1 | 0 | 1 = 0;
    if (returning) {
      const step = instant ? 4 : dt / RETURN_S;
      if (Math.abs(at) <= step) {
        at = 0;
        returning = false;
        if (phase === "entering") arrive();
        else maybeAsk();
      } else {
        dir = at > 0 ? -1 : 1;
        at += dir * step;
      }
    } else if (steerable()) {
      dir = auto !== -1 ? (auto === 0 ? -1 : 1) : keys.l === keys.r ? 0 : keys.l ? -1 : 1;
      if (dir) {
        at = Math.max(-1, Math.min(1, at + dir * (instant ? 2 : dt / TRAVEL_S)));
        if (Math.abs(at) >= 1) {
          const side: Side = at < 0 ? 0 : 1;
          dir = 0;
          reach(side);
        }
      }
    }
    put(dir);
  }

  /** He has arrived under an answer. */
  function reach(side: Side) {
    auto = -1;
    keys.l = keys.r = false;
    if (phase === "intro") {
      if (side === 1) {
        phase = "swapping";
        answers[1].dataset.state = "right";
        play("right");
        pet()?.face("happy");
        later(() => {
          pet()?.face("normal");
          ask();
        }, READY_PAUSE_MS);
      } else {
        pet()?.say("No rush.");
        returning = true;
      }
      return;
    }
    if (phase !== "asking") return;
    phase = "judged";
    if (side === rightSide) win();
    else wrong();
  }

  /* ── The practice walk, then one question after another ────────────── */

  /** No instructions: the labels say which way to walk him to begin. */
  function intro() {
    const touch = window.matchMedia("(pointer: coarse)").matches;
    answers[0].textContent = touch ? "Not yet" : "← Not yet";
    answers[1].textContent = touch ? "Ready!" : "Ready! →";
    drawClock(TOTAL_MS);
    reveal();
  }

  function ask() {
    if (!playing || phase === "over") return;
    if (!deck.length) deck = shuffled(QUESTIONS);
    const question = deck.pop()!;
    current = question;
    rightSide = Math.random() < 0.5 ? 0 : 1;
    phase = "swapping";
    shown = false;
    returning = at !== 0;
    // Every answer needs a fresh press: a key still held from the last one does not count.
    keys.l = keys.r = false;
    auto = -1;
    const mine = ++round;

    text.setAttribute("data-swapping", "");
    later(() => {
      if (!playing || mine !== round) return;
      text.textContent = question.q;
      answers[rightSide]!.textContent = question.right;
      answers[rightSide === 0 ? 1 : 0]!.textContent = question.wrong;
      answers.forEach((a) => delete a.dataset.state);
      text.removeAttribute("data-swapping");
      reveal();
      shown = true;
      maybeAsk();
    }, SWAP_MS);
  }

  /** The clock starts once the question is up and he is back in the middle. */
  function maybeAsk() {
    if (!playing || phase !== "swapping" || !shown || returning || at !== 0) return;
    phase = "asking";
    if (!clockOn && !endAt) {
      // The first question is up: the clock starts, and runs to the end.
      endAt = performance.now() + TOTAL_MS;
      clockOn = true;
    }
  }

  function win() {
    score += 1;
    scoreEl.textContent = `Score ${score}`;
    answers[rightSide]!.dataset.state = "right";
    play("right");
    const p = pet();
    p?.face("happy");
    if (score === STICKER_SCORE && !getClub().found.includes("trivia")) p?.say("That's three!");
    later(() => {
      pet()?.face("normal");
      ask();
    }, RIGHT_PAUSE_MS);
  }

  /** A wrong answer costs time, not the game. */
  function wrong() {
    answers[rightSide]!.dataset.state = "right";
    answers[rightSide === 0 ? 1 : 0]!.dataset.state = "wrong";
    play("wrong");
    endAt -= WRONG_COST_MS;
    clockEl.removeAttribute("data-hit");
    void clockEl.offsetWidth;
    clockEl.setAttribute("data-hit", "");
    const p = pet();
    p?.face("sad");
    p?.say(`It was ${current?.right ?? "the other one"}`, 1400);
    later(() => {
      pet()?.face("normal");
      ask();
    }, WRONG_PAUSE_MS);
  }

  /* ── Input ─────────────────────────────────────────────────────────── */

  function sideOf(e: KeyboardEvent): Side | -1 {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") return 0;
    if (key === "arrowright" || key === "d") return 1;
    return -1;
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      quit();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const side = sideOf(e);
    if (side < 0) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (el?.closest("input, textarea, select, [contenteditable]")) return;
    // Captured before the photo strip, whose arrows would change the photo.
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat || !steerable()) return;
    auto = -1;
    if (side === 0) keys.l = true;
    else keys.r = true;
  }
  function onKeyup(e: KeyboardEvent) {
    const side = sideOf(e);
    if (side === 0) keys.l = false;
    else if (side === 1) keys.r = false;
  }
  const onBlur = () => {
    keys.l = keys.r = false;
  };
  const onPick = (e: Event) => {
    const side = answers.indexOf(e.currentTarget as HTMLElement);
    if (side < 0 || !steerable()) return;
    keys.l = keys.r = false;
    auto = side as Side;
  };
  /** Another photo was picked: the spots are going away. */
  const onPhoto = () => {
    if (caption!.dataset.special !== "spots") quit();
  };

  /* ── Lifecycle ─────────────────────────────────────────────────────── */

  /** He has walked to the middle of the line: the game can start. */
  let opening = false;
  function arrive() {
    if (opening) phase = "intro";
    else ask();
  }

  function begin(first = false) {
    if (!caption!.isConnected || caption!.dataset.special !== "spots") {
      release("trivia");
      return;
    }
    setQuit("trivia", quit);
    playing = true;
    phase = "entering";
    score = 0;
    at = 0;
    returning = false;
    auto = -1;
    keys.l = keys.r = false;
    deck = shuffled(QUESTIONS);

    caption!.dataset.trivia = "";
    spots!.removeAttribute("aria-hidden");
    scoreEl.textContent = "Score 0";
    spots!.append(scoreEl);
    labels!.insertBefore(clockEl, second!);
    line!.append(timeEl);
    endAt = 0;
    clockOn = false;
    shownSecs = -1;
    drawClock(TOTAL_MS);
    answers.forEach((a) => {
      a.setAttribute("role", "button");
      a.dataset.cursor = "grow";
      a.addEventListener("click", onPick);
    });
    window.addEventListener("keydown", onKeydown, true);
    window.addEventListener("keyup", onKeyup, true);
    window.addEventListener("blur", onBlur);
    document.addEventListener("thumbs:select", onPhoto);

    // The arrows steer him now: nothing should hold the keyboard's focus ring.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();

    reveal();
    const p = pet();
    p?.setMode("trivia");
    p?.face("normal");
    opening = first;
    if (first) intro();

    // He walks to the middle of the line from wherever on it he was dropped.
    const box = spots!.getBoundingClientRect();
    const r = p?.rect();
    const cx = r && r.width ? r.left + r.width / 2 : box.left + box.width / 2;
    at = Math.max(-2, Math.min(2, (cx - (box.left + box.width / 2)) / (box.width / 4)));
    returning = true;
    put(0);
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  /** Puts the caption, the labels and the pet back exactly as they were. */
  function stop() {
    if (!playing) return;
    playing = false;
    phase = "idle";
    round += 1;
    cancelAnimationFrame(raf);
    clockOn = false;
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("keyup", onKeyup, true);
    window.removeEventListener("blur", onBlur);
    document.removeEventListener("thumbs:select", onPhoto);

    text.textContent = original.caption;
    text.removeAttribute("data-swapping");
    answers.forEach((a, i) => {
      a.textContent = original.labels[i]!;
      a.removeEventListener("click", onPick);
      a.removeAttribute("role");
      delete a.dataset.cursor;
      delete a.dataset.state;
    });
    timeEl.remove();
    clockEl.remove();
    scoreEl.remove();
    delete caption!.dataset.trivia;
    if (original.hidden !== null) spots!.setAttribute("aria-hidden", original.hidden);

    const p = pet();
    p?.face("normal");
    p?.setMode("roam");
  }

  /** Escape, another photo, or leaving the page: no score, no panel. */
  function quit() {
    stop();
    release("trivia");
  }

  function finish() {
    const final = score;
    if (final >= STICKER_SCORE) findSticker("trivia");
    const short = !getClub().found.includes("trivia");
    announceGameOver("trivia", final);
    stop();
    const close = openResults({
      game: "trivia",
      score: final,
      message: short ? `Get ${STICKER_SCORE} right to find a sticker.` : undefined,
      onAgain: () => begin(),
      onClose: () => release("trivia"),
    });
    setQuit("trivia", close);
  }

  begin(true);
}
