/** Pages of the design system, in sidebar order. */
export interface DsItem {
  slug: string;
  title: string;
  description: string;
}

export const DS_ITEMS: DsItem[] = [
  { slug: "colour", title: "Colour", description: "Neutrals, the four accents and the two veils." },
  { slug: "type", title: "Type", description: "Two families and seven roles for all text." },
  { slug: "space", title: "Space", description: "One scale in multiples of 8." },
  { slug: "motion", title: "Motion", description: "Easings and durations, and when each is used." },
  { slug: "icons", title: "Icons", description: "Six glyphs drawn in the current text colour." },
  { slug: "components", title: "Components", description: "Links, tiles, photos, the cursor and the pet, in every state." },
];

export const dsItem = (slug: string) => DS_ITEMS.find((i) => i.slug === slug)!;
