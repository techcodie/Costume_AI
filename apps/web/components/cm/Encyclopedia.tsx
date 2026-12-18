'use client';

/**
 * THE TEACHER'S COMPONENTS ENCYCLOPEDIA, ITS BODY (his `page()`): the subject
 * pills, the categories in his colours, the panel with its tabs and the type
 * strip, the bar (heading, count, search, "Saved (n)"), the grid and "Show
 * more", and his "Save to board" (SaveModal.tsx).
 *
 * WHAT IS ON A CARD. His cards are sample tiles he made up from the type names
 * — "Embroidered Anarkali", a caption and two tags picked by a hash — under the
 * note "The images you upload will replace them". Here a card is either a
 * picture somebody in the studio uploaded, with their own caption and tags, or
 * a type nobody has a picture of yet, drawn as his tile with its name and "No
 * picture yet". The count counts pictures. Nothing on a card is invented.
 *
 * CHOSEN BY NAME, NEVER BY POSITION. His state holds indices (`cat:0, tab:0`);
 * here the category, tab and type are held by their names, and the address
 * carries the names, so a link to "Fashion Ethnic › Women ethnic › Anarkali"
 * still opens it after the vocabulary is reordered.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';

import { StudioIcon } from '../studio/StudioIcon';
import { W } from '../site/Words';
import {
  CM_COLOUR, CM_ICON, cmPathKey, cmTile, cmTypeInk,
  type CmPicture, type CmSave, type CmShared, type CmSubject, type CmSubjectSummary,
} from '../../lib/components-taxonomy';
import { SaveModal, type SaveTarget } from './SaveModal';
import { UploadModal } from './UploadModal';

const PAGE = 12;

type Card =
  | { kind: 'picture'; picture: CmPicture }
  | { kind: 'type'; category: string; tab: string; type: string };

function download(id: string): void {
  window.location.assign(`/api/component-picture-file/${encodeURIComponent(id)}`);
}

export function Encyclopedia({ subjects, subject, pictures: firstPictures, mine: firstMine, shared, savedTotal: firstSaved, currentProjectId, start }: {
  subjects: readonly CmSubjectSummary[];
  subject: CmSubject;
  pictures: CmPicture[];
  mine: CmSave[];
  shared: CmShared[];
  savedTotal: number;
  currentProjectId: string;
  start: { category: string | null; tab: string | null; type: string | null };
}): React.ReactElement {
  const icon = CM_ICON[subject.slug] ?? 'gem';
  const firstCategory = subject.categories.find((c) => c.name === start.category) ?? subject.categories[0];
  const firstTab = firstCategory?.tabs.find((t) => t.name === start.tab) ?? firstCategory?.tabs[0];
  const [catName, setCat] = useState(firstCategory?.name ?? '');
  const [tabName, setTab] = useState(firstTab?.name ?? '');
  const [typeName, setType] = useState<string | null>(firstTab !== undefined && start.type !== null && firstTab.types.includes(start.type) ? start.type : null);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState(false);
  const [more, setMore] = useState(1);
  const [pictures, setPictures] = useState(firstPictures);
  const [mine, setMine] = useState(firstMine);
  const [savedTotal, setSavedTotal] = useState(firstSaved);
  const [saving, setSaving] = useState<SaveTarget | null>(null);
  const [uploading, setUploading] = useState<{ type: string | null } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  const category = subject.categories.find((c) => c.name === catName) ?? subject.categories[0];
  const tab = category?.tabs.find((t) => t.name === tabName) ?? category?.tabs[0];
  const colour = CM_COLOUR[category?.colour ?? 'a'];

  /* The address carries the names, so a link or a reload opens the same place. */
  useEffect(() => {
    if (category === undefined || tab === undefined) return;
    // His opening place (first category, first tab, all types) is the subject's own address, with nothing after it.
    if (category === subject.categories[0] && tab === category.tabs[0] && typeName === null) {
      if (window.location.search !== '') window.history.replaceState(null, '', window.location.pathname);
      return;
    }
    const qs = new URLSearchParams({ cat: category.name, tab: tab.name });
    if (typeName !== null) qs.set('type', typeName);
    window.history.replaceState(null, '', `${window.location.pathname}?${qs.toString()}`);
  }, [category, tab, typeName, subject]);

  const savedPicture = useMemo(() => new Map(mine.filter((s) => s.pictureId !== null).map((s) => [s.pictureId ?? '', s])), [mine]);
  const savedType = useMemo(() => new Map(mine.filter((s) => s.pictureId === null).map((s) => [cmPathKey(s.category, s.tab, s.type), s])), [mine]);
  const sharedBy = (pictureId: string | null, path: string): string[] =>
    shared.filter((s) => (pictureId !== null ? s.pictureId === pictureId : s.pictureId === null && cmPathKey(s.category, s.tab, s.type) === path)).map((s) => s.by);

  const cards = useMemo((): Card[] => {
    if (category === undefined || tab === undefined) return [];
    const types = typeName === null ? tab.types : tab.types.filter((t) => t === typeName);
    const here = pictures.filter((p) => p.category === category.name && p.tab === tab.name && types.includes(p.type));
    const pictured = new Set(here.map((p) => p.type));
    const out: Card[] = [
      ...here.map((picture): Card => ({ kind: 'picture', picture })),
      ...types.filter((t) => !pictured.has(t)).map((t): Card => ({ kind: 'type', category: category.name, tab: tab.name, type: t })),
    ];
    const needle = q.trim().toLowerCase();
    return out.filter((c) => {
      if (needle !== '') {
        const hay = c.kind === 'picture' ? [c.picture.type, c.picture.caption ?? '', ...c.picture.tags].join(' ') : c.type;
        if (!hay.toLowerCase().includes(needle)) return false;
      }
      if (only) return c.kind === 'picture' ? savedPicture.has(c.picture.id) : savedType.has(cmPathKey(c.category, c.tab, c.type));
      return true;
    });
  }, [category, tab, typeName, pictures, q, only, savedPicture, savedType]);

  if (category === undefined || tab === undefined) return <div className="sv-cm-m"><div className="sv-cm-empty">This subject has no types.</div></div>;

  const shown = cards.slice(0, more * PAGE);
  const pictureCount = cards.filter((c) => c.kind === 'picture').length;
  const chooseCategory = (name: string): void => { setCat(name); setTab(subject.categories.find((c) => c.name === name)?.tabs[0]?.name ?? ''); setType(null); setMore(1); };

  const onSaved = (save: CmSave, created: boolean): void => {
    setMine((all) => [save, ...all.filter((s) => s.id !== save.id)]);
    if (created) setSavedTotal((n) => n + 1);
    const where = save.moodboardName === null ? '' : ` to ${save.moodboardName}`;
    setStatus(`Saved ${save.type}${where} · ${save.visibility === 'me' ? 'only you' : save.visibility === 'team' ? 'whole team' : `${save.members.length} member${save.members.length === 1 ? '' : 's'}`}.`);
    setSaving(null);
  };

  return (
    <div className="sv-cm-m" data-testid="cm-body" data-category={category.name} data-tab={tab.name} data-type={typeName ?? ''}>
      <nav className="sv-cm-subj" aria-label="Subjects">
        {subjects.map((s) => (
          <Link key={s.slug} href={`/components/${s.slug}`} className={s.slug === subject.slug ? 'sv-on' : undefined}
            aria-current={s.slug === subject.slug ? 'page' : undefined} data-testid="cm-subject" data-subject={s.slug}>
            <StudioIcon n={CM_ICON[s.slug] ?? 'gem'} s={14} sw={2} />{s.name}
          </Link>
        ))}
      </nav>
      <div className="sv-cm-note"><StudioIcon n="image" s={14} sw={2} />
        <span><W s="components.note">Every picture here is one the studio added, with its own caption and tags. A type nobody has added a picture of yet shows its name — add the first.</W></span>
      </div>
      <div className="sv-cm-cats" role="group" aria-label="Categories">
        {subject.categories.map((c) => (
          <button data-w-view key={c.name} type="button" className={c.name === category.name ? 'sv-on' : undefined} aria-pressed={c.name === category.name}
            style={{ '--sv-c': CM_COLOUR[c.colour].c, '--sv-bg': CM_COLOUR[c.colour].bg } as React.CSSProperties}
            onClick={() => chooseCategory(c.name)} data-testid="cm-category" data-category={c.name}>{c.name}</button>
        ))}
      </div>
      <section className="sv-cm-panel" style={{ '--sv-c': colour.c, '--sv-bg': colour.bg } as React.CSSProperties}>
        <div className="sv-cm-ph2">
          <span className="sv-cm-wk"><StudioIcon n="tag" s={13} sw={2} /> <W s="components.panel">Work on these</W> · {category.name.replace(/^Fashion /, '')}</span>
          <div className="sv-cm-tabs" role="group" aria-label="Tabs">
            {category.tabs.map((t) => (
              <button data-w-view key={t.name} type="button" className={t.name === tab.name ? 'sv-on' : undefined} aria-pressed={t.name === tab.name}
                onClick={() => { setTab(t.name); setType(null); setMore(1); }} data-testid="cm-tab" data-tab={t.name}>{t.name}</button>
            ))}
          </div>
        </div>
        <div className="sv-cm-strip">
          <button type="button" className="sv-cm-ar" aria-label="Previous" onClick={() => strip.current?.scrollBy({ left: -strip.current.clientWidth * 0.7, behavior: 'smooth' })}>‹</button>
          <div className="sv-cm-sc" ref={strip} role="group" aria-label="Types">
            <button data-w-view type="button" className={`sv-cm-t${typeName === null ? ' sv-on' : ''}`} aria-pressed={typeName === null}
              onClick={() => { setType(null); setMore(1); }} data-testid="cm-type" data-type="">
              <span className="sv-cm-ti" style={{ color: colour.c }}><StudioIcon n="layers" s={24} sw={1.6} /></span><small><W s="components.types">All</W></small>
            </button>
            {tab.types.map((t) => (
              <button data-w-view key={t} type="button" className={`sv-cm-t${typeName === t ? ' sv-on' : ''}`} aria-pressed={typeName === t}
                onClick={() => { setType(t); setMore(1); }} data-testid="cm-type" data-type={t}>
                <span className="sv-cm-ti" style={{ color: cmTypeInk(t) }}><StudioIcon n={icon} s={24} sw={1.6} /></span><small>{t}</small>
              </button>
            ))}
          </div>
          <button type="button" className="sv-cm-ar" aria-label="Next" onClick={() => strip.current?.scrollBy({ left: strip.current.clientWidth * 0.7, behavior: 'smooth' })}>›</button>
        </div>
      </section>
      <div className="sv-cm-bar">
        <div>
          <h3>{typeName ?? tab.name}</h3>
          <small data-testid="cm-count">
            {pictureCount === 0 ? 'No pictures yet' : `${pictureCount} reference${pictureCount === 1 ? '' : 's'}`} · {subject.name} › {category.name}
          </small>
        </div>
        <label className="sv-cm-s"><StudioIcon n="search" s={14} sw={2} />
          <input value={q} onChange={(e) => { setQ(e.target.value); setMore(1); }} placeholder={`Search in ${subject.name}…`} aria-label={`Search in ${subject.name}`} data-testid="cm-search" />
        </label>
        <button type="button" className="sv-cm-sv" onClick={() => setUploading({ type: typeName })} data-testid="cm-add">
          <StudioIcon n="plus" s={14} sw={2} /> <W s="components.bar">Add a picture</W>
        </button>
        <button data-w-view type="button" className={`sv-cm-sv${only ? ' sv-on' : ''}`} aria-pressed={only} onClick={() => { setOnly((o) => !o); setMore(1); }} data-testid="cm-saved-only">
          <StudioIcon n="bookmark" s={14} sw={2} /> <W s="components.bar">Saved</W> ({savedTotal})
        </button>
      </div>
      {status === null ? null : <p className="sv-cm-note" role="status" data-testid="cm-status">{status}</p>}
      {shown.length === 0
        ? <div className="sv-cm-empty" data-testid="cm-empty">{only ? 'Nothing saved here yet. Tap the bookmark on any card to save it.' : 'No matches. Try another filter.'}</div>
        : (
          <div className="sv-cm-grid">
            {shown.map((c) => {
              if (c.kind === 'picture') {
                const p = c.picture;
                const saved = savedPicture.has(p.id);
                const by = sharedBy(p.id, '');
                return (
                  <article key={p.id} className={`sv-cm-card${saved ? ' sv-sv' : ''}`} data-testid="cm-card" data-picture={p.id} data-type={p.type} data-saved={saved ? 'true' : 'false'}>
                    <div className="sv-cm-ph">
                      {/* eslint-disable-next-line @next/next/no-img-element -- the studio's own upload, from storage */}
                      <span className="sv-cm-img sv-cm-photo"><img src={p.url} alt={p.caption ?? p.type} loading="lazy" /></span>
                      <button type="button" className={`sv-cm-bk${saved ? ' sv-on' : ''}`} title="Save to a board" aria-label={`Save ${p.type}${p.caption === null ? '' : `, ${p.caption}`}`}
                        onClick={() => setSaving({ kind: 'picture', picture: p })} data-testid="cm-save"><StudioIcon n="bookmark" s={16} sw={2} /></button>
                      <button type="button" className="sv-cm-dn" title="Download image" aria-label={`Download ${p.type}`} onClick={() => download(p.id)}><StudioIcon n="upload" s={15} sw={2} /></button>
                      <div className="sv-cm-box">
                        <b>{p.type}</b>
                        <small data-testid="cm-caption">{p.caption ?? `Added by ${p.createdBy.name}`}</small>
                        <div className="sv-cm-tg">
                          {p.tags.map((t) => <i key={t}>{t}</i>)}
                          {by.map((n) => <i key={`by-${n}`}>Saved by {n}</i>)}
                        </div>
                        <div className="sv-cm-ac">
                          <button type="button" onClick={() => setSaving({ kind: 'picture', picture: p })}>{saved ? 'Saved ✓' : '+ Save'}</button>
                          <button type="button" onClick={() => download(p.id)}><W s="components.card">Download</W></button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              }
              const path = cmPathKey(c.category, c.tab, c.type);
              const saved = savedType.has(path);
              const tile = cmTile(c.type);
              const by = sharedBy(null, path);
              return (
                <article key={path} className={`sv-cm-card${saved ? ' sv-sv' : ''}`} data-testid="cm-type-card" data-type={c.type} data-saved={saved ? 'true' : 'false'}>
                  <div className="sv-cm-ph">
                    <span className="sv-cm-img" style={{ background: tile.background }}>
                      <span className="sv-cm-pat" />
                      <span className="sv-cm-ico" style={{ color: tile.ink }}><StudioIcon n={icon} s={46} sw={1.3} /></span>
                      <em>No picture yet</em>
                    </span>
                    <button type="button" className={`sv-cm-bk${saved ? ' sv-on' : ''}`} title="Save this type" aria-label={`Save ${c.type}`}
                      onClick={() => setSaving({ kind: 'type', subject: subject.slug, category: c.category, tab: c.tab, type: c.type })} data-testid="cm-save"><StudioIcon n="bookmark" s={16} sw={2} /></button>
                    <button type="button" className="sv-cm-dn" title="Add a picture" aria-label={`Add a picture of ${c.type}`}
                      onClick={() => setUploading({ type: c.type })} data-testid="cm-upload-type"><StudioIcon n="plus" s={15} sw={2} /></button>
                    <div className="sv-cm-box">
                      <b>{c.type}</b>
                      <small>No picture of it yet — add the studio’s first.</small>
                      <div className="sv-cm-tg">{by.map((n) => <i key={`by-${n}`}>Saved by {n}</i>)}</div>
                      <div className="sv-cm-ac">
                        <button type="button" onClick={() => setSaving({ kind: 'type', subject: subject.slug, category: c.category, tab: c.tab, type: c.type })}>{saved ? 'Saved ✓' : '+ Save'}</button>
                        <button type="button" onClick={() => setUploading({ type: c.type })}><W s="components.card">Add a picture</W></button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      {cards.length > shown.length
        ? <div className="sv-cm-more"><button data-w-view type="button" onClick={() => setMore((m) => m + 1)} data-testid="cm-more"><W s="components.more">Show more</W> ({cards.length - shown.length})</button></div>
        : null}
      {saving === null ? null : (
        <SaveModal
          target={saving}
          subjectName={subject.name}
          icon={icon}
          existing={saving.kind === 'picture' ? savedPicture.get(saving.picture.id) ?? null : savedType.get(cmPathKey(saving.category, saving.tab, saving.type)) ?? null}
          currentProjectId={currentProjectId}
          onClose={() => setSaving(null)}
          onSaved={onSaved}
          onUnsaved={(id) => { setMine((all) => all.filter((s) => s.id !== id)); setSavedTotal((n) => Math.max(0, n - 1)); setStatus('Removed from your saves.'); setSaving(null); }}
          onPictureRemoved={(id) => {
            const had = savedPicture.has(id);
            setPictures((all) => all.filter((p) => p.id !== id));
            setMine((all) => all.filter((s) => s.pictureId !== id));
            if (had) setSavedTotal((n) => Math.max(0, n - 1));
            setStatus('Picture removed.');
            setSaving(null);
          }}
        />
      )}
      {uploading === null ? null : (
        <UploadModal
          subject={subject}
          category={category}
          tab={tab}
          type={uploading.type}
          onClose={() => setUploading(null)}
          onUploaded={(p, created) => {
            setPictures((all) => [p, ...all.filter((x) => x.id !== p.id)]);
            setStatus(created ? `Added a picture of ${p.type}.` : `That picture of ${p.type} is already here.`);
            setUploading(null);
          }}
        />
      )}
    </div>
  );
}
