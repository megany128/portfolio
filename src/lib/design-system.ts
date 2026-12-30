/** Pages of the design system, in sidebar order. */
export interface DsItem {
  slug: string;
  title: string;
  description: string;
}

export const DS_ITEMS: DsItem[] = [
  { slug: "color", title: "Color", description: "Neutrals and the four accent colors." },
  { slug: "type", title: "Type", description: "DM Sans and its six text styles." },
  { slug: "space", title: "Space", description: "Spacing scale in multiples of 8." },
  { slug: "motion", title: "Motion", description: "Easings and durations for animations." },
  { slug: "icons", title: "Icons", description: "Small icons that match the text color." },
  { slug: "components", title: "Components", description: "Interactive elements and their states." },
];

export const dsItem = (slug: string) => DS_ITEMS.find((i) => i.slug === slug)!;
