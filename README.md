# Shekinah Christian School – Employee Timecards

A mobile-friendly timecard portal for Shekinah Christian School staff, built with React + Vite and running entirely on Netlify:

- **Sign-in:** Netlify Identity (invite only)
- **Data:** Netlify Database (managed Postgres) via Drizzle ORM
- **API:** Netlify Server (`netlify/server/index.ts`, serves `/api/*`), plus a Netlify Function for employee management and invitations (`netlify/functions/employees.ts`, serves `/admin-api/employees`). Invitations and email changes need the Identity operator token, which only Functions receive.

## What it does

The app replaces the per-employee Excel timecards used for non-exempt staff, and follows the same layout and rules.

**Staff**
- Fill in a **weekly timecard (Sunday–Saturday)** laid out like the spreadsheet: one column per day, three In/Out rows per day, and a Totals row. Daily, weekly, regular and overtime hours update as you type.
- Type times as `7:45 AM`, or use shortcuts like `7:45a`, `345p`, `15:45` or `1545`. Without AM/PM, 6:00–11:59 is read as morning and 1:00–5:59 as afternoon, and an Out time moves to PM if it would otherwise come before its In. Tab, Enter and the arrow keys move **down** the day's column (In 1, Out 1, In 2 …) and then to the next day.
- Optionally clock in and out with one tap; the time lands in the next In/Out row for today.
- See the payroll summary for the payroll the week belongs to: hours per week, overtime per week, total regular hours, overtime hours @ 1.5, and (once the office sets it) annual salary, hourly rate, regular pay, overtime pay and total gross.
- Submit each week for approval. A submitted week can be withdrawn to make changes until it's approved.

**Phone app** (`/app`)
- A phone-first version of the staff timecard, using the same sign-in, API and database as the full portal. Staff who sign in on a phone are taken there automatically. "Open the full timecard" in its menu switches back (and is remembered), and the full portal's header has a **Phone app** button on small screens.
- **Today:** a big Clock in / Clock out button with a live timer, today's In/Out times, and today's, this week's and overtime hours.
- **My week:** the Sunday–Saturday week as one card per day, with the phone's own time pickers for each In/Out (up to six per day), a sticky Save bar, and Submit / Withdraw. Holidays are shown in red, and returned weeks show the office's note.
- **Pay:** the same payroll summary as the full timecard.
- It can be added to the home screen (iPhone: Share → Add to Home Screen; Android: Install app), where it opens full-screen with the school crest as its icon.

**Administrators** (users with the `admin` role) also get:
- **Payroll**: every staff member's hours, overtime and gross pay for a payroll date, with the status of each week. Open a staff member to set their annual salary and FTE, edit their times, and approve or return each week. Export the payroll as a CSV.
- **Employees**: add staff with their name, email, annual salary and FTE; email them an invitation (now or later) and resend it; change their email address (this also changes the address they sign in with); and mark people inactive when they leave. Inactive staff are hidden from payroll and can't sign in. Administrators can **enter time for non-exempt staff before inviting them** ("Enter time" on the Employees tab) and approve those weeks without a submission; the hours move to the person's account when they're invited or first sign in.
- **Holidays**: school holidays and days off, shown in red on everyone's timecard. Add them one at a time or **import an Excel (.xlsx) file**: a column for the name, a column for the date, and an "X" for regular holidays, like the holidays sheet in the old timecard workbook. The import shows a preview first.

## Pay rules (from the spreadsheet)

- Overtime = hours physically worked over 40 in a Sunday–Saturday week.
- Hourly rate = annual salary ÷ (2080 × FTE).
- Regular pay = annual salary ÷ 24 (the set salary, every payroll).
- Overtime pay = overtime hours × hourly rate × 1.5. Total gross = regular pay + overtime pay.

**Payroll dates** are the 15th and the 30th (the last day of February), moved to the Friday before when they fall on a weekend. Each payroll pays the whole weeks whose Friday falls after the previous payroll's cutoff and on or before its own cutoff, two working days before the payroll date. That's two weeks per payroll, sometimes three, matching the 2026–27 workbook. The rules live in `src/lib/calendar.js` and `src/lib/pay.js`.

## Setting up accounts

1. Open Manage and search for **Identity**. Set registration to **Invite only**.
2. Invite yourself, accept the email invitation, then give your user the **`admin`** role in the Identity user list. (The first administrator has to be set up there.)
3. Add everyone else on the **Employees** tab and send their invitation from there. They choose a password from the invitation link.

For extra safety, the API rejects any account that wasn't created from an invitation (unless it has the `admin` role).

## Local development

```sh
npm ci
netlify dev
```

Netlify Identity doesn't run under `netlify dev`, so sign-in only works on a deployed site (including Deploy Previews).

## Database changes

The schema lives in `db/schema.ts`. After changing it, generate a migration:

```sh
npx drizzle-kit generate --name describe_the_change
```

Netlify applies migrations in `netlify/database/migrations/` automatically on deploy.
