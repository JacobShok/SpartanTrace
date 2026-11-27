# Supabase Setup Guide

SpartanTrace uses Supabase (PostgreSQL and Auth) as its backend.

## 1. Apply the Database Schema

- **New project:** Run `supabase/schema.sql` in the Supabase SQL Editor.
- **Existing v3 project upgrade:** Run `supabase/migrations/202611270001_finder_delete_and_accept_claim.sql` in the SQL Editor or via Supabase CLI:

```sh
npx supabase login
npx supabase db query --remote=YOUR_PROJECT_REF --file supabase/migrations/202611270001_finder_delete_and_accept_claim.sql --yes
```

The app checks `app_version()` on startup and requires schema version 4.

## 2. Configure Google & SJSU Okta Sign-In

SpartanTrace signs users in through Google OAuth (`hd=sjsu.edu`), so entering an `@sjsu.edu` email on Google's sign-in screen redirects to SJSU's Okta SSO.

1. In Google Cloud Console, configure an OAuth 2.0 Client ID (Web application) with the Supabase callback URL `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback` as an Authorized redirect URI.
2. In your Supabase project's **Authentication -> Providers -> Google**, enable Google and paste your Client ID and Client Secret.
3. In **Authentication -> URL Configuration**, set the Site URL and Redirect URLs to your app origin(s) (for local dev: `http://localhost:5173` and `http://127.0.0.1:5173`).

Only `@sjsu.edu` addresses are accepted by both the app and the database trigger.

> **Note:** You can also run `npm run supabase:prepare` to generate a self-contained `deployment/supabase/` folder with the SQL scripts if you prefer pasting them directly into the Supabase Dashboard.

## 3. Connect the Frontend

Create `.env` from `docs/.env.example` and add your public project URL and anon/publishable key:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```

Restart the dev server after editing `.env`, or enter the values via the **Database connection** dialog in the app. Only public anon/publishable keys are accepted in the client.

## 4. Create an Administrator Account

Sign in once with your `@sjsu.edu` account through the app, then promote it in the Supabase SQL Editor:

```sql
UPDATE public.profiles
SET is_admin = true
WHERE email = 'YOUR_ADMIN@sjsu.edu';
```

Sign in again to access the **Admin Panel** from the account menu.

## 5. Check Readiness

Run the non-mutating readiness probe at any time:

```sh
npm run supabase:check
```
