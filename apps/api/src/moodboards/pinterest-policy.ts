/**
 * WHY NO PINTEREST PICTURE IS COPIED INTO THE STUDIO.
 *
 * Pinterest's developer guidelines (https://policy.pinterest.com/en/developer-guidelines,
 * read 14 Dec 2026) say an app "may not store any information accessed through any
 * Pinterest Materials including the API. Instead, call the API each time you need to
 * access information"; must "Not create new content from Pins"; must "Link Pins back to
 * their source on Pinterest"; and bans "any automated means or form of scraping". Asked
 * whether an app may keep imported Pins, Pinterest's own staff answered on 4 Nov 2026
 * only "it depends … case-by-case".
 *
 * So the studio SHOWS a person's own boards and pins live from Pinterest, each with its
 * link back, and copies nothing: the routes that used to copy a pin's picture answer
 * 410 with this sentence, and a picture that came from Pinterest before this is not
 * given to the image service to make a new picture from. docs/moodboards.md has the
 * history: the copying was built in knowing conflict with the guidelines and removed.
 */
export const PINTEREST_NOT_COPIED = {
  error: 'pinterest_not_copied',
  message: 'Pinterest pictures are not copied into the studio: Pinterest’s rules for apps do not allow storing them. Open the pin on Pinterest, or upload your own picture.',
} as const;

export const PINTEREST_NOT_EDITABLE = {
  error: 'pinterest_not_editable',
  message: 'This picture came from Pinterest, and Pinterest’s rules for apps do not allow making a new picture from a pin. Upload your own picture to edit it with AI.',
} as const;
