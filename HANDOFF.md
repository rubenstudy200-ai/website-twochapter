# TWOCHAPTER — handoff for redesign / collaboration

This document is for the studio owner and the designer/developer who will
redesign the front end on a different device.

The application is complete and working locally. The redesign should happen on
a **branch** and a **preview deployment**, not directly on production.

---

## 1. What is already built

- Plain HTML + CSS + vanilla JS front end.
- Supabase Auth (Google-only), Postgres, RLS.
- Google login creates a profile on first sign-in.
- Customer dashboard: profile, inquiry form, inquiry list, bookings.
- Inquiry API: validation, honeypot, rate limit, customer + admin emails.
- Admin dashboard: customers, inquiries, status changes + emails, CSV export.
- Availability calendar with admin date controls.
- `contact.html` is retired and redirects to the dashboard.
- SMTP is configured and tested. Production credentials stay in Vercel only.

Current pages:

```
index.html, portfolio.html, info.html, services.html,
about.html, reviews.html, contact.html (redirect),
login.html, dashboard.html, schedule.html, admin.html
5 portfolio album pages
```

---

## 2. Who does what

### Studio owner (you)

- Owns GitHub, Vercel, Supabase, Brevo.
- Creates the private repo + staging environment.
- Invites the designer to the repo (not to production secrets).
- Reviews and merges the redesign branch.
- Deploys production after approval.

### Designer / developer (your friend)

- Installs OpenCode, Git, Node.js on their own device.
- Clones the repo.
- Works on a separate branch.
- Runs the site locally and/or opens the Vercel preview.
- Does **not** receive production `.env.local` secrets.

---

## 3. Owner setup — do this first

### 3.1 Create a private GitHub repo

1. Create a new **private** repository, e.g. `twochapter-site`.
2. In this project folder:

   ```bash
   git remote add origin https://github.com/<account>/twochapter-site.git
   git push -u origin main
   ```

3. Invite your friend under **Settings → Collaborators** (write access).

If you prefer, the friend can work from a fork and open pull requests instead of
having direct write access.

### 3.2 Create a staging Supabase project

Do **not** let the redesign touch the production customer data.

1. Create a second Supabase project, e.g. `twochapter-staging`.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in its SQL Editor.
3. Configure Google Auth on the staging project:
   - Google provider enabled with the same/dedicated OAuth client.
   - Redirect URL for staging:
     `https://<staging-ref>.supabase.co/auth/v1/callback`
   - Supabase URL Configuration:
     - Site URL: the preview domain
     - Redirect URLs: `http://localhost:3000/**`,
       `https://<preview-domain>/**`
4. After the first Google sign-in, set that profile's role to `admin` in the
   staging project (SQL or Table Editor).
5. Use a staging/test SMTP credential, not the production one.

If you use Google OAuth in **Testing**, add the friend's Google account as a
test user.

### 3.3 Create the preview environment on Vercel

1. Import the GitHub repo into Vercel.
2. Keep production on the existing project/domain.
3. Set **Preview** environment variables to the **staging** Supabase + test SMTP
   values. Set **Production** variables separately.
4. Push a branch, e.g. `design`.
5. Vercel creates a preview URL. Use the stable **branch alias**
   (`<project>-git-design-<team>.vercel.app`) for OAuth, not the per-commit URL.
6. Add the preview origin to:
   - Supabase staging **Redirect URLs**
   - Google OAuth **Authorized JavaScript origins**
   (The Google redirect URI is still the Supabase callback.)
7. If Vercel Deployment Protection is enabled, the OAuth return to
   `/login.html` can be blocked. For a preview that must test login, use an
   unprotected staging project with staging data, or disable protection for
   that branch only.

### 3.4 What not to give the friend

- Production Supabase secret/service-role key
- Production SMTP key
- Production `.env.local`
- Vercel production deploy access

The publishable/anon Supabase key is public by design, but the friend should
still use the staging project.

---

## 4. Friend setup — new device

### 4.1 Install

- OpenCode
- Git
- Node.js 20+ (LTS)
- A code editor is optional; OpenCode can edit files directly.

### 4.2 Clone and run

```bash
git clone https://github.com/<account>/twochapter-site.git
cd twochapter-site
npm install
cp .env.example .env.local
```

Fill `.env.local` with the **staging** values:

```env
SUPABASE_URL=https://<staging-ref>.supabase.co
SUPABASE_ANON_KEY=<staging publishable key>
SITE_URL=http://localhost:3000
SMTP_HOST=...
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...
MAIL_FROM="TWOCHAPTER <...>"
ADMIN_NOTIFY_EMAIL=...
```

Then:

```bash
npm run dev
# http://localhost:3000
```

Login with Google, create the first staging user, then set its role to `admin` in
the staging Supabase project.

### 4.3 OpenCode

1. Open the cloned folder in OpenCode.
2. Prompt there. OpenCode sessions are local to the device; chat history is not
   shared with your Mac.
3. Read this file and `README.md` before changing code.
4. Never commit `.env.local`.

---

## 5. Git workflow

- `main` = production-ready code. Do not redesign directly here.
- `design` or `redesign` = the designer's branch.
- Small focused commits.
- Pull before starting work, push after.
- Open a pull request into `main`; the owner reviews and merges.
- Do not force-push shared branches.

Example:

```bash
git checkout -b design
# edit
git add -A
git commit -m "Redesign home hero and navigation"
git push -u origin design
```

---

## 6. Design boundaries — what to edit and what not to break

### Safe to change

- `assets/css/style.css` — marketing design system
- `assets/css/portal.css` — login, dashboard, admin, calendar
- HTML markup and copy on public pages
- Layout, typography, colours, spacing, imagery
- The new pages' visual markup, as long as hooks below are kept

### Do not change without checking the JS

These attributes/IDs are used by the application. Keep them (or update the
matching JS at the same time):

- Auth nav: `data-auth-login`, `data-auth-dashboard`, `data-auth-logout`
- Login: `[data-google]`, `[data-auth-notice]`
- Header/drawer: `data-header`, `data-drawer`, `data-menu-open`,
  `data-menu-close`, `data-year`
- Inquiry form: `[data-inquiry-form]`, `#new-inquiry`, `#inq-service`,
  `#inq-date`, `#inq-location`, `#inq-group`, `#inq-phone`, `#inq-message`,
  `#inq-website`, `[data-inquiry-submit]`, `[data-inquiry-status]`
- Customer dashboard: `[data-profile-form]`, `#profile-name`,
  `#profile-phone`, `#profile-email`, `[data-profile-submit]`,
  `[data-inquiry-list]`, `[data-booking-list]`, `[data-inquiry-empty]`,
  `[data-booking-empty]`
- Admin: `[data-admin-tab]`, `[data-admin-panel]`, `[data-inquiry-rows]`,
  `[data-customer-rows]`, `[data-status-inquiry]`, `[data-view-inquiry]`,
  `[data-export-inquiries]`, `[data-export-customers]`,
  `[data-sort-inquiries]`, `[data-sort-customers]`,
  `[data-inquiry-search]`, `[data-inquiry-filter]`,
  `[data-customer-search]`, `[data-count]`
- Schedule: `[data-schedule-calendar]`, `[data-schedule-grid]`,
  `[data-schedule-prev]`, `[data-schedule-next]`, `[data-schedule-today]`,
  `[data-schedule-date]`, `[data-schedule-status]`
- Inquiry status values: `pending`, `confirmed`, `cancelled`
- Service values: `personal`, `couple`, `family`, `travel`, `sports`,
  `corporate_events`
- Schedule status values: `available`, `booked`, `unavailable`

### Do not touch

- `middleware.ts`
- `api/` (unless the change is explicitly backend work)
- `supabase/schema.sql`, `supabase/*.sql`
- `assets/vendor/supabase.js` (regenerate with `npm run build:vendor` if the SDK
  is upgraded)
- `.env.example` values that document required keys
- The Google OAuth/Supabase redirect setup

If a design change requires a new field, status, page, or API parameter, update
the HTML, JS, API, and (if needed) the database together, or ask the owner.

---

## 7. Testing before a PR

- Desktop and mobile widths: no horizontal page overflow.
- Keyboard: tab through nav, forms, dialogs, status selects.
- Sign in/out; protected pages redirect correctly.
- Inquiry form: date list only shows available dates; submit works; success and
  error states are clear.
- Admin: search, sort, details, status change, CSV.
- Schedule: admin can edit; customer view is read-only and never shows notes.
- No console errors.
- `grep -n 'style="' *.html` should stay empty (strict CSP).
- Do not add inline `<script>` blocks (strict CSP).

Optional commands:

```bash
npm run dev
npm run mail:test
```

---

## 8. Preview vs production

- Preview: every branch/PR; use staging Supabase + test SMTP; safe to share for
  review; protect it if it contains anything sensitive.
- Production: only after approval and merge to `main`; production env vars and
  production Supabase/SMTP.
- The production site is `https://website-twochapter.vercel.app`.
- Do not deploy an unfinished redesign to production.

---

## 9. Current production notes

- Google-only login: no email/password UI. The Supabase Email provider can be
  disabled once Google login is confirmed.
- Brevo: “Block unknown IP addresses” must stay **deactivated** for Vercel,
  because Vercel egress IPs change. See `README.md` troubleshooting.
- The first admin is assigned manually in `profiles.role`.
- The contact page redirects to `dashboard.html`.

---

## 10. Handoff checklist

Owner:

- [ ] Private GitHub repo created and `main` pushed.
- [ ] Designer invited as collaborator.
- [ ] Staging Supabase project created and schema applied.
- [ ] Staging Google OAuth + redirect URLs configured.
- [ ] Vercel project connected; Preview env uses staging.
- [ ] Preview branch alias added to Supabase/Google.
- [ ] Production untouched.
- [ ] This file and `README.md` shared with the designer.

Designer:

- [ ] OpenCode, Git, Node.js installed.
- [ ] Repo cloned; `npm install`; `.env.local` staging values.
- [ ] `npm run dev` works.
- [ ] Google login works on localhost / preview.
- [ ] Read the design boundaries above.
- [ ] Branch created; changes committed; PR opened.
- [ ] Desktop + mobile + keyboard checks done.

---

Questions about the backend/API/RLS should go to the owner or the person who
built the system. Visual changes should stay inside the design layer unless the
backend is updated in the same change.
