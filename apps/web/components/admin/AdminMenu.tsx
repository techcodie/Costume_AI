/**
 * THE PLATFORM CONSOLE'S MENU — Update 5, Prompt 16b (D58). One left menu for
 * the platform's administrators: Prompts 9–12 built some of these pages; this
 * gathers them under one menu. Each page's server routes refuse everyone
 * else (403), whatever this menu shows.
 */
import Link from 'next/link';

export const ADMIN_PAGES: readonly { key: string; name: string; href: string }[] = [
  { key: 'admin', name: 'Overview', href: '/admin' },
  { key: 'admin-orgs', name: 'Organisations', href: '/admin/orgs' },
  { key: 'admin-people', name: 'People', href: '/admin/people' },
  { key: 'moderation', name: 'Moderation', href: '/admin/moderation' },
  { key: 'admin-care', name: 'Care', href: '/admin/care' },
  { key: 'admin-training', name: 'Training', href: '/admin/training' },
  { key: 'admin-settings', name: 'Settings', href: '/admin/settings' },
  { key: 'ai-budgets', name: 'AI budgets', href: '/admin/ai-budgets' },
  { key: 'admin-announcements', name: 'Announcements', href: '/admin/announcements' },
  { key: 'admin-features', name: 'Features', href: '/admin/features' },
  { key: 'admin-health', name: 'Health', href: '/admin/health' },
  { key: 'admin-backups', name: 'Backups', href: '/admin/backups' },
  { key: 'admin-audit', name: 'Audit', href: '/admin/audit' },
];

export function AdminMenu({ active, children }: { active: string; children: React.ReactNode }): React.ReactElement {
  return (
    <div className="ops__console">
      <nav className="ops__menu" aria-label="Platform console" data-testid="admin-menu">
        {ADMIN_PAGES.map((p) => (
          <Link key={p.key} href={p.href} className={`ops__menu-item${p.key === active ? ' ops__menu-item--on' : ''}`}
            aria-current={p.key === active ? 'page' : undefined} data-testid={`admin-menu-${p.key}`}>{p.name}</Link>
        ))}
      </nav>
      <div className="ops__body">{children}</div>
    </div>
  );
}
