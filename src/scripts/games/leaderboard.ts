/*
  The results panel a game ends on: the score, the top five, a name field with
  Save under it, "Play again" and a cross to close. Save is the main button
  while there is a score to save; after that "Play again" is. A person is on
  the board once: someone already there is not asked again, and a better score
  replaces theirs by itself. The markup lives in Games.astro.
  While it is open the page behind is inert, and a click on the veil closes it.
*/
import { getClub } from "../../lib/club";
import { GAME_NAMES, type GameId } from "./session";

interface ScoreEntry {
  name: string;
  score: number;
}

export interface ResultsOptions {
  game: GameId;
  score: number;
  /** A line under the name field, shown until saving replaces it. */
  message?: string;
  /** This run found a sticker: the panel says so. */
  sticker?: boolean;
  /** Where focus goes on closing, when the game let go of it before the panel opened. */
  returnTo?: HTMLElement | null;
  /** "Play again" was chosen. The panel is already closed. */
  onAgain: () => void;
  /** Closed any other way (Close, Escape, navigation). */
  onClose: () => void;
}

const NAME_MAX = 24;
const SCORE_MAX = 100_000;
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

/** The name last saved in this visit, so a second game doesn't ask again. */
let lastName: string | null = null;

/** The visitor's one entry on a board. */
interface OwnEntry {
  name: string;
  score: number;
  rank: number;
}

/* Whether this browser is already on a game's board, as far as it remembers: the
   server knows for certain (its cookie can't be read here), and this only spares
   the name field a flash before the answer comes. */
const ON_BOARD = "mp_on_board:";
function onBoard(game: GameId): boolean {
  try {
    return localStorage.getItem(ON_BOARD + game) === "1";
  } catch {
    return false;
  }
}
function rememberOnBoard(game: GameId, on: boolean) {
  try {
    if (on) localStorage.setItem(ON_BOARD + game, "1");
    else localStorage.removeItem(ON_BOARD + game);
  } catch {
    /* Private mode: asked again next time, and the server still keeps one entry. */
  }
}

/** The server's reasons, in plain words. */
function reason(status: number, body: string): string {
  if (status === 429) return "Too many scores from here for now — try again later";
  const text = body.trim();
  if (text === "Invalid name") return "That name can’t be used. Try 1 to 24 characters.";
  if (text === "Please choose a different name") return "Please choose a different name.";
  if (text === "Invalid score") return "That score can’t be saved.";
  return "The score couldn’t be saved. Try again.";
}

/**
 * Opens the panel. Returns a function that closes it (as "Close" would).
 */
export function openResults(opts: ResultsOptions): () => void {
  const root = document.querySelector<HTMLElement>("[data-results]");
  if (!root) {
    opts.onClose();
    return () => {};
  }
  const find = <T extends HTMLElement>(name: string) => root.querySelector<T>(`[data-results-${name}]`)!;
  const panel = find("panel");
  const form = find<HTMLFormElement>("form");
  const input = find<HTMLInputElement>("name");
  const save = find<HTMLButtonElement>("save");
  const status = find("status");
  const said = find("said");
  const note = find("note");
  const board = find("board");
  const again = find<HTMLButtonElement>("again");
  const closeButton = find<HTMLButtonElement>("close");

  const score = Math.max(0, Math.min(SCORE_MAX, Math.round(opts.score)));
  const focused = document.activeElement;
  const returnTo =
    focused instanceof HTMLElement && focused !== document.body ? focused : (opts.returnTo ?? null);
  /** Everything beside the panel, made inert while it is open. */
  const behind: HTMLElement[] = [];
  const requests = new AbortController();
  let closed = false;
  let saving = false;
  const touch = window.matchMedia("(pointer: coarse)").matches;

  find("game").textContent = GAME_NAMES[opts.game];
  find("score").textContent = String(score);
  panel.setAttribute("aria-label", `${GAME_NAMES[opts.game]} results. Score ${score}.`);
  find("sticker").hidden = !opts.sticker;
  status.textContent = opts.message ?? "";
  said.textContent = "";
  /** With a score to save, Save is the button and "Play again" a link beside it; otherwise "Play again" is the button. */
  let offering = false;
  function offerSave(on: boolean) {
    offering = on;
    form.hidden = !on;
    save.hidden = !on;
    again.className = on ? "game-action link t-body" : "button t-body";
  }
  offerSave(score > 0 && !onBoard(opts.game));
  const known = lastName ?? getClub().name;
  input.value = (typeof known === "string" ? known : "").slice(0, NAME_MAX);
  save.disabled = false;

  /** Rows are built with textContent only: names come from other visitors. */
  function row(rank: number, entry: ScoreEntry, own: boolean) {
    const li = document.createElement("li");
    li.className = "game-results__row";
    if (own) li.dataset.own = "";
    const cells: [string, string][] = [
      ["game-results__rank t-body", String(rank)],
      ["game-results__who", entry.name],
      ["game-results__points t-body", String(entry.score)],
    ];
    for (const [className, text] of cells) {
      const span = document.createElement("span");
      span.className = className;
      span.textContent = text;
      li.append(span);
    }
    return li;
  }

  /** Stands for the ranks left out between the top five and the visitor's own row. */
  function gap() {
    const li = document.createElement("li");
    li.className = "game-results__row game-results__gap";
    li.setAttribute("aria-hidden", "true");
    const span = document.createElement("span");
    span.className = "game-results__rank t-body";
    span.textContent = "…";
    li.append(span);
    return li;
  }

  /** `own` is the visitor's one entry: their best score, which an earlier run may have set. */
  function showBoard(scores: ScoreEntry[], own?: OwnEntry) {
    board.replaceChildren(...scores.map((entry, i) => row(i + 1, entry, own?.rank === i + 1)));
    // Saved, but below the top five: show the visitor's own row under it,
    // after a gap when there are ranks between that the list leaves out.
    if (own && own.rank > scores.length) {
      if (own.rank > scores.length + 1) board.append(gap());
      board.append(row(own.rank, { name: own.name, score: own.score }, true));
    }
    board.hidden = board.childElementCount === 0;
    note.textContent = "";
    note.hidden = true;
  }

  function showNote(text: string) {
    board.replaceChildren();
    board.hidden = true;
    note.textContent = text;
    note.hidden = false;
  }

  async function load() {
    showNote("Loading scores…");
    try {
      const res = await fetch(`/api/scores?game=${opts.game}`, { signal: requests.signal });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { scores?: ScoreEntry[]; own?: OwnEntry | null };
      if (closed || form.dataset.saved) return;
      const own = data.own ?? null;
      rememberOnBoard(opts.game, Boolean(own));
      if (!own) {
        // Not on the board yet: a score can be saved under a name.
        const wasOffering = offering;
        offerSave(score > 0);
        if (offering && !wasOffering && !touch) input.focus({ preventScroll: true });
        showBoard(data.scores ?? []);
        return;
      }
      // Already on the board: nothing to fill in. A better score replaces theirs.
      const held = document.activeElement === input || document.activeElement === save;
      offerSave(false);
      if (held) again.focus({ preventScroll: true });
      showBoard(data.scores ?? [], own);
      if (score > own.score) await improve(own);
    } catch {
      if (!closed && !form.dataset.saved) showNote("The scores couldn’t be loaded.");
    }
  }

  /** Sends the score. The saved entry, or the reason it wasn't saved. Throws when the server can't be reached. */
  async function post(name: string): Promise<{ scores: ScoreEntry[]; own: OwnEntry } | string> {
    const res = await fetch("/api/scores", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ game: opts.game, name, score }),
      signal: requests.signal,
    });
    if (!res.ok) return reason(res.status, await res.text().catch(() => ""));
    const data = (await res.json()) as { scores?: ScoreEntry[]; rank?: number | null; best?: number | null };
    if (typeof data.rank !== "number") return "The score couldn’t be saved. Try again.";
    rememberOnBoard(opts.game, true);
    return { scores: data.scores ?? [], own: { name, rank: data.rank, score: data.best ?? score } };
  }

  /** A better score from someone already on the board: their entry takes it, unasked. */
  async function improve(own: OwnEntry) {
    try {
      const saved = await post(own.name);
      if (closed) return;
      if (typeof saved === "string") {
        status.textContent = "Your new best couldn’t be saved.";
        return;
      }
      showBoard(saved.scores, saved.own);
      said.textContent = `New best. You’re number ${saved.own.rank}.`;
    } catch {
      if (!closed) status.textContent = "Your new best couldn’t be saved.";
    }
  }

  async function submit(e: Event) {
    e.preventDefault();
    if (saving || closed) return;
    const name = input.value.replace(/\s+/g, " ").trim();
    if (!name) {
      status.textContent = "Add a name to save your score.";
      input.focus();
      return;
    }
    saving = true;
    save.disabled = true;
    status.textContent = "Saving…";
    try {
      const saved = await post(name);
      if (closed) return;
      if (typeof saved === "string") {
        status.textContent = saved;
        return;
      }
      lastName = name;
      form.dataset.saved = "";
      offerSave(false);
      showBoard(saved.scores, saved.own);
      // Their row in the list says it; the words are for screen readers only.
      status.textContent = "";
      said.textContent = `Saved. You’re number ${saved.own.rank}.`;
      again.focus();
    } catch {
      if (!closed) status.textContent = "The leaderboard can’t be reached. Your score is still here — try again.";
    } finally {
      saving = false;
      save.disabled = false;
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    // Keep focus inside the panel.
    const stops = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => !el.closest("[hidden]"),
    );
    const first = stops[0];
    const last = stops[stops.length - 1];
    if (!first || !last) return;
    const at = document.activeElement;
    if (!panel.contains(at) || at === panel) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    } else if (e.shiftKey && at === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && at === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /** A click on the veil, outside the panel, closes it. */
  function onVeil(e: MouseEvent) {
    if (e.target === root) close();
  }

  function teardown() {
    closed = true;
    requests.abort();
    document.removeEventListener("keydown", onKeydown, true);
    form.removeEventListener("submit", submit);
    again.removeEventListener("click", playAgain);
    closeButton.removeEventListener("click", close);
    root!.removeEventListener("click", onVeil);
    behind.forEach((el) => el.removeAttribute("inert"));
    behind.length = 0;
    root!.hidden = true;
    delete root!.dataset.open;
    delete form.dataset.saved;
    board.replaceChildren();
    if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus({ preventScroll: true });
  }

  function close() {
    if (closed) return;
    teardown();
    opts.onClose();
  }

  function playAgain() {
    if (closed) return;
    teardown();
    opts.onAgain();
  }

  document.addEventListener("keydown", onKeydown, true);
  form.addEventListener("submit", submit);
  again.addEventListener("click", playAgain);
  closeButton.addEventListener("click", close);
  root.addEventListener("click", onVeil);

  // The page behind can't be reached, by pointer, keyboard or screen reader.
  for (const el of Array.from(root.parentElement?.children ?? [])) {
    if (el === root || !(el instanceof HTMLElement) || el.hasAttribute("inert")) continue;
    if (el.matches("script, style")) continue;
    el.setAttribute("inert", "");
    behind.push(el);
  }

  root.hidden = false;
  // Next frame, so the entrance transition has a starting state to leave.
  requestAnimationFrame(() => {
    if (!closed) root.dataset.open = "";
  });

  // The name field takes focus, except on touch, where the keyboard it
  // summons would cover the score, and when there is nothing to save.
  if (!offering) again.focus({ preventScroll: true });
  else if (touch) panel.focus({ preventScroll: true });
  else {
    input.focus({ preventScroll: true });
    input.select();
  }

  void load();
  return close;
}
