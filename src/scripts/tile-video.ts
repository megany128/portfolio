/* Tile loops play only while their tile is on screen, and never under
   reduced motion. Set up again after each view transition. */
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
let observer: IntersectionObserver | null = null;
let followers: (() => void)[] = [];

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
          video.play().catch(() => {});
        } else {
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
