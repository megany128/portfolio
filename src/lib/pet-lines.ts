/*
  Everything the pet can say. Each group is the set of lines for one moment;
  the scripts that make him speak read a group through `petLines` and never
  hold the words themselves, so the admin page (/admin/pet) can change them.

  PET_LINES holds the words as they ship. PET_GROUPS describes each group for
  the admin page (and is left out of the site's own scripts, which only ever
  read PET_LINES). What Megan changes is kept in D1 and handed to the page as
  a small JSON script (see SiteLayout and pet-lines-server).
*/

export const PET_LINES = {
  /* ── In his box, before he is let out ────────────────────────────── */
  "first-hello": ["you found me!"],
  "footer-clicks": ["hi!", "drag me out, please", "let me out!", "can you get me out of here?", "pick me up and drag me out there"],
  "footer-pleas": [
    "let me out!",
    "can you get me out of here?",
    "drag me out, please",
    "pick me up and drag me out there",
    "LET ME OUT!!!",
    "it's cramped in here",
  ],
  "idle-footer": [
    "zzz...",
    "anyone there?",
    "psst",
    "hello? out there?",
    "it's cramped in here",
    "i can see the page from here...",
    "you could drag me out, you know",
    "megan hasn't fed me in three days",
    "i've counted every pixel in here",
    "nice room, right?",
    "i made my bed!",
    "say hi to my sprout",
    "tick tock tick tock",
    "wish i had a window",
  ],
  "drag-out": ["yes! out, out!", "keep going!", "to the page!"],
  "so-close": ["so close!", "further! onto the page!", "almost. try again?"],
  freed: ["i'm free!!!"],
  "key-out": ["fine, i'll let myself out"],

  /* ── Poked ───────────────────────────────────────────────────────── */
  "click-mild": ["heya!", "hi there", "sup", "yo", "oh hi"],
  "click-meh": ["still here", "again?", "hi again", "yes?", "pspsps"],
  "click-annoyed": ["why do you keep poking me?", "stop that", "okay okay", "quit it", "enough."],
  "click-done": ["rude.", "really?", "ow.", "i'm not a button", "stop!"],
  "click-home": ["can i come out again?", "drag me out again, please", "it's lonely in here :(", "i miss the page", "pretty please?"],
  "poke-count": ["this is the {nth} time someone has poked me :("],

  /* ── Picked up, dropped and shaken ───────────────────────────────── */
  drag: ["where are you taking me?", "put me down!", "wheeee", "careful, careful", "oh no"],
  drop: ["phew", "back on land", "on my feet again!"],
  "free-again": ["free again!", "fresh air!", "much better"],
  "back-home": ["aw. back in here?", "nooo, not the box", "but i liked it out there :(", "okay okay i'll stay"],
  dizzy: ["whoaa....", "ugh.", "...stars", "head spinny"],

  /* ── Up on something ─────────────────────────────────────────────── */
  "ledge-land": [
    "nice view up here",
    "i can see everything!",
    "ooh a perch",
    "cozy spot",
    "i live here now",
    "higher ground!",
    "king of the hill",
    "don't look down",
  ],
  "roof-land": ["i'm on my roof!", "top of the box!", "king of the box", "i can see my bed from here"],
  "ledge-idle": [
    "kinda high up huh",
    "wonder what's below",
    "living on the edge",
    "i'm supervising",
    "overseeing operations",
    "this is my kingdom now",
    "megan can't reach me up here",
    "contemplating existence",
    "eep this is kinda high",
  ],
  "ledge-idle-tile": ["this project looks cool", "click it! click it!", "megan worked hard on this"],
  "ledge-fall": ["AHHH", "woah woah woah", "not again!", "gravity why", "i slipped!!", "mayday mayday", "aaand down we go"],
  "ledge-wobble": [
    "w-woah!",
    "hey! steady!",
    "earthquake!!",
    "whoaaa",
    "i'm gonna fall!",
    "hold on hold on",
    "the ground is moving!",
    "stop scrolling!",
    "ahhh shaky!",
    "too wobbly!!",
  ],

  /* ── Left alone ──────────────────────────────────────────────────── */
  idle: [
    "just walking",
    "anyone there?",
    "hmm",
    "psst",
    "megan hasn't fed me in three days",
    "left, right, left, right",
    "is it lunch yet?",
    "nice cursor",
    "i wonder what's up there",
    "do you ever just... walk?",
    "i've counted every pixel down here",
  ],
  "idle-home": [
    "it's quiet in here",
    "hmm",
    "i miss the page",
    "is it fun out there?",
    "just me and my sprout",
    "can i come out now?",
    "the clock is so loud",
  ],
  "idle-ledges": ["i bet i could stand on one of those...", "try dropping me on something!"],
  "idle-pong": ["don't throw me at the side of the screen", "i bounce, you know"],

  /* ── Where Megan is: the hour there, and the sky ─────────────────── */
  "time-night": ["shh. megan's asleep", "it's the middle of the night where megan is", "megan's asleep. i'm in charge"],
  "time-early": [
    "megan's barely awake right now",
    "it's early where megan is",
    "megan's probably still yawning",
    "megan's still sleepie right now",
  ],
  "time-day": ["megan's probably at her desk", "megan's meant to be working right now", "megan's locked in right now!"],
  "time-evening": [
    "megan's probably playing a board game right now",
    "it's evening where megan is",
    "megan's off the clock. hurrah!",
  ],
  "time-late": ["megan should be going to bed", "it's late where megan is", "megan should be asleep but she's not"],
  "weather-rain": ["megan needs an umbrella!", "it's raining where megan is", "megan's getting rained on"],
  "weather-storm": [
    "there's a storm where megan is",
    "there's thunder where megan is. yikes!",
    "stormy where megan is. glad i'm in here",
  ],
  "weather-sun": ["it's sunny where megan is", "megan needs sunscreen!", "beautiful weather today!"],
  "weather-moon": ["clear night where megan is", "megan could go stargazing", "not a cloud where megan is tonight"],
  "weather-cloud": ["it's cloudy where megan is", "clouds all over where megan is", "megan can't see the sky right now"],
  "weather-fog": ["it's foggy where megan is", "megan can't see a thing out there", "fog where megan is. spooky!"],
  "weather-snow": ["it's snowing where megan is!", "megan needs a coat!", "there's snow where megan is. i want to see"],

  /* ── The page he is on ───────────────────────────────────────────── */
  "page-work": ["megan made all of these", "click a case study. they're good.", "take your time. i live here"],
  "page-case": [
    "this one's a good read",
    "so many screens",
    "megan designed all of this!",
    "lots of thinking in here",
    "the pictures are the best bit",
    "there's another one after this",
  ],
  "page-case-hint": ["read to the end. trust me."],
  "page-case-gcal-wrapped": ["23 thousand wraps. that's a lot of calendars", "what would your calendar say about you?"],
  "page-case-splunk": ["alerts. so many alerts", "it's always the bugs. yuck!"],
  "page-case-lingofable": ["learning with stories. i like stories", "it's on the app store, you know", "read me one?"],
  "page-case-cu-reviews": ["3,000 students use this", "five stars from me", "i never went to class"],
  "page-about": ["that's megan!", "click the photos", "she likes board games", "i've known her for ages"],
  "page-system": [
    "so this is what i'm made of",
    "everything in its place",
    "look at all the colours",
    "hey, that's me!",
    "megan loves a grid",
    "try pressing the buttons",
  ],
  "page-system-hint": ["something's hidden on this page..."],
  "page-lost": ["this page fell off a ledge", "nothing here but me", "lost? me too"],

  /* ── Stickers and the Sticker Club ───────────────────────────────── */
  "sticker-new": ["that's a sticker! it's on your card", "a sticker! go look in the sticker club", "ooh, a sticker for your card"],
  "sticker-all": ["that's every sticker!! go to the sticker club!!!"],
  "page-club-none": ["no stickers yet...", "they're hidden all over", "find one and you get a card", "psst. i might be one of them"],
  "page-club-some": [
    "oooh, look at your stickers",
    "nice card!",
    "you can draw on your card",
    "try peeling one off",
    "scroll sideways. other people's cards!",
    "change your name if you like",
    "whose card is that one?",
  ],
  "club-progress": ["{found} down, {left} to go"],
  "page-club-all": [
    "oooh, look at all your stickers",
    "a full card!!",
    "you found them all!",
    "peel one off, i dare you",
    "go and look at everyone else's cards!",
  ],
  "draw-tip": ["psst. you can draw on your card"],
  "card-tips": [
    "that's your card. click the name to change it",
    "you can draw on it too. anywhere on the card",
    "and the stickers peel off. stick them where you like",
  ],
  "club-carry": ["look what i found!!"],
  "club-complete": ["you found them all!!"],

  /* ── Sticker hints (the Sticker Club page shows these; he does not say them) ── */
  "sticker-hint-pet": ["Someone is trapped in a box!"],
  "sticker-hint-pong": ["He's full of energy! Always bouncing off the walls."],
  "sticker-hint-invaders": ["Sproutie might have been a pepper shaker in a past life."],
  "sticker-hint-maze": ["Not every page can be found."],

  /* ── Hats ────────────────────────────────────────────────────────── */
  "hat-thanks": ["ooh, for me?", "thanks!", "how do i look?", "fits great"],
  "hat-wizard": ["i'm a wizard!!", "abracadabra!", "ooh. fancy."],
  "hat-all": ["that's all my hats!"],
  "hat-hint-mouse": ["right-click me to change hats"],
  "hat-hint-touch": ["press and hold me to change hats"],
  "hat-swap": ["how do i look?", "ooh, fancy", "this one's nice", "very me"],
  "hat-off": ["hat off", "just me"],
  "idle-no-hats": ["i've lost my hats...", "seen a hat anywhere?"],
  "idle-some-hats": ["nice hat, right?", "i think i have more hats somewhere", "i could change hats, you know"],
  "hats-left-one": ["{n} more hat out there somewhere"],
  "hats-left-many": ["{n} more hats out there somewhere"],

  /* ── Party mode ──────────────────────────────────────────────────── */
  "party-locked-none": ["find all four stickers first!"],
  "party-locked-some": ["find all four stickers first!", "locked! {left} stickers to go", "not yet. {have} of four stickers found"],
  "party-locked-one": ["find all four stickers first!", "so close. one sticker left", "one more sticker and it's party time"],
  "party-unlocked": ["party mode unlocked!! flip the switch up top"],
  "party-ask": [
    "psst. turn on party mode",
    "i want to party. flip the switch up top",
    "party mode? please?",
    "the switch by the icons. go on",
    "i've been practising my moves",
  ],
  "party-on": ["PARTY!!"],
  party: ["this is my song!", "dance with me", "la la la", "turn it up!", "best. day. ever.", "look at my moves"],
  "party-poke": [
    "let me party in peace",
    "not now, i'm dancing",
    "hey! mid-move!",
    "you're throwing off my rhythm",
    "poke me on the beat at least",
    "dance, don't poke",
    "careful, i'm spinning",
    "shh. this is the good bit",
  ],
  "party-footer": ["let me out i want to party!!!"],
  "party-build": ["here it comes..."],
  "party-drop": ["IT'S THE DROP"],
  "party-over": ["aw. five more minutes?", "party's over. i'll sweep up", "phew. my legs needed that", "same time tomorrow?"],

  /* ── The maze ────────────────────────────────────────────────────── */
  "maze-hint": ["there's something mysterious in this maze"],
  "maze-wander": ["left? no, right", "i think we've been here", "it's very dark", "this way. probably"],
  "maze-bugs": ["uh oh. bugs"],
  "maze-chased": ["run!!", "it saw us", "go go go", "not this way"],
  "maze-caught": ["ow. bugs.", "they got me", "back to the start.."],
  "maze-sprout": ["ooh, brighter", "much better"],
  "maze-near": ["ooh, shiny"],
  "maze-found": ["found it!!", "got it!!"],
  "maze-again": ["another one? ok", "come on, i just only solved the last one"],

  /* ── Sprout pong ───────────────────────────────────────────────────── */
  "pong-how": ["move your paddle to hit"],
  "pong-rally": ["wheee", "i'm getting dizzy", "keep it going!", "faster!!"],
  "pong-won-point": ["ha!", "nice one", "yes!"],
  "pong-lost-point": ["oof", "ow", "that one was fast"],
  "pong-won-game": ["we won!!", "yesss"],
  "pong-lost-game": ["aw. again?", "so close"],

  /* ── Sprout invaders ────────────────────────────────────────────────────── */
  "invaders-start": ["here they come!"],
  "invaders-wave": ["wave {n}!"],
  "invaders-spread": ["triple shot!"],
  "invaders-rapid": ["rapid fire!"],
  "invaders-shield": ["shield!"],
  "invaders-life": ["extra life!"],
  "invaders-over": ["game over :("],
} satisfies Record<string, string[]>;

export type PetGroupId = keyof typeof PET_LINES;

export function isPetGroup(id: unknown): id is PetGroupId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(PET_LINES, id);
}

/* ── Reading them on the site ──────────────────────────────────────── */

/** The id of the JSON script the layout writes Megan's changes into. */
export const PET_LINES_SCRIPT = "pet-lines";

let changed: Partial<Record<PetGroupId, string[]>> | null = null;

/** Megan's changes, read once from the page. Anything not shaped like a list of lines is passed over. */
function changes(): Partial<Record<PetGroupId, string[]>> {
  if (changed) return changed;
  const found: Partial<Record<PetGroupId, string[]>> = {};
  if (typeof document === "undefined") return found;
  const script = document.getElementById(PET_LINES_SCRIPT);
  // No script on this page (yet): the words as shipped, and look again next time.
  if (!script) return found;
  try {
    const data: unknown = JSON.parse(script.textContent || "{}");
    if (data && typeof data === "object") {
      for (const [id, lines] of Object.entries(data)) {
        if (!isPetGroup(id) || !Array.isArray(lines) || !lines.length) continue;
        if (lines.every((line) => typeof line === "string" && line.trim())) found[id] = lines as string[];
      }
    }
  } catch {
    /* Unreadable: the words as shipped. */
  }
  changed = found;
  return found;
}

/** The lines of one group: Megan's if she has changed them, otherwise the ones above. */
export function petLines(id: PetGroupId): string[] {
  return changes()[id] ?? PET_LINES[id];
}

/** The line of a group that only ever has one. */
export function petLine(id: PetGroupId): string {
  return petLines(id)[0] ?? PET_LINES[id][0]!;
}

/** Put numbers into a line: fill("{n} to go", { n: 2 }) → "2 to go". */
export function fill(line: string, values: Record<string, string | number>): string {
  return line.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole,
  );
}

/* ── What each group is, for the admin page ────────────────────────── */

export const PET_SECTIONS = [
  { id: "footer", title: "In his box" },
  { id: "poke", title: "Poked" },
  { id: "carry", title: "Picked up and dropped" },
  { id: "ledge", title: "Up on something" },
  { id: "idle", title: "Left alone" },
  { id: "where", title: "Where Megan is" },
  { id: "page", title: "The page he is on" },
  { id: "club", title: "Stickers and the Sticker Club" },
  { id: "hints", title: "Sticker hints" },
  { id: "hats", title: "Hats" },
  { id: "party", title: "Party mode" },
  { id: "maze", title: "The maze" },
  { id: "pong", title: "Sprout pong" },
  { id: "invaders", title: "Sprout invaders" },
] as const;

export type PetSectionId = (typeof PET_SECTIONS)[number]["id"];

export interface PetGroupInfo {
  section: PetSectionId;
  title: string;
  /** When he says it, in one sentence. */
  when: string;
  /**
   * How a line is chosen: one at random (the default), each in turn
   * ("order"), or there is exactly one line ("single").
   */
  how?: "order" | "single";
  /** Numbers a line may show, as {name}, and what each stands for. */
  values?: Record<string, string>;
  /** Of those, the ones every line must keep. */
  needs?: string[];
  /** The longest a line may be, where it is not said in his bubble (PET_LINE_MAX otherwise). */
  max?: number;
}

/** A sticker hint is a sentence on the page, not a bubble, so it may run longer. */
const HINT_MAX = 120;

export const PET_GROUPS: Record<PetGroupId, PetGroupInfo> = {
  "first-hello": { section: "footer", title: "First hello", when: "The first time anyone clicks him or picks him up.", how: "single" },
  "footer-clicks": {
    section: "footer",
    title: "First clicks",
    when: "Clicked in his box before he has been let out, one line per click.",
    how: "order",
  },
  "footer-pleas": { section: "footer", title: "Asking to be let out", when: "Clicked in his box after the first clicks have run out." },
  "idle-footer": { section: "footer", title: "Waiting in his box", when: "Now and then while he is still shut in his box." },
  "drag-out": { section: "footer", title: "Being carried out", when: "Picked up before he has ever been let out." },
  "so-close": { section: "footer", title: "Not quite out", when: "Dropped back inside his box, while still shut in." },
  freed: { section: "footer", title: "Let out", when: "The moment he is out of his box for the first time.", how: "single" },
  "key-out": {
    section: "footer",
    title: "Lets himself out",
    when: "Pressed three times with the keyboard, where there is no dragging him out.",
    how: "single",
  },

  "click-mild": {
    section: "poke",
    title: "First pokes",
    when: "The first two clicks in a row once he is out. About one time in three he says a line about the page, the time or the weather instead.",
  },
  "click-meh": { section: "poke", title: "A few pokes", when: "The third and fourth click in a row." },
  "click-annoyed": { section: "poke", title: "Too many pokes", when: "The fifth to seventh click in a row." },
  "click-done": { section: "poke", title: "Far too many pokes", when: "Every click after the seventh in a row." },
  "click-home": { section: "poke", title: "Poked in his box", when: "Clicked in his box after he has been put back in it. He is sad there." },
  "poke-count": {
    section: "poke",
    title: "Pokes ever",
    when: "Once a visit, the count of every poke he has ever had.",
    how: "single",
    values: { nth: "the count, as 1,234th" },
    needs: ["nth"],
  },

  drag: { section: "carry", title: "Carried", when: "Picked up once he is out." },
  drop: { section: "carry", title: "Put down", when: "Set down on the page or back where he started." },
  "free-again": { section: "carry", title: "Out again", when: "Carried out of his box onto the page, once he has been let out." },
  "back-home": { section: "carry", title: "Back in his box", when: "Carried from the page back into his box. He is sad about it." },
  dizzy: { section: "carry", title: "Dizzy", when: "Shaken from side to side." },

  "ledge-land": { section: "ledge", title: "Lands on something", when: "Dropped onto a card, a picture or anything else he can stand on." },
  "roof-land": { section: "ledge", title: "Lands on his box", when: "Dropped onto the top of his box in the sidebar." },
  "ledge-idle": { section: "ledge", title: "Standing up there", when: "Now and then while he is up on something." },
  "ledge-idle-tile": { section: "ledge", title: "Standing on a project", when: "With the lines above, when what he stands on is a project on the Work page." },
  "ledge-fall": { section: "ledge", title: "Falls off", when: "What he was standing on goes away." },
  "ledge-wobble": { section: "ledge", title: "The page moves", when: "The page scrolls while he is up on something." },

  idle: { section: "idle", title: "Walking about", when: "Now and then on any page, once he is out." },
  "idle-home": { section: "idle", title: "Back in his box", when: "Now and then when he has been put back in his box." },
  "idle-ledges": { section: "idle", title: "Things to stand on", when: "Now and then on a page with something he could stand on." },
  "idle-pong": { section: "idle", title: "Hinting at sprout pong", when: "Now and then until the sprout pong sticker is found." },

  "time-night": { section: "where", title: "Middle of the night", when: "On pages that show her time and weather, now and then when it is between midnight and 6am where Megan is." },
  "time-early": { section: "where", title: "Early morning", when: "On pages that show her time and weather, now and then when it is between 6 and 9am where Megan is." },
  "time-day": { section: "where", title: "Working day", when: "On pages that show her time and weather, now and then when it is between 9am and 6pm on a weekday where Megan is." },
  "time-evening": { section: "where", title: "Evening", when: "On pages that show her time and weather, now and then when it is between 6 and 10pm where Megan is." },
  "time-late": { section: "where", title: "Late evening", when: "On pages that show her time and weather, now and then when it is between 10pm and midnight where Megan is." },
  "weather-rain": { section: "where", title: "Rain", when: "On pages that show her time and weather, now and then when it is raining where Megan is." },
  "weather-storm": { section: "where", title: "Storm", when: "On pages that show her time and weather, now and then when there is a thunderstorm where Megan is." },
  "weather-sun": { section: "where", title: "Clear day", when: "On pages that show her time and weather, now and then when the sky is clear and it is day where Megan is." },
  "weather-moon": { section: "where", title: "Clear night", when: "On pages that show her time and weather, now and then when the sky is clear and it is night where Megan is." },
  "weather-cloud": { section: "where", title: "Cloudy", when: "On pages that show her time and weather, now and then when it is cloudy where Megan is." },
  "weather-fog": { section: "where", title: "Fog", when: "On pages that show her time and weather, now and then when it is foggy where Megan is." },
  "weather-snow": { section: "where", title: "Snow", when: "On pages that show her time and weather, now and then when it is snowing where Megan is." },

  "page-work": { section: "page", title: "Work", when: "On the Work page, on arrival and now and then." },
  "page-case": { section: "page", title: "Any case study", when: "On every case study, on arrival and now and then." },
  "page-case-hint": {
    section: "page",
    title: "Case study hint",
    when: "With the case study lines, until the party hat at the end of one is found.",
    how: "single",
  },
  "page-case-gcal-wrapped": { section: "page", title: "GCal Wrapped", when: "On the GCal Wrapped case study, with the lines for any case study." },
  "page-case-splunk": { section: "page", title: "Splunk", when: "On the Splunk case study, with the lines for any case study." },
  "page-case-lingofable": { section: "page", title: "Lingofable", when: "On the Lingofable case study, with the lines for any case study." },
  "page-case-cu-reviews": { section: "page", title: "CU Reviews", when: "On the CU Reviews case study, with the lines for any case study." },
  "page-about": { section: "page", title: "About", when: "On the About page, on arrival and now and then." },
  "page-system": { section: "page", title: "Design system", when: "On the design system pages, on arrival and now and then." },
  "page-system-hint": {
    section: "page",
    title: "Design system hint",
    when: "With the design system lines, until the wizard hat hidden there is found.",
    how: "single",
  },
  "page-lost": { section: "page", title: "Page not found", when: "On the page for an address that leads nowhere." },

  "sticker-new": { section: "club", title: "Finds a sticker", when: "A sticker has just been found, on any page but the Sticker Club." },
  "sticker-all": { section: "club", title: "Finds the last sticker", when: "The sticker just found was the last one.", how: "single" },
  "page-club-none": { section: "club", title: "Sticker Club, no stickers", when: "On the Sticker Club page before any sticker is found." },
  "page-club-some": { section: "club", title: "Sticker Club, some stickers", when: "On the Sticker Club page with some stickers found." },
  "club-progress": {
    section: "club",
    title: "How many are left",
    when: "With the lines above, while some stickers are still to be found.",
    how: "single",
    values: { found: "stickers found", left: "stickers still to find" },
  },
  "page-club-all": { section: "club", title: "Sticker Club, every sticker", when: "On the Sticker Club page with every sticker found." },
  "draw-tip": { section: "club", title: "Drawing tip", when: "Once, the first time a visitor has a card to look at.", how: "single" },
  "card-tips": {
    section: "club",
    title: "What the card can do",
    when: "His answers to the first pokes on the Sticker Club page, one per poke.",
    how: "order",
  },
  "club-carry": { section: "club", title: "Brings a sticker", when: "He walks in carrying a new sticker to the card.", how: "single" },
  "club-complete": { section: "club", title: "Card complete", when: "The last sticker lands on the card.", how: "single" },

  "sticker-hint-pet": {
    section: "hints",
    title: "The pet",
    when: "On the Sticker Club page after Give me a hint, while this is the next sticker to find.",
    how: "single",
    max: HINT_MAX,
  },
  "sticker-hint-pong": {
    section: "hints",
    title: "The sprout pong",
    when: "On the Sticker Club page after Give me a hint, while this is the next sticker to find.",
    how: "single",
    max: HINT_MAX,
  },
  "sticker-hint-invaders": {
    section: "hints",
    title: "The sprout invaders",
    when: "On the Sticker Club page after Give me a hint, while this is the next sticker to find.",
    how: "single",
    max: HINT_MAX,
  },
  "sticker-hint-maze": {
    section: "hints",
    title: "The 404",
    when: "On the Sticker Club page after Give me a hint, while this is the next sticker to find.",
    how: "single",
    max: HINT_MAX,
  },

  "hat-thanks": { section: "hats", title: "Given a hat", when: "A hat found on the site flies onto his head." },
  "hat-wizard": { section: "hats", title: "Wizard hat", when: "He is given the wizard hat or changes into it." },
  "hat-all": { section: "hats", title: "Every hat", when: "The hat just found was the last one.", how: "single" },
  "hat-hint-mouse": { section: "hats", title: "How to change hats, mouse", when: "Once, after his first hat, to a visitor with a mouse.", how: "single" },
  "hat-hint-touch": { section: "hats", title: "How to change hats, touch", when: "Once, after his first hat, to a visitor on a touch screen.", how: "single" },
  "hat-swap": { section: "hats", title: "Changes hat", when: "A different hat is chosen from his wardrobe." },
  "hat-off": { section: "hats", title: "Hat off", when: "His hat is taken off in the wardrobe." },
  "idle-no-hats": { section: "hats", title: "No hats yet", when: "Now and then before any hat is found." },
  "idle-some-hats": { section: "hats", title: "Some hats", when: "Now and then with some hats found and more to find." },
  "hats-left-one": {
    section: "hats",
    title: "One hat left",
    when: "Now and then with one hat still to find.",
    how: "single",
    values: { n: "hats still to find, here 1" },
  },
  "hats-left-many": {
    section: "hats",
    title: "Hats left",
    when: "Now and then with two or more hats still to find.",
    how: "single",
    values: { n: "hats still to find" },
    needs: ["n"],
  },

  "party-locked-none": {
    section: "party",
    title: "Switch locked, no stickers",
    when: "The party switch is pressed before any sticker is found, one line per press.",
    how: "order",
  },
  "party-locked-some": {
    section: "party",
    title: "Switch locked, some stickers",
    when: "The party switch is pressed with two or more stickers still to find, one line per press.",
    how: "order",
    values: { left: "stickers still to find", have: "stickers found" },
  },
  "party-locked-one": {
    section: "party",
    title: "Switch locked, one sticker left",
    when: "The party switch is pressed with one sticker still to find, one line per press.",
    how: "order",
  },
  "party-unlocked": { section: "party", title: "Party unlocked", when: "Once, a few seconds after the last sticker unlocks the switch.", how: "single" },
  "party-ask": {
    section: "party",
    title: "Asks for a party",
    when: "The party is unlocked and off: when poked, each line in turn, and now and then on his own.",
    how: "order",
  },
  "party-on": { section: "party", title: "Party starts", when: "The party switch is turned on.", how: "single" },
  party: { section: "party", title: "Dancing", when: "Now and then while the music is playing." },
  "party-poke": { section: "party", title: "Poked at the party", when: "Clicked while the party is on." },
  "party-footer": { section: "party", title: "Stuck in his box at the party", when: "The party is on and he is in his box: when it starts, when he is clicked, and now and then." },
  "party-build": { section: "party", title: "Before the drop", when: "The crowd meter fills and the drop is on its way.", how: "single" },
  "party-drop": { section: "party", title: "The drop", when: "The drop lands.", how: "single" },
  "party-over": { section: "party", title: "Party ends", when: "The party is turned off." },

  "maze-hint": { section: "maze", title: "Maze starts", when: "A moment after the maze opens.", how: "single" },
  "maze-wander": { section: "maze", title: "Wandering", when: "Now and then while walking the maze." },
  "maze-bugs": { section: "maze", title: "First bug", when: "The first time a bug comes into his light.", how: "single" },
  "maze-chased": { section: "maze", title: "Chased", when: "A bug is after him and close." },
  "maze-caught": { section: "maze", title: "Caught", when: "A bug catches him." },
  "maze-sprout": { section: "maze", title: "Light sprout", when: "The first sprout he picks up, which widens his light." },
  "maze-near": { section: "maze", title: "Near the sticker", when: "The first time the sticker comes into his light.", how: "single" },
  "maze-found": { section: "maze", title: "Sticker found", when: "He reaches the sticker." },
  "maze-again": { section: "maze", title: "Another maze", when: "A new maze starts after one is finished." },

  "pong-how": { section: "pong", title: "How to play", when: "A game of sprout pong starts.", how: "single" },
  "pong-rally": { section: "pong", title: "Long rally", when: "A rally reaches 6, 12 and 20 hits." },
  "pong-won-point": { section: "pong", title: "Point won", when: "The visitor wins a point." },
  "pong-lost-point": { section: "pong", title: "Point lost", when: "The visitor loses a point." },
  "pong-won-game": { section: "pong", title: "Game won", when: "The visitor wins the game." },
  "pong-lost-game": { section: "pong", title: "Game lost", when: "The visitor loses the game." },

  "invaders-start": { section: "invaders", title: "Game starts", when: "A game of invaders starts.", how: "single" },
  "invaders-wave": {
    section: "invaders",
    title: "Next wave",
    when: "A wave is cleared and the next one comes.",
    how: "single",
    values: { n: "the wave's number" },
    needs: ["n"],
  },
  "invaders-spread": { section: "invaders", title: "Triple shot", when: "He picks up the triple shot.", how: "single" },
  "invaders-rapid": { section: "invaders", title: "Rapid fire", when: "He picks up rapid fire.", how: "single" },
  "invaders-shield": { section: "invaders", title: "Shield", when: "He picks up a shield.", how: "single" },
  "invaders-life": { section: "invaders", title: "Extra life", when: "He picks up an extra life.", how: "single" },
  "invaders-over": { section: "invaders", title: "Game over", when: "The last life is lost.", how: "single" },
};

/* ── Checking a changed group ──────────────────────────────────────── */

/** The longest a line may be. The longest one above is 52 characters, and the bubble never wraps. */
export const PET_LINE_MAX = 60;
/** The longest a line of this group may be. */
export function petLineMax(id: PetGroupId): number {
  return PET_GROUPS[id].max ?? PET_LINE_MAX;
}
/** The most lines one group may hold. */
export const PET_GROUP_MAX = 24;

/** Tidy a line the way it is stored: no control characters, single spaces, no space at either end. */
export function cleanPetLine(text: string): string {
  return [...text]
    .map((ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** What is wrong with one line of a group, in words for the admin page; null when it is fine. */
export function checkPetLine(id: PetGroupId, text: string): string | null {
  const line = cleanPetLine(text);
  if (!line) return "Write something, or remove this line.";
  const length = [...line].length;
  const info = PET_GROUPS[id];
  const max = petLineMax(id);
  if (length > max) return `${length - max} too long. ${info.max ? "A hint" : "The bubble"} fits ${max} characters.`;
  const allowed = Object.keys(info.values ?? {});
  const used = [...line.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]!);
  const unknown = used.find((name) => !allowed.includes(name));
  if (unknown !== undefined) {
    return allowed.length
      ? `{${unknown}} isn’t known here. This line can show ${allowed.map((name) => `{${name}}`).join(" or ")}.`
      : `This line has no numbers to show, so {${unknown}} can’t be used.`;
  }
  if (/[{}]/.test(line.replace(/\{[^{}]*\}/g, ""))) return "Curly brackets are only for numbers, like {n}.";
  const missing = (info.needs ?? []).find((name) => !used.includes(name));
  if (missing) return `Keep {${missing}} in this line: it is where the number goes.`;
  return null;
}

export type PetGroupCheck =
  | { ok: true; lines: string[] }
  | { ok: false; error: string; lines: { index: number; error: string }[] };

/** Check a whole group as it would be saved. */
export function checkPetGroup(id: PetGroupId, input: unknown): PetGroupCheck {
  const fail = (error: string, lines: { index: number; error: string }[] = []): PetGroupCheck => ({ ok: false, error, lines });
  if (!Array.isArray(input) || input.some((line) => typeof line !== "string")) return fail("Lines must be a list of text.");
  if (!input.length) return fail("A group needs at least one line.");
  if (PET_GROUPS[id].how === "single" && input.length !== 1) return fail("This one is a single line.");
  if (input.length > PET_GROUP_MAX) return fail(`A group holds at most ${PET_GROUP_MAX} lines.`);
  const wrong: { index: number; error: string }[] = [];
  (input as string[]).forEach((line, index) => {
    const error = checkPetLine(id, line);
    if (error) wrong.push({ index, error });
  });
  if (wrong.length) return fail(wrong.length === 1 ? "One line needs fixing." : `${wrong.length} lines need fixing.`, wrong);
  return { ok: true, lines: (input as string[]).map(cleanPetLine) };
}

/** True when two lists of lines are the same, in the same order. */
export function samePetLines(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((line, i) => line === b[i]);
}
