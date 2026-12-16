# MUSE

A personal lifestyle and wellness companion for daily rituals, consistency, journaling, and gentle reflection.

## Run locally

```sh
npm install
npm run dev
```

MUSE seeds a small set of example rituals and reflections on first launch. Your edits are stored in this browser's local storage.

## Checks

```sh
npm run build
npm run lint
```

## Deploy and install on iPhone

Deploy the `muse` project folder to Vercel with the included `vercel.json`; it builds with `npm run build` and serves the `dist` directory. Vercel provides the HTTPS origin required for service workers.

On iPhone, open the deployed HTTPS URL in Safari, wait for the page to finish loading, then use **Share → Add to Home Screen**. Launch MUSE from its new home-screen icon once while online so its app shell can be cached. The app includes iOS home-screen metadata, touch/PWA icons, standalone display settings, and an offline shell cache. Your localStorage data remains on that browser/app installation and is not synced between devices.

## Supabase and notifications

The app stays local-first. Notification setup uses Supabase anonymous auth to give this browser/Home Screen install a private user ID; no email or password is required. This identity is per installation and does not sync MUSE data across devices.

### Configure push delivery

1. Create a Supabase project and enable **Anonymous Sign-Ins** under Authentication providers.
2. Link this folder and apply the database migration:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

3. Generate a VAPID key pair with `npx web-push generate-vapid-keys`. Set the public key as `VITE_VAPID_PUBLIC_KEY` in Vercel (and `.env.local` for local testing). Keep the private key server-side only.
4. Set Supabase Edge Function secrets and deploy the scheduled sender:

   ```sh
   supabase secrets set VAPID_PUBLIC_KEY=... VAPID_PRIVATE_KEY=... VAPID_SUBJECT=mailto:you@example.com PUSH_CRON_SECRET=...
   supabase functions deploy send-due-notifications
   ```

   `PUSH_CRON_SECRET` should be a fresh random value (for example, generate one with `openssl rand -hex 32`). Never put the VAPID private key, cron secret, or Supabase service-role key in Vercel client variables.
5. In the Supabase SQL Editor, store the function URL, the Supabase anon/publishable API key, and the same cron secret in Vault:

   ```sql
   select vault.create_secret(
     'https://YOUR_PROJECT_REF.supabase.co/functions/v1/send-due-notifications',
     'muse_push_function_url'
   );
   select vault.create_secret('YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY', 'muse_push_api_key');
   select vault.create_secret('YOUR_PUSH_CRON_SECRET', 'muse_push_cron_secret');
   ```

   The job’s API key only routes the request to Supabase; the function separately checks `x-cron-secret`. Do not use the service-role key for this Vault entry. Then run `supabase/schedule_push.sql`. It invokes the Edge Function once per minute; the function sends due reminders in each device’s timezone and records delivery attempts.
6. Add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, and `VITE_VAPID_PUBLIC_KEY` to Vercel, redeploy, then enable **This device** under Settings → Reminders.

On iPhone/iPad, use iOS/iPadOS 16.4 or newer, add MUSE to the Home Screen, open that installed app, then enable push from Settings → Reminders. The browser only prompts for permission after you tap the switch. Per-habit reminders and the morning/afternoon/evening schedules are synced to Supabase. Push delivery is not active until these project-specific secrets, migrations, deployment, and cron setup are completed.

The full bootstrap schema is in `supabase/schema.sql`; the incremental push tables and policies are in `supabase/migrations/`. The service worker handles incoming push events and offline app-shell caching.
