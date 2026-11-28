# Shekinah Christian School – Employee Timecards

A mobile-friendly timecard portal for Shekinah Christian School staff, built with React + Vite and running entirely on Netlify:

- **Sign-in:** Netlify Identity (invite only)
- **Data:** Netlify Database (managed Postgres) via Drizzle ORM
- **API:** Netlify Server (`netlify/server/index.ts`, serves `/api/*`)

## What it does

**Staff**
- Clock in / clock out with a live timer, and record unpaid break minutes when clocking out.
- Add, edit, or delete entries by hand (for forgotten punches, meetings, field trips, and so on).
- View hours by pay period and submit the timecard for approval. A submitted timecard can be withdrawn to make changes until it's approved.

**Administrators** (users with the `admin` role) also get a **Staff timecards** tab:
- See every staff member's hours and timecard status for any pay period, and who is clocked in right now.
- Open a staff member's timecard to approve it, return it with a note, or fix entries. Admin changes are labeled on the entry.
- Export the pay period as a CSV for payroll.

**Pay periods** are semi-monthly: the 1st–15th (payday the 15th) and the 16th–end of month (payday the 30th, or the last day of shorter months).

## Setting up accounts

1. Open Manage and search for **Identity**. Set registration to **Invite only**.
2. Invite yourself, accept the email invitation, then give your user the **`admin`** role in the Identity user list.
3. Invite each staff member by email. They choose their name and password from the invitation link, then appear in the admin dashboard after their first sign-in.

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
