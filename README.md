<p align="center">
  <a href="https://meganyap.me">
    <img src="docs/readme/home.jpg" alt="The home page of meganyap.me: a grid of project tiles beside a short bio, with a small pixel pet in the corner" />
  </a>
</p>

# meganyap.me

My personal portfolio: a design-focused, interactive site built with Astro and deployed on Cloudflare Workers.

## Features

- **Work.** Case studies assembled from reusable blocks (figures, metrics, media tabs, side-by-side columns), with a filter between internships and side projects.
- **Sticker Club.** Four stickers are hidden around the site. Finding the first one issues a visitor card you can rename, draw on and arrange your stickers on. Approved cards join a wall of everyone else's, and there is something to unlock once you have all four.
- **Sproutie.** A small pixel pet who lives in the footer. He can be dragged out, poked, thrown around and dressed in hats, and he has something to say about whichever page you are on.
- **Small games.** A few are tucked around the site, one of them with a leaderboard.
- **Design system.** `/design-system` documents the tokens (colour, type, space, motion), icons and components the site is built from.
- **About.** Photos, experience and appearances, with my local time and weather in the side rail.
- **Admin.** A case study editor with drafts, revisions and publishing, plus card moderation and editors for the pet's lines and the sticker hints.
- **The old portfolio.** The previous version, with its starfield and visitor gallery, is kept at `/v1`.
- Responsive, with motion that respects `prefers-reduced-motion`.

<p align="center">
  <img src="docs/readme/sticker-club.jpg" alt="The Sticker Club page: a visitor card with a name, a drawing and two stickers, in a row of other visitors' cards" />
</p>

## Tech Stack

- **Astro 7** — SSR with file-based routing and View Transitions
- **Cloudflare Workers + D1** — edge hosting with SQLite for cards, scores and case studies
- **Tailwind CSS v4** — styling via Vite plugin
- **GSAP** — animation on the old portfolio
- **TypeScript**

## Getting Started

```bash
pnpm install
pnpm dev
```

Other scripts:

```bash
pnpm build      # build for Cloudflare Workers
pnpm preview    # preview production build
pnpm check      # TypeScript checking
```

## Project Structure

```
src/
├── components/
│   ├── site/          # header, footer, side rail, cursor, the pet, party mode
│   ├── club/          # sticker and visitor card
│   ├── games/         # the game overlay
│   ├── casestudy-v2/  # case study page and its blocks
│   ├── admin/         # admin-only editors
│   ├── ui/            # shared primitives (Button, Tag, Field, Icon, Hat…)
│   └── …              # the old portfolio's components (home, gallery, onboarding…)
├── content/
│   └── case-studies/  # each case study's starting content, as JSON
├── layouts/           # SiteLayout (the site), DsLayout, AdminLayout, BaseLayout (old)
├── lib/               # data and server helpers: club cards, case studies, pet lines, visitors
├── pages/
│   ├── index.astro, about.astro, sticker-club.astro, 404.astro
│   ├── work/          # case study pages
│   ├── design-system/ # the design system
│   ├── admin/         # case study editor, moderation, pet lines, hints
│   ├── api/           # server endpoints
│   └── v1/            # the old portfolio
├── scripts/
│   ├── games/         # the games and their leaderboard
│   └── admin/         # case study editor
└── styles/            # design tokens, fonts, global styles
migrations/            # D1 schema migrations
scripts/               # share-image and maintenance scripts
```
