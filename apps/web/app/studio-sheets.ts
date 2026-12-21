/**
 * THE STUDIO'S STYLESHEETS — the teacher's 30 November design and everything drawn in or beside his frame, in the
 * order the root layout used to import them, last after its own (fonts, globals, ux, parity, look, themes).
 *
 * WHY THEY ARE NOT THE ROOT LAYOUT'S. The root layout's stylesheets block the first paint of every page, and these
 * are more than half their weight (176 kB of 319 kB gzipped; studio.css alone is 135 kB). The signed-out account
 * pages (/sign-in, /sign-up, /verify, /forgot, /reset, /invite, /unsubscribe) draw nothing of the studio: every rule
 * here is scoped to the studio's own classes, and every element's computed style on those pages (and on Next's own
 * 404 page, which the root layout draws alone) was compared with and without these sheets and found the same. So
 * the account pages do not wait for them, and the sign-in paints about a second sooner on a throttled phone
 * (perf-budget.mts's sign-in LCP, median 3,076 ms to 2,108 ms).
 *
 * EVERY OTHER TOP-LEVEL ROUTE'S LAYOUT IMPORTS THIS FILE FIRST, before its own stylesheets. Its pages therefore get
 * exactly what they had, in exactly the same order: the root layout's sheets, then these, then the segment's, then
 * the page's. unit/studio-sheets.test.ts holds every top-level route to that, so a new route cannot be drawn without
 * them, and holds the account pages and the root layout to leaving them out.
 */
/* The teacher's 30 November design (copied, scripts/studio-css.mts), then our glue for it. Last, so his rules win ties. */
import './studio.css';
import './studio-app.css';
import './studio-hb.css';
import './studio-hb-app.css';
import './studio-pc.css';
import './studio-pc-app.css';
import './studio-ss.css';
import './studio-ss-app.css';
// Sir's 7 December commerce pages (Marketplace, Shop, My Library, Plan a collection, Pinterest mood board): their glue.
import './studio-commerce.css';
/* Sir's 7 December CMS (copied, scripts/studio-css.mts, cms- prefix), then our glue for it. */
import './cms.css';
/* Sir's 14 December CMS additions (the same script, over the rules of his 14 December file that the pages here use). */
import './cms-14dec.css';
/* His 14 December tax invoice, copied by hand (the file says why). */
import './cms-14dec-app.css';
import './cms-app.css';
import './cms-site.css';
/* Sir's 7 December People pages (Discussion room, Tailor Requests, Freelance gigs): our glue for his frame. */
import './studio-people.css';
/* Sir's 7 December Design customizations and styling: our glue for his shop and design studio. */
import './studio-s7-customize.css';
/* Sir's 10 December Payments (0192): the wallet, add-ons, the plans' cycle switch and the admin console's Payments. */
import './payments.css';
/* His small grey labels, darkened in the same hue to pass 4.5:1 (the file says which). Last, so it wins. */
import './studio-contrast.css';
