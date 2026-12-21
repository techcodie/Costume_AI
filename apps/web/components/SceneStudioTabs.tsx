/**
 * SCENE STUDIO'S FIVE VIEWS OF ONE DRAFT.
 *
 * The prototype put eight tabs inside Scene Studio. Four of them became
 * production-wide pages of their own (budget, tailors, sizes, moodboards — see
 * design/README.md), one became the printable scene sheet, and these are views
 * of the same breakdown read four ways:
 *
 *   Scenes              every scene, one card each, and the scene itself
 *   Characters          one person's scenes and lines
 *
 * The first two are named in sir's words (his 10 December file: "Scenes",
 * "Characters"); they were "Contact sheet" and "Character scripts". The keys,
 * paths and test ids are unchanged.
 *   Costume flow        every person × every scene, with their costumes
 *   Costume workspace   the wardrobe: costumes, garments and their cost
 *   Look studio         sir's 10 December fifth view: a look per character, scene by scene
 *
 * LINKS, NOT CLIENT TABS. Each view is its own page with its own URL, so it
 * can be sent to someone, reloaded and printed, and the draft travels in
 * `?script=` the way it does everywhere else in the product.
 *
 * No counts on the tabs. The prototype had `Characters 3`; a count here would
 * be one more number to keep true on three pages, for a fact each page
 * already states where it can be checked.
 */

export type SceneStudioView = 'sheet' | 'scripts' | 'flow' | 'costume' | 'looks';

const VIEWS: { key: SceneStudioView; label: string; mark: string; path: string }[] = [
  { key: 'sheet', label: 'Scenes', mark: '▦', path: '/scene' },
  { key: 'scripts', label: 'Characters', mark: '¶', path: '/scene/character' },
  { key: 'flow', label: 'Costume flow', mark: '▥', path: '/scene/flow' },
  /* The Costume Workspace left the sidebar (Update 2, Prompt 2b) and became
     Scene Studio's fourth view, so nothing became unreachable. */
  { key: 'costume', label: 'Costume workspace', mark: '◫', path: '/costume' },
  /* Sir's 10 December fifth view, his highlighted pill: the Look studio, scene by scene. */
  { key: 'looks', label: 'Scene intelligence & Look studio', mark: '✦', path: '/scene/looks' },
];

export function SceneStudioTabs({
  active, scriptId, character = null,
}: {
  active: SceneStudioView;
  /** The draft on screen, carried to the other views. Null before any script exists. */
  scriptId: string | null;
  /**
   * The character the sheet is narrowed to. Carried into Character scripts
   * only — "whose script" is the question that view asks; the other two show
   * everyone and keep their own narrowing.
   */
  character?: string | null;
}): React.ReactElement {
  const hrefOf = (view: (typeof VIEWS)[number]): string => {
    const params = new URLSearchParams();
    if (scriptId !== null) params.set('script', scriptId);
    if (view.key === 'scripts' && character !== null) params.set('character', character);
    const query = params.toString();
    return query === '' ? view.path : `${view.path}?${query}`;
  };
  return (
    <nav className="scene-tabs no-print" aria-label="Scene Studio views" data-testid="scene-tabs">
      {VIEWS.map((view) => (
        <a
          key={view.key}
          className={`scene-tabs__tab${view.key === 'looks' ? ' scene-tabs__tab--hl' : ''}${view.key === active ? ' is-on' : ''}`}
          href={hrefOf(view)}
          aria-current={view.key === active ? 'page' : undefined}
          data-testid="scene-tab"
          data-tab={view.key}
        >
          <span className="scene-tabs__mark" aria-hidden="true">{view.mark}</span>
          {view.label}
        </a>
      ))}
    </nav>
  );
}
