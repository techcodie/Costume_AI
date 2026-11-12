/**
 * The two views of Budgeting, as links: the plan (what the wardrobe should
 * cost, line by line) and the actuals (what was invoiced, against the
 * estimate). The selected script travels with the link, so switching view
 * never switches draft.
 */
export type BudgetView = 'plan' | 'actuals';

const VIEWS: { key: BudgetView; label: string; path: string }[] = [
  { key: 'plan', label: 'Plan', path: '/budget' },
  { key: 'actuals', label: 'Estimate vs invoiced', path: '/budget/actuals' },
];

export function BudgetTabs({ active, scriptId }: {
  active: BudgetView;
  scriptId: string | null;
}): React.ReactElement {
  return (
    <nav className="budget-tabs no-print" aria-label="Budgeting views" data-testid="budget-tabs">
      {VIEWS.map((view) => (
        <a
          key={view.key}
          className={`budget-tabs__tab${view.key === active ? ' is-on' : ''}`}
          href={scriptId === null ? view.path : `${view.path}?script=${encodeURIComponent(scriptId)}`}
          aria-current={view.key === active ? 'page' : undefined}
          data-testid="budget-tab"
          data-tab={view.key}
        >
          {view.label}
        </a>
      ))}
    </nav>
  );
}
