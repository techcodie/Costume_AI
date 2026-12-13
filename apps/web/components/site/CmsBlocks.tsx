/**
 * A CMS PAGE'S SECTIONS, DRAWN — his `pePv` (design/uploads/costume-cms-7dec.html):
 * the same markup and classes (app/cms.css, `cms-` prefix) in his editor's
 * live preview and on the site.
 *
 * Two differences on the site, both so it shows only what is there: a picture
 * nobody chose is not drawn (his preview draws a tinted placeholder where it
 * would go, which on a public page would be a placeholder that looks like
 * content), and a button is a real link (his preview draws it as a label).
 *
 * A long text with formatting (lib/rich-text.ts) is drawn from its document as
 * React elements — paragraphs, subheadings, lists, <strong>, <em>, <u>, and a
 * <span> whose only styles come from the font, size and colour lists. No stored
 * text is ever read as markup. A link inside the text follows the button's rule:
 * on the site a real link, in the preview drawn as one but going nowhere.
 *
 * His 14 December designer's sections (0217) are drawn the same way: a quote
 * nobody wrote, a picture nobody chose and an empty heading are not drawn on
 * the site. A grid of records draws the chosen Design Studio designs or Movie
 * Merchandise products with those pages' own cards, in the order chosen, and
 * in the card design saved for that page (Profile cards). The records are read
 * as the visitor reads those pages, so a visitor who is not signed in is asked
 * to sign in rather than shown them.
 */
import '../../app/site-blocks.css';

import Link from 'next/link';

import type { PageCardDesign } from '../../lib/page-cards';
import { isSitePath, linkOk, runCss, type RichDoc, type Run } from '../../lib/rich-text';
import { RECORDS_OF, type Block, type RecordsOf } from '../../lib/site-blocks';
import type { PublicDesign, PublicMerch } from '../cms/content';
import { cx } from '../cms/format';
import { Icon } from '../cms/icons';
import { DesignLibrary } from '../our-content/DesignLibrary';
import { MerchCatalogue } from '../our-content/MerchCatalogue';
import { PageCards } from './PageCards';

/**
 * What a grid of records is drawn from: each page's published records as this
 * visitor reads them (null when they could not be read), the saved card design
 * of each page, and where to sign in when the visitor is not signed in.
 */
export interface SiteRecords {
  ds: readonly PublicDesign[] | null;
  merch: readonly PublicMerch[] | null;
  cards: Partial<Record<RecordsOf, PageCardDesign | null>>;
  signIn: string | null;
}

/** One section with the keys it is drawn under: the editor's own ids (sections move), or its place on a page that does not change. */
export interface KeyedBlock { key: string; block: Block; itemKeys: readonly string[] }

/** The site's sections, keyed by their place: a published page is drawn once and nothing on it moves. */
export const keyedByPlace = (blocks: readonly Block[]): KeyedBlock[] =>
  blocks.map((block, i) => ({ key: `s${i}`, block, itemKeys: 'items' in block ? block.items.map((_, j) => `s${i}-${j}`) : [] }));

/** His `nl`: a new line is a new paragraph. Lines are text, not rows: nothing about them moves or keeps state, so their place keys them. */
function Lines({ text }: { text: string }): React.ReactElement {
  return <>{text.split('\n').map((line, i) => <p key={i}>{line}</p>)}</>;
}

function RichLink({ href, site, children }: { href: string; site: boolean; children: React.ReactNode }): React.ReactElement {
  if (!linkOk(href)) return <>{children}</>;
  if (!site) return <span className={cx('rt-a')} data-href={href}>{children}</span>;
  if (isSitePath(href)) return <Link href={href}>{children}</Link>;
  return /^https?:/i.test(href) ? <a href={href} rel="noopener noreferrer">{children}</a> : <a href={href}>{children}</a>;
}

/** One run: its words, wrapped in what it carries. `data-font` and `data-size` name the run's keys, so a reader (or a test) need not parse CSS. */
function RunView({ r, site }: { r: Run; site: boolean }): React.ReactElement {
  let n: React.ReactNode = r.text;
  if (r.u === true) n = <u>{n}</u>;
  if (r.i === true) n = <em>{n}</em>;
  if (r.b === true) n = <strong>{n}</strong>;
  const css = runCss(r);
  if (Object.keys(css).length > 0) n = <span style={css} data-font={css.fontFamily === undefined ? undefined : r.font} data-size={css.fontSize === undefined ? undefined : r.size}>{n}</span>;
  if (r.href !== undefined) n = <RichLink href={r.href} site={site}>{n}</RichLink>;
  return <>{n}</>;
}

/**
 * A formatted text. Like `Lines`, its paragraphs, items and runs are text, not
 * rows: nothing in them moves or keeps state between draws, so their place keys them.
 */
function RichText({ doc, site }: { doc: RichDoc; site: boolean }): React.ReactElement {
  const runs = (rs: readonly Run[]): React.ReactNode => rs.map((r, k) => <RunView key={k} r={r} site={site} />);
  return (
    <div className={cx('rt')} data-rich="">
      {doc.map((b, i) => {
        if ('items' in b) {
          const items = b.items.map((item, j) => <li key={j}>{runs(item)}</li>);
          return b.t === 'ol' ? <ol key={i}>{items}</ol> : <ul key={i}>{items}</ul>;
        }
        const style = b.align === undefined ? undefined : { textAlign: b.align };
        return b.t === 'h3' ? <h3 key={i} style={style}>{runs(b.runs)}</h3> : <p key={i} style={style}>{runs(b.runs)}</p>;
      })}
    </div>
  );
}

/**
 * A long text: its formatting when it has any, else its plain words — as `Lines`, or as the one paragraph a
 * card's text and an answer have always been drawn as (`single`).
 */
function LongText({ text, rich, site, single, style }: { text: string; rich: RichDoc | undefined; site: boolean; single?: boolean; style?: React.CSSProperties }): React.ReactElement {
  if (rich !== undefined) return style === undefined ? <RichText doc={rich} site={site} /> : <div style={style}><RichText doc={rich} site={site} /></div>;
  return single === true ? <p style={style}>{text}</p> : <Lines text={text} />;
}

function Picture({ src, alt, site }: { src: string; alt: string; site: boolean }): React.ReactElement | null {
  if (src !== '') return <img src={src} alt={alt} />;
  return site ? null : <div className={cx('pv-ph')}><Icon n="image" s={34} /></div>;
}

function Button({ label, link, site }: { label: string; link: string; site: boolean }): React.ReactElement | null {
  if (label === '') return null;
  if (!site || link === '') return <span className={cx('pv-btn')}>{label}</span>;
  return link.startsWith('/') && !link.startsWith('//')
    ? <Link className={cx('pv-btn')} href={link} data-testid="cms-page-button">{label}</Link>
    : <a className={cx('pv-btn')} href={link} data-testid="cms-page-button">{label}</a>;
}

const Heading = ({ text, site }: { text: string; site: boolean }): React.ReactElement | null => (site && text === '' ? null : <h2>{text}</h2>);

/** The chosen records, in the order chosen, found by id; a record no longer published is simply not among them. */
function chosen<T extends { id: string }>(ids: readonly string[], list: readonly T[]): T[] {
  return ids.flatMap((id) => list.filter((r) => r.id === id));
}

function Records({ b, records, site }: { b: Extract<Block, { t: 'records' }>; records: SiteRecords | undefined; site: boolean }): React.ReactElement | null {
  const what = RECORDS_OF[b.of];
  if (records === undefined) return <p className={cx('pg-note')}>{`${what} are drawn here from the site, as each visitor sees them.`}</p>;
  if (records.signIn !== null) {
    return <p className={cx('pg-note')} data-testid="cms-records-sign-in">{`Sign in to see these ${what.toLowerCase()}. `}<Link href={records.signIn}>Sign in</Link></p>;
  }
  const cards = records.cards[b.of] ?? null;
  if (b.of === 'ds') {
    const list = records.ds;
    if (list === null) return <p className={cx('pg-note')}>{`The ${what.toLowerCase()} could not be read just now.`}</p>;
    const pick = chosen(b.ids, list);
    if (pick.length === 0) return site ? null : <p className={cx('pg-note')}>{b.ids.length === 0 ? 'Choose the designs to show.' : 'None of the chosen designs is published now.'}</p>;
    return <PageCards page="ds" design={cards}><DesignLibrary designs={pick} /></PageCards>;
  }
  const list = records.merch;
  if (list === null) return <p className={cx('pg-note')}>{`The ${what.toLowerCase()} could not be read just now.`}</p>;
  const pick = chosen(b.ids, list);
  if (pick.length === 0) return site ? null : <p className={cx('pg-note')}>{b.ids.length === 0 ? 'Choose the products to show.' : 'None of the chosen products is live now.'}</p>;
  return <PageCards page="merch" design={cards}><MerchCatalogue products={pick} /></PageCards>;
}

/** One of his designer's eight sections (0217). */
function Designed({ k, b, itemKeys, site, records }: { k: string; b: Block; itemKeys: readonly string[]; site: boolean; records: SiteRecords | undefined }): React.ReactElement | null {
  const ik = (j: number): string => itemKeys[j] ?? `${k}-${j}`;
  switch (b.t) {
    case 'button':
      if (site && b.label === '') return null;
      return <section className={cx('pg-btnrow')} style={{ textAlign: b.align }} data-block="button"><Button label={b.label} link={b.link} site={site} /></section>;
    case 'split':
      return (
        <section className={cx(b.side === 'left' ? 'pg-split pg-flip' : 'pg-split')} data-block="split">
          <div><Heading text={b.h} site={site} /><Lines text={b.body} /><Button label={b.btn} link={b.link} site={site} /></div>
          <Picture src={b.img} alt={b.h} site={site} />
        </section>
      );
    case 'features':
      return (
        <section data-block="features">
          <Heading text={b.h} site={site} />
          {b.sub === '' ? null : <p className={cx('pg-lead')}>{b.sub}</p>}
          <div className={cx('pg-grid')}>
            {b.items.map((f, j) => (
              <div key={ik(j)} className={cx('pg-ft')}>{f.icon === '' ? null : <i>{f.icon}</i>}<b>{f.title}</b><p>{f.text}</p></div>
            ))}
          </div>
        </section>
      );
    case 'quotes': {
      const shown = b.items.map((q, j) => ({ q, key: ik(j) })).filter(({ q }) => !site || q.q !== '');
      if (site && shown.length === 0) return null;
      return (
        <section data-block="quotes">
          <Heading text={b.h} site={site} />
          <div className={cx('pg-grid pg-two')}>
            {shown.map(({ q, key }) => (
              <blockquote key={key} className={cx('pg-q')}>
                <p>{q.q === '' ? 'Write the quote here.' : `“${q.q}”`}</p>
                <footer><b>{q.name}</b>{q.role === '' ? null : ` ${q.role}`}</footer>
              </blockquote>
            ))}
          </div>
        </section>
      );
    }
    case 'gallery': {
      const shown = b.items.map((g, j) => ({ g, key: ik(j) })).filter(({ g }) => !site || g.img !== '');
      if (site && shown.length === 0) return null;
      return (
        <section data-block="gallery">
          <Heading text={b.h} site={site} />
          <div className={cx('pg-grid pg-gal')}>
            {shown.map(({ g, key }) => (
              <figure key={key}><Picture src={g.img} alt={g.cap} site={site} />{g.cap === '' ? null : <figcaption>{g.cap}</figcaption>}</figure>
            ))}
          </div>
        </section>
      );
    }
    case 'spacer':
      return <div className={cx('pg-space')} style={{ height: b.px }} data-block="spacer" aria-hidden="true" />;
    case 'divider':
      return <hr className={cx('pg-hr')} data-block="divider" />;
    case 'records':
      return <section data-block="records" data-of={b.of}><Heading text={b.h} site={site} /><Records b={b} records={records} site={site} /></section>;
    default:
      return null;
  }
}

export function CmsBlocks({ blocks, site, records }: { blocks: readonly KeyedBlock[]; site: boolean; records?: SiteRecords }): React.ReactElement {
  return (
    <>
      {blocks.map(({ key, block: b, itemKeys }) => {
        if (b.t === 'hero') {
          return (
            <section key={key} className={cx(site && b.img === '' ? 'pv-hero noimg' : 'pv-hero')} data-block="hero">
              {/* On the site the hero's title is the page's; in the page editor's preview the editor's title is, so there it
                  is an h2 drawn the same (one h1 a page; the UI sweep, 9 December 2026). */}
              <div>{site ? <h1>{b.title}</h1> : <h2 data-hero="">{b.title}</h2>}<LongText text={b.sub} rich={b.subRich} site={site} /><Button label={b.btn} link={b.link} site={site} /></div>
              <Picture src={b.img} alt="" site={site} />
            </section>
          );
        }
        if (b.t === 'text') return <section key={key} data-block="text"><Heading text={b.h} site={site} /><LongText text={b.body} rich={b.bodyRich} site={site} /></section>;
        if (b.t === 'image') {
          if (site && b.img === '' && b.cap === '') return null;
          return (
            <figure key={key} data-block="image">
              <Picture src={b.img} alt={b.cap} site={site} />
              <p style={{ textAlign: 'center', marginTop: 6, fontSize: 11.5 }}>{b.cap}</p>
            </figure>
          );
        }
        if (b.t === 'cards') {
          return (
            <section key={key} data-block="cards">
              <Heading text={b.h} site={site} />
              <div className={cx('pv-g')}>
                {b.items.map((c, j) => (
                  <div key={itemKeys[j] ?? `${key}-${j}`} className={cx('pv-c')}>
                    <Picture src={c.img} alt={c.title} site={site} /><small>{c.tag}</small><b>{c.title}</b><LongText text={c.text} rich={c.textRich} site={site} single />
                  </div>
                ))}
              </div>
            </section>
          );
        }
        if (b.t !== 'faq' && b.t !== 'cta') {
          return <Designed key={key} k={key} b={b} itemKeys={itemKeys} site={site} records={records} />;
        }
        if (b.t === 'faq') {
          return (
            <section key={key} data-block="faq">
              <Heading text={b.h} site={site} />
              {b.items.map((c, j) => (
                <details key={itemKeys[j] ?? `${key}-${j}`} open><summary>{c.q}</summary><LongText text={c.a} rich={c.aRich} site={site} single style={{ marginTop: 6 }} /></details>
              ))}
            </section>
          );
        }
        return (
          <section key={key} className={cx('pv-cta')} data-block="cta">
            <Heading text={b.h} site={site} /><Button label={b.btn} link={b.link} site={site} />
          </section>
        );
      })}
    </>
  );
}
