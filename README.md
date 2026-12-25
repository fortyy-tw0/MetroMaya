# MetroMaya

> **Skip the line, get on business.**

MetroMaya is a business permit appointment website for Metro Manila. Business owners see their permit fees, inspections and required documents before they go, then book a time slot at their city hall's business permits office. It was built as a course project for Object-Oriented Programming.

**Live site:** [metro-maya.vercel.app](https://metro-maya.vercel.app)

> Fees shown on the site are **sample rates for a course project, not official LGU fees**. City hall addresses, barangays and ZIP codes are real.

---

## Purpose

Applicants usually find out what a business permit costs, which inspections they need and which documents to bring only when they reach the counter, which often means more than one trip. MetroMaya puts that information up front and gives each applicant a confirmed time slot, so one prepared visit is enough.

It covers the 16 cities of Metro Manila and the municipality of Pateros, and three services:

- **New business permit**
- **Annual renewal**
- **Inspection visit**

Maya, a tree sparrow dressed as a mail carrier, is the site's guide and mascot.

---

## How to use it

### 1. Check your fees (home page)

- **Fees:** pick your city and business size to see the base permit fee, inspections and extra charges for each type of business.
- **Fees Estimator:** choose a service, your type of business, number of employees and city to get an estimated total, a fee breakdown, the inspections, the time needed and the documents to bring.
- **Offices:** see your city hall's address and the four desks a permit passes through: the Business Permits and Licensing Office, the Treasurer's Office, the Bureau of Fire Protection desk and the Health Office.

### 2. Book a slot (`/book.html`)

1. **Service:** new permit, renewal or inspection visit.
2. **Business:** business name, Address Line 1, then City, Barangay and ZIP code, your type of business, number of employees, and the owner's contact details. An estimate appears once the city, type of business and employees are filled in.
3. **Office:** your city's business permits office is selected for you, with its address and directions.
4. **Date and time:** a weekday up to 3 months ahead, except regular holidays. Slots run hourly from 8:00 to 16:00, with no 12:00 slot.
5. **Review and confirm:** you get a reference number such as `BPL-20261116-ABCDE` and a private access code. Save the private link before leaving the page.

No account is needed.

### 3. Track a booking (`/manage.html`)

Enter your reference number **and private access code** to see the booking, move it to another free slot, or cancel it. The reference and office check-in QR alone cannot manage a booking. If you lose the code, office staff can issue a new one after checking your identity; this revokes the old code.

---

## Tech stack

| Part | Technology |
| --- | --- |
| Framework | **[Astro](https://astro.build) 7** with **TypeScript**. Pages are built to plain HTML; the API runs as one server function. |
| Frontend | HTML, CSS and vanilla JavaScript modules. No UI library is sent to the browser. |
| Fonts | Lexend, Figtree and JetBrains Mono (Google Fonts) |
| Database | **Supabase (PostgreSQL)**, through `@supabase/supabase-js` on the server only. Without Supabase settings, bookings are kept in memory for local testing. |
| Data | Barangays come from the PSA's PSGC list and ZIP codes from the PHLPost directory. Regular holidays follow RA 9492 and the yearly proclamations. |
| Mascot assets | Python 3 (NumPy, SciPy, Pillow) scripts in `tools/maya/` generate Maya's animation frames |
| Hosting | **Vercel**, with Astro's Vercel adapter |

The setup follows our KahangKita project (TypeScript, Supabase, Vercel, a daily cron route). KahangKita uses Next.js; MetroMaya uses Astro because it is mostly fixed pages with a small API, so visitors download far less JavaScript.

### Object-oriented design

The model (`src/lib/models/`) is built around three class hierarchies:

| What varies | Design | Classes |
| --- | --- | --- |
| Type of business | Abstract class with subclasses | `Industry` → `RetailIndustry`, `FoodIndustry`, `ManufacturingIndustry`, `ProfessionalServicesIndustry`, `HealthcareIndustry` |
| Business size | Fixed set of constants, each overriding abstract methods | `BusinessSize`: `MICRO`, `SMALL`, `MEDIUM`, `LARGE` |
| Service | Abstract class with a final template method `quote()` | `PermitService` → `NewPermitService`, `RenewalService`, `InspectionVisitService` |

Storage goes through the `AppointmentRepository` interface, implemented by `SupabaseAppointmentRepository` (the live database) and `InMemoryAppointmentRepository` (local testing); holidays come from the `HolidayCalendar` interface.

---

## Project structure

```
src/
  pages/           one .astro file per page; pages/api/ holds the API routes
  layouts/         the shared page shell
  components/      notice strip, header, footer
  client/          the browser scripts, one per page, plus common.js
  styles/          style.css and staff.css
  lib/
    models/        industries, business sizes, services, offices, fees, appointments
    services/      booking rules, catalog, holidays, staff login, email, waitlist, ID scan, eGovPH
    repositories/  the storage interfaces, in memory and in Supabase
    app.ts         puts the services together from the environment variables
    http.ts        shared request, reply and error handling for the API
public/            Maya's images, icons, the web manifest and the service worker
supabase/          database migrations
tools/             tests, and the scripts that build Maya's animations and the barangay/ZIP data
```

---

## Running it locally

**Requirements:** [Node.js](https://nodejs.org) 22.12 or newer.

```bash
git clone https://github.com/fortyy-tw0/MetroMaya.git
cd MetroMaya
npm install
npm run dev
```

Then open [http://localhost:4321](http://localhost:4321). To run the finished build instead, use `npm run build` and then `npm start` (`PORT` changes the port).

Settings go in a `.env` file: copy `.env.example`, which lists them all.

Without database settings, bookings are kept in memory and reset when the server restarts. To store them in Supabase:

1. Run every SQL file in `supabase/migrations/` in timestamp order in your Supabase project (SQL Editor), or let the Supabase GitHub integration apply them. Staff login, the office queue, office settings, and notifications need the migrations dated `20261119` through `20261122`, and the waitlist needs `20261123`.
2. Set `SUPABASE_URL` (Project Settings → API) and `SUPABASE_SERVICE_ROLE_KEY` (or the newer secret key as `SUPABASE_SECRET_KEY`) in `.env`. Never put this key in the front end.

### Verify before booking (anti-bot)

With eGov settings, `/book.html` opens on a **Verify** screen before the booking steps. The person chooses one of:

- **Verify with eGovPH:** the eGov SSO "Login as eGov" widget (mobile OTP and eGov PIN). Name, email and mobile are filled in. Needs `EGOV_BASE_URL`, `EGOV_PARTNER_CODE`, `EGOV_PARTNER_SECRET` ([eGov SSO](https://platforms.e.gov.ph/api-catalogs/egov-sso)).
- **Scan your ID:** a photo of a government ID. The server reads its text with [Tesseract.js](https://github.com/naptha/tesseract.js) OCR, keeping each line's position on the card, then an LLM (default `claude-sonnet-5-5`) through [AssemblyAI's LLM Gateway](https://www.assemblyai.com/docs/llm-gateway/quickstart) sorts the lines into name, birth date, ID number and expiry. The gateway only takes text, so it never sees the photo; the photo is only held in memory and is dropped right after OCR. The name is filled in; expired IDs and non-IDs are rejected. Needs `ASSEMBLYAI_API_KEY`. Optional: `ID_SCAN_MODEL`.

Either way the server returns a signed 30-minute pass that booking requires; the booker's name comes from it and can't be edited. Each verified person can hold at most 3 active bookings. Run `supabase/migrations/20261115000000_add_verified_id.sql` first. Without any eGov settings anyone can book, as before. Secrets stay on the server.

---

## API

| Method and path | What it does |
| --- | --- |
| `GET /api/services`, `/api/industries`, `/api/offices`, `/api/config` | Lists services, types of business, city offices and size tiers |
| `GET /api/quote?serviceId=&industryId=&employees=` | Fee estimate, inspections, documents and time |
| `GET /api/slots?officeId=&date=YYYY-MM-DD` | Available time slots for an office and day |
| `POST /api/verify/egov` | Redeems the eGovPH widget's exchange code; returns a signed 30-minute pass and the person's details |
| `POST /api/verify/id` | Reads an ID photo (raw JPEG/PNG/WebP body, max 8 MB); returns a pass and the name on the ID |
| `POST /api/appointments` | Books a slot and returns the reference, private `managementToken`, and public office `checkInCode` (needs `verifyPass` when verification is on) |
| `GET /api/appointments/{ref}` | Looks up a booking with the private code in `X-Management-Token` |
| `POST /api/appointments/{ref}/cancel` | Cancels a booking with `X-Management-Token` |
| `GET /api/availability?officeId=&month=YYYY-MM` | Every day of a month for an office: open or why closed (weekend, holiday, outside the window), places left. Drives the month calendar |
| `POST /api/appointments/{ref}/pay` | Starts a **demo** fee payment (`channel`, `X-Management-Token`); the amount is computed by the server. No money moves |
| `GET /api/pay/{txn}` · `POST /api/pay/{txn}/complete` | Demo checkout opened from the payment QR (`/pay.html?txn=…`); completing it issues a demo acknowledgement receipt |
| `POST /api/appointments/{ref}/reschedule` | Moves a booking with `X-Management-Token` |
| `GET /api/checklist?officeId=&serviceId=` | Office-specific documents, instructions and last-update date |
| `POST /api/staff/login` | Password login; returns an eight-hour bearer token for a role-scoped staff session |
| `GET /api/staff/bookings`, `/api/staff/checkin/{code}` | Office-scoped daily list and QR lookup; requires a staff bearer token |
| `POST /api/staff/bookings/{ref}/accept`, `/no-show`, `/move`, `/reset-management` | Office operations with role checks; acceptance assigns an office queue number |
| `GET /api/staff/analytics`, `/api/staff/reconciliation`, `/api/staff/policy` | District-head charts, payment records, and office schedule/checklists |
| `POST /api/staff/users`, `/api/staff/seed-heads`, `/api/staff/simulate-full-day` | Admin account setup and guarded demo data seeding |

### Printing and office check-in

The print layout follows the on-screen booking ticket and receipt. An unpaid booking prints only the confirmation, documents, inspections, and office check-in QR; it contains no fee or payment status or private access code. When a demo payment is recorded, the same printout also includes its acknowledgement and fee breakdown. Applicants can skip online payment and pay at city hall; this is not a payment channel in the demo checkout. The QR opens `/staff.html?code=…` with an opaque lookup code, not the booking reference or private management code. Staff sign in, see the live booking and payment status, then explicitly accept the booking. Acceptance assigns the next queue number for that office and day and prevents online cancellation or rescheduling. It does not change payment status. Old `/office.html?code=…` links forward to the staff sign-in page.

Existing bookings made before private codes need staff-assisted recovery after identity verification. The private code is returned once, stored as a SHA-256 hash for access checks, and sent in `X-Management-Token`. Private links put it in a URL fragment, which the management page removes before loading external scripts. When email reminders are configured, an AES-GCM encrypted copy is stored so reminders can include that private link. The online payment flow remains a demo: no money moves, and its printed acknowledgement is not an official receipt.

### Staff workspace and setup

Open `/staff.html`. Set `STAFF_ADMIN_PASSWORD` (12 characters or more; make it long and random) and a separate, random `STAFF_SESSION_SECRET` of at least 32 characters on the server. `STAFF_ADMIN_USERNAME` defaults to `admin`. The bootstrap admin signs in, creates office staff and treasurers, and clicks **Create missing district heads** to provision one unique, random-password district-head account for each of the 17 Metro Manila city/municipal offices. Save the one-time passwords securely; they are never returned again. Staff accounts persist in Supabase when configured; local memory accounts reset on restart. Staff and treasurers see only their assigned office. A district head can view all bookings and analytics for their office, set times and capacity, close a day for a local holiday or emergency, and maintain additional service documents and instructions. Admins manage IT accounts and demo data but cannot open appointment records. All staff requests use `Authorization: Bearer <token>`; the old shared office-key API is removed.

The daily view includes scheduled visitors, check-ins, no-shows, walk-ins, and queue numbers. The QR scanner uses the browser's `BarcodeDetector` where available; the printed QR can also be opened with a phone camera, or staff can enter a reference. A treasurer records a city hall payment only after verifying its official receipt, either individually or by importing a CSV headed `referenceNo,amount,officialReceiptNo`. City hall records are separate from the online **demo** payment records. The district head sees both in reconciliation. The CSV import reports each row's success or failure; successful rows remain recorded if another row fails.

The booking wizard waits for the selected office's current checklist before applicants continue past the Office step. If it cannot load, they can retry so they do not miss required documents or instructions.

To test a full day, set `ALLOW_DEMO_SEED=true` on a test server, sign in as admin, choose an office and open date, and use **Fully booked day simulation**. The action fills remaining slots with clearly marked synthetic records. Keep this flag off in production.

For email confirmations, reminders, and office-change notices, configure `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (a verified sender), `PUBLIC_BASE_URL` (the site's HTTPS origin), and a separate random `MANAGEMENT_LINK_KEY` of at least 32 characters. Email is off until all four are present. Once a day, at about 5 PM Manila time, Vercel calls `/api/cron` to send tomorrow's reminders (set `CRON_SECRET`, or the call is refused); admins can also send them from the IT page. The server logs sent events and uses provider idempotency keys to avoid repeat emails. If an office closes a booked day, the district head sees affected applicants and whether emails were sent; the booking stays in place until moved. Email delivery needs a configured provider and does not by itself prove the applicant received it.

### Keeping the free database awake

Supabase pauses free projects after about a week of little activity. Once a day Vercel calls `/api/keepalive`, which reads every office's settings to keep the project active. It needs no setup and changes nothing.

### Tests

```bash
npm run check
npm test
```

`check` looks for type errors. `test` builds the site and runs the booking access, staff, email and waitlist checks in `tools/test_*.py` against it (Python 3, no packages needed).

---

## Deploying

Pushing to `main` deploys to Vercel. `vercel.json` sets the framework (Astro), the region (Singapore, near the database) and the daily reminder schedule.
