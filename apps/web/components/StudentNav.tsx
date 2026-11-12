/**
 * The Students workspace's own navigation — deliberately NOT the Designer
 * `Sidebar` with new labels. Grouped Learn / Library / Connect / Study
 * rather than Designer's Workspace / Production / Inspiration, because a
 * costume-design student is asking different questions of the same
 * product ("where do I learn", "where are my references") than a working
 * designer is ("where do I cost this", "where do I send this to a
 * tailor").
 *
 * Every BUILT item here points at a REAL, EXISTING route — this file adds
 * no new pages of its own except `/students` itself. Where no real,
 * honest destination exists yet (an assignment/course system, a blank
 * -scene or idea-pool creator), the item is SOON/disabled, the exact same
 * convention `Sidebar.tsx` already established: reduced opacity,
 * `cursor: not-allowed`, a mono SOON tag, `aria-disabled`, no `href`. A
 * student seeing the shape of what is coming is not the same thing as a
 * student being told something exists that does not.
 */
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { STUDENT_GROUPS as GROUPS } from '../lib/student-nav';
import { NavIcon } from './NavIcon';
import { NavFrame, SearchButton } from './Sidebar';



export function StudentNav({ active }: { active: string }): React.ReactElement {
  // Live counts for Assignments and Chat. Until they load, no number is shown — never a placeholder zero.
  const [counts, setCounts] = useState<{ assignments: number; unread: number } | null>(null);
  useEffect(() => {
    void fetch('/api/students/overview').then(async (r) => {
      if (!r.ok) return;
      const b = (await r.json()) as { activeAssignments: number; unread: number };
      setCounts({ assignments: b.activeAssignments, unread: b.unread });
    }).catch(() => undefined);
  }, []);
  return (
    <NavFrame label="Students workspace sections">
      <div className="nav__head">
        <div className="nav__wordmark">Costume<span>AI</span></div>
        <div className="nav__rule-row">
          <span className="nav__dash" />
          <span className="nav__version">ATELIER · STUDENTS</span>
        </div>
        <SearchButton />
      </div>

      {/* Phase 46: see Sidebar.tsx's identical comment -- the same
          unlabeled-nav-nested-in-a-labeled-aside gap, confirmed by the
          same real accessibility-tree snapshot. */}
      <nav className="nav__groups" aria-label="Students sections">
        {GROUPS.map((group) => (
          <div key={group.label} className="nav__group">
            <div className="nav__group-label">
              <span>{group.label}</span>
              <span className="nav__group-rule" />
            </div>
            {group.items.map((item) => {
              const built = item.href !== undefined;
              if (!built) {
                return (
                  <div
                    key={item.key}
                    className="nav__item is-disabled"
                    aria-disabled="true"
                    data-testid={`student-nav-${item.key}`}
                    data-built="false"
                    data-tip={`${item.name} — not built yet`}
                  >
                    <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
                    <span>{item.name}</span>
                    <span className="nav__soon">SOON</span>
                  </div>
                );
              }
              return (
                <Link
                  key={item.key}
                  href={item.href as string}
                  className={`nav__item${active === item.key ? ' is-active' : ''}`}
                  data-testid={`student-nav-${item.key}`}
                  data-built="true"
                  data-tip={item.name}
                  aria-current={active === item.key ? 'page' : undefined}
                >
                  <span className="nav__icon" aria-hidden="true"><NavIcon name={item.key} /></span>
                  <span>{item.name}</span>
                  {item.count === undefined || counts === null ? null : (
                    <span className="sidebar__count" data-testid={`student-nav-count-${item.key}`}>{item.count === 'assignments' ? counts.assignments : counts.unread}</span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}

        <div className="nav__status">
          <div className="nav__status-head">
            <span className="nav__status-dot" />
            <span>STUDENTS WORKSPACE</span>
          </div>
          <div className="nav__status-body">
            Assignments, community, chat and the study libraries are this
            workspace&rsquo;s own; everything else reuses the same real tools the
            Designer workspace has — nothing here is a separate copy.
          </div>
        </div>
      </nav>
    </NavFrame>
  );
}
