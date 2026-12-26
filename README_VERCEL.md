# Deploying Guitarverse Academy on Vercel

The **Guitarverse Academy** website is a zero-build, modular ES-module static web app inside `/public/` paired with **9 Vercel serverless CommonJS functions** under `/api/` and a **41-table PostgreSQL/RLS schema** (`/supabase/schema.sql`). No Node.js, npm, React, or Vite build step is required. The native Android app inside `/app/` remains intact and uses its own Firebase Auth + Firestore backend (`gen-lang-client-0599956093`).

## Exact Vercel Settings (Fixes `404: NOT_FOUND`)
1. Push or sync this repository to **GitHub** (`main` branch), making sure `public/`, `api/`, `supabase/`, `.env.vercel.example`, and `vercel.json` are included.
2. Open **Vercel → Your Project → Settings → General → Build & Development Settings**:
   - **Root Directory:** *(leave EMPTY — do NOT enter `public`)*
   - **Framework Preset:** `Other`
   - **Build Command:** *(leave empty)*
   - **Install Command:** *(leave empty)*
   - **Output Directory:** `public`
3. Under **Settings → Environment Variables**, add every key listed in `.env.vercel.example` (never commit real secrets).
4. Run `/supabase/schema.sql` once in your **Supabase SQL Editor**, then create/promote the owner account (`dasguptakoushik682@gmail.com`) as `SUPER_ADMIN`.
5. Go to **Deployments → ⋯ → Redeploy**.
6. Confirm your production domain (`srijon2002.vercel.app` or custom domain) under **Settings → Domains** points to this project.

## Web & Backend Structure
- `vercel.json` — Zero-build config (`outputDirectory: "public"`), `/api/:path*` pass-through, security headers, and SPA catch-all rewrite for all nested portal routes (`/admin/*`, `/student/*`, `/staff-management`)
- `.env.vercel.example` — Template listing all 21 server-side Vercel environment variables across 7 integration groups
- `supabase/schema.sql` — 41-table PostgreSQL + Row-Level Security schema covering `membership_plans` (`BASIC` ₹599/mo, `STANDARD` ₹999/mo, `NOBEL` ₹1,999/mo, `SUPREME` ₹9,999 one-time), staff roles & permissions, courses/modules/lessons/resources, coupons, payments, `webhook_events` idempotency, private-by-default videos & songs, live classes up to 2,000 configurable seats with atomic `book_live_class_seat()`, WhatsApp opt-ins, email notifications, and community chat
- `api/config-status.js` — Safe GET endpoint reporting only boolean integration readiness (including `cloudflareStream` and `email.fromConfigured`; never exposes secrets)
- `api/public-config.js` — Safe GET endpoint returning ONLY `supabaseConfigured`, `supabaseUrl`, and `supabaseAnonKey` (never `SUPABASE_SERVICE_ROLE_KEY`)
- `api/validate-coupon.js` — Server-side coupon validation (percentage/fixed, tier eligibility, date window, usage limits)
- `api/create-checkout.js` — Server-verified checkout order creation (Razorpay order or guarded 100% coupon redemption)
- `api/webhooks/razorpay.js` — HMAC-SHA256 `timingSafeEqual` webhook verification with `webhook_events` idempotency deduplication
- `api/zoom/create-meeting.js` — Zoom Server-to-Server OAuth token exchange & meeting creation (`503` when unconfigured)
- `api/whatsapp/send.js` — Official Meta WhatsApp Business Cloud API template sender enforcing `optedIn === true` (`503` when unconfigured)
- `api/media/stream-upload.js` — Cloudflare Stream direct creator upload URL generator with `requireSignedURLs: true` (`503` when unconfigured)
- `api/email/send-invite.js` — Transactional Resend email API sender for staff invites & notifications (`503` when unconfigured)
- `public/index.html` — Responsive SPA shell with Student & Admin portals, 19-section Admin Console, `THE MUSIC STUDIO`, Practice Studio, Live Classes, Courses, Memberships, Portfolio, Contact, and Student Dashboard
- `public/styles.css` — Black & purple neon glassmorphism design system with reduced-motion support
- `public/supabaseClient.js` — Dynamic ES-module Supabase Auth client loading runtime config from `/api/public-config` (zero hardcoded keys in `/public/`)
- `public/portals.js` — Separate Admin/Student/Teacher portal flows wired to Supabase Auth with server-verified role routing, Staff Management, Video Approvals, Student Management, Community Chat moderation, and Coupon Management
- `public/avatars.js` — Preset music/guitar avatars and safe gallery upload rendering
- `public/chords.js` — Verified 54-chord library (Major, Minor, 7th, Maj7, Min7, Sus, Power, Barre, Dim/Aug, Extended)
- `public/audio.js` — Lookahead Web Audio metronome (`4/4`, `3/4`, `2/4`, `6/8`, `12/8`, custom `N/D`, compound pulse mode), chord strummer, and reference tuner
- `public/mediaStore.js` — Local IndexedDB storage helper for private draft videos (max 250 MB) and audio recordings (max 50 MB)
- `public/data.js` — App constants, pricing, permissions, route aliases, curriculum, FAQs, and default state
- `public/app.js` — History API routing across all routes, Admin Console, recording studios, publishing pipeline, checkout coupon modal, and safe rendering
- `public/404.html` — Fallback redirect page
- `public/robots.txt` — Search indexing rules
- `public/assets/` — Guitar photography & brand icon

## Production & Credential Boundaries
Client-side UI features work immediately without credentials (routing, 54 chords, Web Audio metronome & tuner, stopwatch, private local browser drafts in IndexedDB, course progress preview). All serverless endpoints honestly return `503` until real credentials are configured in Vercel:
- **Supabase Auth, PostgreSQL, Storage & Realtime** (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`)
- **Razorpay** (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) — configure webhook URL to `/api/webhooks/razorpay`
- **Cloudflare Stream** (`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`) — signed private course video playback
- **Zoom Server-to-Server OAuth** (`ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`) — Option A live classes
- **Scalable Live Streaming Provider** (`LIVE_STREAM_PROVIDER`, `LIVE_STREAM_API_KEY`, `LIVE_STREAM_API_SECRET`, `LIVE_STREAM_VERIFIED_CAPACITY`) — Option B in-app broadcasts (load-test before 2,000 concurrent viewers)
- **Official WhatsApp Business Cloud API** (`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_REMINDER`, `WHATSAPP_TEMPLATE_LIVE_START`)
- **Transactional Email (Resend)** (`EMAIL_API_KEY`, `EMAIL_FROM`)
