/*
  Sign-in for the admin pages: the admin token, kept in this browser, sent as
  a bearer token with every request. Every admin page reads the same key, so
  signing in on one covers them all. A request answered 401 brings the
  sign-in form back.
*/
const KEY = "admin_token";

let token = "";
try {
  token = localStorage.getItem(KEY) ?? "";
} catch {
  /* private mode: the token lasts for this page only */
}

const loginForm = () => document.querySelector<HTMLFormElement>("[data-admin-login]");
const app = () => document.querySelector<HTMLElement>("[data-admin-app]");

function showLogin(message = "") {
  const form = loginForm();
  const view = app();
  if (!form || !view) return;
  view.hidden = true;
  form.hidden = false;
  const error = form.querySelector<HTMLElement>("[data-admin-error]");
  if (error) error.textContent = message;
  form.querySelector<HTMLInputElement>("[data-admin-token]")?.focus();
}

export class Unauthorized extends Error {}

/** fetch with the admin token. Throws Unauthorized (and shows the sign-in) on 401. */
export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(path, { ...init, headers, cache: "no-store" });
  if (res.status === 401) {
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing stored */
    }
    showLogin(token ? "That token was not accepted." : "");
    token = "";
    throw new Unauthorized();
  }
  return res;
}

/** The address that answers "is this token good", and with how many cards are waiting. */
const PROBE = "/api/admin/club-cards?counts=1";

/** Show the number of cards waiting beside "Cards" in the navigation. */
export function setPendingCount(count: number | null): void {
  const badge = document.querySelector<HTMLElement>("[data-admin-pending]");
  const number = badge?.querySelector<HTMLElement>("[data-admin-pending-n]");
  if (!badge || !number) return;
  badge.hidden = !count;
  number.textContent = count ? String(count) : "";
}

/** Forget the token in this browser and go back to the sign-in. */
export function signOut(): void {
  token = "";
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing stored */
  }
  // A fresh page: nothing fetched with the token stays on screen.
  location.reload();
}

/** What each part of the page does once signed in, until it has been started. */
let waiting: (() => void | Promise<void>)[] = [];
/** The sign-in form answers once, however many parts of the page wait on it. */
let wired = false;
let signedIn = false;

async function startAll(): Promise<void> {
  const due = waiting;
  waiting = [];
  let failure: unknown;
  for (const start of due) {
    try {
      await start();
    } catch (error) {
      if (!(error instanceof Unauthorized)) failure ??= error;
    }
  }
  if (failure) throw failure;
}

/**
 * Show the page once the token is good, asking for it first if need be.
 * `start` runs once, after sign-in. A page with several parts can call this for each:
 * they share the one sign-in.
 */
export function whenSignedIn(start: () => void | Promise<void>): void {
  const form = loginForm();
  const view = app();
  if (!form || !view) return;
  waiting.push(start);
  if (wired) {
    if (signedIn) void startAll();
    return;
  }
  wired = true;

  const attempt = async () => {
    // The dev server on this machine asks for no token (see isAdminAuthorized): try without one.
    if (!token && !import.meta.env.DEV) return showLogin();
    try {
      // Any answer but 401 means the token was taken; the count is a bonus.
      const res = await api(PROBE);
      if (res.ok) {
        const data = (await res.json().catch(() => null)) as { counts?: { pending?: number } } | null;
        setPendingCount(data?.counts?.pending ?? null);
      }
    } catch (error) {
      if (!(error instanceof Unauthorized)) showLogin("The admin page could not be reached. Check the connection and try again.");
      return;
    }
    form.hidden = true;
    view.hidden = false;
    // On a narrow screen the links scroll sideways: the page being shown stays in sight.
    view.querySelector('.admin-nav__link[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    signedIn = true;
    await startAll();
  };

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = form.querySelector<HTMLInputElement>("[data-admin-token]");
    token = input?.value.trim() ?? "";
    if (!token) return;
    try {
      localStorage.setItem(KEY, token);
    } catch {
      /* private mode */
    }
    if (input) input.value = "";
    void attempt();
  });

  document.querySelector("[data-admin-signout]")?.addEventListener("click", signOut);

  // Signed in or out in another tab: this one follows.
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY || (event.newValue ?? "") === token) return;
    token = event.newValue ?? "";
    if (token) void attempt();
    else showLogin();
  });

  void attempt();
}
