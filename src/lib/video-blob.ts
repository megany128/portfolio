/*
  Cloudflare Workers static assets answer Range requests with a plain 200 +
  full body instead of 206 Partial Content. Safari (and every browser on iOS,
  which is the same engine) probes `Range: bytes=0-1` before playing a <video>
  and refuses to play (blank box) when the probe fails. Blob URLs skip the
  range probe entirely, so there the mp4 is fetched whole and the element's
  src swapped to an object URL.

  That costs the whole file, so it is only done where it is needed and when it
  is needed: in WebKit, once the video is near the viewport, and for a video
  in a set of tabs (MediaTabs, `data-media`) only once its tab is the one
  showing (`data-active`). Every other browser plays the element's own src.
  On fetch failure the original src is left in place.

  The clips in project tiles (scripts/tile-video) do the same for themselves:
  they play only while on screen, and name their files in <source> children.
*/

const swapped = new WeakSet<HTMLVideoElement>();
const near = new WeakSet<HTMLVideoElement>();
let activeUrls: string[] = [];
let watchers: { disconnect: () => void }[] = [];
let cleanupRegistered = false;

/** Safari, and the other browsers on iOS: WebKit that is not Chromium. */
export function isWebKit(): boolean {
  const ua = navigator.userAgent;
  return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
}

/** Its turn to play: on screen soon, and not sitting behind another tab. */
function due(video: HTMLVideoElement): boolean {
  return near.has(video) && (!video.hasAttribute("data-media") || video.hasAttribute("data-active"));
}

function swap(video: HTMLVideoElement) {
  if (swapped.has(video)) return;
  const src = video.getAttribute("src");
  if (!src) return;
  swapped.add(video);

  fetch(src)
    .then((res) => {
      if (!res.ok) throw new Error(`${res.status} fetching ${src}`);
      return res.blob();
    })
    .then((blob) => {
      if (!video.isConnected) return;
      const url = URL.createObjectURL(blob);
      activeUrls.push(url);
      video.src = url;
      if (due(video)) video.play().catch(() => {});
    })
    .catch(() => {
      swapped.delete(video);
    });
}

/** After a page swap an autoplaying video can sit stalled with nothing fetched. */
function kick(video: HTMLVideoElement) {
  if (!video.autoplay || !video.paused) return;
  if (video.readyState === 0) video.load();
  video.play().catch(() => {});
}

export function initVideoBlobs() {
  if (!cleanupRegistered) {
    cleanupRegistered = true;
    document.addEventListener("astro:before-swap", () => {
      watchers.forEach((w) => w.disconnect());
      watchers = [];
      activeUrls.forEach((url) => URL.revokeObjectURL(url));
      activeUrls = [];
    });
  }

  const videos = Array.from(document.querySelectorAll<HTMLVideoElement>('video[src$=".mp4"]')).filter(
    (video) => !swapped.has(video) && !near.has(video),
  );
  if (!videos.length) return;

  const webkit = isWebKit();
  const arrive = (video: HTMLVideoElement) => {
    if (!due(video)) return;
    if (webkit) swap(video);
    else kick(video);
  };

  if (!("IntersectionObserver" in window)) {
    videos.forEach((video) => {
      near.add(video);
      arrive(video);
    });
    return;
  }

  // A screen's worth of warning, so the video is ready by the time it scrolls in.
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const video = entry.target as HTMLVideoElement;
        seen.unobserve(video);
        near.add(video);
        arrive(video);
      }
    },
    { rootMargin: "100% 0px" },
  );
  // A tab being chosen is the other way a video's turn comes.
  const chosen = new MutationObserver((records) => {
    for (const record of records) arrive(record.target as HTMLVideoElement);
  });
  for (const video of videos) {
    seen.observe(video);
    if (video.hasAttribute("data-media")) {
      chosen.observe(video, { attributes: true, attributeFilter: ["data-active"] });
    }
  }
  watchers.push(seen, chosen);
}
