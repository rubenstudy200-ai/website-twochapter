# TWOCHAPTER — website + client portal

Static marketing site for **TWOCHAPTER** (Bali photography & film) with a small
booking system on top:

- Google-only sign-in (Supabase Auth)
- customer dashboard (profile, inquiries, bookings)
- server-validated inquiry flow with confirmation + admin emails
- admin dashboard (customers, inquiries, status changes, CSV export)
- members-only availability calendar
- members-only inquiry dates (available dates only)

The frontend stays plain HTML, CSS, and vanilla JS. There is no page build step.
Supabase JS is pinned and vendored into `assets/vendor/supabase.js`.

> **Status: complete through Phase 6.** All six phases are implemented and
> locally tested. Production deployment still needs the environment variables,
> Google OAuth production URLs, and the Brevo IP note below.

---

## 1. Requirements

- Node.js 20+ (local tooling and Vercel functions)
- A Supabase project
- A Vercel account
- An SMTP provider (this project is tested with Brevo; Gmail App Password,
  Resend, Postmark, etc. also work)

## 2. Install

```bash
npm install
```

## 3. Supabase setup

1. Create a project at <https://supabase.com>.
2. Open **SQL Editor** and run the whole of [`supabase/schema.sql`](supabase/schema.sql).
   It creates:
   - `profiles`, `inquiries`, `schedule`
   - RLS policies and authenticated table grants
   - the `get_availability()` RPC
   - the atomic `admin_set_inquiry_status()` RPC
   - the new-user profile trigger
3. In **Project Settings → API Keys** (or the project’s **Connect** dialog),
   copy:
   - **Project URL** → `SUPABASE_URL`
   - **Publishable key** (`sb_publishable_…`) or legacy **anon** key (`eyJ…`)
     → `SUPABASE_ANON_KEY`
   - **Secret key** (`sb_secret_…`) or legacy `service_role` key
     → `SUPABASE_SERVICE_ROLE_KEY` (server-only; optional for the current code)

There is no longer a separate **Settings → API** page in current Supabase.

### Google-only auth

The website intentionally has **no email/password form and no registration
form**. The first Google sign-in creates the profile automatically.

1. Create the Google OAuth client (below).
2. In Supabase: **Authentication → Sign In / Providers → Google** → enable,
   paste the Client ID and Client Secret, save.
3. In Supabase: **Authentication → URL Configuration**
   - Site URL: `https://website-twochapter.vercel.app`
   - Redirect URLs:
     ```
     http://localhost:3000/**
     https://website-twochapter.vercel.app/**
     ```
4. Once Google login works, disable the **Email** provider under
   **Authentication → Providers → Email**. Keep it enabled until Google is
   verified so you do not lock yourself out.

### Google Cloud OAuth client

1. Open <https://console.cloud.google.com> → **Google Auth Platform** →
   **Get started**.
   - App name: `TWOCHAPTER`
   - Audience: **External**
   - Support/developer email: your email
2. **Clients → Create client**
   - Application type: **Web application**
   - Authorized JavaScript origins:
     ```
     http://localhost:3000
     https://website-twochapter.vercel.app
     ```
   - Authorized redirect URI (exact):
     ```
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
3. Copy the **Client ID** and **Client Secret** into the Supabase Google provider.
4. If the OAuth app is in **Testing**, add the Google accounts that may sign in
   under **Audience → Test users**. Publish the app for public use.

### Make someone an admin

Sign the person in with Google first, then in Supabase **Table Editor → profiles**
set their `role` to `admin`, or run:

```sql
update public.profiles
   set role = 'admin'
 where email = 'owner@twochapter.com';
```

Browser-side role changes are blocked by a database trigger. Use the SQL Editor
or the service role.

If an existing auth user has no profile (trigger was missing), run
[`supabase/fix-admin-profile.sql`](supabase/fix-admin-profile.sql), then set the
role again.

If authenticated queries fail with `42501`, run
[`supabase/fix-grants.sql`](supabase/fix-grants.sql). New installs already get
these grants from `schema.sql`.

## 4. Environment variables

Copy `.env.example` to `.env.local` for local development:

```bash
cp .env.example .env.local
```

Fill in real values. `.env.local` is gitignored.

### Vercel variables

Add the same keys in **Vercel → Project → Settings → Environment Variables** for
**Preview** and **Production**:

| Key | Required | Used by |
| --- | --- | --- |
| `SUPABASE_URL` | yes | browser, middleware, API |
| `SUPABASE_ANON_KEY` | yes | browser (publishable or legacy anon) |
| `SUPABASE_PUBLISHABLE_KEY` | optional | alias for the above |
| `SUPABASE_SERVICE_ROLE_KEY` | optional | server-only; not required by the current code |
| `SITE_URL` | yes | email links, admin dashboard link |
| `SMTP_HOST` | yes (email) | API |
| `SMTP_PORT` | yes (email) | API |
| `SMTP_SECURE` | yes (email) | `true` for port 465 |
| `SMTP_USER` | yes (email) | API |
| `SMTP_PASS` | yes (email) | API |
| `MAIL_FROM` | yes (email) | API |
| `ADMIN_NOTIFY_EMAIL` | yes (email) | API |
| `MAIL_TEST_TO` | optional | `/api/mail-test` |

`/api/config` only returns the Supabase URL and anon/publishable key. SMTP and
service-role credentials never reach the browser.

### SMTP providers

| Provider | Host | Port | Secure | Notes |
| --- | --- | --- | --- | --- |
| Brevo | `smtp-relay.brevo.com` | `587` | `false` | SMTP **Login** + SMTP **key**; verify sender; see IP note |
| Gmail | `smtp.gmail.com` | `587` | `false` | Requires 2FA + App Password |
| Resend | `smtp.resend.com` | `465` | `true` | User `resend`, password = API key; verify domain |
| Postmark | `smtp.postmarkapp.com` | `587` | `false` | Server token as user and password |

`MAIL_FROM` must be a verified sender, e.g.
`"TWOCHAPTER <hello@yourdomain.com>"`.

Test locally:

```bash
npm run mail:test
```

Or, signed in as an admin, call the protected endpoint:

```bash
curl -X POST https://your-site.vercel.app/api/mail-test \
  -H "Authorization: Bearer <admin-access-token>"
```

The endpoint sends to `MAIL_TEST_TO` or `ADMIN_NOTIFY_EMAIL`.

#### Brevo IP restriction (important)

Brevo may block unknown IPs with `525 5.7.1 Unauthorized IP address`. Adding an
authorized IP turns blocking on for all other IPs. For local testing, add your
current public IPv4. **Before deploying to Vercel, disable “Block unknown IP
addresses” in Brevo → Settings → Security → Authorized IPs**, because Vercel
functions use changing egress IPs. If the toggle is not visible, contact Brevo
support or use an SMTP provider without IP restrictions.

## 5. Run locally

```bash
npm run dev
# http://localhost:3000
```

The local server serves the static pages, `/api/config`, and runs the three API
handlers (`/api/inquiries`, `/api/admin/inquiry-status`, `/api/mail-test`) with
the same code used on Vercel. It reads `.env.local`.

Edge middleware is **not** emulated locally; page-level client guards still
redirect signed-out users, and the final deployment runs the real middleware.

## 6. Deploy to Vercel

1. Push the repository to GitHub/GitLab and import it in Vercel, or run
   `npx vercel`.
2. Add all environment variables for **Preview** and **Production**.
3. Deploy. Vercel serves:
   - static pages from the project root
   - `/api/*` Node functions
   - `middleware.ts` as Routing Middleware
   - `vercel.json` redirects/headers and security headers
4. Update Supabase **Redirect URLs** with the production domain, and add the
   production origin to the Google OAuth client.

### Production checklist

- [ ] `supabase/schema.sql` has been run on the production Supabase project.
- [ ] Google provider enabled; production origin + redirect URL allowlisted.
- [ ] Email provider disabled in Supabase (Google-only).
- [ ] Vercel env vars set for Preview + Production.
- [ ] Brevo IP blocking disabled (or a provider without IP restrictions used).
- [ ] `SITE_URL` is the production URL, no trailing slash.
- [ ] First admin account has `role = 'admin'`.
- [ ] Test Google login, dashboard, inquiry, both emails, admin status email,
      CSV, schedule editor, and mobile layout.
- [ ] Optional: add a verified sending domain and move off a Gmail sender.

## 7. How it works

### Auth + routing

- `login.html` has one action: **Continue with Google**. First sign-in creates the
  profile via `handle_new_user()`.
- Sessions are stored in cookies via `@supabase/ssr`.
- `middleware.ts` verifies the session before serving `dashboard.html`,
  `admin.html`, and `schedule.html`.
- `admin.html` additionally checks `profiles.role = 'admin'` in middleware and
  again in the client/API. RLS is the final data boundary.
- `contact.html` is retired and redirects to the dashboard.

### Inquiries

- The dashboard form only lists dates returned as available by
  `get_availability()`.
- `POST /api/inquiries` requires a Bearer token, validates every field, applies a
  honeypot + 3-per-10-minute rate limit, re-checks availability server-side, and
  inserts as `pending`.
- It then sends:
  1. confirmation to the customer
  2. notification to `ADMIN_NOTIFY_EMAIL`
- Email failure never fails the inquiry; the UI warns if the confirmation could
  not be sent.

### Admin

- Overview: customers, new inquiries (7 days), pending, confirmed.
- Inquiries table: search, status filter, sortable headers, details dialog,
  status change.
- Status changes call the admin-only `/api/admin/inquiry-status`, which uses the
  atomic DB RPC (updates inquiry + books/frees schedule) and emails the customer.
- Customers table: name, email, phone, registration date, inquiry count.
- CSV export for both tables (BOM + formula-injection protection).

### Availability

- `schedule` is admin-only at table level. Customers call
  `get_availability()`, which returns only `day` and `status` — never notes or
  customer/inquiry identifiers.
- Admins manage dates in `schedule.html` or the **Schedule** tab in `admin.html`.
  Clicking a date sets **Available / Booked / Unavailable** and an internal note.
- Confirming an inquiry atomically marks its date booked; cancelling or moving it
  back to pending frees the date when it was linked to that inquiry.

### Security

- RLS on all tables. Anonymous table access is revoked.
- API mutations require `Authorization: Bearer <access token>` (not cookies), so
  they are CSRF-resistant.
- The service-role key is never loaded by the browser.
- Input validation and length caps on the server; all output uses `textContent`
  or escaped HTML in emails.
- CSP and security headers in `vercel.json`; no inline scripts or styles.
- Honeypot + rate limiting on inquiry creation.

## 8. How to test each feature

### Google login + protection

1. Open `/login.html`, sign in with Google.
2. Confirm you land on `/dashboard.html` and the navbar shows Dashboard + Logout.
3. Sign out. Open `/dashboard.html`, `/admin.html`, `/schedule.html` while signed
   out; each must redirect to login.
4. As a non-admin, `/admin.html` must redirect to the dashboard with “forbidden”.

### Inquiry + emails

1. Sign in as a customer, open the dashboard.
2. Confirm the date dropdown only contains available dates.
3. Submit an inquiry. Confirm:
   - success message
   - the inquiry appears in the customer dashboard
   - the customer gets “We received your inquiry”
   - the admin gets “New inquiry”
4. Submit four inquiries in a row; the fourth must be rate-limited.
5. In Supabase, manually mark a date unavailable and try to submit that date via
   a direct API call; it must return `409 date_unavailable`.

### Admin

1. Sign in as admin → `/admin.html`.
2. Search/sort the inquiries and customers; open **Details**.
3. Change an inquiry status. Confirm the customer receives the status email and
   the counts update.
4. Confirming a date also marks it booked in the schedule.
5. Export both CSV files and open them in a spreadsheet.
6. In the **Schedule** tab, click a date, set Unavailable + a note, save, then
   reset it. Customers must never see the note.

### Mobile + accessibility

- Check desktop and mobile widths for horizontal overflow.
- Check keyboard tab order, labels, dialog focus, and the mobile drawer.
- Public pages should score 100/100/100 in Lighthouse (accessibility, best
  practices, SEO) locally.

### RLS

Run [`supabase/verify-rls.sql`](supabase/verify-rls.sql) to inspect policies and
grants. Manual checks:

1. With no session, REST requests to `profiles`, `inquiries`, `schedule`, and
   `get_availability()` must return `401`.
2. With customer A’s token, requesting customer B’s inquiry must return `[]`.
3. With customer A’s token, selecting `schedule` must be denied.
4. `admin.html` as customer A must redirect; the admin API must return `403`.

## 9. Project structure

```
.
├── index.html … portfolio-sip-turtle-release.html   marketing + album pages
├── contact.html                   redirects to the dashboard (old URL)
├── login.html                     Google-only sign-in
├── dashboard.html                 customer account, inquiry form, bookings
├── schedule.html                  members-only availability calendar
├── admin.html                     admin dashboard (protected, admin only)
├── assets/
│   ├── css/style.css              original design system (untouched)
│   ├── css/portal.css             auth, dashboards, admin, calendar
│   ├── js/main.js                 original interactions (drawer, etc.)
│   ├── js/site-auth.js            navbar state, logout, client guard
│   ├── js/login.js                Google sign-in flow
│   ├── js/dashboard.js            profile edit
│   ├── js/inquiry.js              inquiry form + availability date picker
│   ├── js/schedule.js             calendar + admin date editor
│   ├── js/admin.js                admin tables, status, CSV
│   └── vendor/supabase.js         pinned @supabase/ssr bundle
├── api/
│   ├── config.js                  public Supabase config
│   ├── inquiries.js               create inquiry + send emails
│   ├── mail-test.js               admin-only SMTP test
│   ├── admin/
│   │   └── inquiry-status.js      admin status change + customer email
│   └── _lib/
│       ├── mailer.js              Nodemailer + IPv4 preference
│       ├── emails.js              branded HTML/text templates
│       ├── inquiry-validation.js  server-side inquiry validation
│       └── supabase.js            server JWT/admin helpers
├── middleware.ts                  Edge gate for member pages
├── supabase/
│   ├── schema.sql                 tables, RLS, grants, functions
│   ├── fix-admin-profile.sql      repair a missing profile / admin role
│   ├── fix-grants.sql             repair authenticated table grants
│   └── verify-rls.sql             read-only policy/grant inspection
├── dev-server.mjs                 local static + API preview
├── vercel.json                    redirects, functions, security headers
├── robots.txt
└── .env.example
```

## 10. Useful commands

```bash
npm run dev          # local preview at http://localhost:3000
npm run mail:test    # verify SMTP and send a test email
npm run build:vendor # rebuild assets/vendor/supabase.js after upgrading SDKs
```

## 11. Troubleshooting

- **“Sign-in is temporarily unavailable”** → `SUPABASE_URL` /
  `SUPABASE_ANON_KEY` missing, `/api/config` unreachable, or Google is not
  enabled.
- **Google `redirect_uri_mismatch`** → the Google redirect URI must be exactly
  `https://<ref>.supabase.co/auth/v1/callback`.
- **Google “Access blocked”** → add the account as a test user or publish the
  OAuth app.
- **Admin page bounces to dashboard** → profile `role` is not `admin`, or the
  profile row is missing. Run `fix-admin-profile.sql`, then set the role.
- **Dashboard says it couldn’t load the profile** → authenticated role lacks
  table grants. Run `fix-grants.sql`. New installs get grants from `schema.sql`.
- **`42501` on authenticated REST calls** → same grant issue.
- **Brevo `525 5.7.1 Unauthorized IP address`** → the current public IP is
  blocked. Add it under Brevo **Security → Authorized IPs**, or disable IP
  blocking. Do this before Vercel deployment.
- **Emails saved but not sent** → run `npm run mail:test`; check Brevo IP and
  sender verification. Status updates still succeed if email fails.

## 12. Known limitations

- No realtime refresh; dashboards refresh on reload.
- No payment/deposit flow.
- One inquiry = one preferred date; no time-of-day field.
- Admin manually assigns roles in Supabase; no user-management UI.
- Customers table only lists non-admin profiles.
- Brevo IP restrictions must be disabled for Vercel’s dynamic egress IPs.

## 13. Phase status

- [x] Phase 1 — Supabase schema, Google-only auth, navbar, protected shells
- [x] Phase 2 — SMTP mailer, branded templates, admin test endpoint
- [x] Phase 3 — server-validated inquiry API, rate limiting, emails
- [x] Phase 4 — admin tables, status emails, search/sort, CSV export
- [x] Phase 5 — availability calendar, admin date controls, available-only picker
- [x] Phase 6 — QA pass, final README, deployment checklist
