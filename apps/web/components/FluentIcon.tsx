/**
 * THE COLOUR ICONS (Update 5, Prompt 17.4; decision D26).
 *
 * Microsoft's Fluent Emoji, "Color" style, vendored as SVG into
 * `public/icons/fluent/` from github.com/microsoft/fluentui-emoji (commit
 * 1ffb34c7, 24 Aug 2026), under its MIT licence, which sits beside them
 * (`LICENSE`). `manifest.json` there maps each file's slug to the emoji's name;
 * a slug not in it does not type-check. Never a platform emoji in their place:
 * those differ by operating system, and Windows draws no flags at all.
 *
 * Sixteen more came from the same commit for the look as preview36 draws it
 * (23–24 November 2026): the emoji its sidebar, top menu, page guides and
 * floating helper show that the first set lacked — clipboard, coat, compass,
 * dress, factory, gear, handshake, house, ice, pencil, printer, rocket,
 * studio microphone, technologist, triangular ruler and writing hand (the
 * Default skin tone where an emoji has several) — and three for the tailor's
 * and the student's menus: newspaper, memo and balance scale.
 *
 * WHERE THEY GO: the Menu bar, the sidebar's items (each in a tinted tile, as
 * preview36 draws them), the sign-in's "Inside the studio" row, role cards,
 * role-home tiles, page guides and empty states — where the teacher's picture
 * puts colour.
 *
 * ALWAYS DECORATIVE: `alt=""`, because the label beside it carries the name. An
 * icon that would stand alone needs a visible label or an accessible name on
 * its control, never an alt on the picture. Width and height are set, so the
 * picture never shifts the layout when it arrives; it loads eagerly unless the
 * caller says it sits below the fold.
 */
import manifest from '../public/icons/fluent/manifest.json';

export type FluentName = keyof typeof manifest;

export const FLUENT_NAMES = Object.keys(manifest) as FluentName[];

export function FluentIcon({ name, size = 28, className, lazy = false }: {
  name: FluentName;
  /** Pixels, square. The Menu bar draws 19, the role cards 32, empty states 48. */
  size?: number;
  className?: string;
  /** Below the fold: let the browser fetch it when it is nearly in view. */
  lazy?: boolean;
}): React.ReactElement {
  return (
    // A static file at a fixed size: next/image would add nothing but a wrapper.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/icons/fluent/${name}.svg`}
      alt=""
      width={size}
      height={size}
      className={className === undefined ? 'fluent' : `fluent ${className}`}
      loading={lazy ? 'lazy' : 'eager'}
      decoding="async"
      draggable={false}
      data-fluent={name}
    />
  );
}
