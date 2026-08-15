/**
 * The editor's fixed vocabularies.
 *
 * Constants in one place for the same reason MOOD and SCENE_KIND_LABEL are in
 * tokens.ts and format.ts: a list that appears in a component is a list that
 * gets a second, slightly different copy the first time another component needs
 * it.
 */

/**
 * Materials. Eight, and the last one is an escape hatch.
 *
 * A closed list would be wrong here — costume departments work in fabrics no
 * fixed vocabulary anticipates (khadi, tussar, technical shells) — so "Other"
 * pairs with a free-text field rather than pretending the list is complete.
 * The database stores whatever comes back and validates none of it, which is
 * the deliberate trade recorded on `costumes.config`.
 */
export const FABRIC_OPTIONS = [
  'Cotton', 'Silk', 'Denim', 'Leather', 'Wool', 'Linen', 'Synthetic', 'Other',
] as const;

export type FabricOption = (typeof FABRIC_OPTIONS)[number];

/** The one value that reveals the custom field. */
export const FABRIC_OTHER: FabricOption = 'Other';

/**
 * Swatches, in the product's own palette rather than a spectrum.
 *
 * These are starting points a designer clicks and then overrides with the hex
 * field — not a claim about what the costume should be. Chosen to sit against
 * the paper ground the rest of the UI uses, so a swatch row does not read as a
 * piece of someone else's design system dropped into this one.
 */
export const COLOR_SWATCHES: readonly { hex: string; name: string }[] = [
  { hex: '#1c1814', name: 'Ink' },
  { hex: '#3c342c', name: 'Bark' },
  { hex: '#655b4c', name: 'Stone' },
  { hex: '#8f7a56', name: 'Brass' },
  { hex: '#b93c26', name: 'Oxblood' },
  { hex: '#8f2c19', name: 'Madder' },
  { hex: '#63558a', name: 'Iris' },
  { hex: '#2b5c86', name: 'Indigo' },
  { hex: '#4a6670', name: 'Slate' },
  { hex: '#3f6638', name: 'Moss' },
  { hex: '#d2c5ac', name: 'Calico' },
  { hex: '#faf7f0', name: 'Bone' },
] as const;

export const COLOR_ROLES = [
  { key: 'primary', label: 'Primary' },
  { key: 'secondary', label: 'Secondary' },
  { key: 'accent', label: 'Accent' },
] as const;

export const COMPONENT_SLOTS = [
  { key: 'top', label: 'Top', placeholder: 'Service tunic, cotton shirt…' },
  { key: 'bottom', label: 'Bottom', placeholder: 'Wool trousers, pleated skirt…' },
  { key: 'outerwear', label: 'Outerwear', placeholder: 'Greatcoat, shawl…' },
  { key: 'footwear', label: 'Footwear', placeholder: 'Riding boots, canvas shoes…' },
] as const;

/**
 * Preset starting points. Applied INTO the editor as a draft the user then
 * edits — never saved directly, so a preset can never be mistaken for a
 * decision somebody made.
 */
export const COSTUME_PRESETS: readonly {
  label: string;
  variationLabel: string;
  fabric: FabricOption;
  components: Record<string, string>;
}[] = [
  {
    label: 'Casual',
    variationLabel: 'Casual',
    fabric: 'Cotton',
    components: { top: 'Open-collar shirt', bottom: 'Everyday trousers', footwear: 'Worn shoes' },
  },
  {
    label: 'Formal',
    variationLabel: 'Formal',
    fabric: 'Wool',
    components: { top: 'Dress shirt', bottom: 'Tailored trousers', outerwear: 'Jacket', footwear: 'Polished shoes' },
  },
  {
    label: 'Period',
    variationLabel: 'Period',
    fabric: 'Linen',
    components: { top: 'Collarless shirt', bottom: 'High-waisted trousers', outerwear: 'Frock coat' },
  },
  {
    label: 'Action',
    variationLabel: 'Action',
    fabric: 'Synthetic',
    components: { top: 'Technical base layer', bottom: 'Reinforced trousers', footwear: 'Boots' },
  },
] as const;
