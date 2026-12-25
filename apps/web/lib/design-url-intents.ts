/**
 * WHICH `?design=` CHANGES THE PAGE ASKED FOR ITSELF.
 *
 * The merchandise customiser keeps the active design in `?design=` and moves
 * it with `router.replace`, which lands on a LATER tick. Two of its own changes
 * can be in flight at once: "New design" asks for no design, and a save
 * straight after asks for the new one. If the first lands after the second has
 * been asked for, the URL briefly shows the page's own superseded change. A
 * page that read that as somebody else's change reset itself to blank, so the
 * design was saved but the screen showed an empty, unsaved form.
 *
 * So the page records every change it asks for, oldest first, until the URL
 * shows it. A URL value on that list is the page's own change catching up and
 * never a reason to load anything: the page's state already reflects the
 * newest change it asked for. A value that is not on the list came from
 * outside (a link, an address typed in), and the URL wins.
 */
export type DesignUrlIntents = readonly (string | null)[];

export type DesignUrlArrival =
  /** The URL caught up with a change the page asked for. Nothing to load. */
  | { readonly kind: 'ours'; readonly pending: DesignUrlIntents }
  /** A change the page did not ask for. The page follows the URL. */
  | { readonly kind: 'theirs'; readonly pending: DesignUrlIntents };

export function designUrlArrived(pending: DesignUrlIntents, urlDesignId: string | null): DesignUrlArrival {
  const at = pending.indexOf(urlDesignId);
  // Changes asked for after this one are still in flight; this one and any
  // older ones are done.
  if (at !== -1) return { kind: 'ours', pending: pending.slice(at + 1) };
  // The URL moved somewhere the page never asked for. Changes still in flight
  // are dropped, so when one lands it is followed like any outside change and
  // the page ends on whatever the URL finally says.
  return { kind: 'theirs', pending: [] };
}
