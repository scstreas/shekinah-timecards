# Shekinah Christian School – Employee Timecards

This React and Vite app is an **interface preview only**. The sign-in form validates sample input locally and does not submit or store it. The employee and administrator previews are public demonstration screens, not authenticated routes.

## Run locally

```sh
npm ci
npm run dev
```

Open `/` for the sign-in form, `/preview/employee` for the employee home, or `/preview/administrator` for the administrator dashboard.

## Deploy on Netlify

Netlify uses `npm run build` and publishes `dist`. The configuration rewrites both preview paths to the app entry point so they also work on direct visits or refreshes.

This version does not read `VITE_SUPABASE_URL` or `VITE_SUPABASE_ANON_KEY`, make authentication requests, or query `public.profiles`. Connect the existing Supabase project in the authentication phase before presenting the portal as a live staff sign-in. No database schema, RLS policies, time tracking, or payroll logic are included.
