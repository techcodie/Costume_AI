/**
 * A CMS PAGE'S SECTIONS, DRAWN — his `pePv` (design/uploads/costume-cms-7dec.html):
 * the same markup and classes (app/cms.css, `cms-` prefix) in his editor's
 * live preview and on the site.
 *
 * Two differences on the site, both so it shows only what is there: a picture
 * nobody chose is not drawn (his preview draws a tinted placeholder where it
 * would go, which on a public page would be a placeholder that looks like
 * content), and a button is a real link (his preview draws it as a label).
 */
import Link from 'next/link';

import type { Block } from '../../lib/site-blocks';
import { cx } from '../cms/format';
import { Icon } from '../cms/icons';

/** One section with the keys it is drawn under: the editor's own ids (sections move), or its place on a page that does not change. */
export interface KeyedBlock { key: string; block: Block; itemKeys: readonly string[] }

/** The site's sections, keyed by their place: a published page is drawn once and nothing on it moves. */
export const keyedByPlace = (blocks: readonly Block[]): KeyedBlock[] =>
  blocks.map((block, i) => ({ key: `s${i}`, block, itemKeys: 'items' in block ? block.items.map((_, j) => `s${i}-${j}`) : [] }));

/** His `nl`: a new line is a new paragraph. Lines are text, not rows: nothing about them moves or keeps state, so their place keys them. */
function Lines({ text }: { text: string }): React.ReactElement {
  return <>{text.split('\n').map((line, i) => <p key={i}>{line}</p>)}</>;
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

export function CmsBlocks({ blocks, site }: { blocks: readonly KeyedBlock[]; site: boolean }): React.ReactElement {
  return (
    <>
      {blocks.map(({ key, block: b, itemKeys }) => {
        if (b.t === 'hero') {
          return (
            <section key={key} className={cx(site && b.img === '' ? 'pv-hero noimg' : 'pv-hero')} data-block="hero">
              {/* On the site the hero's title is the page's; in the page editor's preview the editor's title is, so there it
                  is an h2 drawn the same (one h1 a page; the UI sweep, 9 December 2026). */}
              <div>{site ? <h1>{b.title}</h1> : <h2 data-hero="">{b.title}</h2>}<Lines text={b.sub} /><Button label={b.btn} link={b.link} site={site} /></div>
              <Picture src={b.img} alt="" site={site} />
            </section>
          );
        }
        if (b.t === 'text') return <section key={key} data-block="text"><Heading text={b.h} site={site} /><Lines text={b.body} /></section>;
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
                    <Picture src={c.img} alt={c.title} site={site} /><small>{c.tag}</small><b>{c.title}</b><p>{c.text}</p>
                  </div>
                ))}
              </div>
            </section>
          );
        }
        if (b.t === 'faq') {
          return (
            <section key={key} data-block="faq">
              <Heading text={b.h} site={site} />
              {b.items.map((c, j) => (
                <details key={itemKeys[j] ?? `${key}-${j}`} open><summary>{c.q}</summary><p style={{ marginTop: 6 }}>{c.a}</p></details>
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
