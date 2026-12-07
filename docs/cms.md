# The CMS — sir's admin panel, built for real

**The design:** `design/uploads/costume-cms-7dec.html` ("Costume CMS 7th dec", md5 `e571f5ea…`). It is the teacher's 7 December 2026 prototype. Every number in it comes from a random generator.

**The goal:** the same panel at `/admin`, where every figure is read from the database and every button changes something real.

**The rule:** follow his file, page by page and button by button. Where his file asks for something the product has no data for, we build the data. We do not draw a placeholder. Questions for sir are collected at the end of this file and asked once, when the build is done.

## How it is put together

**Look**
- `app/cms.css` holds his stylesheet, every value kept. It was copied by `scripts/studio-css.mts --prefix cms --fence-elements` from `design/uploads/costume-cms-7dec.styles.html`. That file is a capture of the four `<style>` blocks his page has once its script has run (two in the markup, two injected by the script), in cascade order. Do not edit it by hand.
- `app/cms-app.css` is ours: the glue.

**Frame**
- `components/cms/CmsShell.tsx`: his sidebar, top bar, global search and approval bell.
- `components/cms/layer.tsx`: his drawer, dialog, confirm box, form dialog and toast.
- `components/cms/CmsTable.tsx`: his table. It differs from his file in one way: rows, ticks and actions are keyed by `id`, never by their position on the page.
- `components/cms/charts.tsx`: his KPI tile, sparkline, line chart, donut and bars.

**Routes**
- `/admin` is his Dashboard. `/admin/<key>` is every other page, using his keys.
- `/admin/pages/<id>` is the page editor.

**Server**
- Every read and write goes to `/v1/admin/cms/…`. The app's gate (`isConsolePath`) refuses anyone who is not a platform administrator before a route runs.
- Every route then checks the admin's ROLE against his Roles and permissions modules, in the database: `app.require_cms(module)`.
- Every write leaves one `admin_audit` row: actor, action, item, before and after, and IP.

**Reasons**
- His panel asks for none. The console's old rule was a reason on every write.
- Now a reason is asked only where the act needs explaining later: suspending a person, ending their sessions, making an organisation read-only, cancelling a closure. His "Are you sure?" box carries the reason field for those.
- Every other write is audited without one, and the column says NULL. It never holds a reason we invented.

## Pages and what backs them

Status key:
- **built**: live with real data and tested.
- **next**: being built.
- **todo**: not started.

| His page | Backed by | Status |
|---|---|---|
| Dashboard | counts across every table below | todo |
| Usage analytics | `feature_events` (new: a page opened by a person), `sessions`, `login_events` | todo |
| Login geography | `login_events` (new): every sign-in, failed or not, with device and IP. The place is the one on the person's profile, because the server has no IP-to-place database (asked of sir) | todo |
| Users | `users` (new: phone, country, state, city, KYC state, approval state) + home org plan + counts | todo |
| Approval queue | pending sign-ups (only when "New sign-ups wait for approval" is on), KYC documents (new `user_kyc_documents`), `moderation_reports`, marketplace listings waiting for review | todo |
| Production houses | orgs whose owner signed up as a production house, + new verification | todo |
| Freelancers and gigs | `freelancer_portfolios`/`public_portfolios`, `leads`/`public_leads`, `lead_applications` | todo |
| Tailor network | tailor accounts' workshops, `tailor_requests` | todo |
| Projects and characters | `projects`, `project_details`, `characters`, `scenes`, `project_songs` | todo |
| Notepad usage | `notepad_notes`: counts and sizes only, never content | todo |
| Design Studio library | new `cms_designs`, shown to users in the Studio | todo |
| Movie Merchandise | new `cms_merch_products`, shown to users on Movie Merchandise | todo |
| Components | new `cms_components`, shown to users beside their own uploads | todo |
| Size Universe | new `cms_size_charts`, shown to users as the standard charts | todo |
| Measurements library | new `cms_measurements`, shown to users as the how-to-measure guide | todo |
| Shop | new `cms_shop_products` + `cms_brands`, shown to users on Shop | todo |
| Marketplace | `public_listings` (new: rent or sell, city, views, review state) | todo |
| Orders and payments | new `cms_orders`: placed from Shop and Merchandise. No payment gateway takes money yet (asked of sir) | todo |
| Leads | new `cms_leads` pipeline, fed by Consult us, posted leads and orders | todo |
| Consult us requests | `consult_requests`, `call_requests` (statuses widened to his) | todo |
| Proposals | `proposals` + `proposal_reads` | todo |
| Menus and pages | new `cms_menu_items`, `cms_pages`, `cms_banners`, `cms_notices`, and the site reads them | todo |
| Messaging | new `cms_message_templates`, `cms_messages`. Email goes through the existing outbox. WhatsApp and SMS wait for a provider (asked of sir) | todo |
| Storage and images | every file table, MinIO orphan scan, per-account bonus quota | todo |
| AI usage | `usage_events` (new: user, latency, ok) | todo |
| Activity log | `user_events` (new) | todo |
| Admin audit log | `admin_audit` (new: ip) | todo |
| Settings | roles and permissions (new), feature switches, plans and limits, integrations by env-var NAME, backups, admin team (new roles) | todo |

## Where this departs from his file, and why

- **Row identity.** His tables address a row by its position on the page; ours by its id.
- **The "Sample data" stamp** is not drawn. Nothing on these pages is sample data.
- **Plans** are ours, not his Free/Pro/Studio. Those three names exist only in his file.

## Questions for sir (asked once, at the end)

1. **Payments:** which gateway takes money for Shop, Merchandise and paid designs? Razorpay is connected for subscriptions only.
2. **WhatsApp and SMS:** which provider? Indian SMS needs DLT registration.
3. **KYC:** storing Aadhaar card images needs care. Should we use a KYC service or masked Aadhaar?
4. **Login places:** use an IP-to-place database (an extra download, and a licence to accept), or keep the place from the person's profile?
5. **Two-step sign-in** for admins: his Admin team table shows it. Should we build it?
6. **Projects and characters** shows every studio's work to the admin team. Confirm that this is meant, as his Studio's privacy promise says.
