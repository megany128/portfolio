/*
  The Sticker Club before a visitor has a card: earlier visitors' cards hang
  in a space that goes on in every direction. They drift towards the
  visitor; a drag slides the whole space, nearer cards further than far
  ones, and a throw carries on and slows. The pointer lifts the card under
  it, and a click brings that card up to the middle to be looked at. A
  scroll over it slides the space too, either way, as it turns the row of
  cards once there is one, and a pinch goes into it or back out. The words
  keep an oval clear of cards, and stand aside while the space is being
  moved or a card is up.
*/

interface Drifter {
  el: HTMLElement;
  /* Where it hangs, each from 0 to 1; the space wraps round on all three. */
  X: number;
  Y: number;
  Z: number;
  lean: number;
  hot: boolean;
  hover: number;
  up: number;
  /* How much wider than the others it is laid out while it is up (sharp text). */
  wide: number;
  live: boolean;
}

/* Seconds for one card to come all the way through. */
const LOOP = 80;
/* A drag follows the hand as a card this near would. */
const GRIP = 0.7;
/* How wide a card is once it has been brought up, and the most the space is thrown at (widths a second). */
const UP_W = 496;
const THROW_MAX = 1.6;
/* A scroll of the page that carries on over the cards is still the page's, for this long after its last step (ms). */
const QUIET = 180;
/* How far into the space a pinch goes: for a doubling of the fingers' spread, and for a step of a trackpad's pinch. */
const PINCH_DEPTH = 0.3;
const PINCH_STEP = 0.0016;

const frac = (v: number) => v - Math.floor(v);
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
/* Nearest way round the space, from -0.5 to 0.5. */
const wrap = (v: number) => v - Math.round(v);

/** Sets the cards in `root` (each `[data-drift]`) adrift, with `copy` as the words they keep clear of. Returns what stops it. */
export function startField(root: HTMLElement, copy: HTMLElement): () => void {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const els = [...root.querySelectorAll<HTMLElement>("[data-drift]")];
  const N = els.length;
  if (!N) return () => undefined;

  /* The same scatter on every visit, and an even one: no clumps, no gaps. */
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items: Drifter[] = els.map((el, i) => ({
    el,
    X: frac(0.31 + i * 0.7548776662),
    Y: frac(0.17 + i * 0.5698402909),
    Z: i / N,
    lean: (rnd() - 0.5) * 8,
    hot: false,
    hover: 0,
    up: 0,
    wide: 1,
    live: false,
  }));
  const byEl = new Map(items.map((it) => [it.el, it]));
  const itemAt = (target: EventTarget | null) => {
    const el = target instanceof Element ? target.closest<HTMLElement>("[data-drift]") : null;
    return el ? (byEl.get(el) ?? null) : null;
  };

  const ac = new AbortController();
  const { signal } = ac;

  let cardW = 280;
  const measure = () => (cardW = parseFloat(getComputedStyle(root).getPropertyValue("--card-w")) || 280);
  measure();

  let panX = 0;
  let panY = 0;
  /* A small push at the start: the space is seen to move, and so to be movable. */
  let vx = reduce ? 0 : 0.09;
  let vy = 0;
  let fly = 0;
  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  /* The cards and the words come in from nothing. */
  let intro = reduce ? 1 : 0;
  /* 1 while the words keep their oval clear, 0 while the space is being moved. */
  let clear = 1;
  let clearTo = 1;
  let clearTimer = 0;
  /* The card that is up, and how far the rest have stepped back for it. */
  let up: Drifter | null = null;
  let back = 0;
  let dragging = false;
  let press: { id: number; x: number; y: number; lx: number; ly: number; lt: number; item: Drifter | null } | null = null;
  let raf = 0;
  let last = 0;
  let alive = true;
  let onScreen = true;
  let copyShown = true;
  /* What a scroll has asked for and the space has yet to move by. */
  let owedX = 0;
  let owedY = 0;
  let owedZ = 0;
  /* Fingers down on a touch screen, and how far apart two of them were at the last look. */
  const touches = new Map<number, { x: number; y: number }>();
  let spreadWas = 0;
  let pageAt = -Infinity;
  let lifted = false;

  const lift = (it: Drifter | null) => {
    up = it;
    if (!it) return;
    /* Laid out at its full size while it is up, and scaled to match: the words on it stay sharp. */
    const w = Math.min(UP_W, root.clientWidth - 48);
    it.wide = w / cardW;
    it.el.style.setProperty("--card-w", `${w}px`);
  };

  const spread = () => {
    const [a, b] = [...touches.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  /* Further into the space (or, below zero, back out of it), by so much of its depth. */
  const dive = (by: number) => {
    owedZ = clamp(owedZ + by, -0.5, 0.5);
    aside();
    wake();
  };
  root.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          /* A second finger: it is a pinch now, not a drag. */
          if (dragging) root.removeAttribute("data-dragging");
          dragging = false;
          press = null;
          vx = vy = 0;
          spreadWas = spread();
          if (up) lift(null);
          return;
        }
      }
      if (e.button !== 0 || press || touches.size > 1) return;
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, lt: e.timeStamp, item: itemAt(e.target) };
    },
    { signal },
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse") {
        tx = e.clientX / window.innerWidth - 0.5;
        ty = e.clientY / window.innerHeight - 0.5;
      }
      const finger = touches.get(e.pointerId);
      if (finger) {
        finger.x = e.clientX;
        finger.y = e.clientY;
        if (touches.size === 2) {
          const now = spread();
          if (spreadWas > 0 && now > 0) dive(Math.log2(now / spreadWas) * PINCH_DEPTH);
          spreadWas = now;
          return;
        }
      }
      if (!press || e.pointerId !== press.id) return;
      if (!dragging) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
        dragging = true;
        lift(null);
        clearTo = 0;
        window.clearTimeout(clearTimer);
        root.setPointerCapture(press.id);
        root.setAttribute("data-dragging", "");
      }
      const kx = 1 / (Math.max(root.clientWidth * 2.2, 1500) * GRIP);
      const ky = 1 / (Math.max(root.clientHeight * 2.4, 1400) * GRIP);
      const dx = (e.clientX - press.lx) * kx;
      const dy = (e.clientY - press.ly) * ky;
      const dt = Math.max(0.004, (e.timeStamp - press.lt) / 1000);
      panX -= dx;
      panY -= dy;
      /* What it is let go with: the last few moves, smoothed. */
      vx += (-dx / dt - vx) * 0.4;
      vy += (-dy / dt - vy) * 0.4;
      press.lx = e.clientX;
      press.ly = e.clientY;
      press.lt = e.timeStamp;
    },
    { signal, passive: true },
  );
  const release = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (!press || e.pointerId !== press.id) return;
    const was = press;
    press = null;
    if (dragging) {
      dragging = false;
      root.removeAttribute("data-dragging");
      /* Held still before letting go, it stays where it was put. */
      if (reduce || e.timeStamp - was.lt > 90) vx = vy = 0;
      vx = clamp(vx, -THROW_MAX, THROW_MAX);
      vy = clamp(vy, -THROW_MAX, THROW_MAX);
      aside();
      return;
    }
    if (e.type === "pointercancel") return;
    /* A click: the card under it comes up; with one up already, it goes back. */
    lift(up ? null : was.item?.live ? was.item : null);
  };
  window.addEventListener("pointerup", release, { signal });
  window.addEventListener("pointercancel", release, { signal });
  root.addEventListener(
    "pointerover",
    (e) => {
      const it = e.pointerType === "mouse" ? itemAt(e.target) : null;
      if (it) it.hot = true;
    },
    { signal },
  );
  root.addEventListener(
    "pointerout",
    (e) => {
      const it = itemAt(e.target);
      if (it) it.hot = false;
    },
    { signal },
  );
  /* The words stand aside for as long as the space is being moved, and a moment more. */
  const aside = () => {
    clearTo = 0;
    window.clearTimeout(clearTimer);
    clearTimer = window.setTimeout(() => (clearTo = 1), 900);
  };
  root.addEventListener(
    "wheel",
    (e) => {
      /* A pinch on a trackpad comes as a scroll with the control key down. */
      if (e.ctrlKey) {
        e.preventDefault();
        if (up) lift(null);
        return dive(-e.deltaY * (e.deltaMode === 1 ? 32 : 1) * PINCH_STEP);
      }
      if (e.timeStamp - pageAt < QUIET) return void (pageAt = e.timeStamp);
      e.preventDefault();
      if (dragging) return;
      const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? root.clientHeight : 1;
      owedX += (e.deltaX * unit) / (Math.max(root.clientWidth * 2.2, 1500) * GRIP);
      owedY += (e.deltaY * unit) / (Math.max(root.clientHeight * 2.4, 1400) * GRIP);
      vx = vy = 0;
      if (up) lift(null);
      aside();
      wake();
    },
    { signal, passive: false },
  );
  window.addEventListener(
    "wheel",
    (e) => {
      if (!(e.target instanceof Node && root.contains(e.target))) pageAt = e.timeStamp;
    },
    { signal, passive: true, capture: true },
  );
  /* Safari on a Mac tells of a trackpad's pinch in its own way. */
  let scaleWas = 1;
  const pinched = (e: Event) => {
    e.preventDefault();
    const scale = (e as Event & { scale?: number }).scale || 1;
    if (e.type === "gesturechange") dive(Math.log2(scale / scaleWas) * PINCH_DEPTH);
    else if (up) lift(null);
    scaleWas = scale;
  };
  root.addEventListener("gesturestart", (e) => ((scaleWas = 1), pinched(e)), { signal });
  root.addEventListener("gesturechange", pinched, { signal });
  document.addEventListener("keydown", (e) => e.key === "Escape" && up && lift(null), { signal });
  window.addEventListener("resize", measure, { signal });

  const draw = (now: number) => {
    raf = 0;
    if (!alive) return;
    if (onScreen && !document.hidden) raf = requestAnimationFrame(draw);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    const w = root.clientWidth;
    const h = root.clientHeight;
    /* How wide and tall the space is, for a card right up close. */
    const bx = Math.max(w * 2.2, 1500);
    const by = Math.max(h * 2.4, 1400);
    const ease = (rate: number) => (reduce ? 1 : Math.min(1, dt * rate));

    if (!dragging) {
      /* A scroll is taken up over a few frames: a wheel that turns in steps still slides. */
      const take = ease(14);
      panX += owedX * take;
      panY += owedY * take;
      owedX -= owedX * take;
      owedY -= owedY * take;
      panX += vx * dt;
      panY += vy * dt;
      const slow = Math.exp(-dt * 2.4);
      vx *= slow;
      vy *= slow;
    }
    if (!reduce) fly += (dt / LOOP) * (up ? 0.15 : 1);
    const dived = owedZ * ease(10);
    fly += dived;
    owedZ -= dived;
    px += ((dragging ? 0 : tx) - px) * ease(4);
    py += ((dragging ? 0 : ty) - py) * ease(4);
    intro += (1 - intro) * ease(2.5);
    clear += (clearTo - clear) * ease(6);
    back += ((up ? 1 : 0) - back) * ease(8);

    /* Out of sight the words are out of reach too: the hint under them is not clicked by mistake. */
    const words = clear * (1 - back) * intro;
    copy.style.opacity = words.toFixed(3);
    if (words > 0.05 !== copyShown) copy.style.visibility = (copyShown = words > 0.05) ? "" : "hidden";
    /* A card that is up, or on its way back, is in front of the words. */
    if (back > 0.01 !== lifted) root.toggleAttribute("data-lifted", (lifted = back > 0.01));

    for (const it of items) {
      const z = frac(it.Z + fly);
      const u = wrap(it.X - panX);
      const v = wrap(it.Y - panY);
      let s = 0.14 + z * z * 0.86;
      let x = u * bx * s - px * s * 64;
      let y = v * by * s - py * s * 40;
      /* Far off it is faint; it fades in at the back, out at the front, and out where the space wraps round. */
      const seam = 1 - clamp((Math.max(Math.abs(u), Math.abs(v)) - 0.4) / 0.1);
      const oval = clamp((Math.hypot(x / Math.min(360, w * 0.42), y / 132) - 1) / 0.45);
      let o =
        Math.min(clamp(z / 0.12), clamp((1 - z) / 0.1), seam, 1 - clear * (1 - oval)) * (0.3 + 0.7 * clamp(z * 1.6)) * intro;
      let ry = -clamp(x / (w / 2), -1, 1) * 24;
      let rx = clamp(y / (h / 2), -1, 1) * 8;
      let lean = it.lean;

      /* Only a card that can be seen can be pointed at. */
      const live = o > 0.2;
      if (live !== it.live) {
        it.live = live;
        it.el.style.pointerEvents = live ? "auto" : "none";
        if (!live) it.hot = false;
      }

      it.hover += ((it.hot && !dragging && !up ? 1 : 0) - it.hover) * ease(12);
      it.up += ((it === up ? 1 : 0) - it.up) * ease(9);
      if (it.up < 0.002 && it !== up && it.wide !== 1) {
        it.wide = 1;
        it.el.style.removeProperty("--card-w");
      }

      if (it.up > 0.002) {
        /* On its way up to the middle, or back: flat, whole and in front of everything. */
        const e = 1 - (1 - it.up) ** 3;
        x *= 1 - e;
        y *= 1 - e;
        s += (it.wide - s) * e;
        o += (1 - o) * e;
        ry *= 1 - e;
        rx *= 1 - e;
        lean *= 1 - e;
      } else {
        /* Under the pointer it straightens and comes forward; the rest step back for a card that is up. */
        s *= 1 + 0.08 * it.hover;
        o = (o + (1 - o) * it.hover) * (1 - 0.8 * back);
        ry *= 1 - it.hover;
        rx *= 1 - it.hover;
        lean *= 1 - it.hover;
      }
      it.el.style.opacity = o.toFixed(3);
      it.el.style.zIndex = String(it.up > 0.002 ? 300 : Math.round(z * 100) + (it.hover > 0.5 ? 100 : 0));
      it.el.style.transform =
        `translate(-50%, -50%) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) ` +
        `rotateY(${ry.toFixed(1)}deg) rotateX(${rx.toFixed(1)}deg) rotate(${lean.toFixed(1)}deg) scale(${(s / it.wide).toFixed(4)})`;
    }
  };
  const wake = () => {
    if (raf || !alive) return;
    last = 0;
    raf = requestAnimationFrame(draw);
  };
  wake();

  /* It only runs while it can be seen. */
  document.addEventListener("visibilitychange", wake, { signal });
  if ("IntersectionObserver" in window) {
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = !!entry?.isIntersecting;
      if (onScreen) wake();
    });
    seen.observe(root);
    signal.addEventListener("abort", () => seen.disconnect());
  }

  return () => {
    alive = false;
    ac.abort();
    cancelAnimationFrame(raf);
    window.clearTimeout(clearTimer);
    root.removeAttribute("data-dragging");
    root.removeAttribute("data-lifted");
    copy.style.opacity = "";
    copy.style.visibility = "";
  };
}
