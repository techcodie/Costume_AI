'use client';

/**
 * His "Edit card" on the pages whose records belong to somebody else — a
 * studio's marketplace listing, a brand's shop product, a freelancer's
 * profile, a tailor's workshop (KD market, shop, fl, ws in his file). The
 * card's LOOK is the platform's to set and is saved (cms_card_styles, 0167);
 * the record's own fields stay with its owner, so his Details tab shows them
 * without letting them be typed over here.
 */
import { useCallback } from 'react';

import { useRead } from './api';
import { CardEditor } from './CardEditor';
import type { CardKind, Rec } from './cards';
import type { CardStyle } from './content';
import { useLayer } from './layer';

type Styles = Record<string, CardStyle & { imgUrl?: string | null }>;

/** The saved card styles of one kind, and a way to open his editor on one item. */
export function useEditCard(kind: CardKind): (item: Rec & { id: string }) => void {
  const { open } = useLayer();
  const [load, reload] = useRead<{ styles: Styles }>(`/api/admin/cms/cards/${kind}`);
  const styles = load.state === 'ok' ? load.value.styles : {};
  return useCallback((item: Rec & { id: string }) => {
    const style = styles[item.id] ?? null;
    open(<CardEditor kind={kind} item={item} style={style} cardImgUrl={style?.imgUrl ?? null} itemImgUrl={null} onSaved={reload} />);
  }, [kind, open, reload, styles]);
}
