'use client';

/**
 * THE PLATFORM'S OWN COMPONENTS, beside the studio's — what CostumeAI Studio
 * published for this group in sir's CMS (Components), each drawn as the card
 * his card editor made. The card's button saves it for this person; his Saves
 * column counts those saves, so the button says Save or Saved and nothing
 * else.
 */
import { useState } from 'react';

import { CARD_FRAME, ContentCard } from '../cms/cards';
import type { PublicComponent } from '../cms/content';
import { cx } from '../cms/format';
import { W } from '../site/Words';

export function PlatformComponents({ group, initial }: { group: string; initial: readonly PublicComponent[] }): React.ReactElement | null {
  const [items, setItems] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  if (items.length === 0) return null;
  const toggle = async (c: PublicComponent): Promise<void> => {
    const r = await fetch(`/api/platform-components/${encodeURIComponent(c.id)}/save`, {
      method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ saved: !c.saved }),
    }).catch(() => null);
    const answer = r === null ? null : ((await r.json().catch(() => null)) as { saved?: boolean; saves?: number; error?: string } | null);
    if (r === null || !r.ok || typeof answer?.saved !== 'boolean') { setError(answer?.error ?? 'That was not saved. Try again.'); return; }
    setError(null);
    setItems((all) => all.map((x) => (x.id === c.id ? { ...x, saved: answer.saved === true, saves: answer.saves ?? x.saves } : x)));
  };
  return (
    <section className="sv-cm-m" data-testid="platform-components" data-group={group} style={{ paddingBottom: 0 }}>
      <div className="sv-cm-bar">
        <div><h3><W s="components.platform">From CostumeAI Studio</W></h3><small>{group} the platform keeps for everyone, beside your studio’s own pictures below.</small></div>
      </div>
      {error === null ? null : <p className="sv-cm-note" role="status">{error}</p>}
      <div className={cx('cgrid')} style={CARD_FRAME}>
        {items.map((c) => (
          <div key={c.id} data-testid="platform-component" data-component={c.id} data-saved={c.saved ? 'true' : 'false'}>
            <ContentCard kind="comp" item={c} style={c.card} imgUrl={c.cardImgUrl ?? c.imgUrl}
              action={{ label: c.saved ? 'Saved ✓' : 'Save', onClick: () => void toggle(c), testId: 'platform-component-save' }} />
          </div>
        ))}
      </div>
    </section>
  );
}
