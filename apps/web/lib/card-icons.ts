/**
 * His LIB (Costume CMS, 14 December: Profile cards, "Icon or image"): the
 * icons a card part may wear instead of its own, in his order. Each is his
 * path data on a 24x24 stroke grid, copied from his file's `P` map, `HP`,
 * `BP` and his bolt; `T` is his serif letter. 0219's check names the same 32.
 */
export const CARD_ICON_NAMES = [
  'heart', 'bookmark', 'bolt', 'T', 'star', 'spark', 'send', 'chat', 'mail', 'phone', 'cart', 'tag', 'pen', 'palette', 'layers', 'image',
  'scissors', 'ruler', 'flag', 'pin', 'box', 'eye', 'link', 'check', 'plus', 'globe', 'gear', 'shield', 'coin', 'truck', 'film', 'book',
] as const;
export type CardIconName = (typeof CARD_ICON_NAMES)[number];

/** His names for the menu, where his own word is not plain enough. */
export const CARD_ICON_LABELS: Readonly<Record<CardIconName, string>> = {
  heart: 'Heart', bookmark: 'Bookmark', bolt: 'Bolt', T: 'Letter T', star: 'Star', spark: 'Spark', send: 'Send', chat: 'Chat', mail: 'Mail',
  phone: 'Phone', cart: 'Cart', tag: 'Tag', pen: 'Pen', palette: 'Palette', layers: 'Layers', image: 'Picture', scissors: 'Scissors', ruler: 'Ruler',
  flag: 'Flag', pin: 'Pin', box: 'Box', eye: 'Eye', link: 'Link', check: 'Tick', plus: 'Plus', globe: 'Globe', gear: 'Gear', shield: 'Shield',
  coin: 'Coin', truck: 'Truck', film: 'Film', book: 'Book',
};

/** Path data per icon; `T` is drawn as a letter instead. Each path starts with M. */
export const CARD_ICON_PATHS: Readonly<Record<Exclude<CardIconName, 'T'>, string>> = {
  heart: 'M12 20s-7.5-4.6-9.4-9.3A5.1 5.1 0 0 1 12 6.5a5.1 5.1 0 0 1 9.4 4.2C19.5 15.4 12 20 12 20z',
  bookmark: 'M6.5 4h11v16.5L12 16.8l-5.5 3.7z',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.3l1-6.2L3 9.7l6.2-.9z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  send: 'M21 3 10 14M21 3l-7 18-4-7-7-4z',
  chat: 'M4 5h16v11H9l-5 4z',
  mail: 'M3 5h18v14H3zM3 7l9 6 9-6',
  phone: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  cart: 'M3 4h2l2.4 11h10.2L20 7H6M9 20h.01M17 20h.01',
  tag: 'M3 12.5V4h8.5l9 9-8.5 8.5zM7.5 8h.01',
  pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  palette: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a4 4 0 0 0 4-4c0-5-4-10-9-10M7.5 11h.01M10 7h.01M15 7h.01',
  layers: 'M12 3 2 8l10 5 10-5zM2 13l10 5 10-5M2 17.5l10 5 10-5',
  image: 'M3 5h18v14H3zM8.5 10h.01M21 16l-5-5-8 8',
  scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12',
  ruler: 'M3 17 17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  flag: 'M5 21V4M5 4h12l-2 4 2 4H5',
  pin: 'M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11M12 12h.01',
  box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  coin: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v10M9 10h4.5a1.5 1.5 0 0 1 0 3H9.5a1.5 1.5 0 0 0 0 3H15',
  truck: 'M2 6h12v10H2zM14 10h4l3 3v3h-7zM6 19h.01M17 19h.01',
  film: 'M3 4h18v16H3zM7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4',
  book: 'M4 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H4zM20 4h-6v15h8V6a2 2 0 0 0-2-2',
};

export const isCardIcon = (v: unknown): v is CardIconName => typeof v === 'string' && (CARD_ICON_NAMES as readonly string[]).includes(v);
