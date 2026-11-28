# Shekinah Christian School — Employee Timecards

Mobile-friendly React + Vite application for the existing Shekinah Supabase project and Netlify site.

## Important: this project uses the existing Supabase schema

Do **not** run a schema-creation migration from this repository. The existing database tables were created previously and are the source of truth:

- `public.profiles`: `id`, `first_name`, `last_name`, `email`, `role`, `employee_number`, `annual_salary`, `fte`, `active`, `created_at`, `updated_at`
- `public.pay_periods`: `id`, `name`, `start_date`, `end_date`, `payroll_date`, `status`, `created_at`
- `public.time_punches`: `id`, `employee_id`, `punch_type`, `punched_at`, `created_at`, `created_by`, `edited_at`, `edited_by`, `edit_reason`, `source`
- `public.time_adjustments`: `id`, `employee_id`, `work_date`, `adjustment_type`, `adjusted_punch_time`, `hours_delta`, `reason`, `created_by`, `created_at`

The application uses `profiles.active` and `first_name` / `last_name`; it does not expect `is_active` or `full_name`.

Existing RLS policies must remain enabled. This client application uses only the Supabase publishable key; never put a Supabase `service_role` or secret key in a browser build.

## Timekeeping and payroll logic carried over from the 2026–27 workbook

- Workweek is Sunday through Saturday.
- Overtime is physical hours worked over 40 in each workweek, paid at 1.5× the calculated hourly rate.
- Hourly rate = annual salary ÷ (2,080 × FTE).
- Regular semimonthly salary = annual salary ÷ 24.
- Multiple clock-in / clock-out pairs per day are supported.
- The workbook's 2026–27 payroll dates and week ranges are available from the administrator's **Add FY 2026–27 pay periods** action. Existing pay periods are not overwritten.
- Paid leave and holidays are not included as physical hours worked. The workbook's fixed salary is displayed separately from overtime.

The app calculates hours from recorded punch pairs. An unmatched punch is flagged for review and is not treated as a complete interval. Admin-entered time adjustments are included in the period totals.

## Features in this build

### Employee
- Supabase email/password sign-in and persistent session.
- Password reset email.
- Clock in / clock out; records are inserted in `time_punches`.
- View daily punches, pay-period hours, Sunday–Saturday overtime, and estimated overtime pay.
- Punch buttons are disabled when the selected pay period is not `open`.

### Administrator
- Employee list and profile fields from the existing `profiles` table.
- Current clocked-in status based on each employee's latest punch.
- Selected-period total, regular, and overtime hours by employee.
- CSV payroll export with hours, hourly rate, regular salary, overtime pay, and estimated gross.
- Correct an existing punch; correction writes `edited_at`, `edited_by`, and required `edit_reason`.
- Add missed clock-in / clock-out and hours adjustments to `time_adjustments`.
- Add the workbook's FY 2026–27 pay-period schedule without replacing existing date pairs.

## Environment variables

Netlify already has the two variables configured for the live site. Keep these names:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

The `ANON_KEY` variable name is retained for compatibility with the existing Netlify configuration. The value may be the newer `sb_publishable_...` key. Never use a secret/service-role key here.

## Local development

```bash
npm install
npm run dev
```

## Production build

```bash
npm run build
```

Netlify build settings:
- Build command: `npm run build`
- Publish directory: `dist`

`netlify.toml` already contains these settings and a single-page-app redirect.

## Security notes / required verification before production use

The app does not modify RLS policies. Existing policies must enforce:
- An employee can select their own profile and punches and insert punches only for their own `employee_id`.
- An employee cannot update or delete punches.
- An administrator can read all profiles, punches, and adjustments and can update profiles and punches and insert adjustments.
- Only an administrator can change a profile's `role`, salary, FTE, or active flag.
- The admin role must be granted manually by a trusted project owner; never trust role values supplied by a signup form.

Test these permissions with one employee login and one administrator login before real timekeeping begins. If an operation is rejected by RLS, do not work around it by putting a secret key in the frontend; review the existing policy in Supabase instead.

## Administrator-created employee accounts (v0.5)

The administrator dashboard includes an **Add employee** action. It calls the Netlify Function `invite-employee`, which:

1. Validates the signed-in user's Supabase access token.
2. Confirms the caller has an active `admin` profile in `public.profiles`.
3. Generates a Supabase Auth invitation link without asking Supabase to send the email.
4. Creates the matching `public.profiles` row with role `employee`.
5. Sends the invitation through Microsoft Graph from `noreply@shekinahchristian.org`.
6. Rolls back the new Auth user and profile if the invitation email cannot be accepted by Microsoft Graph.

The Microsoft Entra application uses Exchange Online **RBAC for Applications**. Its `Application Mail.Send` role is scoped to the `noreply@shekinahchristian.org` shared mailbox. Do not add an unscoped Microsoft Graph `Mail.Send` application permission in Entra.

The function uses a Supabase project secret key and Microsoft client secret only on the server. Never add either secret to a `VITE_` variable or browser code.

### One-time first administrator setup

The `profiles` table is currently empty, so the first administrator must be bootstrapped manually before the Add employee action can be used:

1. In Supabase Dashboard, open **Authentication → Users → Add user → Create new user**. Create the trusted administrator's school account.
2. Open `supabase/bootstrap_first_admin.sql`, replace the email and name placeholders, and run it in Supabase SQL Editor.
3. Verify the returned profile has `role = admin` and `active = true`.
4. Sign in to the timecards app with that administrator account.

Do not use the bootstrap script to promote an ordinary employee.

### Required Supabase and Netlify configuration

Before employee invitations can be sent:

1. In Netlify site environment variables, add `SUPABASE_SECRET_KEY` with the Supabase project's server-side secret key (`sb_secret_...`) or legacy `service_role` key. Mark it **secret** and include the **Functions** scope.
2. Add `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`, and `MS_SENDER_EMAIL` as server-side Netlify environment variables. Use the SCS tenant ID and the application/client ID for **Shekinah Timecards Email**; set `MS_SENDER_EMAIL` to `noreply@shekinahchristian.org`. Mark `MS_CLIENT_SECRET` as **secret**. All four variables must include the **Functions** scope.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to `https://shekinah-timecards.netlify.app` and add `https://shekinah-timecards.netlify.app/auth/activate` to the allowed redirect URLs.
4. In Supabase **Authentication → Providers → Email**, turn off public sign-ups so only administrator-created invitations can add users. Admin API invitations remain the intended account-creation path.
5. Password-reset emails still use Supabase's normal email delivery. Configure a custom SMTP provider in Supabase if password-reset emails need to use a school-controlled sender; Microsoft Graph is currently used for employee invitations only.
6. Redeploy after adding or changing Netlify environment variables so the function receives the new values.

### Invitation flow

The Microsoft 365 invitation email contains the Supabase-generated action link and opens `/auth/activate`, where Supabase establishes the session and the employee chooses and confirms a password (minimum 10 characters). Password reset links use the same page. The employee then signs in normally. Invitation links expire according to the Supabase Auth email OTP expiration setting; expired invitations must be resent.

### Important rollout checks

- The first administrator bootstrap must be completed before an admin can create employees.
- Confirm the Supabase redirect URL is allow-listed exactly.
- Test one employee invitation and password setup before inviting the whole staff.
- Test that an employee cannot see another employee's records and cannot edit or delete punches.
- `SUPABASE_SECRET_KEY` and `MS_CLIENT_SECRET` must exist only in Netlify Functions scope; never expose either to the browser.
- The Exchange RBAC test should return `InScope = True` for `noreply@shekinahchristian.org` and `InScope = False` for other mailboxes.

<!-- Preview documentation refresh: no application behavior changes. -->
