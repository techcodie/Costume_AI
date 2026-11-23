'use client';

/**
 * MOVIE MERCHANDISE STUDIO — THE FRONT PAGE (preview36 17928–17975, layer G's
 * `renderMerch`): category buttons, a grid of templates, each with its saved
 * versions and a "from" price, and an "Upload artwork" panel.
 *
 * ── WHAT THE DESIGN INVENTED, AND WHAT STANDS HERE INSTEAD ──
 *
 * The design's sixteen templates were sample records — names, prices, sizes,
 * scene tags. Here a template is a PRODUCT TYPE the studio can make (the
 * drawings in `lib/merch-garments.ts`), and everything on its card is a
 * record of this production:
 *
 *   - the versions are its newest saved designs, by id, drawn with their own
 *     colour and print (`MerchandiseDesignThumbnail`, the one compositor);
 *   - "from" is the lowest cost per piece somebody recorded on one of them,
 *     and a product with no recorded cost shows no price at all;
 *   - the sizes are the ones a saved design has pieces planned in;
 *   - the tag is the character a version was made for, where one was named;
 *   - a category's count is how many designs are saved under it.
 *
 * The design's ready-made print library is parked: prints come from the
 * studio's own mood boards, so "Upload artwork" puts a picture on one of them,
 * where every design's print picker already looks.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import type { MerchandiseDesign } from '../lib/api';
import { COLOR_SWATCHES } from '../lib/costume-options';
import { hrefFor } from '../lib/entities';
import { MERCH_PRODUCT_TYPES, PRODUCT_TYPE_ICON, PRODUCT_TYPE_LABEL, type MerchProductType } from '../lib/merch-garments';
import { money } from '../lib/money';
import { MERCH_SIZES } from '../lib/project-preview';
import { COLOR } from '../lib/tokens';
import { IMAGE_TYPES, MAX_IMAGE_BYTES, uploadFile } from '../lib/upload';
import { GarmentThumbnail } from './GarmentThumbnail';
import { MerchandiseDesignThumbnail } from './MerchandiseDesignThumbnail';
import { toast } from './Toast';

/** `GET /v1/projects/:id/merchandise/studio`. */
export interface StudioFigures {
  products: { productType: string; designs: number; from: { currency: string; amountMinor: number }[]; sizes: string[] }[];
  versions: {
    productType: string; productId: string; productName: string; collectionId: string;
    characterName: string | null; design: MerchandiseDesign;
  }[];
}

/** The category names the design's buttons use. */
const PLURAL: Record<MerchProductType, string> = {
  tshirt: 'T-shirts', hoodie: 'Hoodies', sweatshirt: 'Sweatshirts', pyjama: 'Pyjamas',
  bag: 'Bags', cap: 'Caps', mug: 'Mugs', poster: 'Posters',
};

/** A template with no saved design: the shape in the named "Stone" swatch, as the catalogue's product cards draw it. */
const UNCUSTOMIZED_HEX = COLOR_SWATCHES.find((s) => s.name === 'Stone')?.hex ?? COLOR.inkTertiary;

const errorOf = async (r: Response, fallback: string): Promise<string> =>
  ((await r.json().catch(() => ({}))) as { error?: string }).error ?? fallback;

/** A saved design's print, as a URL to draw — the same resolution the designs index uses. */
function printUrlOf(design: MerchandiseDesign, imageUrlById: ReadonlyMap<string, string>): string | null {
  const orphaned = design.view === 'front' ? design.printSourceOrphaned : design.backPrintSourceOrphaned;
  if (orphaned) return null;
  const source = design.view === 'front' ? design.printSource : design.backPrintSource;
  if (source !== null) return source.available ? source.url : null;
  const imageId = design.view === 'front' ? design.printSourceMoodboardImageId : design.backPrintSourceMoodboardImageId;
  return imageId === null ? null : imageUrlById.get(imageId) ?? null;
}

export function MerchStudio({ figures, collections, boards, referenceImages }: {
  /** Null when the studio's figures could not be read — said, never drawn as an empty studio. */
  figures: StudioFigures | null;
  collections: { id: string; name: string }[];
  /** This production's mood boards, for "Upload artwork". */
  boards: { id: string; name: string }[];
  referenceImages: { id: string; url: string }[];
}): React.ReactElement {
  const [category, setCategory] = useState<MerchProductType | 'all'>('all');
  const imageUrlById = useMemo(() => new Map(referenceImages.map((i) => [i.id, i.url])), [referenceImages]);
  const figureOf = (type: MerchProductType): StudioFigures['products'][number] | null =>
    figures?.products.find((p) => p.productType === type) ?? null;
  const savedOf = (type: MerchProductType): number => figureOf(type)?.designs ?? 0;
  const total = MERCH_PRODUCT_TYPES.reduce((n, t) => n + savedOf(t), 0);
  const shown = MERCH_PRODUCT_TYPES.filter((t) => category === 'all' || t === category);

  return (
    <section className="dstudio-merch" data-testid="merch-studio" aria-labelledby="merch-studio-title">
      <div className="dstudio-merch__head">
        <div>
          <p className="dhome__label">Studio</p>
          <h2 className="dstudio-merch__title" id="merch-studio-title">Movie Merchandise Studio</h2>
          <p className="tprof__muted">Your artwork on garment templates, with every design saved on each.</p>
        </div>
        <UploadArtwork boards={boards} />
      </div>

      {figures === null ? (
        <p className="tlib__error" role="alert" data-testid="merch-studio-unread">
          The saved designs could not be read, so no template shows versions or prices. Reload to try again.
        </p>
      ) : null}

      <div className="dstudio-merch__cats" role="group" aria-label="Categories">
        {(['all', ...MERCH_PRODUCT_TYPES] as const).map((c) => (
          <button key={c} type="button" className={`chip${category === c ? ' is-active' : ''}`} aria-pressed={category === c}
            data-testid={`merch-category-${c}`} onClick={() => setCategory(c)}>
            <span aria-hidden="true">{c === 'all' ? '🛍️' : PRODUCT_TYPE_ICON[c]}</span>
            {c === 'all' ? 'All' : PLURAL[c]}
            <b className="dstudio-merch__count" data-testid={`merch-category-count-${c}`}>{c === 'all' ? total : savedOf(c)}</b>
            <span className="visually-hidden"> saved designs</span>
          </button>
        ))}
      </div>

      <div className="dstudio-merch__grid" data-testid="merch-templates">
        {shown.map((type) => (
          <TemplateCard key={type} type={type} figure={figureOf(type)}
            versions={(figures?.versions ?? []).filter((v) => v.productType === type)}
            collections={collections} imageUrlById={imageUrlById} />
        ))}
      </div>
    </section>
  );
}

function TemplateCard({ type, figure, versions, collections, imageUrlById }: {
  type: MerchProductType;
  figure: StudioFigures['products'][number] | null;
  versions: StudioFigures['versions'];
  collections: { id: string; name: string }[];
  imageUrlById: ReadonlyMap<string, string>;
}): React.ReactElement {
  /* The version on show, BY ITS DESIGN ID — the newest until one is picked. */
  const [picked, setPicked] = useState<string | null>(null);
  const version = versions.find((v) => v.design.id === picked) ?? versions[0] ?? null;
  const sizes = MERCH_SIZES.filter((s) => (figure?.sizes ?? []).includes(s));
  const from = figure?.from ?? [];
  return (
    <article className="dstudio-merch__card" data-testid="merch-template" data-type={type}
      data-version={version?.design.id ?? undefined}>
      <div className="dstudio-merch__top">
        <div className="dstudio-merch__tags">
          {version?.characterName == null ? null : <span className="chip" data-testid={`merch-template-tag-${type}`}>🎭 {version.characterName}</span>}
        </div>
        {version === null ? <StartDesign type={type} collections={collections} /> : (
          <Link className="button button--ghost button--sm" data-testid={`merch-template-edit-${type}`}
            href={hrefFor('merch-product', version.productId, { parent: version.collectionId, query: { design: version.design.id } })}>
            ✎ Edit
          </Link>
        )}
      </div>
      <div className="dstudio-merch__img">
        {version === null
          ? <GarmentThumbnail productType={type} hex={UNCUSTOMIZED_HEX} className="dstudio-merch__thumb" testId={`merch-template-plain-${type}`} />
          : (
            <MerchandiseDesignThumbnail productType={type} hex={version.design.garmentColorHex} view={version.design.view}
              regionColors={version.design.regionColors} printUrl={printUrlOf(version.design, imageUrlById)}
              printPlacement={version.design.print[version.design.view]} className="dstudio-merch__thumb" />
          )}
      </div>
      {versions.length === 0 ? null : (
        <div className="dstudio-merch__versions" role="group" aria-label={`Saved versions of ${PRODUCT_TYPE_LABEL[type]}`}>
          {versions.map((v) => (
            <button key={v.design.id} type="button" className={`dstudio-merch__version${version?.design.id === v.design.id ? ' is-on' : ''}`}
              aria-pressed={version?.design.id === v.design.id} aria-label={v.design.name} title={v.design.name}
              data-testid="merch-template-version" data-design={v.design.id} onClick={() => setPicked(v.design.id)}>
              <MerchandiseDesignThumbnail productType={type} hex={v.design.garmentColorHex} view={v.design.view}
                regionColors={v.design.regionColors} printUrl={printUrlOf(v.design, imageUrlById)}
                printPlacement={v.design.print[v.design.view]} />
            </button>
          ))}
        </div>
      )}
      <h3 className="dstudio-merch__name" data-testid={`merch-template-name-${type}`}>{version?.design.name ?? PRODUCT_TYPE_LABEL[type]}</h3>
      <p className="dstudio-merch__cat">
        {PLURAL[type]}{figure === null ? '' : ` · ${figure.designs} saved design${figure.designs === 1 ? '' : 's'}`}
      </p>
      {sizes.length === 0 ? null : (
        <p className="dstudio-merch__sizes" data-testid={`merch-template-sizes-${type}`}>
          <span>Sizes planned</span>{sizes.map((s) => <b key={s}>{s}</b>)}
        </p>
      )}
      {from.length === 0 ? null : (
        <p className="dstudio-merch__price" data-testid={`merch-template-from-${type}`}>
          {from.map((f) => money(f.amountMinor, f.currency)).join(' · ')}
          <small>from, per piece recorded</small>
        </p>
      )}
    </article>
  );
}

/**
 * A template with no saved design yet: a design belongs to a product of a
 * collection, so "start" makes that product — in the collection chosen here —
 * and opens it. With no collection yet, the collection form below comes first.
 */
function StartDesign({ type, collections }: { type: MerchProductType; collections: { id: string; name: string }[] }): React.ReactElement {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [collectionId, setCollectionId] = useState<string>(collections[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (collections.length === 0) {
    return <a className="button button--ghost button--sm" href="#merchandise-new-collection" data-testid={`merch-template-start-${type}`}>Start</a>;
  }
  if (!open) {
    return (
      <button type="button" className="button button--ghost button--sm" data-testid={`merch-template-start-${type}`} onClick={() => setOpen(true)}>
        Start
      </button>
    );
  }
  const start = async (): Promise<void> => {
    setBusy(true);
    try {
      const r = await fetch(`/api/merchandise/collections/${collectionId}/products`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ productType: type, name: PRODUCT_TYPE_LABEL[type] }),
      });
      if (!r.ok) { setError(await errorOf(r, 'Not started.')); return; }
      const made = (await r.json()) as { id: string };
      router.push(hrefFor('merch-product', made.id, { parent: collectionId }));
    } finally { setBusy(false); }
  };
  return (
    <div className="dstudio-merch__start" data-testid={`merch-template-start-form-${type}`}>
      <select className="phx__input" aria-label={`Collection for the new ${PRODUCT_TYPE_LABEL[type].toLowerCase()}`} value={collectionId}
        data-testid={`merch-template-start-collection-${type}`} onChange={(e) => setCollectionId(e.target.value)}>
        {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <button type="button" className="button button--primary button--sm" disabled={busy || collectionId === ''}
        data-testid={`merch-template-start-go-${type}`} onClick={() => { void start(); }}>Start</button>
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * "Upload artwork" (preview36's `.ms-up`). Prints come from mood boards, so
 * the picture goes onto one of this production's boards, filed under
 * Merchandise, and every design's print picker can use it from then on. The
 * design's "PNG, SVG or PDF" is not repeated: a board takes pictures only.
 */
function UploadArtwork({ boards }: { boards: { id: string; name: string }[] }): React.ReactElement {
  const [boardId, setBoardId] = useState<string>(boards[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<{ boardId: string; boardName: string } | null>(null);
  const upload = async (file: File): Promise<void> => {
    setBusy(true); setError(null); setAdded(null);
    try {
      const up = await uploadFile(file, IMAGE_TYPES, MAX_IMAGE_BYTES);
      if ('error' in up) { setError(up.error); return; }
      const r = await fetch(`/api/moodboards/${boardId}/images`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sha256: up.sha256, mediaType: up.mediaType, category: 'merchandise' }),
      });
      if (!r.ok) { setError(await errorOf(r, 'The artwork was not added.')); return; }
      const name = boards.find((b) => b.id === boardId)?.name ?? 'the board';
      setAdded({ boardId, boardName: name });
      toast(`Artwork added to ${name}`);
    } finally { setBusy(false); }
  };
  return (
    <div className="panel dstudio-merch__upload" data-testid="merch-upload">
      <p className="dhome__label">Upload artwork</p>
      {boards.length === 0 ? (
        <p className="tprof__muted" data-testid="merch-upload-no-board">Artwork lives on a mood board. <Link href="/moodboards">Make one on Mood board</Link></p>
      ) : (
        <>
          <p className="tprof__muted">A picture, onto a mood board — any design can then print it.</p>
          <div className="dstudio-merch__upload-row">
            <select className="phx__input" aria-label="Mood board for the artwork" value={boardId} data-testid="merch-upload-board"
              onChange={(e) => setBoardId(e.target.value)}>
              {boards.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <label className="button button--primary button--sm">
              {busy ? 'Uploading…' : 'Upload artwork'}
              <input type="file" accept={IMAGE_TYPES.join(',')} className="visually-hidden" disabled={busy || boardId === ''}
                data-testid="merch-upload-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f !== undefined) void upload(f); }} />
            </label>
          </div>
        </>
      )}
      {error === null ? null : <p className="tlib__error" role="alert">{error}</p>}
      {added === null ? null : (
        <p className="tprof__muted" data-testid="merch-upload-done" data-board={added.boardId}>
          Added to <Link href={hrefFor('moodboard', added.boardId)}>{added.boardName}</Link>, filed under Merchandise.
        </p>
      )}
    </div>
  );
}
