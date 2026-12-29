/*
  Trivia — drop the pet on the fifth photo's caption on About and it turns
  into a quiz, in place: the question takes the caption's spot, the two
  answers take the "Spot 1" / "Spot 2" labels, and the pet stands on the line
  between them. Left / right walks him to an answer; arriving locks it in.
  The line is the timer: it shrinks under him. One wrong answer ends the run.
*/
import { findSticker, getClub } from "../../lib/club";
import { openResults } from "./leaderboard";
import { QUESTIONS, type Question } from "./trivia-questions";
import { announceGameOver, claim, pet, release, setQuit } from "./session";

/** Time per question: generous at first, a little less with every point. */
const TIME_START_MS = 8000;
const TIME_FLOOR_MS = 3500;
const TIME_STEP_MS = 150;

const WALK_MS = 320;
const RETURN_MS = 260;
/** Matches the caption's own blur swap on About. */
const SWAP_MS = 110;
/** How long the opening hint stays up, unless a key or tap skips it. */
const INTRO_MS = 3200;
const RIGHT_PAUSE_MS = 450;
const WRONG_PAUSE_MS = 1300;
/** If the pet never reports arriving, carry on anyway. */
const ARRIVE_GRACE_MS = 400;
/** Right answers in one run that earn the sticker. */
const STICKER_SCORE = 3;

type Side = 0 | 1;
type Phase = "idle" | "intro" | "swapping" | "asking" | "walking" | "judged" | "over";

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
  const text = caption?.querySelector<HTMLElement>("[data-caption-text]");
  const line = spots?.querySelector<HTMLElement>(".spots__line");
  const first = spots?.querySelector<HTMLElement>('[data-spot="1"]');
  const second = spots?.querySelector<HTMLElement>('[data-spot="2"]');
  if (!spots || !caption || !text || !line || !first || !second) return;
  // Only while the fifth photo, the one with the spots, is showing.
  if (caption.dataset.special !== "spots") return;
  if (!claim("trivia", () => {})) return;

  const answers = [first, second] as const;
  const original = {
    caption: text.textContent ?? "",
    labels: answers.map((a) => a.textContent ?? ""),
    hidden: spots.getAttribute("aria-hidden"),
  };
  const scoreEl = document.createElement("p");
  scoreEl.className = "t-label game-trivia__score";

  let playing = false;
  let phase: Phase = "idle";
  let score = 0;
  let deck: Question[] = [];
  let current: Question | null = null;
  let rightSide: Side = 0;
  let chosen: Side | -1 = -1;
  /** Where the pet stands: an answer's spot, or -1 for the middle. */
  let at: Side | -1 = -1;
  let walk = 0;
  let round = 0;
  let timeUp = false;
  let allowed = TIME_START_MS;
  let deadline = 0;
  let countdown = 0;
  let introTimer = 0;
  const timers = new Set<number>();

  function later(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  }
  const wait = (ms: number) => new Promise<void>((resolve) => later(resolve, ms));

  /** Walks the pet to a spot on the line (its top edge is his floor). */
  function place(where: Side | -1, ms: number): Promise<void> {
    at = where;
    const box = spots!.getBoundingClientRect();
    let x = box.left + box.width / 2;
    if (where !== -1) {
      const a = answers[where].getBoundingClientRect();
      x = a.left + a.width / 2;
    }
    const moving = pet()?.moveTo(x, box.top, ms) ?? Promise.resolve();
    return Promise.race([moving.catch(() => {}), wait(ms + ARRIVE_GRACE_MS)]);
  }

  /** Keeps the whole stage on screen: question, line and both answers. */
  function reveal() {
    caption!.scrollIntoView({ block: "nearest" });
  }

  /* ── The line is the clock ─────────────────────────────────────────── */

  function startClock() {
    allowed = Math.max(TIME_FLOOR_MS, TIME_START_MS - score * TIME_STEP_MS);
    line!.style.transition = "none";
    line!.style.transform = "scaleX(1)";
    void line!.offsetWidth;
    line!.style.transition = `transform ${allowed}ms linear`;
    line!.style.transform = "scaleX(0)";
    deadline = performance.now() + allowed;
    window.clearTimeout(countdown);
    countdown = window.setTimeout(onTimeUp, allowed);
  }

  function stopClock() {
    window.clearTimeout(countdown);
    const left = Math.max(0, Math.min(1, (deadline - performance.now()) / allowed));
    line!.style.transition = "none";
    line!.style.transform = `scaleX(${left})`;
  }

  function onTimeUp() {
    if (!playing) return;
    timeUp = true;
    // Already on his way: the answer he reaches still counts.
    if (phase === "asking") lose(true);
  }

  /* ── The opening hint, then one question after another ─────────────── */

  /** How to play, where the caption was. Any answer key or tap moves on. */
  function intro() {
    phase = "intro";
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const hint = touch
      ? "Tap the right answer before the line runs out."
      : "Use ← and → to walk him to the right answer before the line runs out.";
    text!.setAttribute("data-swapping", "");
    later(() => {
      text!.textContent = hint;
      text!.removeAttribute("data-swapping");
      reveal();
      void place(-1, 0);
    }, SWAP_MS);
    void place(-1, 0);
    introTimer = later(() => ask(true), INTRO_MS);
  }

  function skipIntro() {
    window.clearTimeout(introTimer);
    timers.delete(introTimer);
    ask(true);
  }

  function ask(opening = false) {
    if (!deck.length) deck = shuffled(QUESTIONS);
    const question = deck.pop()!;
    current = question;
    rightSide = Math.random() < 0.5 ? 0 : 1;
    chosen = -1;
    timeUp = false;
    phase = "swapping";
    const mine = ++round;

    text!.setAttribute("data-swapping", "");
    const shown = wait(SWAP_MS).then(() => {
      if (!playing || mine !== round) return;
      text!.textContent = question.q;
      answers[rightSide]!.textContent = question.right;
      answers[rightSide === 0 ? 1 : 0]!.textContent = question.wrong;
      answers.forEach((a) => delete a.dataset.state);
      text!.removeAttribute("data-swapping");
      reveal();
    });
    const centred = place(-1, opening ? 0 : RETURN_MS);
    void Promise.all([shown, centred]).then(() => {
      if (!playing || mine !== round) return;
      // The question may have wrapped onto another line: stand him back on it.
      void place(-1, 0);
      phase = "asking";
      startClock();
    });
  }

  async function choose(side: Side) {
    if (!playing || timeUp) return;
    if (phase !== "asking" && phase !== "walking") return;
    if (phase === "walking" && chosen === side) return;
    chosen = side;
    phase = "walking";
    const mine = ++walk;
    await place(side, WALK_MS);
    // Changed his mind on the way, or the game ended.
    if (!playing || mine !== walk) return;
    stopClock();
    phase = "judged";
    if (chosen === rightSide) win();
    else lose(false);
  }

  function win() {
    score += 1;
    scoreEl.textContent = `Score ${score}`;
    answers[rightSide]!.dataset.state = "right";
    pet()?.face("happy");
    later(() => {
      pet()?.face("normal");
      ask();
    }, RIGHT_PAUSE_MS);
  }

  function lose(slow: boolean) {
    phase = "over";
    stopClock();
    answers[rightSide]!.dataset.state = "right";
    answers[rightSide === 0 ? 1 : 0]!.dataset.state = "wrong";
    const p = pet();
    p?.face("sad");
    p?.say(slow ? "Too slow!" : `It was ${current?.right ?? "the other one"}`);
    later(finish, WRONG_PAUSE_MS);
  }

  /* ── Input ─────────────────────────────────────────────────────────── */

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      quit();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onAnswer = answers.indexOf(e.target as HTMLElement);
    const key = e.key.toLowerCase();
    let side: Side | -1 = -1;
    if (key === "arrowleft" || key === "a") side = 0;
    else if (key === "arrowright" || key === "d") side = 1;
    else if ((key === "enter" || key === " ") && onAnswer >= 0) side = onAnswer as Side;
    if (side < 0) return;
    const el = e.target instanceof HTMLElement ? e.target : null;
    if (el?.closest("input, textarea, select, [contenteditable]")) return;
    // Captured before the photo strip, whose arrows would change the photo.
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (phase === "intro") skipIntro();
    else void choose(side as Side);
  }
  const onPick = (e: Event) => {
    const side = answers.indexOf(e.currentTarget as HTMLElement);
    if (side < 0) return;
    if (phase === "intro") skipIntro();
    else void choose(side as Side);
  };
  /** The pet is placed in viewport coordinates, so follow the page when it moves. */
  const onShift = () => {
    if (playing && phase !== "walking") void place(at, 0);
  };
  /** Another photo was picked: the spots are going away. */
  const onPhoto = () => {
    if (caption!.dataset.special !== "spots") quit();
  };

  /* ── Lifecycle ─────────────────────────────────────────────────────── */

  function begin(first = false) {
    if (!caption!.isConnected || caption!.dataset.special !== "spots") {
      release("trivia");
      return;
    }
    setQuit("trivia", quit);
    playing = true;
    phase = "idle";
    score = 0;
    deck = shuffled(QUESTIONS);

    caption!.dataset.trivia = "";
    spots!.removeAttribute("aria-hidden");
    scoreEl.textContent = "Score 0";
    caption!.prepend(scoreEl);
    answers.forEach((a) => {
      a.setAttribute("role", "button");
      a.tabIndex = 0;
      a.dataset.cursor = "grow";
      a.addEventListener("click", onPick);
    });
    window.addEventListener("keydown", onKeydown, true);
    window.addEventListener("scroll", onShift, { passive: true, capture: true });
    window.addEventListener("resize", onShift);
    document.addEventListener("thumbs:select", onPhoto);

    reveal();
    const p = pet();
    p?.setMode("trivia");
    p?.face("normal");
    if (first) intro();
    else ask(true);
  }

  /** Puts the caption, the labels and the pet back exactly as they were. */
  function stop() {
    if (!playing) return;
    playing = false;
    phase = "idle";
    window.clearTimeout(countdown);
    timers.forEach((id) => window.clearTimeout(id));
    timers.clear();
    window.removeEventListener("keydown", onKeydown, true);
    window.removeEventListener("scroll", onShift, true);
    window.removeEventListener("resize", onShift);
    document.removeEventListener("thumbs:select", onPhoto);

    text!.textContent = original.caption;
    text!.removeAttribute("data-swapping");
    answers.forEach((a, i) => {
      a.textContent = original.labels[i]!;
      a.removeEventListener("click", onPick);
      a.removeAttribute("role");
      a.removeAttribute("tabindex");
      delete a.dataset.cursor;
      delete a.dataset.state;
      if (a === document.activeElement) a.blur();
    });
    line!.style.transition = "";
    line!.style.transform = "";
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
