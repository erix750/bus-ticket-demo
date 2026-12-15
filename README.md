# Wayline

Wayline is a responsive Rwanda bus-travel website for exploring routes, comparing local bus options, and reserving seats. The homepage uses a full-height night-bus hero, floating navigation, glass-style available-bus cards, and a looping footer marquee.

## Current website

- Full-width homepage hero using `wayline-bus-night.jpg`
- Desktop, tablet, and mobile layouts with no horizontal scrolling
- Local available-bus data for Wayline Express, Wayline Premium, and Wayline Comfort
- Routes, About Us, Contact, booking, sign-in, policy, and company pages
- Responsive dark navy navbar and 4-column footer
- Relative asset and page paths for hosting from a subdirectory
- Supabase-backed schedules and booking features when configured
- Unpaid reservations until a bus company confirms payment

## Run locally

No frontend build step is required. Serve the repository root over HTTP:

```sh
npm start
```

This serves the site at `http://localhost:5173`. You can also use:

```sh
python -m http.server 5173
```

Open `http://localhost:5173/index.html` or `http://localhost:5173/`.

Set the Supabase project URL, public anon key, and site URL in `config.js`. Never place a Supabase service-role key in browser code or this repository.

## Main pages

- `index.html` — homepage, hero, and available buses
- `routes.html` — popular routes
- `about.html` — About Wayline
- `contact.html` — contact form and support details
- `book.html` — bus booking page
- `booking.html` — find an existing booking
- `signin.html` — passenger or company sign-in entry
- `admin.html` — protected administration area
- `privacy-policy.html`, `terms-and-conditions.html`, `cancellation-policy.html` — policies

## Tests

Run the root JavaScript tests:

```sh
npm test
```

Run the USSD service tests:

```sh
cd ussd-service
npm test
```

## Supabase setup

Apply the SQL migrations in `supabase/migrations/` in timestamp order after installing the Wayline base schema. Keep the public Supabase URL and anon key in `config.js` only.

Configure Supabase Auth Site URL and Redirect URLs for both local and hosted environments. Enable email confirmation and MFA settings for company accounts as required.

### Company signup confirmation emails

Company signup sends through Supabase Auth (`auth.signUp`); this static site has no Vercel email function or server-side mail credentials. Supabase's default SMTP is for development only: it only sends to project team addresses and is currently limited to two emails per hour. Configure custom SMTP in the Supabase project's Authentication SMTP settings for public signups.

In Supabase Authentication:

1. Enable **Confirm email** for the Email provider.
2. Configure **Custom SMTP** with the provider's verified sender address, SMTP host, port, username, and password. Keep the SMTP password in Supabase, not in this repository or Vercel.
3. In **URL Configuration**, set the Site URL to the primary production URL and add redirect URLs for `https://erix750.github.io/bus-ticket-demo/**`, `https://<your-vercel-domain>/**`, `http://localhost:5173/**`, and `http://127.0.0.1:5173/**` for local development. Replace the Vercel placeholder with the project's actual domain.
4. In **Email Templates > Confirm signup**, keep a confirmation link using `{{ .ConfirmationURL }}`. If constructing a custom link using the redirect target, use `{{ .RedirectTo }}` rather than only `{{ .SiteURL }}`.
5. Check Supabase Auth logs and the SMTP provider's delivery events after sending a test confirmation.

Key security areas include:

- Company licensing and document review
- RRA/EBM application review
- TOTP MFA for company administrators
- 15-minute inactive company sessions
- Private document storage and signed review URLs
- Passenger booking reports and cancellation controls

Never publish the Supabase service-role key in the static website.

## SMS booking confirmations

The Edge Function is in `supabase/functions/send-booking-sms/`. Apply the SMS migration, deploy the function, and configure the Africa's Talking secrets:

```sh
supabase functions deploy send-booking-sms --no-verify-jwt --project-ref <project-ref>
supabase secrets set AT_USERNAME=<africastalking-username> AT_API_KEY=<api-key> WEBHOOK_SECRET=<long-random-string> SITE_URL=https://erix750.github.io/bus-ticket-demo/ --project-ref <project-ref>
```

Create a Supabase Database Webhook for `public.bookings` INSERT events that calls the function with the matching `x-webhook-secret` header.

## USSD service

The Africa's Talking callback is in `ussd-service/` and requires Node.js 22.9 or newer. Start it locally with:

```sh
cd ussd-service
cp .env.example .env
npm start
```

Keep the Supabase service-role key and USSD callback token in private environment variables. Deploy the USSD service separately to an HTTPS Node.js host and configure the callback as:

```text
/ussd?token=<USSD_CALLBACK_TOKEN>
```

USSD booking remains inactive until a shortcode is provisioned and configured.

## Static deployment

Deploy the repository root with GitHub Pages or another static host. Because the pages and assets use relative paths, the site can be hosted from a subdirectory.

Auth email links use the active page's HTTP(S) origin and path, so add the matching hosted domain and path to Supabase Auth's Redirect URLs. `siteUrl` in `config.js` remains the fallback for non-HTTP deployments.

For GitHub Pages, the existing hosted URL is:

```text
https://erix750.github.io/bus-ticket-demo/
```

See `docs/FEATURES.md` for the detailed feature overview.
