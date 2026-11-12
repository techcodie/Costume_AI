# Prototype parity — what was built, and how to try it

This is for a reader who wants to see the work, not audit it. The audit trail — every commit,
every runner line, every deviation — is `docs/prototype-parity-build-log.md`.

## What changed, in one paragraph

Every section of the approved design (`design/uploads/preview17.html`) now exists as a real
screen over real rows, except Scene Studio's own extras (Prompt 12, skipped by decision D6) and
the Customize studio (on `web/moodboards-studio`). Nothing in the sidebar or the Workspaces bar
is disabled. The design's look is the default theme; the original look is one choice away.

## The decisions, as taken (Ritik, 2026-11-12)

| | Decision | Taken |
|---|---|---|
| D1 | Content Studio | A script library and reader. It writes nothing with a model. |
| D2 | AI panels in the design | The non-AI part works; the AI control is disabled and says "not connected yet". |
| D3 | Look | The "Prototype" theme is the default; the original look is in Settings → Appearance. |
| D4 | People fields | Optional character profile fields and actor contact, inside the org only, never printed. |
| D5 | Tailor logins | None. |
| D6 | Scene Studio extras | Skipped. |

## What every new screen refuses

No "verified" anywhere. No checkout or cart. No invented counts — every number is a count of
rows, the parser's, or a sum of recorded money, per currency, never added across currencies.
No stock photos (a Monogram or line art instead). No 3D render (styling says "2D preview").
No summary of a law that nobody wrote. Drafts (assignments, listings, bills, tech packs) are
visible only to their author. Print routes never carry a theme or a contact detail.

## How to try every screen

1. Start the stack with demo data: `pnpm dev --demo` (Ritik's machine: `POSTGRES_PORT=5433`).
   Open <http://localhost:3000/scene>. The demo seed tiers G–O fill every screen below.
2. **Sidebar and Workspaces bar.** Groups Workspace / Production / Inspiration / Studio tools,
   real counts, the profile at the foot, + New Project. Above the header: Designer, Students,
   Budget Calc, Graphic Designers, Movie Merch, Marketplace — all enabled.
3. **Tailor Network** (`/vendors`). Cards by category; open one for the profile and its nine
   tabs: Profile, Clientele, Measurement Guide, Moodboard, Patterns, Material Requests,
   Inventory, Budgeting (with an A4 quote print), Shipping.
4. **Designer Home** (`/designer`). Overview with today's figures and the activity feed; then
   the rail, top to bottom: Research notes (private to you; Ask AI is disabled), Clients,
   Vendors (with a previewed CSV import), Closet, Brands, E-Commerce, Articles & Glossary,
   Moodboards (every board in every production), Made to Measure, Measurements Library (save,
   Export PDF, Share with tailor), Design & Styling (2D try-on and prints), Tech Pack Creator
   (send, flow, A4 print), Billing (purchase bills with Mark paid, sales bills with an A4 print
   in words, purchase orders, vouchers, expenses), Courier Partners, Inventory, Patterns.
5. **Characters** (`/characters`). The library cards with gender chips (including "Not
   recorded"); the Roster toggle is remembered. Open a character: the hero, then the tabs
   Overview (today's page), Identity & Contact, Measurements, Moodboard, Hair & Makeup (one
   chosen hairstyle), Colour Palettes, Co-stars.
6. **Students** (switch in the Workspaces bar). The hero; Assignments (create one, publish,
   submit as another member, grade it — the feedback appears on the submission and in
   Instructor Feedback); Prints and Styles (private until Share to class); Community; Chat
   (unread counts drop when a thread is opened); Fashion Laws (official sources; "No summary
   yet — add one"); Budgeting, Patterns, Closet.
7. **Graphic Designers.** Creative Talent: Hire someone (a job in progress with them), post a
   job, open a profile, add a review.
8. **Marketplace.** Sort by price; ♥ a piece; Request custom or Enquire to buy; the seller sees
   it under "Enquiries to you". There is no payment.
9. **Content Studio** (`/content-studio`). Every script with the parser's scenes and pages;
   Edit logline; Read opens the book with the parser's page count.
10. **Reports** (`/reports`) — twelve printable kinds, each with a real count; **Budgeting**
    (`/budget/overview`) — every production's plan, dashes where it cannot project.
11. **Projects, Production Houses, Dashboard.** Status and cover cards with stage progress;
    house city, year and counts; four sourced tiles on the dashboard.
12. **Settings → Appearance.** Switch between Prototype (default) and Paper; reload — the
    choice holds. Open any print route — it is always on paper.
