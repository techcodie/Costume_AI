/**
 * The views of Budgeting, as links: every production's plan side by side
 * (the sidebar's Budgeting), this production's plan (what the wardrobe should
 * cost, line by line) and the actuals (what was invoiced, against the
 * estimate). The selected script travels with the link, so switching view
 * never switches draft. The overview is first since Prompt 2b took the plan's
 * own "Budget Calc" link out of the page chrome; from here it is one click.
 */
export type BudgetView = 'overview' | 'plan' | 'actuals';

const VIEWS: { key: BudgetView; label: string; path: string }[] = [
  { key: 'overview', label: 'Across productions', path: '/budget/overview' },
  { key: 'plan', label: 'Plan', path: '/budget/plan' },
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
          href={scriptId === null || view.key === 'overview' ? view.path : `${view.path}?script=${encodeURIComponent(scriptId)}`}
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
