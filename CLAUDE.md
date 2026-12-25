# MetroMaya: handoff for Claude Code

This is a business-permit appointment system for an OOP course project. It's an Astro 7 + TypeScript site: static pages with vanilla JS in the browser, and a small server API. The mascot is **Maya**, a Eurasian tree sparrow dressed as a mail carrier.

- **Repo:** `fortyy-tw0/MetroMaya` (GitHub). This file is `CLAUDE.md` at the repo root, so Claude Code loads it automatically.
- **Live:** https://metro-maya.vercel.app (Vercel project `metro-maya`, team `forty-tw0`, Hobby plan; the GitHub repo is now `fortyy-tw0/MetroMaya`). Vercel auto-deploys from `main` with the Astro preset (`vercel.json`). Until December 2026 this was a Java 21 app in a container; that version is in the git history.
- **Brand:** **MetroMaya**. The slogan is **"Skip the line, get on business."** with a **soft gold wavy underline** under "get on business." (`.mark::before`). It's a repeating SVG wave at 55% opacity, sitting behind the letters and running straight through the descenders, so it looks like `text-decoration-style: wavy` with `text-decoration-skip-ink: none`. It draws in left to right (`clip-path`, about 1s) each time the hero comes into view; `common.js` toggles `.mark.hl`. Under reduced motion it shows without the animation. The user rejected a thick highlighter band and then asked for this wavy, see-through version based on a text-decoration reference.
- **Disclaimer that must stay visible:** fees are *sample rates for a course project, not official LGU fees*.

---

## 1. Run and deploy

```bash
npm install
npm run dev                  # http://localhost:4321
npm run build && npm start   # the production build (PORT changes the port; reads .env)
npm run check                # type errors
npm test                     # tools/test_*.py against the production build
```

- Follows KahangKita's conventions (TypeScript, Supabase client on the server only, `/api/cron` + `CRON_SECRET`, `sin1`). Astro instead of Next.js, chosen because the site is mostly fixed pages.
- `astro.config.mjs`: Node adapter locally, Vercel adapter when `VERCEL` is set. `keepHtmlAddresses` puts back `/book.html`-style files, which the Vercel adapter would otherwise turn into folders (it would break saved links and QR codes). `OCR_FILES` lists data files the Vercel function needs for ID scans. After changing either, run `VERCEL=1 npx astro build` and look in `.vercel/output`.
- The `/api/*` routes need `export const prerender = false` in each file.
- All settings are in `.env.example`. Read them through `env()` in `lib/app.ts` (run time), never `import.meta.env` (baked in at build time).
- The Vercel project name must not contain underscores.
- **Bookings are stored in Supabase** (`SupabaseAppointmentRepository`, `src/lib/repositories/supabase.ts`, `@supabase/supabase-js`) when `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (or `SUPABASE_SECRET_KEY`) are set in Vercel. Without them `lib/app.ts` falls back to the in-memory repositories (local runs). Vercel can run several instances at once, so `AppointmentService.keepPlace` re-counts a slot after saving and gives the place back if it went over capacity. The table is created by `supabase/migrations/20261114000000_create_appointments.sql` (RLS on, no policies, so only the server's secret key can read or write; a partial unique index also enforces one active booking per email + business + service). The key must never reach the browser.
- **Verify before booking** (anti-bot): when eGov SSO (`EGOV_BASE_URL`, `EGOV_PARTNER_CODE`, `EGOV_PARTNER_SECRET`) and/or ID scanning (`ASSEMBLYAI_API_KEY`) are set up, `/api/config` sends `verify { egov: {partnerCode, host} | null, idScan }` and book.js shows `#panel-verify` (stepper hidden) before the wizard. Options: the eGov SSO widget (`widgets.e.gov.ph/v1.0.0/egov-login.min.js`) → `POST /api/verify/egov` (`EgovVerifier`), or an ID photo → `POST /api/verify/id` (raw JPEG/PNG/WebP, ≤8 MB, type sniffed from bytes) → `IdScanner`: tesseract.js + sharp on the server (`services/ocr.ts`; the photo stays in memory) → lines tagged `[x=% y=% h=%]` → AssemblyAI LLM Gateway chat completions (`ID_SCAN_MODEL`, default `claude-sonnet-5-5`) returns JSON fields; rejects non-IDs and expired IDs. **The gateway strips images** (tested 2026-11-14: Claude answered "NO IMAGE", Gemini guessed), which is why OCR runs locally and only text goes out. The browser shrinks photos over 3.5 MB first, because Vercel refuses request bodies over about 4.5 MB. Both return a stateless HMAC pass (`VerificationPass`, 30 min, key from `VERIFY_PASS_SECRET` or the eGov/AssemblyAI secrets) that `POST /api/appointments` requires as `verifyPass`; the booker's name and `verified_id` (`egov:<uniqid>` or `id:<sha256 of name+birthdate, else doc+number>`) come from the pass, max 3 active bookings per `verified_id`. An expired pass sends the user back to Verify, then to Review. Never store ID photos or log eGov response bodies (national ID, photo, signature). Migration `20261115000000_add_verified_id.sql`; `verified_id` is only written when set, so the table works before it runs.
- **Month calendar** (Date and time step, Move to another time): `mountCalendar()` in common.js, modelled on NR Photography's booking calendar. `GET /api/availability?officeId=&month=` returns every day (open, closed reason: Past / Weekend / holiday name / outside window, places left of capacity); repository `countActiveByDateTime` does one query per month on Supabase. Levels: many (blue dot), few ≤25% (gold), full (red, disabled), closed (lock). Picking a day shows "N of M places left" and that day's slots.
- **Demo fee payment** (modelled on Hermit's eGovPay demo): after booking (and on Track a booking) the applicant can pay online through QR Ph, e-wallet, online banking or LANDBANK, or skip online payment and pay at city hall. `POST /api/appointments/{ref}/pay` creates a PENDING `Payment` (txn = ref + `-P` and a code, amount = `amountDue()`: the quote scaled by `SampleCityRates`, same rounding as `scaleQuote`; keep the rates in sync with NCR_CITIES in common.js) → QR (qrcode-generator 1.4.4, SRI) to `/pay.html?txn=` → `POST /api/pay/{txn}/complete` → PAID with `AR-DEMO-YYYYMMDD-XXXXX`; the booking page polls and shows the acknowledgement receipt. The printout combines the confirmation and receipt only after a completed demo payment; otherwise it contains no payment details. Always labelled demo / not an official receipt. Stored in `appointments.payment` jsonb (migration `20261116000000_add_payment.sql`; only written once a payment exists).
- **Private booking management:** `POST /api/appointments` returns a 32-byte random `managementToken` once. Its SHA-256 hash is stored (`management_token_hash`); `GET /api/appointments/{ref}` and cancel, reschedule, and start-payment actions require `X-Management-Token`. The private link carries the token in a URL fragment that `manage.html` removes before external scripts load. The check-in QR carries a separate random `checkin_code`, which only a role- and office-scoped staff session can resolve at `/api/staff/checkin/{code}`. Staff may reset lost or legacy codes after identity checks. If email notifications are configured, an AES-GCM encrypted copy of the token is stored for reminder links. Apply migrations through `20261122000000_add_notification_links.sql` in order before deploying with Supabase.
- **Staff workspace:** `/staff.html` has password login and eight-hour signed bearer sessions. `STAFF_ADMIN_PASSWORD` plus `STAFF_SESSION_SECRET` bootstrap IT admin; no default password. Admin creates STAFF, TREASURER, DISTRICT_HEAD and additional ADMIN accounts, and can provision 17 separate city-head accounts with one-time random passwords. Staff can see their office's bookings, scan QR, check in, mark no-shows and add walk-ins; arrival assigns an office/day queue number. Heads also see monthly daily traffic charts, reconciliation, and edit their office's slot times/capacity, closures and service checklists. Treasurers verify city hall payments against official receipt numbers, distinct from online demo payments. Shared `OFFICE_ACCESS_KEY` routes were removed; old `office.html` redirects to staff login. For a fully booked test day, set `ALLOW_DEMO_SEED=true` and use the admin simulation tool. New migrations: `20261119000000_add_staff_accounts.sql`, `20261120000000_add_office_queue.sql`, `20261121000000_add_office_policies.sql`.
- **Notifications:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `PUBLIC_BASE_URL`, and `MANAGEMENT_LINK_KEY` enable email confirmations, next-day reminders sent once a day by Vercel cron (`/api/cron`, 09:00 UTC = 5 PM Manila, needs `CRON_SECRET`), and emails when a head moves a slot or closes its day. `NotificationService` uses Resend's API and idempotency key; `notification_events` records sent events. Without all settings email is off and staff must contact affected applicants. Tests: `npm test`.
- **Abuse limits:** `services/RateLimiter.ts` (`LIMITS`) counts requests per connection (IPv4, or IPv6 /64) for ID scans, eGov codes, bookings, waitlist joins, wrong access codes and failed sign-ins, plus confirmation emails per address and ID scans site-wide per day. The numbers are generous because a whole class can share one address. Counts live in Supabase (`rate_limits`, function `hit_rate_limit`, migration `20261225000000_add_rate_limits.sql`) under keyed hashes, never raw addresses; without the function each server instance counts on its own. Use `limit(ctx, ...)` in a route and `managedApi()` for routes opened with an access code. Failed sign-ins lock out the connection, not the account, so a stranger can't lock out the admin; `STAFF_ADMIN_PASSWORD` must be 12+ characters. `ocr.ts` refuses photos over 64 megapixels and runs two scans at a time. `vercel.json` sets the security headers; there is no `script-src` rule because the eGov widget's scripts can't be tested from here. Test: `tools/test_abuse_limits.py`.
- **Daily database ping:** Vercel cron calls `/api/keepalive` once a day (16:00 UTC, midnight Manila), which reads all 17 offices' settings so the free Supabase project isn't paused for inactivity (it was, in December 2026). No secret needed; it only reads. The `keepalive` table in the live database belongs to an older ping that stopped on 2026-12-08; nothing here uses it.
- **Waitlist for full days:** on the booking calendar a fully booked day stays clickable (`mountCalendar` `onFull`, class `.can-wait`) when `/api/config` says `waitlist: true` (that is, when confirmation emails can be sent). `POST /api/waitlist` (officeId, date, email) → `WaitlistService.join` (day must be open and full; max 5 waiting days per email). When a booking leaves a day (applicant cancel or reschedule, district-head move), `WaitlistService.placeOpened` emails everyone still waiting for that day once (`NotificationService.placeOpened`, event `waitlist:<id>`) and marks them notified. Table from `supabase/migrations/20261123000000_add_waitlist.sql` (run it before the waitlist works on the live site). Test: `tools/test_waitlist.py`.
- **Saved booking progress:** book.js keeps the answers in `localStorage['metromaya.draft']` (service, address, business, contact, office, date, time, step; never the verify pass or a verified name) for 14 days. On return they are filled back in with a "Welcome back" note (`#draft-note`, "Start over"), and a draft that got past the Business step resubmits the form and lands on Date and time with the old pick. Cleared after booking.
- **Dark mode follows the device:** with no stored choice the early `<head>` script and the toggle follow `prefers-color-scheme` (live, via a change listener). A tap that matches the device's setting removes the stored key; one that differs stores it. `meta[name=theme-color]` follows the theme.
- **Installable app / offline:** `manifest.webmanifest` (icons from `tools/app-icon/build_icons.py`, built from the official logo `tools/app-icon/src/metromaya-logo.png`, Maya's face on brown) and `/sw.js` (network first with a 4 s timeout, cached copy otherwise; `/api/` is never cached; cdnjs and Google Fonts are kept cache-first). `savedBookings` in common.js keeps up to 5 bookings opened or made on this device (no access code) so Track a booking shows them, with the QR, offline (`#saved-card`, `#result-offline`). An "Install the app" button appears in the mobile menu and footer when the browser fires `beforeinstallprompt`. It finds the hashed `/_astro/` files by reading the pages, so they aren't listed. Bump `CACHE` in sw.js if `PAGES` or `FILES` changes.
- **Commits:** author them as `fortyy-tw0` with no `Co-Authored-By` or session trailer lines; the owner wants no assistant listed as a contributor.
- **Checking the live site:** curl from a sandbox may be blocked. Web-fetch the page, find its `/_astro/style.*.css` link, and look for a new rule there.
- **Screenshots:** Playwright (Node) with Chromium. Clear `scroll-behavior` before using `scrollIntoView` in scripts, and re-measure element boxes after hover, because the page height changes as the API data loads.

---

## 2. Backend (TypeScript, `src/lib` and `src/pages/api`)

```
src/lib/
  models/        Industry (abstract) → RetailIndustry, FoodIndustry, ManufacturingIndustry,
                   ProfessionalServicesIndustry, HealthcareIndustry (base fee, inspections, documents, surcharges)
                 BusinessSize: MICRO/SMALL/MEDIUM/LARGE constants, each overriding the abstract methods
                 PermitService (abstract, one shared quote()) → NewPermitService, RenewalService, InspectionVisitService
                 Office, OfficePolicy, Appointment, Applicant, Business, Payment, CounterPayment, StaffAccount,
                 FeeBreakdown, InspectionType
  repositories/  types.ts (the interfaces), memory.ts, supabase.ts
  services/      AppointmentService (booking rules), Catalog, holidays, StaffAuth, NotificationService,
                 WaitlistService, verification (the pass), EgovVerifier, IdScanner, ocr, sampleCityRates
  app.ts         builds everything from the environment, once per server
  http.ts        api() / staffApi() / bookingApi() wrappers: JSON replies, errors, sign-in and role checks
  json.ts        what the API sends for each object
  dates.ts       dates are 'YYYY-MM-DD' strings and times 'HH:mm', always in APP_TIMEZONE
src/pages/api/   one file per endpoint; [...path].ts answers unknown addresses in JSON
```

An error thrown with a class from `errors.ts` shows its message to the visitor; anything else becomes a plain 500.

These three hierarchies are the course's polymorphism showcase, so keep them intact:

| Varies by | Design | Where |
|---|---|---|
| Industry | abstract class plus subclasses | `models/Industry.ts` and its 5 subclasses |
| Business size | fixed constants, each overriding abstract methods | `models/BusinessSize.ts` |
| Service | abstract class with a fixed template method `quote()` | `models/PermitService.ts` and its 3 subclasses |

**Booking rules:**
- Weekdays only, **up to 3 months ahead** (`MAX_MONTHS_AHEAD`, `lastBookableDate()`), and **never on a Philippine regular holiday** (`services/holidays.ts`: fixed dates, Maundy Thursday and Good Friday from Easter, National Heroes Day on the last Monday of August; matches Proclamations 1006 (2026) and 1427 (2027)). Eid'l Fitr and Eid'l Adha are proclaimed yearly: add them to `PROCLAIMED`. `/api/config` and `/api/slots` send `maxDate`, `maxMonthsAhead` and `holidays`; `closedReason()` / `holidayHint()` in common.js apply the same rules in the browser.
- **Mobile number:** exactly 11 digits starting with 09 (`Applicant`, the form, and a check constraint in the table).
- Hourly slots from 8:00 to 16:00, with no 12:00 slot.
- **Offices:** one business permits office per city plus Pateros (`services/Catalog.ts`), with id = the front end's city id. Addresses are real (sourced Nov 2026 from city sites, DILG-NCR and news), including the building or floor where known. Each serves every service and size; slot capacities are sample values (2–4).
- Each office has its own slot capacity.
- One active booking per email + business + service.
- References look like `BPL-20261116-ABCDE`.

**API:**
```
GET  /api/health | /api/config | /api/services | /api/industries | /api/offices
GET  /api/quote?serviceId=&industryId=&employees=
     → { quote: { size{label,range}, fee{lines[{label,amount}],total},
                  inspections[{label,fee,minutes}], requirements[], estimatedMinutes } }
GET  /api/slots?officeId=&date=YYYY-MM-DD
POST /api/verify/egov                     (exchangeCode) → { pass, fullName, email, mobile, method }
POST /api/verify/id                       (raw JPEG/PNG/WebP body) → { pass, fullName, method }
POST /api/appointments                    (form-encoded; + verifyPass when verification is on) → managementToken once
GET  /api/appointments/{ref}              (X-Management-Token)
POST /api/appointments/{ref}/cancel       (X-Management-Token)
POST /api/appointments/{ref}/reschedule   (date, time; X-Management-Token)
POST /api/staff/login                     (username, password) → signed bearer token
GET  /api/staff/bookings                  (Authorization: Bearer; office scoped)
GET  /api/staff/checkin/{code}            (staff/head only; office scoped)
POST /api/staff/bookings/{ref}/accept     (staff/head; assigns queue number)
POST /api/staff/bookings/{ref}/reset-management (staff/head) → new managementToken
GET  /api/staff/analytics                 (district head/admin)
GET  /api/staff/reconciliation            (district head/treasurer)
```

The user asked for one data change: `RetailIndustry.requiredDocuments()` returns `List.of()`, because the "weights and measures calibration" item was removed.

---

## 3. Front end

```
src/pages/       index, book (5-step wizard), manage (track / cancel / reschedule), pay (demo checkout),
                 staff, privacy, office (redirect), 404
src/layouts/Layout.astro   <head>, theme script, notice strip, header, footer
src/components/  NoticeStrip, Header (home tabs or page tabs), Footer
src/styles/      style.css (tokens on :root), staff.css
src/client/      browser modules: common.js (shared helpers + page-wide behaviours), landing, book, manage, pay,
                 staff, ncr-places
public/          img/ (Maya assets, see §5), favicon, manifest, sw.js
tools/maya/      scripts + source PNGs that build the Maya assets (see §5)
```

### Design system (taken from Maya)
- **Colour tokens:**

  | Token | Value | Comes from |
  |---|---|---|
  | `--navy` | `#2C3A72` | cap and satchel |
  | `--navy-deep` | `#1B2248` | cap band |
  | `--navy-soft` | `#E8EBF6` | light navy wash |
  | `--gold` | `#EDB24A` | piping |
  | `--gold-soft` | `#FBF0D6` | |
  | `--cream` | `#FBF7F0` | page ground |
  | `--sand` | `#F2E4C4` | CTA backdrop |
  | `--ink` | `#3E2416` | outline brown, used for body text |
  | `--ink-soft` | `#6B5446` | |
  | `--muted` | `#8C7A6E` | |

- **Fonts** (Google Fonts): Lexend for display text, Figtree for body text, JetBrains Mono for references.
- **Style:** minimalist and easy to navigate.
- **Header:** sticky, 72px tall, using the footer's brown/cream scheme. The logo is the official logo image (`.brand-logo`, 36px, 30px on phones) followed by "MetroMaya" with a gold dot. The footer keeps the text-only logo.
- **Nav (six tabs, in page order; keep this capitalization):** Home, What is MetroMaya (`#why`), How It Works (`#how`), Fees (`#industries`), Fees Estimator (`#estimate`), Offices (`#offices`). Tab padding is `.55rem .9rem` so all six fit in the 1120px header.
  - Below 1200px the tabs tighten. Below 1080px "Track a booking" leaves the header (it's still in the footer). Below 900px the tabs hide.
  - The header's **Book a slot** button uses the same tab-lift hover as the tabs.
  - Hover and active states use a **tab lift**: white background, 2px brown outline, `translateY(-2px)`. The user rejected pill shapes and glow.
  - A scrollspy (`common.js`) maps section ids to links. Home is active only while the hero is visible.
  - Jump links are handled in JS (`jumpTop` in `common.js`). They **centre** the section's content (its direct `.wrap` child, so padding doesn't count) in the screen area below the header. If the content is taller than that area (the Fees estimator, and most sections on phones), its top lands 16px under the header instead. The result is clamped to the page's scroll range. Measuring uses `offsetTop`/`offsetHeight`, so sections still mid-reveal don't throw it off. `main section[id] { scroll-margin-top: 88px }` is the no-JS fallback.
  - **Home** and the logo on the home page smooth-scroll to the top instead of reloading. On other pages they navigate to `/` as normal.
  - The scrollspy line is the centre of that same area, so the highlighted tab always matches where a jump lands.
- **book.html / manage.html header (`.site-header.page-header`):** always has a divider (1px `--line-strong` plus a soft shadow). The tabs (Home, Book a slot, Track a booking) have 1rem gaps and sit in the true centre (grid `1fr auto 1fr`). The right-hand button repeats a tab, so it's hidden above 900px and only shows on phones, where the tabs are hidden.
- `body { overflow-x: clip }` guards against horizontal scroll.
- **Dropdowns** (`.field select`, `.control select`) use `appearance: none` with a custom chevron 1rem from the right edge and `padding-right: 2.9rem`, so text never runs into it. The chevron turns navy on focus and faint when disabled.

### Page sections (index.html)
1. **Hero (`.hero-band`)**
   - Full-screen white (`min-height: calc(100svh - 72px)`), with the slogan centred.
   - Maya **peeks out** above the fact card (`.perch` > `.perch-clip`, clipped at the card's top edge), showing half her body. She flies in place with a flapping strip, and her drawn SVG eyes follow the pointer.
   - There is **no greeting text** next to her; the "Hi, I'm Maya!" label was removed on request.
   - Maya stays hidden until her images load (`.perch-clip.ready`, `.perch.maya-ready`). The eyes must never appear before the body.
2. **What is MetroMaya (`#why`):** why someone should use MetroMaya.
3. **How It Works (`#how`):** a navy rounded band with a centred head and 4 step cards.
4. **Fees / What you pay (`#industries`):** fees scale with the chosen city **and the business size picked on the right**.
   - A **city select** (`#fees-city-select`) sits above the size cards. It and the estimator's `#city-select` share one `city` and always show the same value; changing either one re-renders Fees, Offices and the estimate.
   - The size cards form a radio group (click, tap, arrow keys). The choice is saved in `localStorage['metromaya.size']` and defaults to Micro.
   - Each industry row shows `baseFee × feeMultiplier × city rate` and the industry's inspections. Inspections the size adds appear as outlined `.chip-added` chips. Surcharges don't scale with size, matching `NewPermitService`.
   - Rows are built once and updated in place (`renderIndustries`), so a size or city change doesn't replay the scroll-reveal.
   - The selected card has a navy outline and a "Selected" tag. Dimming of the other cards only happens on real hover (`@media (hover: hover)`) or keyboard focus.
   - At ≤960px the size picker moves above the rows.
5. **Fees Estimator (`#estimate`):** heading "How much will my permit cost?"
   - White band containing an intro on the left plus Maya flying with a swinging wing and **winking every 5s**. The card is on the right.
   - **Card contents:**
     - service tabs (estimator-tab hover effect)
     - business type, employees, and an **NCR city select**
     - tiles: size, estimated total, inspections, time
     - fee breakdown with bars
     - inspections
     - **Documents to bring**
   - **Documents to bring:** always visible, with no `<details>` toggle and no bullets. Each item is a soft navy row that slides in (`doc-in`, staggered by `--i`). The animation replays when the list re-renders and when the section is revealed again. The same markup is used in book.html (review and done) and manage.html.
   - Estimator Maya has a **fixed** `margin-top: 3rem`, so she never moves when the card height changes. The user explicitly wanted her not to move.
   - Size cards stand out on hover (lift, outline, shadow), not by glowing.
6. **Offices (`#offices`):** the chosen city's hall (`"<hall>, <brgy>, <City>, Metro Manila"`, a Google Maps directions link, the Pasig note) followed by the **four desks** a permit passes through, all at the hall's Business One-Stop Shop (RA 11032):
   - BPLO/BPLD, the City (or Municipal) Treasurer's Office (CTO/MTO), the BFP desk, and the City Health Office / Sanitation Desk.
   - Each desk is a `.row.desk` with an icon, its name and one line on what you do there. There are no abbreviation tags (BPLO/CTO/…); they were removed on request. The data is in `desks(c)` in `landing.js`.
   - Cities can override the default names with `bplo`, `treasurer` and `health` on their `CITIES` entry. Manila (Bureau of Permits, Manila Health Department), Quezon City (Business Permits and Licensing Department, Quezon City Health Department) and Makati (Makati Health Department) do this now.
   - No floor or room numbers are given, because they weren't verified.
   - The "Change your city" link points to `#estimate`.
7. **CTA ("Ready to book your slot?"):** a sand card with Maya standing (`maya-ta-da.png`).
   - `margin-top: 3rem` (was 7rem). It can't go much higher: on hover Maya's cap clears the Offices card by only about 24px.
   - `.cta-maya` has `pointer-events: none`, so her invisible fly layer never blocks taps on **Book a slot** (it did on phones).
   - On hover or focus of **Book a slot** (or touch, via the `.cta-maya.jump` class), she lifts 42px, crossfades into a **flying** strip (`maya-hehe-fly.webp`, eyes closed). There is **no speech bubble**; the "Let's Go!" bubble was removed on request.
   - The fly layer is scaled by `1.12` so her flying size matches her standing size; the user complained she shrank.

8. **Footer:** the same full footer on every page (brand and note, Services, Help, then the base line with the sample-fee disclaimer). On book.html and manage.html the Help links point to `/#estimate` and `/#offices`.
   - Services and Help links get a thin gold underline that draws in from the left on hover (`background-size` 0 → 100%).
   - Arriving on the home page with a hash re-runs the centring jump once `landing.js` fires `landing:ready` (after the first quote) and again after `document.fonts.ready`, unless the visitor has already scrolled.
9. **Back to top (`.to-top`):** a round 52px arrow button just right of the CTA card, at 78% of its height. It uses the tab-lift hover and links to `/`, so the Home handler smooth-scrolls to the top. Below 1260px it tucks under the card's right corner.

### Behaviours in common.js
- Header scrolled state.
- **Scroll reveal:** an IntersectionObserver adds `.in` when an element enters the viewport and **removes it when the element drops below**, so sections disappear again when scrolling up.
  - The `RULES` list picks the elements.
  - On the home page nothing reveals until the first scroll.
  - Under reduced motion, elements fade only, with no transforms. Reveal is never fully disabled; that broke it for the user before.
- Image load-gate for the hero Maya.
- Hero eye tracking (the `.mf-look` pupils).
- CTA jump class.
- Scrollspy and jump links.
- **Helpers:** `el()`, `clear()`, `peso()`, `pesoShort()`, `renderFee`, `renderInspections`, `renderDocs(list, requirements)` (sets `--i` on each item), `loadSlots`, `debounce`, `api.get`.

### Booking form, step 2 (book.html / book.js)
- **No defaults:** type of business starts on "Choose a type of business", employees is empty (placeholder "e.g. 5"), and the city starts on "Choose your city".
- **The estimate only shows once type of business, employees (a whole number of at least 1) and city are filled in.** Until then the panel shows a checklist of what's missing.
- **Address fields:** Address Line 1 (placeholder "Unit/Block No./Street/Subdivision"), then **City → Barangay → ZIP code** dropdowns. Barangay and ZIP stay disabled until a city is picked.
  - The data is in `src/client/ncr-places.js` (`NCR_PLACES`), generated by `tools/places/build_places.py` from the PSA PSGC list (npm `psgc` 2.2.0) and the PHLPost ZIP directory (npm `zipcodes-ph` 1.1.2). Don't hand-edit it.
  - The 10 EMBO barangays and the Fort Bonifacio/EMBO ZIP codes are moved from Makati to Taguig. Manila's 897 numbered barangays are grouped by district in `<optgroup>`s.
  - **ZIP code is a typed input** (digits only, exactly 4, required), not a dropdown. If the barangay (or, in Manila, its district) matches a PHLPost area, its code becomes the placeholder and a note offers a "Use ####" button. Nothing is filled in automatically.
  - Typing a city name into Line 1 still selects it (`detectCity`).
- The estimate is scaled by the city's sample rate (`scaleQuote`), and so are Review and Done.
- **On submit:** the fields are joined into the single `businessAddress` the API stores, e.g. `Unit 3, 12 Rizal St, Brgy. Kapitolyo, Pasig City 1600`. Track a booking (manage.js) runs `detectCity(a.businessAddress)` to show the same scaled fees.
- The same form serves all three services (new permit, renewal, inspection).
- **Known limitation:** the backend still stores base fees; the city scaling is client-side only.

- **Step 3 (Office)** only shows the office for the city chosen in step 2 and pre-selects it, with a Google Maps directions link and the Pasig note.
  - **Office map:** Leaflet 1.9.4 (cdnjs, SRI-pinned) with OpenStreetMap tiles shows the hall (`at: [lat, lng]` on each `NCR_CITIES` entry, geocoded via Nominatim Nov 2026; San Juan = City Government Center, Pasig = temporary hall). "Use my location" (browser geolocation; auto-runs if permission is already granted) draws the fastest of OSRM's driving routes (`router.project-osrm.org`, alternatives=true, min duration) with time and distance. The link becomes "Open in Google Maps (live traffic)" with origin/destination. The user's position goes only to OSRM and Google, never to our server. OSRM's demo server is fair-use only; swap to a hosted router if traffic grows. The home page's Offices card takes its street address from the same `/api/offices` entry.

### NCR cities (`NCR_CITIES` in common.js, shared by landing.js and book.js)
- The list has the 16 cities plus the municipality of Pateros, each with `hall`, `brgy` (from Wikipedia's list of Metro Manila city/municipal halls) and a **sample** `rate` multiplier.
- Pasig has a note about its temporary city hall.
- The default city is Manila. The choice is saved in `localStorage['metromaya.city']`, wrapped in try/catch.
- Fees are scaled client-side with `scale(n) = round(n * rate, 2)`, and the total is recomputed from the scaled lines.

---

## 4. Maya (mascot spec)

- **Body:** a Eurasian tree sparrow with a chestnut crown, white cheeks with a black cheek spot, a black bib, a cream chest, a brown outline, a feather tuft **centred on top of the head**, and big brown eyes.
- **Mail-carrier outfit:**
  - a navy peaked cap with a gold envelope badge, resting on her head and pointing where her face points
  - a navy satchel holding papers
  - a strap running from her **right shoulder** across her body to the bag, wrapped around the shoulder (not over her face and not cut off)
- **Hat piping rule:** the gold piping lines sit **flush against the brown outlines**, edge to edge:
  - directly under the front edge of the top rim
  - just below the band's top brown line
  - just above the band's bottom brown line

  This applies to every pose.
- **Poses** (`public/img`): `maya-hello` (booking page), `maya-ta-da` (wings up, eyes open; CTA standing and hero source), `maya-hey-you` (pointing; used in the estimator), `maya-hehehe` (eyes closed, laughing; used for CTA flying). The unused `maya-whoa` and `maya-lets-go` poses were deleted along with their sources. The browser-tab icon is the official logo (`/favicon.ico` 16/32/48 plus `/img/favicon-32.png`, linked on every page), built by `tools/app-icon/build_icons.py`.
- **Animation rules the user cares about:**
  - The animation must be seamless. Don't animate cut-out parts on top of the body. The flap is rendered by bending the whole drawing.
  - Her size must not change between states (wink, takeoff).
  - Wing tips must never be cropped.

---

## 5. Image pipeline (`tools/maya/`, committed)

- **Requirements:** Python 3 with numpy, scipy and Pillow (WebP support).
- **Paths:** every script uses repo-relative paths. Running the two shell scripts reproduces the committed assets byte for byte.

```bash
tools/maya/build_strips.sh       # rebuild all 4 flap strips from the pose PNGs (after any pose edit)
tools/maya/apply_hat_piping.sh   # redo cap piping on every pose from src/before-piping/, then build_strips.sh
```

| Asset in `public/img` | Source | Script |
|---|---|---|
| `maya-fly-frames.webp` (hero, 9760×236) | `maya-ta-da.png` | `flap_hero.py` |
| `maya-hey-fly.webp` (estimator, 8048×485) | `maya-hey-you.png` | `flap_estimator.py SRC DST` |
| `maya-hey-fly-wink.webp` (estimator wink) | `tools/maya/src/maya-hey-you-wink.png` | `flap_estimator.py SRC DST` |
| `maya-hehe-fly.webp` (CTA, 7424×476) | `maya-hehehe.png` | `flap_cta.py` (pivots (136,170)/(252,165), ±14°) |
| `maya-fly-beak.png` | beak layer drawn over the far eye in the hero | — |

- **Flap strips:** 16 frames side by side, saved as lossless WebP.
  - Each frame bends the whole drawing. The body stays still while each wing rotates about a shoulder pivot, with a smoothstep weight that grows with distance from the body.
  - Frames are padded so wing tips never touch an edge.
- **CSS playback:** an `overflow:hidden` box offset by the padding percentages holds an `img` at `width:1600%`, animated with `@keyframes flap-strip { to { transform: translateX(-100%) } }` using `steps(16)`.
- **Wink:** a second strip built through the *identical* pipeline from the closed-eye source, crossfaded for about 0.25s every 5s. Using the same pipeline is what stops her appearing to grow during the wink.
- **Hat piping (`hat_piping.py`):**
  1. Finds gold piping components in the cap zone (the top 36% of the image), skipping the badge.
  2. Merges the top-rim pieces and forces them to hug the rim's front edge from below.
  3. Clears the old piping and its halo to the nearby navy.
  4. Fits a quadratic curve to the sub-pixel brown edge.
  5. Paints an anti-aliased gold band flush against the brown, overlapping the edge by 0.9px.
  6. Extends sideways at most 40px, and only while the pixels are still on the cap.

  **It is not idempotent.** Only run it on `tools/maya/src/before-piping/`, never on its own output.
- **Rim thickening (`thicken_rim.py`):** already applied to ta-da, hehehe and hey-you. The `before-piping` sources already include it.
- **If you redraw a pose by hand:** put the new version in `src/before-piping/`, then run `apply_hat_piping.sh`.

---

## 6. User preferences (standing)

- Minimalist layout. Maya is the main visual element.
- Animations are seamless, with no visible seams or cut-outs.
- Sections appear when you scroll down to them and disappear when you scroll back up.
- No glow effects. Use the lift, outline and shadow treatment instead.
- No pill-shaped nav highlight.
- Maya never jumps position or changes size.
- The sample-fee disclaimer stays visible.
- The user communicates by sending annotated screenshots. Match their drawn alignment exactly, then verify with your own screenshot.

---

## 7. Open questions / next steps

1. **Fees jump link:** resolved. Jumps now centre each section (see §3, Nav).
2. **Persistence:** done in code (Supabase). Live only once the migration has run in the user's Supabase project and the two env vars are set in Vercel. Tested here against a local Postgres and PostgREST, not the real project.
3. **Move to Astro (December 2026):** checked against the Java server request by request and page by page. Not yet checked on Vercel itself.
4. **Booking page:** Maya next to the title is now 200px (128px on phones). Confirm with the user that she matches the "Book a slot" heading.
5. **Mobile pass:**
   - Check the docs list inside the narrow inspections box.
6. **Waiting on the user's verdict** for the latest round:
   - the piping alignment on every pose
   - the CTA flying size
   - the always-open documents list
7. **Estimator wink source:** the closed-eye pose was made by painting a lid over an eye-removed base in the session scratchpad. That intermediate is not in the repo. To change the wink, edit `tools/maya/src/before-piping/maya-hey-you-wink.png` directly.
