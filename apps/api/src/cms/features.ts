/**
 * WHICH OF SIR'S FEATURES A PAGE IS. His CMS counts use by feature (his
 * `FEATS`: My Space, Design Studio, Movie Merchandise, …); the app knows
 * pages by address. A visit is stored with its path and the feature it maps
 * to here, so the map can be refined later without losing what was recorded.
 *
 * The first prefix that matches wins, so a longer prefix sits above a shorter
 * one it shares a start with. An address no row names is "Other".
 */
export const FEATURE_PATHS: [string, string[]][] = [
  ['Pinterest mood board', ['/moodboards']],
  ['Design mapping', ['/scene-research?mod=design']],
  ['Scene research', ['/scene-research', '/research']],
  ['Content Studio', ['/content-studio', '/content', '/write-scenes', '/scene', '/scenes', '/breakdown', '/transcription']],
  ['Design Studio', ['/studio', '/designer/styling', '/design-requests', '/image-workspace', '/embroidery']],
  ['Movie Merchandise', ['/merchandise']],
  ['Freelance gigs', ['/gigs']],
  ['Costume AI Research', ['/ask']],
  ['Shop', ['/shop']],
  ['Marketplace', ['/marketplace']],
  ['Community', ['/students', '/graphic-designers', '/discussion']],
  ['Consult us', ['/consult']],
  ['Notepad', ['/notes']],
  ['My Library', ['/library']],
  ['Budget calculator', ['/budget']],
  ['Closet Studio', ['/costume', '/characters']],
  ['Look Book', ['/summary', '/reports']],
  ['Measurements library', ['/measurements', '/designer/measurements']],
  ['Made to measure', ['/designer/made-to-measure']],
  ['Size Universe', ['/size-universe']],
  ['Components', ['/components']],
  ['Tailor requests', ['/tailor-requests', '/tailor', '/vendors']],
  ['Send proposal', ['/houses']],
  ['My Space', ['/home', '/dashboard', '/projects', '/designer', '/collection-plan', '/schedules', '/call-sheets', '/cast', '/actors']],
];

/** The feature a page belongs to, by its address (path plus query). */
export function featureOf(pathWithQuery: string): string {
  for (const [name, prefixes] of FEATURE_PATHS) {
    for (const p of prefixes) {
      if (p.includes('?') ? pathWithQuery.startsWith(p) : pathWithQuery === p || pathWithQuery.startsWith(`${p}/`) || pathWithQuery.startsWith(`${p}?`)) return name;
    }
  }
  return 'Other';
}

/** Every feature name, in his order of the map above (the analytics heat map's rows). */
export const FEATURE_NAMES = FEATURE_PATHS.map(([n]) => n);
