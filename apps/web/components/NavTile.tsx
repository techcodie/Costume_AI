/**
 * A sidebar item's icon in its tinted tile, as preview36 draws it (`.ico`:
 * 32px, radius 10, one of six soft tints; the look as preview36 draws it,
 * 23–24 November 2026). The tile and its tint are lib/nav-tiles.ts's; the
 * tile keeps the `nav__icon` class, which the icon rail and the drawer read
 * to tell an item's icon from its name.
 *
 * Decorative: the item's name beside it (or its tooltip, in the rail) says
 * what it is.
 */
import { FluentIcon } from './FluentIcon';
import { NavIcon } from './NavIcon';
import { navTile } from '../lib/nav-tiles';

export function NavTile({ itemKey, position, persona = null }: {
  itemKey: string;
  /** The item's place in its group, from 1: the tint of an item lib/nav-tiles.ts does not list. */
  position: number;
  persona?: string | null;
}): React.ReactElement {
  const tile = navTile(itemKey, position, persona);
  return (
    /* No test id: `[data-testid^="nav-"]` is the nav items' own (reachability.spec.ts counts them). */
    <span className="nav__icon nav__tile" data-tint={tile.tint} aria-hidden="true">
      {tile.icon === null
        ? <NavIcon name={itemKey} />
        : 'fluent' in tile.icon
          ? <FluentIcon name={tile.icon.fluent} size={18} />
          : <span className="nav__glyph">{tile.icon.glyph}</span>}
    </span>
  );
}
