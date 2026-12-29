/* Tile loops play only while their tile is on screen, and never under
   reduced motion. Set up again after each view transition. */
import { isWebKit } from "../lib/video-blob";

const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
let observer: IntersectionObserver | null = null;
let followers: (() => void)[] = [];
/** The tiles on screen now: a clip that arrives late plays only if its tile still is. */
let onScreen = new WeakSet<HTMLVideoElement>();
/** Clips fetched whole for Safari, by address, kept for the visit: a tile seen again does not fetch twice. */
const fetched = new Map<string, Promise<string>>();

/* Safari will not play a clip straight from this site's assets (see lib/video-blob). There
   the mp4 is fetched whole the first time its tile comes on screen, and played from memory.
   Until it arrives, and if it never does, the tile keeps its poster. */
function play(video: HTMLVideoElement) {
  const file = isWebKit() ? video.querySelector<HTMLSourceElement>('source[type="video/mp4"]')?.getAttribute("src") : null;
  if (!file) {
    video.play().catch(() => {});
    return;
  }
  let clip = fetched.get(file);
  if (!clip) {
    clip = fetch(file).then(async (res) => {
      if (!res.ok) throw new Error(`${res.status} fetching ${file}`);
      return URL.createObjectURL(await res.blob());
    });
    fetched.set(file, clip);
    clip.catch(() => fetched.delete(file));
  }
  clip
    .then((url) => {
      if (!video.isConnected) return;
      if (video.getAttribute("src") !== url) {
        // Its own files would be asked for again, and refused again.
        video.querySelectorAll("source").forEach((source) => source.remove());
        video.src = url;
      }
      if (onScreen.has(video) && !reduce.matches) video.play().catch(() => {});
    })
    .catch(() => {
      /* Not fetched: it is tried again the next time the tile comes on screen. */
    });
}

/* A card that grows with its clip: each frame, show the share of the
   height its `data-reveal` steps give for the clip's current time. */
function follow(video: HTMLVideoElement) {
  const box = video.closest<HTMLElement>("[data-reveal]");
  if (!box) return;
  let steps: [number, number][] = [];
  try {
    steps = JSON.parse(box.dataset.reveal ?? "[]");
  } catch {
    return;
  }
  if (!steps.length) return;
  let frame = 0;
  let shown = -1;
  const tick = () => {
    let share = steps[0][1];
    for (const [at, value] of steps) if (video.currentTime >= at) share = value;
    if (share !== shown) {
      shown = share;
      box.style.setProperty("--tile-show", String(share));
    }
    frame = requestAnimationFrame(tick);
  };
  const run = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(tick);
  };
  const rest = () => cancelAnimationFrame(frame);
  video.addEventListener("play", run);
  video.addEventListener("pause", rest);
  followers.push(() => {
    rest();
    video.removeEventListener("play", run);
    video.removeEventListener("pause", rest);
  });
}

function stop() {
  observer?.disconnect();
  observer = null;
  followers.forEach((off) => off());
  followers = [];
  onScreen = new WeakSet();
  document.querySelectorAll<HTMLVideoElement>("video[data-tile-video]").forEach((v) => v.pause());
}

function start() {
  stop();
  const videos = document.querySelectorAll<HTMLVideoElement>("video[data-tile-video]");
  if (!videos.length || reduce.matches) return;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const video = entry.target as HTMLVideoElement;
        if (entry.isIntersecting) {
          onScreen.add(video);
          play(video);
        } else {
          onScreen.delete(video);
          video.pause();
        }
      }
    },
    { threshold: 0.25 },
  );
  videos.forEach((v) => {
    follow(v);
    observer!.observe(v);
  });
}

document.addEventListener("astro:page-load", start);
document.addEventListener("astro:before-swap", stop);
reduce.addEventListener("change", start);
