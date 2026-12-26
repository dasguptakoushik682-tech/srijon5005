-- =====================================================================
-- GUITARVERSE ACADEMY — Production PostgreSQL Schema (Supabase)
-- Security-hardened, idempotent, safe to re-run on staging/production.
--
-- Preserves all 41 tables, existing Vercel API contracts, and exact plans:
--   BASIC:    ₹599/month   (recorded Beginner access)
--   STANDARD: ₹999/month   (recorded Beginner -> Intermediate access)
--   NOBEL:    ₹1,999/month (2 live classes/week + exclusive community)
--   SUPREME:  ₹9,999 one-time (lifetime recorded + 3 live classes/week
--                              while live entitlement is active + community)
--
-- SAFE MIGRATION INSTRUCTIONS (NEW SUPABASE PROJECT):
--   1. Open Supabase Dashboard -> SQL Editor -> New Query.
--   2. Paste and execute this entire file once (safe to re-run).
--   3. Create Storage buckets (all PRIVATE, serve via short-lived signed URLs):
--        - avatars          (max 5 MB; image/jpeg, image/png, image/webp)
--        - course-resources (max 50 MB; pdf, zip, audio/mpeg, etc.)
--        - video-drafts     (if using SUPABASE_STORAGE fallback; prefer Cloudflare Stream)
--        - songs            (audio/mpeg, audio/wav, video/mp4)
--   4. Sign up or invite the owner account (`dasguptakoushik682@gmail.com`)
--      via Supabase Auth, then run the ONE-TIME SUPER_ADMIN bootstrap SQL
--      documented at the bottom of this file (replace <OWNER_AUTH_USER_UUID>).
--   5. Set all 21 keys from `.env.vercel.example` in Vercel Environment Variables
--      and point Razorpay webhooks to `/api/webhooks/razorpay`.
--   6. Test all staging scenarios (RLS isolation, tier expiry, live booking,
--      coupon 100% guard, community moderation) BEFORE going live.
--
-- SECURITY DESIGN:
--   - All SECURITY DEFINER functions use `SET search_path = ''`, explicit
--     schema qualification, caller identity checks, and strict EXECUTE grants.
--   - `public.staff_accounts` is the SINGLE authoritative source of truth for
--     SUPER_ADMIN, ADMIN, and TEACHER privileges (`status = 'ACTIVE'` required).
--     `admin_roles` and `user_roles` are synchronized mirrors only.
--   - `get_active_tier()` returns 'NONE' (never 'BASIC') when unpaid/expired/suspended.
--   - `one_time_purchases` + `membership_entitlements` + `subscriptions` are
--     unified so lifetime SUPREME recorded access persists independently of
--     configurable live-class entitlement expiry.
--   - Paid video metadata (`storage_path`, `provider_asset_id`) and downloadable
--     resources are gated behind verified course/tier entitlement.
--   - Coupons cannot be scraped publicly or escalated to 100%/zero-cost by
--     non-SUPER_ADMIN users (both PERCENTAGE and FIXED discounts validated).
-- =====================================================================

create extension if not exists "pgcrypto";

-- =====================================================================
-- SECTION 1: ALL 41 TABLES (Ordered strictly by FK dependency)
-- =====================================================================

-- 1. Membership Plans (Exact 4 tiers — BASIC ₹599/month)
create table if not exists public.membership_plans (
  id text primary key check (id in ('BASIC', 'STANDARD', 'NOBEL', 'SUPREME')),
  display_name text not null,
  price_inr integer not null,
  billing_interval text not null check (billing_interval in ('MONTH', 'ONE_TIME')),
  level_label text not null,
  live_classes_per_week integer not null default 0 check (live_classes_per_week between 0 and 14),
  lifetime_recorded_access boolean not null default false,
  supreme_live_access_note text,
  community_access boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.membership_plans
  (id, display_name, price_inr, billing_interval, level_label, live_classes_per_week, lifetime_recorded_access, supreme_live_access_note, community_access)
values
  ('BASIC', 'BASIC', 599, 'MONTH', 'Beginner', 0, false, null, false),
  ('STANDARD', 'STANDARD', 999, 'MONTH', 'Beginner to Intermediate', 0, false, null, false),
  ('NOBEL', 'NOBEL', 1999, 'MONTH', 'Intermediate to Advanced', 2, false, null, true),
  ('SUPREME', 'SUPREME', 9999, 'ONE_TIME', 'Advanced to Professional', 3, true, 'Live-class access duration to be confirmed', true)
on conflict (id) do update set
  display_name = excluded.display_name,
  price_inr = excluded.price_inr,
  billing_interval = excluded.billing_interval,
  level_label = excluded.level_label,
  live_classes_per_week = excluded.live_classes_per_week,
  lifetime_recorded_access = excluded.lifetime_recorded_access,
  supreme_live_access_note = excluded.supreme_live_access_note,
  community_access = excluded.community_access,
  updated_at = now();

-- 2. User Profiles & Avatars
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Guitarist' check (char_length(display_name) between 1 and 80),
  username text unique check (username is null or (char_length(username) between 3 and 32 and username ~ '^[a-zA-Z0-9_]+$')),
  email text check (email is null or char_length(email) <= 160),
  bio text default '' check (char_length(bio) <= 400),
  skill_level text not null default 'BEGINNER' check (skill_level in ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO')),
  practice_goal_minutes integer not null default 180 check (practice_goal_minutes between 10 and 4200),
  avatar_type text not null default 'DEFAULT' check (avatar_type in ('DEFAULT', 'PRESET', 'UPLOAD')),
  avatar_preset_id text default 'default_pick',
  avatar_photo_path text,
  account_status text not null default 'ACTIVE' check (account_status in ('ACTIVE', 'SUSPENDED')),
  community_notifications_muted boolean not null default false,
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3–7. Role Mirrors, Permissions & Authoritative Staff Accounts
-- IMPORTANT: `public.staff_accounts` is the SINGLE source of truth for
-- privileged roles (SUPER_ADMIN, ADMIN, TEACHER). `admin_roles` and
-- `user_roles` are maintained automatically via trigger from `staff_accounts`.
create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'ADMIN' check (role in ('SUPER_ADMIN', 'ADMIN')),
  created_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'STUDENT' check (role in ('SUPER_ADMIN', 'ADMIN', 'TEACHER', 'STUDENT')),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.permission_definitions (
  key text primary key,
  label text not null,
  category text not null
);

insert into public.permission_definitions (key, label, category) values
  ('view_students', 'View Students', 'Students'),
  ('manage_students', 'Manage Students', 'Students'),
  ('view_courses', 'View Courses', 'Courses'),
  ('create_courses', 'Create Courses', 'Courses'),
  ('edit_courses', 'Edit Courses', 'Courses'),
  ('delete_courses', 'Delete Courses', 'Courses'),
  ('upload_videos', 'Upload Videos', 'Media'),
  ('publish_videos', 'Publish Videos', 'Media'),
  ('delete_videos', 'Delete Videos', 'Media'),
  ('record_songs', 'Record Songs', 'Music Studio'),
  ('publish_songs', 'Publish Songs', 'Music Studio'),
  ('schedule_live_classes', 'Schedule Live Classes', 'Live'),
  ('start_live_classes', 'Start Live Classes', 'Live'),
  ('manage_zoom_meetings', 'Manage Zoom Meetings', 'Live'),
  ('send_whatsapp_notifications', 'Send WhatsApp Notifications', 'Communications'),
  ('moderate_community_chat', 'Moderate Community Chat', 'Community'),
  ('view_reports', 'View Reports', 'Operations'),
  ('manage_coupons', 'Manage Coupons', 'Commerce'),
  ('view_payments', 'View Payments', 'Commerce')
on conflict (key) do update set label = excluded.label, category = excluded.category;

create table if not exists public.staff_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 80),
  email text not null unique,
  role text not null check (role in ('SUPER_ADMIN', 'ADMIN', 'TEACHER')),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'SUSPENDED', 'REMOVED')),
  permissions text[] not null default array[]::text[],
  invited_by uuid references auth.users(id),
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  full_name text not null check (char_length(full_name) between 1 and 80),
  role text not null check (role in ('ADMIN', 'TEACHER')),
  assigned_course_ids text[] not null default array[]::text[],
  permissions text[] not null default array[]::text[],
  token_hash text not null unique,
  status text not null default 'PENDING' check (status in ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED')),
  expires_at timestamptz not null,
  invited_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists idx_staff_invitations_email on public.staff_invitations (lower(email));
create index if not exists idx_staff_invitations_status on public.staff_invitations (status, expires_at);

-- 8–13. Billing, Subscriptions, One-Time Purchases, Entitlements & Coupons
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.membership_plans(id),
  status text not null check (status in ('ACTIVE', 'PENDING', 'PAST_DUE', 'CANCELLED', 'EXPIRED')),
  provider_subscription_id text unique,
  grandfathered_price_inr integer,
  current_period_end timestamptz,
  live_access_expires_at timestamptz,
  community_access_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_user_status on public.subscriptions (user_id, status);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.membership_plans(id),
  amount_inr integer not null check (amount_inr >= 0),
  status text not null check (status in ('CREATED', 'VERIFIED', 'FAILED', 'REFUNDED')),
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  coupon_code text,
  webhook_event_id text unique,
  created_at timestamptz not null default now()
);

create index if not exists idx_payments_user_status on public.payments (user_id, status);

create table if not exists public.membership_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tier text not null references public.membership_plans(id) default 'BASIC',
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'EXPIRED', 'SUSPENDED')),
  live_classes_per_week integer not null default 0 check (live_classes_per_week between 0 and 14),
  community_access boolean not null default false,
  lifetime_recorded_access boolean not null default false,
  live_access_expires_at timestamptz,
  community_access_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.membership_entitlements
  add column if not exists community_access_expires_at timestamptz;

create index if not exists idx_entitlements_tier_status on public.membership_entitlements (tier, status);

create table if not exists public.one_time_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.membership_plans(id),
  payment_id uuid references public.payments(id) on delete set null,
  coupon_code text,
  amount_inr integer not null check (amount_inr >= 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'REFUNDED', 'REVOKED')),
  purchased_at timestamptz not null default now(),
  unique (user_id, plan_id)
);

-- Ensure column exists on pre-existing databases before indexing/policy creation
alter table public.one_time_purchases
  add column if not exists status text not null default 'ACTIVE';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'one_time_purchases_status_check'
      and conrelid = 'public.one_time_purchases'::regclass
  ) then
    alter table public.one_time_purchases
      add constraint one_time_purchases_status_check
      check (status in ('ACTIVE', 'REFUNDED', 'REVOKED'));
  end if;
end $$;

create index if not exists idx_one_time_purchases_user_status on public.one_time_purchases (user_id, plan_id, status);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 3 and 32 and code ~ '^[A-Z0-9_-]+$'),
  description text not null default '',
  discount_type text not null check (discount_type in ('PERCENTAGE', 'FIXED')),
  discount_value integer not null check (discount_value >= 1),
  applicable_tiers text[] not null default array['BASIC', 'STANDARD', 'NOBEL', 'SUPREME'],
  starts_at timestamptz,
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses >= 1),
  uses_per_student integer not null default 1 check (uses_per_student >= 1),
  used_count integer not null default 0 check (used_count >= 0),
  subscription_duration text not null default 'FIRST_CYCLE' check (subscription_duration in ('FIRST_CYCLE', 'FIXED_CYCLES', 'ALL_CYCLES')),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

-- Idempotent strict bounds for PERCENTAGE (1..100) and FIXED (1..9999) coupons
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'coupons_discount_bounds_check'
      and conrelid = 'public.coupons'::regclass
  ) then
    alter table public.coupons
      add constraint coupons_discount_bounds_check check (
        (discount_type = 'PERCENTAGE' and discount_value between 1 and 100)
        or (discount_type = 'FIXED' and discount_value between 1 and 9999)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'coupons_date_window_check'
      and conrelid = 'public.coupons'::regclass
  ) then
    alter table public.coupons
      add constraint coupons_date_window_check check (
        starts_at is null or expires_at is null or expires_at > starts_at
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'coupons_tiers_nonempty_check'
      and conrelid = 'public.coupons'::regclass
  ) then
    alter table public.coupons
      add constraint coupons_tiers_nonempty_check check (
        cardinality(applicable_tiers) >= 1
      );
  end if;
end $$;

create table if not exists public.coupon_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.membership_plans(id),
  redeemed_at timestamptz not null default now(),
  unique (coupon_id, user_id)
);

-- 14–19. Courses, Teacher Assignments, Modules, Lessons, Resources & Enrollments
create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 140),
  description text not null,
  category text not null check (category in ('ACOUSTIC', 'ELECTRIC', 'LEAD', 'THEORY')),
  difficulty text not null check (difficulty in ('BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PRO')),
  required_tier text not null references public.membership_plans(id),
  duration_label text not null default '0h 00m',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.teacher_course_assignments (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  assigned_by uuid not null references auth.users(id),
  assigned_at timestamptz not null default now(),
  unique (teacher_id, course_id)
);

create table if not exists public.course_modules (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  title text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  module_id uuid references public.course_modules(id) on delete set null,
  title text not null,
  duration_label text not null default '00:00',
  is_free_preview boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.downloadable_resources (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  title text not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.course_enrollments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  source text not null default 'MEMBERSHIP' check (source in ('DIRECT', 'MEMBERSHIP', 'ADMIN_GRANT', 'COUPON')),
  enrolled_at timestamptz not null default now(),
  unique (user_id, course_id)
);

create index if not exists idx_course_enrollments_user_course on public.course_enrollments (user_id, course_id);

-- 20–22. Video Recordings, Approval Requests & Recorded Songs Library
create table if not exists public.video_recordings (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses(id) on delete set null,
  title text not null,
  description text default '',
  required_tier text not null references public.membership_plans(id) default 'BASIC',
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  source_type text not null check (source_type in ('CAMERA', 'GALLERY')),
  playback_provider text not null default 'CLOUDFLARE_STREAM' check (playback_provider in ('CLOUDFLARE_STREAM', 'SUPABASE_STORAGE')),
  provider_asset_id text,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'UPLOADING', 'PROCESSING', 'READY', 'PENDING_APPROVAL', 'PUBLISHED', 'UNPUBLISHED', 'REJECTED', 'FAILED')),
  published_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_video_recordings_course_status on public.video_recordings (course_id, status, required_tier);

create table if not exists public.video_approval_requests (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.video_recordings(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  submitted_by uuid not null references auth.users(id),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by uuid references auth.users(id),
  review_note text default '',
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist_name text not null,
  cover_url text,
  storage_path text not null,
  duration_seconds integer not null default 0,
  media_kind text not null default 'AUDIO' check (media_kind in ('AUDIO', 'VIDEO_PERFORMANCE')),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'PUBLISHED', 'UNPUBLISHED')),
  published_at timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 23–27. Live Classes, Zoom, Streaming, Reservations & Attendance
create table if not exists public.live_classes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text default '',
  instructor text not null,
  scheduled_at timestamptz not null,
  duration_minutes integer not null default 60 check (duration_minutes between 15 and 240),
  timezone text not null default 'Asia/Kolkata',
  eligible_tiers text[] not null default array['NOBEL', 'SUPREME'],
  provider text not null check (provider in ('ZOOM', 'IN_APP')),
  max_participants integer not null default 200 check (max_participants between 1 and 2000),
  status text not null default 'SCHEDULED' check (status in ('SCHEDULED', 'BOOKING_OPEN', 'LIVE', 'COMPLETED', 'CANCELLED')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.zoom_meetings (
  class_id uuid primary key references public.live_classes(id) on delete cascade,
  zoom_meeting_id text,
  join_url_encrypted text,
  start_url_encrypted text,
  verified_plan_capacity integer,
  updated_at timestamptz not null default now()
);

create table if not exists public.streaming_sessions (
  class_id uuid primary key references public.live_classes(id) on delete cascade,
  provider_name text not null,
  channel_id text,
  playback_id text,
  verified_viewer_limit integer,
  started_at timestamptz,
  ended_at timestamptz
);

create table if not exists public.class_reservations (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.live_classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('RESERVED', 'WAITLISTED', 'CANCELLED')),
  created_at timestamptz not null default now(),
  unique (class_id, user_id)
);

create index if not exists idx_class_reservations_class_status on public.class_reservations (class_id, status);
create index if not exists idx_class_reservations_user_created on public.class_reservations (user_id, created_at desc);

create table if not exists public.live_class_attendance (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.live_classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  attended boolean not null default false,
  joined_at timestamptz,
  duration_minutes integer default 0,
  unique (class_id, user_id)
);

-- 28–31. Exclusive Community Chat, Mutes, Reports & Reads
create table if not exists public.community_mutes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  muted_until timestamptz,
  removed_from_chat boolean not null default false,
  reason text default '',
  moderated_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.community_messages (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  sender_badge text not null default 'NOBEL' check (sender_badge in ('NOBEL', 'SUPREME', 'TEACHER', 'ADMIN', 'SUPER_ADMIN')),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  reply_to_id uuid references public.community_messages(id) on delete set null,
  is_announcement boolean not null default false,
  is_pinned boolean not null default false,
  moderated_by uuid references auth.users(id) on delete set null,
  moderated_at timestamptz,
  moderation_reason text,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Ensure moderation metadata columns exist on pre-existing databases
alter table public.community_messages
  add column if not exists moderated_by uuid references auth.users(id) on delete set null,
  add column if not exists moderated_at timestamptz,
  add column if not exists moderation_reason text;

create index if not exists idx_community_messages_created_at
  on public.community_messages (created_at desc)
  where deleted_at is null;

create index if not exists idx_community_messages_pinned
  on public.community_messages (is_pinned, created_at desc)
  where deleted_at is null and (is_pinned = true or is_announcement = true);

create table if not exists public.community_reports (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.community_messages(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(trim(reason)) between 3 and 500),
  status text not null default 'OPEN' check (status in ('OPEN', 'REVIEWED', 'DISMISSED')),
  created_at timestamptz not null default now(),
  unique (message_id, reporter_id)
);

create table if not exists public.community_reads (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_read_at timestamptz not null default now()
);

-- 32–41. Audit Logs, WhatsApp, Practice, Progress, Inquiries, Webhooks, Settings & Email
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  action text not null,
  target_type text not null,
  target_id text,
  summary text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.whatsapp_opt_ins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  whatsapp_e164 text not null check (whatsapp_e164 ~ '^\+?[1-9][0-9]{9,14}$'),
  opted_in boolean not null default false,
  opted_in_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.notification_schedules (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.live_classes(id) on delete cascade,
  trigger_type text not null check (trigger_type in ('REMINDER', 'LIVE_START')),
  lead_minutes integer not null default 240 check (lead_minutes between 0 and 1440),
  enabled boolean not null default true,
  template_name text not null,
  unique (class_id, trigger_type)
);

create table if not exists public.notification_logs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid references public.notification_schedules(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  class_id uuid not null references public.live_classes(id) on delete cascade,
  trigger_type text not null,
  dedupe_key text unique not null,
  provider_message_id text,
  delivery_status text not null check (delivery_status in ('QUEUED', 'SENT', 'DELIVERED', 'FAILED')),
  error_reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  focus_area text not null,
  duration_seconds integer not null check (duration_seconds between 1 and 86400),
  bpm integer not null check (bpm between 40 and 240),
  notes text default '',
  created_at timestamptz not null default now()
);

create table if not exists public.lesson_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  completed boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);

create table if not exists public.contact_inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  email text not null check (char_length(trim(email)) between 3 and 160),
  subject text not null check (char_length(trim(subject)) between 1 and 160),
  message text not null check (char_length(trim(message)) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table if not exists public.webhook_events (
  event_id text primary key,
  provider text not null default 'RAZORPAY',
  event_type text not null,
  processed_at timestamptz not null default now()
);

create table if not exists public.website_settings (
  key text primary key,
  value text not null,
  is_public boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

alter table public.website_settings
  add column if not exists is_public boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'website_settings_no_public_secrets_check'
      and conrelid = 'public.website_settings'::regclass
  ) then
    alter table public.website_settings
      add constraint website_settings_no_public_secrets_check check (
        not is_public
        or key !~* '(secret|token|password|api_?key|service_?role|webhook|credential|private|smtp|zoom_client|razorpay_key_secret)'
      );
  end if;
end $$;

create table if not exists public.email_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_email text not null,
  template_type text not null,
  provider_message_id text,
  status text not null check (status in ('QUEUED', 'SENT', 'FAILED')),
  error_reason text,
  created_at timestamptz not null default now()
);

-- =====================================================================
-- SECTION 2: HARDENED AUTHORIZATION, ENTITLEMENT & RPC FUNCTIONS
-- All SECURITY DEFINER functions use `SET search_path = ''`, explicit
-- schema qualification, and caller identity verification.
-- =====================================================================

-- Non-definer helper: true only for Supabase `service_role` JWT or direct
-- SQL Editor admin session (never true for `anon` or `authenticated`).
create or replace function public.is_trusted_backend()
returns boolean
language sql stable
set search_path = ''
as $$
  select
    coalesce(auth.role(), '') = 'service_role'
    or (
      nullif(current_setting('request.jwt.claims', true), '') is null
      and session_user in ('postgres', 'supabase_admin')
    );
$$;

-- Helper: numeric rank for membership tiers ('NONE' = 0)
create or replace function public.tier_rank(p_tier text)
returns integer
language sql immutable
set search_path = ''
as $$
  select case upper(coalesce(p_tier, 'NONE'))
    when 'SUPREME' then 4
    when 'NOBEL' then 3
    when 'STANDARD' then 2
    when 'BASIC' then 1
    else 0
  end;
$$;

-- Helper: active account check (true if user exists and is not suspended)
create or replace function public.is_account_active(p_user_id uuid default auth.uid())
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select
    p_user_id is not null
    and (
      public.is_trusted_backend()
      or p_user_id = auth.uid()
      or exists (
        select 1 from public.staff_accounts sa
        where sa.user_id = auth.uid()
          and sa.status = 'ACTIVE'
          and sa.role in ('SUPER_ADMIN', 'ADMIN')
      )
    )
    and not exists (
      select 1 from public.profiles p
      where p.id = p_user_id and p.account_status <> 'ACTIVE'
    );
$$;

-- Single authoritative role lookup (staff_accounts ONLY for privileged roles).
-- Suspended or removed staff ALWAYS resolve to 'STUDENT' — never fall back
-- to `admin_roles` or `user_roles`.
create or replace function public.get_user_role(p_user_id uuid default auth.uid())
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
  v_role text;
begin
  if v_target is null then
    return 'STUDENT';
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to query another user role.' using errcode = '42501';
    end if;
  end if;

  -- Suspended profile cannot retain any elevated role
  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return 'STUDENT';
  end if;

  select sa.role into v_role
  from public.staff_accounts sa
  where sa.user_id = v_target and sa.status = 'ACTIVE';

  return coalesce(v_role, 'STUDENT');
end;
$$;

create or replace function public.is_super_admin(p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
begin
  if v_target is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to inspect another user role.' using errcode = '42501';
    end if;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.role = 'SUPER_ADMIN'
      and sa.status = 'ACTIVE'
  );
end;
$$;

create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
begin
  if v_target is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to inspect another user role.' using errcode = '42501';
    end if;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.role in ('SUPER_ADMIN', 'ADMIN')
      and sa.status = 'ACTIVE'
  );
end;
$$;

create or replace function public.is_active_staff(p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
begin
  if v_target is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to inspect another user staff status.' using errcode = '42501';
    end if;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.role in ('SUPER_ADMIN', 'ADMIN', 'TEACHER')
      and sa.status = 'ACTIVE'
  );
end;
$$;

create or replace function public.has_permission(p_perm text, p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
begin
  if v_target is null or p_perm is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to inspect another user permissions.' using errcode = '42501';
    end if;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.status = 'ACTIVE'
      and (
        sa.role = 'SUPER_ADMIN'
        or p_perm = any(sa.permissions)
      )
  );
end;
$$;

create or replace function public.is_teacher_assigned_to_course(p_course_id uuid, p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_caller uuid := auth.uid();
  v_caller_is_admin boolean := false;
begin
  if v_target is null or p_course_id is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from v_caller then
    select exists (
      select 1 from public.staff_accounts sa
      where sa.user_id = v_caller
        and sa.status = 'ACTIVE'
        and sa.role in ('SUPER_ADMIN', 'ADMIN')
        and not exists (select 1 from public.profiles p where p.id = v_caller and p.account_status <> 'ACTIVE')
    ) into v_caller_is_admin;
    if not v_caller_is_admin then
      raise exception 'Insufficient privileges to inspect another user course assignments.' using errcode = '42501';
    end if;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.status = 'ACTIVE'
      and sa.role in ('SUPER_ADMIN', 'ADMIN')
  ) or exists (
    select 1
    from public.teacher_course_assignments tca
    join public.staff_accounts sa on sa.user_id = tca.teacher_id
    where tca.teacher_id = v_target
      and tca.course_id = p_course_id
      and sa.status = 'ACTIVE'
      and sa.role = 'TEACHER'
  );
end;
$$;

-- Lifetime SUPREME recorded-course entitlement helper (independent of live expiry)
create or replace function public.has_lifetime_recorded_access(p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
begin
  if v_target is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user entitlement.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  return
    exists (
      select 1
      from public.one_time_purchases otp
      left join public.payments pay on pay.id = otp.payment_id
      where otp.user_id = v_target
        and otp.plan_id = 'SUPREME'
        and otp.status = 'ACTIVE'
        and (
          (otp.payment_id is not null and pay.status = 'VERIFIED')
          or (otp.amount_inr = 0 and otp.coupon_code is not null)
        )
    )
    or exists (
      select 1
      from public.membership_entitlements me
      where me.user_id = v_target
        and me.tier = 'SUPREME'
        and me.status = 'ACTIVE'
        and me.lifetime_recorded_access = true
    )
    or exists (
      select 1
      from public.subscriptions s
      where s.user_id = v_target
        and s.plan_id = 'SUPREME'
        and s.status = 'ACTIVE'
    );
end;
$$;

-- Active membership tier helper.
-- Returns 'NONE' (NEVER 'BASIC') when user is unauthenticated, suspended,
-- unpaid, or expired. Unifies subscriptions, membership_entitlements, and
-- verified one_time_purchases (lifetime SUPREME).
create or replace function public.get_active_tier(p_user_id uuid default auth.uid())
returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_tier text;
begin
  if v_target is null then
    return 'NONE';
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user membership tier.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return 'NONE';
  end if;

  select t.tier into v_tier
  from (
    -- 1. Active recurring or one-time subscriptions
    select s.plan_id as tier
    from public.subscriptions s
    join public.membership_plans mp on mp.id = s.plan_id
    where s.user_id = v_target
      and s.status = 'ACTIVE'
      and (
        s.plan_id = 'SUPREME'
        or s.current_period_end is null
        or s.current_period_end > now()
      )
    union all
    -- 2. Verified lifetime SUPREME one-time purchases
    select otp.plan_id as tier
    from public.one_time_purchases otp
    left join public.payments pay on pay.id = otp.payment_id
    where otp.user_id = v_target
      and otp.plan_id = 'SUPREME'
      and otp.status = 'ACTIVE'
      and (
        (otp.payment_id is not null and pay.status = 'VERIFIED')
        or (otp.amount_inr = 0 and otp.coupon_code is not null)
      )
    union all
    -- 3. Active server-managed entitlements
    select me.tier as tier
    from public.membership_entitlements me
    where me.user_id = v_target
      and me.status = 'ACTIVE'
      and (
        (me.tier = 'SUPREME' and me.lifetime_recorded_access = true)
        or (me.live_access_expires_at is not null and me.live_access_expires_at > now())
      )
  ) t
  order by public.tier_rank(t.tier) desc
  limit 1;

  return coalesce(v_tier, 'NONE');
end;
$$;

-- Active live-class entitlement helper (NOBEL: 2/wk, SUPREME: 3/wk while live access is active).
-- Returns weekly allowance (0 if ineligible or expired).
create or replace function public.get_live_class_weekly_allowance(p_user_id uuid default auth.uid())
returns integer
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_allowance integer := 0;
begin
  if v_target is null then
    return 0;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user live-class entitlement.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return 0;
  end if;

  select greatest(
    coalesce((
      select max(mp.live_classes_per_week)
      from public.subscriptions s
      join public.membership_plans mp on mp.id = s.plan_id
      where s.user_id = v_target
        and s.status = 'ACTIVE'
        and s.plan_id in ('NOBEL', 'SUPREME')
        and (s.plan_id = 'SUPREME' or s.current_period_end is null or s.current_period_end > now())
        and (s.live_access_expires_at is null or s.live_access_expires_at > now())
    ), 0),
    coalesce((
      select max(me.live_classes_per_week)
      from public.membership_entitlements me
      where me.user_id = v_target
        and me.status = 'ACTIVE'
        and me.tier in ('NOBEL', 'SUPREME')
        and (me.live_access_expires_at is null or me.live_access_expires_at > now())
    ), 0)
  ) into v_allowance;

  return coalesce(v_allowance, 0);
end;
$$;

-- Verified course access helper (gates paid video metadata & downloadable resources)
create or replace function public.has_course_access(p_course_id uuid, p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_required_tier text;
  v_published boolean;
  v_active_tier text;
begin
  if v_target is null or p_course_id is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user course access.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  -- Active admins or assigned teachers always have access to their courses
  if public.is_teacher_assigned_to_course(p_course_id, v_target) then
    return true;
  end if;

  select c.required_tier, c.published into v_required_tier, v_published
  from public.courses c
  where c.id = p_course_id;

  if v_published is distinct from true then
    return false;
  end if;

  -- Explicit direct/admin/coupon course grant (non-expired membership check for MEMBERSHIP source)
  if exists (
    select 1 from public.course_enrollments ce
    where ce.user_id = v_target
      and ce.course_id = p_course_id
      and (
        ce.source in ('DIRECT', 'ADMIN_GRANT', 'COUPON')
        or (ce.source = 'MEMBERSHIP' and public.tier_rank(public.get_active_tier(v_target)) >= public.tier_rank(v_required_tier))
      )
  ) then
    return true;
  end if;

  -- Active tier or lifetime SUPREME recorded-course access
  v_active_tier := public.get_active_tier(v_target);
  if v_active_tier <> 'NONE' and public.tier_rank(v_active_tier) >= public.tier_rank(v_required_tier) then
    return true;
  end if;

  return public.has_lifetime_recorded_access(v_target);
end;
$$;

-- Verified video access helper (prevents bypassing paid videos via metadata queries)
create or replace function public.has_video_access(p_video_id uuid, p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
  v_course_id uuid;
  v_required_tier text;
  v_status text;
  v_created_by uuid;
  v_active_tier text;
begin
  if v_target is null or p_video_id is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user video access.' using errcode = '42501';
  end if;

  select vr.course_id, vr.required_tier, vr.status, vr.created_by
    into v_course_id, v_required_tier, v_status, v_created_by
  from public.video_recordings vr
  where vr.id = p_video_id;

  if v_status is null then
    return false;
  end if;

  if public.is_admin(v_target) then
    return true;
  end if;

  if v_created_by = v_target and public.is_active_staff(v_target) then
    return true;
  end if;

  if v_course_id is not null and public.is_teacher_assigned_to_course(v_course_id, v_target) then
    return true;
  end if;

  if v_status <> 'PUBLISHED' then
    return false;
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  if v_course_id is not null and public.has_course_access(v_course_id, v_target) then
    return true;
  end if;

  v_active_tier := public.get_active_tier(v_target);
  return v_active_tier <> 'NONE'
    and public.tier_rank(v_active_tier) >= public.tier_rank(v_required_tier);
end;
$$;

-- Exclusive community access helper (NOBEL active, SUPREME active entitlement, or active authorized staff).
-- Users marked `removed_from_chat = true` or suspended are strictly denied.
create or replace function public.has_community_access(p_user_id uuid default auth.uid())
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_target uuid := coalesce(p_user_id, auth.uid());
begin
  if v_target is null then
    return false;
  end if;

  if not public.is_trusted_backend() and v_target is distinct from auth.uid() and not public.is_admin(auth.uid()) then
    raise exception 'Insufficient privileges to inspect another user community access.' using errcode = '42501';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_target and p.account_status <> 'ACTIVE') then
    return false;
  end if;

  -- Active staff (SUPER_ADMIN, ADMIN, TEACHER, or community moderator)
  if exists (
    select 1 from public.staff_accounts sa
    where sa.user_id = v_target
      and sa.status = 'ACTIVE'
      and (sa.role in ('SUPER_ADMIN', 'ADMIN', 'TEACHER') or 'moderate_community_chat' = any(sa.permissions))
  ) then
    return true;
  end if;

  -- Explicitly removed members lose access immediately
  if exists (
    select 1 from public.community_mutes m
    where m.user_id = v_target and m.removed_from_chat = true
  ) then
    return false;
  end if;

  return
    exists (
      select 1
      from public.subscriptions s
      where s.user_id = v_target
        and s.status = 'ACTIVE'
        and (
          (s.plan_id = 'NOBEL'
            and (s.current_period_end is null or s.current_period_end > now())
            and (s.community_access_expires_at is null or s.community_access_expires_at > now()))
          or
          (s.plan_id = 'SUPREME'
            and (s.community_access_expires_at is null or s.community_access_expires_at > now()))
        )
    )
    or exists (
      select 1
      from public.membership_entitlements me
      where me.user_id = v_target
        and me.status = 'ACTIVE'
        and me.tier in ('NOBEL', 'SUPREME')
        and me.community_access = true
        and (me.community_access_expires_at is null or me.community_access_expires_at > now())
    );
end;
$$;

-- Helper: checks if a coupon configuration results in a 100% / zero-cost
-- discount for ANY applicable membership tier (PERCENTAGE >= 100 OR FIXED >= plan price).
create or replace function public.coupon_creates_zero_cost(
  p_discount_type text,
  p_discount_value integer,
  p_applicable_tiers text[]
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when upper(coalesce(p_discount_type, '')) = 'PERCENTAGE' and coalesce(p_discount_value, 0) >= 100 then true
    when upper(coalesce(p_discount_type, '')) = 'FIXED' and exists (
      select 1
      from public.membership_plans mp
      where ('ALL' = any(coalesce(p_applicable_tiers, array[]::text[]))
             or mp.id = any(coalesce(p_applicable_tiers, array[]::text[])))
        and coalesce(p_discount_value, 0) >= mp.price_inr
    ) then true
    else false
  end;
$$;

-- Atomic, eligibility-verified live class booking RPC (uses auth.uid() ONLY)
create or replace function public.book_live_class_seat(p_class_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_max integer;
  v_current integer;
  v_status text;
  v_scheduled_at timestamptz;
  v_duration_minutes integer;
  v_eligible_tiers text[];
  v_active_tier text;
  v_weekly_allowance integer;
  v_weekly_booked integer;
  v_existing_status text;
  v_is_staff boolean;
  v_result text;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  if exists (select 1 from public.profiles p where p.id = v_uid and p.account_status <> 'ACTIVE') then
    raise exception 'Your account is suspended and cannot book live classes.' using errcode = '42501';
  end if;

  -- Serialize concurrent bookings per user so weekly quotas cannot be bypassed in parallel
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_uid::text || ':live_book', 0));

  -- Lock the live class row to prevent race-condition overselling
  select lc.max_participants, lc.status, lc.scheduled_at, lc.duration_minutes, lc.eligible_tiers
    into v_max, v_status, v_scheduled_at, v_duration_minutes, v_eligible_tiers
  from public.live_classes lc
  where lc.id = p_class_id
  for update;

  if v_max is null then
    raise exception 'Live class not found.' using errcode = 'P0002';
  end if;

  if v_status not in ('SCHEDULED', 'BOOKING_OPEN', 'LIVE') then
    raise exception 'This live class is not open for booking.' using errcode = '22023';
  end if;

  if (v_scheduled_at + make_interval(mins => v_duration_minutes)) <= now() then
    raise exception 'This live class has already ended.' using errcode = '22023';
  end if;

  -- Return idempotently if already reserved
  select cr.status into v_existing_status
  from public.class_reservations cr
  where cr.class_id = p_class_id and cr.user_id = v_uid;

  if v_existing_status = 'RESERVED' then
    return 'RESERVED';
  end if;

  v_is_staff := public.is_active_staff(v_uid);
  if not v_is_staff then
    v_active_tier := public.get_active_tier(v_uid);
    if v_active_tier = 'NONE' or not (v_active_tier = any(coalesce(v_eligible_tiers, array['NOBEL', 'SUPREME']))) then
      raise exception 'Your current membership tier (%) is not eligible for this live class.', v_active_tier using errcode = '42501';
    end if;

    v_weekly_allowance := public.get_live_class_weekly_allowance(v_uid);
    if v_weekly_allowance <= 0 then
      raise exception 'An active NOBEL or SUPREME live-class entitlement is required to book.' using errcode = '42501';
    end if;

    -- Count active reservations in the same ISO week as this class
    select count(*) into v_weekly_booked
    from public.class_reservations cr
    join public.live_classes lc on lc.id = cr.class_id
    where cr.user_id = v_uid
      and cr.status = 'RESERVED'
      and cr.class_id <> p_class_id
      and lc.status in ('SCHEDULED', 'BOOKING_OPEN', 'LIVE')
      and date_trunc('week', lc.scheduled_at) = date_trunc('week', v_scheduled_at);

    if v_weekly_booked >= v_weekly_allowance then
      raise exception 'Weekly live-class limit reached (% of % allowed).', v_weekly_booked, v_weekly_allowance using errcode = '22023';
    end if;
  end if;

  select count(*) into v_current
  from public.class_reservations cr
  where cr.class_id = p_class_id and cr.status = 'RESERVED';

  v_result := case when v_current < v_max then 'RESERVED' else 'WAITLISTED' end;

  insert into public.class_reservations (class_id, user_id, status)
  values (p_class_id, v_uid, v_result)
  on conflict (class_id, user_id) do update set status = excluded.status;

  return v_result;
end;
$$;

-- Safe self-cancellation RPC (uses auth.uid() ONLY)
create or replace function public.cancel_live_class_seat(p_class_id uuid)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  update public.class_reservations
    set status = 'CANCELLED'
  where class_id = p_class_id
    and user_id = v_uid
    and status in ('RESERVED', 'WAITLISTED');

  if not found then
    raise exception 'No active reservation found for this class.' using errcode = 'P0002';
  end if;

  return 'CANCELLED';
end;
$$;

-- =====================================================================
-- SECTION 3: TRIGGERS & INTEGRITY GUARDS
-- =====================================================================

-- 3A. Protect final active SUPER_ADMIN from deletion, demotion, or suspension
create or replace function public.protect_last_super_admin()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_remaining integer;
begin
  if (tg_op = 'DELETE' and old.role = 'SUPER_ADMIN' and old.status = 'ACTIVE')
     or (tg_op = 'UPDATE' and old.role = 'SUPER_ADMIN' and old.status = 'ACTIVE' and (new.role <> 'SUPER_ADMIN' or new.status <> 'ACTIVE')) then
    select count(*) into v_remaining
      from public.staff_accounts
      where role = 'SUPER_ADMIN' and status = 'ACTIVE' and user_id <> old.user_id;
    if v_remaining = 0 then
      raise exception 'Cannot delete, demote, or suspend the final active SUPER_ADMIN account.';
    end if;
  end if;
  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

drop trigger if exists trg_protect_last_super_admin on public.staff_accounts;
create trigger trg_protect_last_super_admin
  before update or delete on public.staff_accounts
  for each row execute function public.protect_last_super_admin();

-- 3B. Keep legacy `admin_roles` & `user_roles` mirrors strictly synchronized
-- with authoritative `public.staff_accounts` so suspended/removed staff
-- can never retain privileges via another table.
create or replace function public.sync_staff_role_mirrors()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.admin_roles where user_id = old.user_id;
    insert into public.user_roles (user_id, role, updated_by, updated_at)
      values (old.user_id, 'STUDENT', auth.uid(), now())
      on conflict (user_id) do update set
        role = 'STUDENT',
        updated_by = auth.uid(),
        updated_at = now();
    return old;
  end if;

  if new.status = 'ACTIVE' then
    insert into public.user_roles (user_id, role, updated_by, updated_at)
      values (new.user_id, new.role, coalesce(auth.uid(), new.invited_by), now())
      on conflict (user_id) do update set
        role = excluded.role,
        updated_by = excluded.updated_by,
        updated_at = now();

    if new.role in ('SUPER_ADMIN', 'ADMIN') then
      insert into public.admin_roles (user_id, role)
        values (new.user_id, new.role)
        on conflict (user_id) do update set role = excluded.role;
    else
      delete from public.admin_roles where user_id = new.user_id;
    end if;
  else
    -- SUSPENDED or REMOVED immediately strips mirror admin privileges
    delete from public.admin_roles where user_id = new.user_id;
    insert into public.user_roles (user_id, role, updated_by, updated_at)
      values (new.user_id, 'STUDENT', auth.uid(), now())
      on conflict (user_id) do update set
        role = 'STUDENT',
        updated_by = auth.uid(),
        updated_at = now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_sync_staff_role_mirrors on public.staff_accounts;
create trigger trg_sync_staff_role_mirrors
  after insert or update or delete on public.staff_accounts
  for each row execute function public.sync_staff_role_mirrors();

-- 3C. Protect immutable profile columns (id, account_status, created_at)
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_trusted_backend() and not public.is_admin(auth.uid()) and not public.has_permission('manage_students', auth.uid()) then
    if new.id is distinct from old.id then
      raise exception 'Profile ID cannot be modified.' using errcode = '42501';
    end if;
    if new.account_status is distinct from old.account_status then
      raise exception 'Account status can only be modified by an administrator.' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'Profile creation timestamp cannot be modified.' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_update on public.profiles;
create trigger trg_guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 3D. Strict validation trigger for coupons (blocks non-SUPER_ADMIN 100% / zero-cost
-- coupons across BOTH PERCENTAGE and FIXED discounts and locks used_count/created_by)
create or replace function public.validate_coupon_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_tier text;
begin
  new.code := upper(trim(coalesce(new.code, '')));
  if new.code !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'Coupon code must be 3-32 characters (A-Z, 0-9, _, -).' using errcode = '22023';
  end if;

  if new.applicable_tiers is null or cardinality(new.applicable_tiers) = 0 then
    raise exception 'Select at least one applicable membership tier.' using errcode = '22023';
  end if;

  foreach v_tier in array new.applicable_tiers loop
    if v_tier not in ('ALL', 'BASIC', 'STANDARD', 'NOBEL', 'SUPREME') then
      raise exception 'Invalid tier (%) in applicable_tiers.', v_tier using errcode = '22023';
    end if;
  end loop;

  if new.discount_type = 'PERCENTAGE' and (new.discount_value < 1 or new.discount_value > 100) then
    raise exception 'Percentage discount must be between 1 and 100.' using errcode = '22023';
  end if;
  if new.discount_type = 'FIXED' and (new.discount_value < 1 or new.discount_value > 9999) then
    raise exception 'Fixed discount must be between ₹1 and ₹9,999.' using errcode = '22023';
  end if;

  if new.starts_at is not null and new.expires_at is not null and new.expires_at <= new.starts_at then
    raise exception 'Coupon expiration must be after start time.' using errcode = '22023';
  end if;

  if not public.is_trusted_backend() then
    if tg_op = 'INSERT' then
      new.used_count := 0;
      new.created_by := auth.uid();
    else
      if new.used_count is distinct from old.used_count then
        raise exception 'Coupon redemption counts are server-managed.' using errcode = '42501';
      end if;
      if new.created_by is distinct from old.created_by then
        raise exception 'Coupon creator cannot be reassigned.' using errcode = '42501';
      end if;
    end if;

    -- Block non-SUPER_ADMIN from creating OR escalating coupons into 100% / zero-cost
    if public.coupon_creates_zero_cost(new.discount_type, new.discount_value, new.applicable_tiers)
       and not public.is_super_admin(auth.uid()) then
      raise exception 'Only SUPER_ADMIN may create or modify 100%% / zero-cost coupons (percentage or fixed).' using errcode = '42501';
    end if;

    if tg_op = 'UPDATE'
       and public.coupon_creates_zero_cost(old.discount_type, old.discount_value, old.applicable_tiers)
       and not public.is_super_admin(auth.uid()) then
      raise exception 'Only SUPER_ADMIN may modify an existing 100%% / zero-cost coupon.' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_validate_coupon_rules on public.coupons;
create trigger trg_validate_coupon_rules
  before insert or update on public.coupons
  for each row execute function public.validate_coupon_rules();

-- 3E. Community messages INSERT trigger: stamps verified badge, enforces mute & rate limit
create or replace function public.enforce_community_message_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_role text;
  v_is_staff boolean;
  v_recent_count integer;
begin
  if public.is_trusted_backend() then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  v_role := public.get_user_role(v_uid);
  v_is_staff := v_role in ('SUPER_ADMIN', 'ADMIN', 'TEACHER');

  if not v_is_staff then
    if exists (
      select 1 from public.community_mutes m
      where m.user_id = v_uid
        and (m.removed_from_chat = true or m.muted_until is null or m.muted_until > now())
    ) then
      raise exception 'You are currently muted or removed from Guitarverse Community.' using errcode = '42501';
    end if;

    select count(*) into v_recent_count
      from public.community_messages cm
      where cm.sender_id = v_uid and cm.created_at > now() - interval '10 seconds';
    if v_recent_count >= 5 then
      raise exception 'Rate limit exceeded. Please wait a few seconds before sending again.' using errcode = '22023';
    end if;

    new.sender_badge := case
      when public.get_active_tier(v_uid) = 'SUPREME' then 'SUPREME'
      else 'NOBEL'
    end;
    new.is_announcement := false;
    new.is_pinned := false;
  else
    new.sender_badge := v_role;
    if v_role = 'TEACHER' then
      new.is_announcement := false;
      new.is_pinned := false;
    end if;
  end if;

  new.sender_id := v_uid;
  new.edited_at := null;
  new.deleted_at := null;
  new.moderated_by := null;
  new.moderated_at := null;
  new.moderation_reason := null;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_community_message_rules on public.community_messages;
create trigger trg_enforce_community_message_rules
  before insert on public.community_messages
  for each row execute function public.enforce_community_message_rules();

-- 3F. Community messages UPDATE trigger: strictly protects sender_id, sender_badge,
-- is_pinned, is_announcement, created_at, reply_to_id, and moderation metadata.
create or replace function public.enforce_community_message_update_rules()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_is_mod boolean;
begin
  if public.is_trusted_backend() then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  -- Immutable identity & timeline fields — NO client role may alter these
  if new.sender_id is distinct from old.sender_id
     or new.sender_badge is distinct from old.sender_badge
     or new.created_at is distinct from old.created_at
     or new.reply_to_id is distinct from old.reply_to_id then
    raise exception 'Protected message fields (sender_id, sender_badge, created_at, reply_to_id) cannot be modified.' using errcode = '42501';
  end if;

  v_is_admin := public.is_admin(v_uid);
  v_is_mod := v_is_admin or public.has_permission('moderate_community_chat', v_uid);

  if not v_is_mod then
    -- Regular member / non-moderator teacher edit path
    if new.is_pinned is distinct from old.is_pinned
       or new.is_announcement is distinct from old.is_announcement
       or new.deleted_at is distinct from old.deleted_at
       or new.moderated_by is distinct from old.moderated_by
       or new.moderated_at is distinct from old.moderated_at
       or new.moderation_reason is distinct from old.moderation_reason then
      raise exception 'Only moderators may pin, announce, soft-delete, or edit moderation metadata.' using errcode = '42501';
    end if;

    if old.sender_id is distinct from v_uid or old.deleted_at is not null then
      raise exception 'You can only edit your own active messages.' using errcode = '42501';
    end if;

    if old.created_at <= now() - interval '15 minutes' then
      raise exception 'Messages can only be edited within 15 minutes of posting.' using errcode = '42501';
    end if;

    if exists (
      select 1 from public.community_mutes m
      where m.user_id = v_uid
        and (m.removed_from_chat = true or m.muted_until is null or m.muted_until > now())
    ) then
      raise exception 'Muted or removed users cannot edit messages.' using errcode = '42501';
    end if;

    new.edited_at := now();
  else
    -- Only ADMIN / SUPER_ADMIN may pin or mark announcements
    if not v_is_admin and (
      new.is_pinned is distinct from old.is_pinned
      or new.is_announcement is distinct from old.is_announcement
    ) then
      raise exception 'Only ADMIN or SUPER_ADMIN may pin messages or mark announcements.' using errcode = '42501';
    end if;

    if new.body is distinct from old.body then
      if old.sender_id is distinct from v_uid then
        raise exception 'Moderators may soft-delete messages but cannot rewrite another user''s text.' using errcode = '42501';
      end if;
      new.edited_at := now();
    end if;

    if new.deleted_at is distinct from old.deleted_at
       or new.is_pinned is distinct from old.is_pinned
       or new.is_announcement is distinct from old.is_announcement
       or new.moderation_reason is distinct from old.moderation_reason then
      new.moderated_by := v_uid;
      new.moderated_at := now();
    else
      new.moderated_by := old.moderated_by;
      new.moderated_at := old.moderated_at;
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_community_message_update_rules on public.community_messages;
create trigger trg_enforce_community_message_update_rules
  before update on public.community_messages
  for each row execute function public.enforce_community_message_update_rules();

-- 3G. Guard `video_recordings` so teachers cannot self-publish without permission
create or replace function public.guard_video_recording_publish()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_can_publish boolean;
begin
  if public.is_trusted_backend() then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  v_can_publish := public.is_admin(v_uid) or public.has_permission('publish_videos', v_uid);

  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    if new.status = 'PUBLISHED' and not v_can_publish then
      raise exception 'Videos require approval or publish_videos permission before publishing.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and new.published_at is null then
      new.published_at := now();
    end if;
  else
    if new.created_by is distinct from old.created_by and not public.is_admin(v_uid) then
      raise exception 'Video creator cannot be changed.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and old.status is distinct from 'PUBLISHED' and not v_can_publish then
      raise exception 'Videos require approval or publish_videos permission before publishing.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and old.status is distinct from 'PUBLISHED' then
      new.published_at := now();
    end if;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_video_recording_publish on public.video_recordings;
create trigger trg_guard_video_recording_publish
  before insert or update on public.video_recordings
  for each row execute function public.guard_video_recording_publish();

-- 3H. Guard `songs` so teachers cannot self-publish without permission
create or replace function public.guard_song_publish()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_can_publish boolean;
begin
  if public.is_trusted_backend() then
    return new;
  end if;

  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '28000';
  end if;

  v_can_publish := public.is_admin(v_uid) or public.has_permission('publish_songs', v_uid);

  if tg_op = 'INSERT' then
    new.created_by := v_uid;
    if new.status = 'PUBLISHED' and not v_can_publish then
      raise exception 'Songs require publish_songs permission or admin approval.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and new.published_at is null then
      new.published_at := now();
    end if;
  else
    if new.created_by is distinct from old.created_by and not public.is_admin(v_uid) then
      raise exception 'Song creator cannot be changed.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and old.status is distinct from 'PUBLISHED' and not v_can_publish then
      raise exception 'Songs require publish_songs permission or admin approval.' using errcode = '42501';
    end if;
    if new.status = 'PUBLISHED' and old.status is distinct from 'PUBLISHED' then
      new.published_at := now();
    end if;
    new.updated_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_song_publish on public.songs;
create trigger trg_guard_song_publish
  before insert or update on public.songs
  for each row execute function public.guard_song_publish();

-- =====================================================================
-- SECTION 4: SAFE VIEWS & IDEMPOTENT REALTIME PUBLICATION
-- =====================================================================

-- Safe community member directory (NO email or private contact info exposed;
-- restricted strictly to active community members).
create or replace view public.community_member_directory as
  select p.id, p.display_name, p.username, p.avatar_type, p.avatar_preset_id, p.avatar_photo_path
  from public.profiles p
  where p.account_status = 'ACTIVE'
    and public.has_community_access(auth.uid());

-- Safe public video catalog (NO `storage_path` or `provider_asset_id` exposed!)
create or replace view public.public_video_catalog as
  select vr.id, vr.course_id, vr.title, vr.description, vr.required_tier, vr.published_at
  from public.video_recordings vr
  where vr.status = 'PUBLISHED';

revoke all on public.community_member_directory from public, anon;
grant select on public.community_member_directory to authenticated, service_role;

revoke all on public.public_video_catalog from public;
grant select on public.public_video_catalog to anon, authenticated, service_role;

-- Idempotent Realtime publication registration for community_messages
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'community_messages'
     ) then
    alter publication supabase_realtime add table public.community_messages;
  end if;
end $$;

-- =====================================================================
-- SECTION 5: FUNCTION EXECUTION PERMISSIONS (LEAST PRIVILEGE)
-- =====================================================================

-- Revoke PUBLIC & anon execution on all SECURITY DEFINER helpers & RPCs
revoke all on function public.is_trusted_backend() from public;
revoke all on function public.tier_rank(text) from public;
revoke all on function public.is_account_active(uuid) from public, anon;
revoke all on function public.get_user_role(uuid) from public, anon;
revoke all on function public.is_super_admin(uuid) from public, anon;
revoke all on function public.is_admin(uuid) from public, anon;
revoke all on function public.is_active_staff(uuid) from public, anon;
revoke all on function public.has_permission(text, uuid) from public, anon;
revoke all on function public.is_teacher_assigned_to_course(uuid, uuid) from public, anon;
revoke all on function public.has_lifetime_recorded_access(uuid) from public, anon;
revoke all on function public.get_active_tier(uuid) from public, anon;
revoke all on function public.get_live_class_weekly_allowance(uuid) from public, anon;
revoke all on function public.has_course_access(uuid, uuid) from public, anon;
revoke all on function public.has_video_access(uuid, uuid) from public, anon;
revoke all on function public.has_community_access(uuid) from public, anon;
revoke all on function public.coupon_creates_zero_cost(text, integer, text[]) from public, anon;
revoke all on function public.book_live_class_seat(uuid) from public, anon;
revoke all on function public.cancel_live_class_seat(uuid) from public, anon;

-- Trigger functions: strictly internal (never callable via RPC)
revoke all on function public.protect_last_super_admin() from public, anon, authenticated;
revoke all on function public.sync_staff_role_mirrors() from public, anon, authenticated;
revoke all on function public.guard_profile_update() from public, anon, authenticated;
revoke all on function public.validate_coupon_rules() from public, anon, authenticated;
revoke all on function public.enforce_community_message_rules() from public, anon, authenticated;
revoke all on function public.enforce_community_message_update_rules() from public, anon, authenticated;
revoke all on function public.guard_video_recording_publish() from public, anon, authenticated;
revoke all on function public.guard_song_publish() from public, anon, authenticated;

-- Grant execution strictly to roles that need them
grant execute on function public.is_trusted_backend() to anon, authenticated, service_role;
grant execute on function public.tier_rank(text) to anon, authenticated, service_role;
grant execute on function public.is_account_active(uuid) to authenticated, service_role;
grant execute on function public.get_user_role(uuid) to authenticated, service_role;
grant execute on function public.is_super_admin(uuid) to authenticated, service_role;
grant execute on function public.is_admin(uuid) to authenticated, service_role;
grant execute on function public.is_active_staff(uuid) to authenticated, service_role;
grant execute on function public.has_permission(text, uuid) to authenticated, service_role;
grant execute on function public.is_teacher_assigned_to_course(uuid, uuid) to authenticated, service_role;
grant execute on function public.has_lifetime_recorded_access(uuid) to authenticated, service_role;
grant execute on function public.get_active_tier(uuid) to authenticated, service_role;
grant execute on function public.get_live_class_weekly_allowance(uuid) to authenticated, service_role;
grant execute on function public.has_course_access(uuid, uuid) to authenticated, service_role;
grant execute on function public.has_video_access(uuid, uuid) to authenticated, service_role;
grant execute on function public.has_community_access(uuid) to authenticated, service_role;
grant execute on function public.coupon_creates_zero_cost(text, integer, text[]) to authenticated, service_role;
grant execute on function public.book_live_class_seat(uuid) to authenticated, service_role;
grant execute on function public.cancel_live_class_seat(uuid) to authenticated, service_role;

-- Audit log is strictly append-only for authenticated admins
revoke update, delete on public.admin_audit_logs from anon, authenticated;

-- =====================================================================
-- SECTION 6: ENABLE RLS ON ALL 41 TABLES
-- =====================================================================

alter table public.membership_plans enable row level security;
alter table public.profiles enable row level security;
alter table public.admin_roles enable row level security;
alter table public.user_roles enable row level security;
alter table public.permission_definitions enable row level security;
alter table public.staff_accounts enable row level security;
alter table public.staff_invitations enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.membership_entitlements enable row level security;
alter table public.one_time_purchases enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_redemptions enable row level security;
alter table public.courses enable row level security;
alter table public.teacher_course_assignments enable row level security;
alter table public.course_modules enable row level security;
alter table public.lessons enable row level security;
alter table public.downloadable_resources enable row level security;
alter table public.course_enrollments enable row level security;
alter table public.video_recordings enable row level security;
alter table public.video_approval_requests enable row level security;
alter table public.songs enable row level security;
alter table public.live_classes enable row level security;
alter table public.zoom_meetings enable row level security;
alter table public.streaming_sessions enable row level security;
alter table public.class_reservations enable row level security;
alter table public.live_class_attendance enable row level security;
alter table public.community_mutes enable row level security;
alter table public.community_messages enable row level security;
alter table public.community_reports enable row level security;
alter table public.community_reads enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.whatsapp_opt_ins enable row level security;
alter table public.notification_schedules enable row level security;
alter table public.notification_logs enable row level security;
alter table public.practice_sessions enable row level security;
alter table public.lesson_progress enable row level security;
alter table public.contact_inquiries enable row level security;
alter table public.webhook_events enable row level security;
alter table public.website_settings enable row level security;
alter table public.email_notifications enable row level security;

-- =====================================================================
-- SECTION 7: IDEMPOTENT ROW LEVEL SECURITY POLICIES (SELECT/INSERT/UPDATE/DELETE)
-- =====================================================================

-- --- membership_plans ---
drop policy if exists "plans_public_read" on public.membership_plans;
drop policy if exists "plans_admin_write" on public.membership_plans;
drop policy if exists "plans_super_insert" on public.membership_plans;
drop policy if exists "plans_super_update" on public.membership_plans;
drop policy if exists "plans_super_delete" on public.membership_plans;
create policy "plans_public_read" on public.membership_plans for select to anon, authenticated using (true);
create policy "plans_super_insert" on public.membership_plans for insert to authenticated with check (public.is_super_admin());
create policy "plans_super_update" on public.membership_plans for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy "plans_super_delete" on public.membership_plans for delete to authenticated using (public.is_super_admin());

-- --- profiles ---
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own_safe" on public.profiles;
drop policy if exists "profiles_admin_all" on public.profiles;
drop policy if exists "profiles_admin_update" on public.profiles;
drop policy if exists "profiles_super_delete" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles for select to authenticated
  using (auth.uid() = id or public.is_admin() or public.has_permission('view_students'));
create policy "profiles_insert_own" on public.profiles for insert to authenticated
  with check (auth.uid() = id and account_status = 'ACTIVE');
create policy "profiles_update_own_safe" on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);
create policy "profiles_admin_update" on public.profiles for update to authenticated
  using (public.is_admin() or public.has_permission('manage_students'))
  with check (public.is_admin() or public.has_permission('manage_students'));
create policy "profiles_super_delete" on public.profiles for delete to authenticated
  using (public.is_super_admin());

-- --- admin_roles (synced mirror; read own/super, write strictly SUPER_ADMIN via sync) ---
drop policy if exists "admin_roles_self_read" on public.admin_roles;
drop policy if exists "admin_roles_super_read" on public.admin_roles;
create policy "admin_roles_self_read" on public.admin_roles for select to authenticated
  using (auth.uid() = user_id or public.is_super_admin());

-- --- user_roles (synced mirror; read own/super, write strictly SUPER_ADMIN via sync) ---
drop policy if exists "user_roles_self_or_super" on public.user_roles;
drop policy if exists "user_roles_super_write" on public.user_roles;
create policy "user_roles_self_or_super" on public.user_roles for select to authenticated
  using (auth.uid() = user_id or public.is_super_admin());

-- --- permission_definitions ---
drop policy if exists "perm_defs_staff_read" on public.permission_definitions;
create policy "perm_defs_staff_read" on public.permission_definitions for select to authenticated
  using (public.is_active_staff());

-- --- staff_accounts (authoritative RBAC table; SUPER_ADMIN only write) ---
drop policy if exists "staff_accounts_self_or_super" on public.staff_accounts;
drop policy if exists "staff_accounts_super_write" on public.staff_accounts;
drop policy if exists "staff_accounts_super_insert" on public.staff_accounts;
drop policy if exists "staff_accounts_super_update" on public.staff_accounts;
drop policy if exists "staff_accounts_super_delete" on public.staff_accounts;
create policy "staff_accounts_self_or_super" on public.staff_accounts for select to authenticated
  using (auth.uid() = user_id or public.is_super_admin());
create policy "staff_accounts_super_insert" on public.staff_accounts for insert to authenticated
  with check (public.is_super_admin());
create policy "staff_accounts_super_update" on public.staff_accounts for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "staff_accounts_super_delete" on public.staff_accounts for delete to authenticated
  using (public.is_super_admin());

-- --- staff_invitations (SUPER_ADMIN only) ---
drop policy if exists "staff_invites_super_only" on public.staff_invitations;
drop policy if exists "staff_invites_super_select" on public.staff_invitations;
drop policy if exists "staff_invites_super_insert" on public.staff_invitations;
drop policy if exists "staff_invites_super_update" on public.staff_invitations;
drop policy if exists "staff_invites_super_delete" on public.staff_invitations;
create policy "staff_invites_super_select" on public.staff_invitations for select to authenticated using (public.is_super_admin());
create policy "staff_invites_super_insert" on public.staff_invitations for insert to authenticated with check (public.is_super_admin() and invited_by = auth.uid());
create policy "staff_invites_super_update" on public.staff_invitations for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());
create policy "staff_invites_super_delete" on public.staff_invitations for delete to authenticated using (public.is_super_admin());

-- --- subscriptions, payments, membership_entitlements, one_time_purchases (server/service_role write ONLY) ---
drop policy if exists "subs_read_own_or_admin" on public.subscriptions;
create policy "subs_read_own_or_admin" on public.subscriptions for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));

drop policy if exists "payments_read_own_or_admin" on public.payments;
create policy "payments_read_own_or_admin" on public.payments for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_payments'));

drop policy if exists "entitlements_own_or_admin" on public.membership_entitlements;
create policy "entitlements_own_or_admin" on public.membership_entitlements for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));

drop policy if exists "purchases_own_or_admin" on public.one_time_purchases;
create policy "purchases_own_or_admin" on public.one_time_purchases for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_payments'));

-- --- coupons (NO public listing; 100%/zero-cost restricted strictly to SUPER_ADMIN) ---
drop policy if exists "coupons_active_read" on public.coupons;
drop policy if exists "coupons_write_guarded" on public.coupons;
drop policy if exists "coupons_update_guarded" on public.coupons;
drop policy if exists "coupons_super_delete" on public.coupons;
drop policy if exists "coupons_staff_read" on public.coupons;
create policy "coupons_staff_read" on public.coupons for select to authenticated
  using (public.is_admin() or public.has_permission('manage_coupons'));
create policy "coupons_write_guarded" on public.coupons for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      public.has_permission('manage_coupons')
      and created_by = auth.uid()
      and used_count = 0
      and not public.coupon_creates_zero_cost(discount_type, discount_value, applicable_tiers)
    )
  );
create policy "coupons_update_guarded" on public.coupons for update to authenticated
  using (
    public.is_super_admin()
    or (
      public.has_permission('manage_coupons')
      and not public.coupon_creates_zero_cost(discount_type, discount_value, applicable_tiers)
    )
  )
  with check (
    public.is_super_admin()
    or (
      public.has_permission('manage_coupons')
      and not public.coupon_creates_zero_cost(discount_type, discount_value, applicable_tiers)
    )
  );
create policy "coupons_super_delete" on public.coupons for delete to authenticated
  using (public.is_super_admin());

-- --- coupon_redemptions (server/service_role write ONLY) ---
drop policy if exists "coupon_redemptions_own_or_admin" on public.coupon_redemptions;
create policy "coupon_redemptions_own_or_admin" on public.coupon_redemptions for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_payments'));

-- --- courses ---
drop policy if exists "courses_read_anon" on public.courses;
drop policy if exists "courses_read_published" on public.courses;
drop policy if exists "courses_admin_write" on public.courses;
drop policy if exists "courses_insert_staff" on public.courses;
drop policy if exists "courses_update_staff" on public.courses;
drop policy if exists "courses_delete_staff" on public.courses;
create policy "courses_read_anon" on public.courses for select to anon
  using (published = true);
create policy "courses_read_published" on public.courses for select to authenticated
  using (published = true or public.is_admin() or public.is_teacher_assigned_to_course(id) or public.has_permission('view_courses'));
create policy "courses_insert_staff" on public.courses for insert to authenticated
  with check (public.is_admin() or public.has_permission('create_courses'));
create policy "courses_update_staff" on public.courses for update to authenticated
  using (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(id)))
  with check (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(id)));
create policy "courses_delete_staff" on public.courses for delete to authenticated
  using (public.is_admin() or (public.has_permission('delete_courses') and public.is_teacher_assigned_to_course(id)));

-- --- teacher_course_assignments ---
drop policy if exists "teacher_assignments_read" on public.teacher_course_assignments;
drop policy if exists "teacher_assignments_super_write" on public.teacher_course_assignments;
drop policy if exists "teacher_assignments_super_insert" on public.teacher_course_assignments;
drop policy if exists "teacher_assignments_super_update" on public.teacher_course_assignments;
drop policy if exists "teacher_assignments_super_delete" on public.teacher_course_assignments;
create policy "teacher_assignments_read" on public.teacher_course_assignments for select to authenticated
  using (public.is_admin() or auth.uid() = teacher_id);
create policy "teacher_assignments_super_insert" on public.teacher_course_assignments for insert to authenticated
  with check (public.is_super_admin());
create policy "teacher_assignments_super_update" on public.teacher_course_assignments for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "teacher_assignments_super_delete" on public.teacher_course_assignments for delete to authenticated
  using (public.is_super_admin());

-- --- course_modules ---
drop policy if exists "modules_read_anon" on public.course_modules;
drop policy if exists "modules_read_published" on public.course_modules;
drop policy if exists "modules_admin_write" on public.course_modules;
drop policy if exists "modules_insert_staff" on public.course_modules;
drop policy if exists "modules_update_staff" on public.course_modules;
drop policy if exists "modules_delete_staff" on public.course_modules;
create policy "modules_read_anon" on public.course_modules for select to anon
  using (exists (select 1 from public.courses c where c.id = course_id and c.published = true));
create policy "modules_read_published" on public.course_modules for select to authenticated
  using (
    public.is_admin()
    or public.is_teacher_assigned_to_course(course_id)
    or exists (select 1 from public.courses c where c.id = course_id and c.published = true)
  );
create policy "modules_insert_staff" on public.course_modules for insert to authenticated
  with check (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)));
create policy "modules_update_staff" on public.course_modules for update to authenticated
  using (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)))
  with check (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)));
create policy "modules_delete_staff" on public.course_modules for delete to authenticated
  using (public.is_admin() or (public.has_permission('delete_courses') and public.is_teacher_assigned_to_course(course_id)));

-- --- lessons ---
drop policy if exists "lessons_read_anon" on public.lessons;
drop policy if exists "lessons_read_published" on public.lessons;
drop policy if exists "lessons_admin_write" on public.lessons;
drop policy if exists "lessons_insert_staff" on public.lessons;
drop policy if exists "lessons_update_staff" on public.lessons;
drop policy if exists "lessons_delete_staff" on public.lessons;
create policy "lessons_read_anon" on public.lessons for select to anon
  using (exists (select 1 from public.courses c where c.id = course_id and c.published = true));
create policy "lessons_read_published" on public.lessons for select to authenticated
  using (
    public.is_admin()
    or public.is_teacher_assigned_to_course(course_id)
    or exists (select 1 from public.courses c where c.id = course_id and c.published = true)
  );
create policy "lessons_insert_staff" on public.lessons for insert to authenticated
  with check (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)));
create policy "lessons_update_staff" on public.lessons for update to authenticated
  using (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)))
  with check (public.is_admin() or (public.has_permission('edit_courses') and public.is_teacher_assigned_to_course(course_id)));
create policy "lessons_delete_staff" on public.lessons for delete to authenticated
  using (public.is_admin() or (public.has_permission('delete_courses') and public.is_teacher_assigned_to_course(course_id)));

-- --- downloadable_resources (strictly verified course access or free preview lesson) ---
drop policy if exists "resources_read_auth" on public.downloadable_resources;
drop policy if exists "resources_admin_write" on public.downloadable_resources;
drop policy if exists "resources_read_preview_anon" on public.downloadable_resources;
drop policy if exists "resources_read_entitled" on public.downloadable_resources;
drop policy if exists "resources_insert_staff" on public.downloadable_resources;
drop policy if exists "resources_update_staff" on public.downloadable_resources;
drop policy if exists "resources_delete_staff" on public.downloadable_resources;
create policy "resources_read_preview_anon" on public.downloadable_resources for select to anon
  using (
    exists (
      select 1
      from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = lesson_id
        and c.published = true
        and l.is_free_preview = true
    )
  );
create policy "resources_read_entitled" on public.downloadable_resources for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1
      from public.lessons l
      join public.courses c on c.id = l.course_id
      where l.id = lesson_id
        and (
          public.is_teacher_assigned_to_course(c.id)
          or (c.published = true and (l.is_free_preview = true or public.has_course_access(c.id, auth.uid())))
        )
    )
  );
create policy "resources_insert_staff" on public.downloadable_resources for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and public.has_permission('edit_courses')
        and public.is_teacher_assigned_to_course(l.course_id)
    )
  );
create policy "resources_update_staff" on public.downloadable_resources for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and public.has_permission('edit_courses')
        and public.is_teacher_assigned_to_course(l.course_id)
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and public.has_permission('edit_courses')
        and public.is_teacher_assigned_to_course(l.course_id)
    )
  );
create policy "resources_delete_staff" on public.downloadable_resources for delete to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.lessons l
      where l.id = lesson_id
        and public.has_permission('delete_courses')
        and public.is_teacher_assigned_to_course(l.course_id)
    )
  );

-- --- course_enrollments ---
drop policy if exists "enrollments_read_own_or_admin" on public.course_enrollments;
drop policy if exists "enrollments_admin_write" on public.course_enrollments;
drop policy if exists "enrollments_admin_insert" on public.course_enrollments;
drop policy if exists "enrollments_admin_update" on public.course_enrollments;
drop policy if exists "enrollments_admin_delete" on public.course_enrollments;
create policy "enrollments_read_own_or_admin" on public.course_enrollments for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students') or public.is_teacher_assigned_to_course(course_id));
create policy "enrollments_admin_insert" on public.course_enrollments for insert to authenticated
  with check (public.is_admin() or public.has_permission('manage_students'));
create policy "enrollments_admin_update" on public.course_enrollments for update to authenticated
  using (public.is_admin() or public.has_permission('manage_students'))
  with check (public.is_admin() or public.has_permission('manage_students'));
create policy "enrollments_admin_delete" on public.course_enrollments for delete to authenticated
  using (public.is_admin() or public.has_permission('manage_students'));

-- --- video_recordings (paid video metadata & provider IDs gated by verified entitlement) ---
drop policy if exists "videos_read_published_only" on public.video_recordings;
drop policy if exists "videos_admin_write" on public.video_recordings;
drop policy if exists "videos_read_entitled" on public.video_recordings;
drop policy if exists "videos_insert_staff" on public.video_recordings;
drop policy if exists "videos_update_staff" on public.video_recordings;
drop policy if exists "videos_delete_staff" on public.video_recordings;
create policy "videos_read_entitled" on public.video_recordings for select to authenticated
  using (public.has_video_access(id, auth.uid()));
create policy "videos_insert_staff" on public.video_recordings for insert to authenticated
  with check (
    public.is_admin()
    or (
      public.has_permission('upload_videos')
      and created_by = auth.uid()
      and status in ('DRAFT', 'UPLOADING', 'PROCESSING', 'READY', 'PENDING_APPROVAL')
      and (course_id is null or public.is_teacher_assigned_to_course(course_id))
    )
  );
create policy "videos_update_staff" on public.video_recordings for update to authenticated
  using (
    public.is_admin()
    or (public.has_permission('publish_videos') and (course_id is null or public.is_teacher_assigned_to_course(course_id)))
    or (created_by = auth.uid() and public.has_permission('upload_videos') and status <> 'PUBLISHED')
  )
  with check (
    public.is_admin()
    or (public.has_permission('publish_videos') and (course_id is null or public.is_teacher_assigned_to_course(course_id)))
    or (created_by = auth.uid() and public.has_permission('upload_videos') and status in ('DRAFT', 'UPLOADING', 'PROCESSING', 'READY', 'PENDING_APPROVAL'))
  );
create policy "videos_delete_staff" on public.video_recordings for delete to authenticated
  using (
    public.is_admin()
    or (public.has_permission('delete_videos') and (course_id is null or public.is_teacher_assigned_to_course(course_id)))
  );

-- --- video_approval_requests ---
drop policy if exists "video_approvals_read" on public.video_approval_requests;
drop policy if exists "video_approvals_submit" on public.video_approval_requests;
drop policy if exists "video_approvals_review" on public.video_approval_requests;
drop policy if exists "video_approvals_super_delete" on public.video_approval_requests;
create policy "video_approvals_read" on public.video_approval_requests for select to authenticated
  using (public.is_admin() or public.has_permission('publish_videos') or auth.uid() = submitted_by);
create policy "video_approvals_submit" on public.video_approval_requests for insert to authenticated
  with check (
    public.is_active_staff()
    and auth.uid() = submitted_by
    and status = 'PENDING'
    and reviewed_by is null
    and reviewed_at is null
  );
create policy "video_approvals_review" on public.video_approval_requests for update to authenticated
  using (public.is_admin() or public.has_permission('publish_videos'))
  with check (public.is_admin() or public.has_permission('publish_videos'));
create policy "video_approvals_super_delete" on public.video_approval_requests for delete to authenticated
  using (public.is_super_admin());

-- --- songs (THE MUSIC STUDIO: public only once PUBLISHED) ---
drop policy if exists "songs_read_anon" on public.songs;
drop policy if exists "songs_read_published_only" on public.songs;
drop policy if exists "songs_admin_write" on public.songs;
drop policy if exists "songs_insert_staff" on public.songs;
drop policy if exists "songs_update_staff" on public.songs;
drop policy if exists "songs_delete_staff" on public.songs;
create policy "songs_read_anon" on public.songs for select to anon
  using (status = 'PUBLISHED');
create policy "songs_read_published_only" on public.songs for select to authenticated
  using (status = 'PUBLISHED' or public.is_admin() or (created_by = auth.uid() and public.is_active_staff()));
create policy "songs_insert_staff" on public.songs for insert to authenticated
  with check (public.is_admin() or (public.has_permission('record_songs') and created_by = auth.uid() and status = 'DRAFT'));
create policy "songs_update_staff" on public.songs for update to authenticated
  using (public.is_admin() or public.has_permission('publish_songs') or (created_by = auth.uid() and public.has_permission('record_songs') and status <> 'PUBLISHED'))
  with check (public.is_admin() or public.has_permission('publish_songs') or (created_by = auth.uid() and public.has_permission('record_songs') and status = 'DRAFT'));
create policy "songs_delete_staff" on public.songs for delete to authenticated
  using (public.is_admin());

-- --- live_classes ---
drop policy if exists "live_classes_read" on public.live_classes;
drop policy if exists "live_classes_admin_write" on public.live_classes;
drop policy if exists "live_classes_insert_staff" on public.live_classes;
drop policy if exists "live_classes_update_staff" on public.live_classes;
drop policy if exists "live_classes_delete_staff" on public.live_classes;
create policy "live_classes_read" on public.live_classes for select to anon, authenticated
  using (true);
create policy "live_classes_insert_staff" on public.live_classes for insert to authenticated
  with check (public.is_admin() or public.has_permission('schedule_live_classes'));
create policy "live_classes_update_staff" on public.live_classes for update to authenticated
  using (public.is_admin() or public.has_permission('schedule_live_classes') or public.has_permission('start_live_classes'))
  with check (public.is_admin() or public.has_permission('schedule_live_classes') or public.has_permission('start_live_classes'));
create policy "live_classes_delete_staff" on public.live_classes for delete to authenticated
  using (public.is_admin());

-- --- zoom_meetings & streaming_sessions (staff/admin only; students get join links server-side) ---
drop policy if exists "zoom_admin_only" on public.zoom_meetings;
drop policy if exists "zoom_staff_select" on public.zoom_meetings;
drop policy if exists "zoom_staff_insert" on public.zoom_meetings;
drop policy if exists "zoom_staff_update" on public.zoom_meetings;
drop policy if exists "zoom_admin_delete" on public.zoom_meetings;
create policy "zoom_staff_select" on public.zoom_meetings for select to authenticated
  using (public.is_admin() or public.has_permission('manage_zoom_meetings'));
create policy "zoom_staff_insert" on public.zoom_meetings for insert to authenticated
  with check (public.is_admin() or public.has_permission('manage_zoom_meetings'));
create policy "zoom_staff_update" on public.zoom_meetings for update to authenticated
  using (public.is_admin() or public.has_permission('manage_zoom_meetings'))
  with check (public.is_admin() or public.has_permission('manage_zoom_meetings'));
create policy "zoom_admin_delete" on public.zoom_meetings for delete to authenticated
  using (public.is_admin());

drop policy if exists "stream_admin_write" on public.streaming_sessions;
drop policy if exists "stream_staff_select" on public.streaming_sessions;
drop policy if exists "stream_staff_insert" on public.streaming_sessions;
drop policy if exists "stream_staff_update" on public.streaming_sessions;
drop policy if exists "stream_admin_delete" on public.streaming_sessions;
create policy "stream_staff_select" on public.streaming_sessions for select to authenticated
  using (public.is_admin() or public.has_permission('start_live_classes'));
create policy "stream_staff_insert" on public.streaming_sessions for insert to authenticated
  with check (public.is_admin() or public.has_permission('start_live_classes'));
create policy "stream_staff_update" on public.streaming_sessions for update to authenticated
  using (public.is_admin() or public.has_permission('start_live_classes'))
  with check (public.is_admin() or public.has_permission('start_live_classes'));
create policy "stream_admin_delete" on public.streaming_sessions for delete to authenticated
  using (public.is_admin());

-- --- class_reservations (students book/cancel strictly via SECURITY DEFINER RPCs) ---
drop policy if exists "reservations_own_or_admin" on public.class_reservations;
drop policy if exists "reservations_admin_insert" on public.class_reservations;
drop policy if exists "reservations_admin_update" on public.class_reservations;
drop policy if exists "reservations_admin_delete" on public.class_reservations;
create policy "reservations_own_or_admin" on public.class_reservations for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));
create policy "reservations_admin_insert" on public.class_reservations for insert to authenticated
  with check (public.is_admin());
create policy "reservations_admin_update" on public.class_reservations for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
create policy "reservations_admin_delete" on public.class_reservations for delete to authenticated
  using (public.is_admin());

-- --- live_class_attendance ---
drop policy if exists "attendance_own_or_admin" on public.live_class_attendance;
drop policy if exists "attendance_admin_write" on public.live_class_attendance;
drop policy if exists "attendance_staff_insert" on public.live_class_attendance;
drop policy if exists "attendance_staff_update" on public.live_class_attendance;
drop policy if exists "attendance_admin_delete" on public.live_class_attendance;
create policy "attendance_own_or_admin" on public.live_class_attendance for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));
create policy "attendance_staff_insert" on public.live_class_attendance for insert to authenticated
  with check (public.is_admin() or public.has_permission('start_live_classes'));
create policy "attendance_staff_update" on public.live_class_attendance for update to authenticated
  using (public.is_admin() or public.has_permission('start_live_classes'))
  with check (public.is_admin() or public.has_permission('start_live_classes'));
create policy "attendance_admin_delete" on public.live_class_attendance for delete to authenticated
  using (public.is_admin());

-- --- community_mutes ---
drop policy if exists "community_mutes_admin_all" on public.community_mutes;
drop policy if exists "community_mutes_self_read" on public.community_mutes;
drop policy if exists "community_mutes_mod_insert" on public.community_mutes;
drop policy if exists "community_mutes_mod_update" on public.community_mutes;
drop policy if exists "community_mutes_mod_delete" on public.community_mutes;
create policy "community_mutes_self_read" on public.community_mutes for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('moderate_community_chat'));
create policy "community_mutes_mod_insert" on public.community_mutes for insert to authenticated
  with check ((public.is_admin() or public.has_permission('moderate_community_chat')) and moderated_by = auth.uid());
create policy "community_mutes_mod_update" on public.community_mutes for update to authenticated
  using (public.is_admin() or public.has_permission('moderate_community_chat'))
  with check ((public.is_admin() or public.has_permission('moderate_community_chat')) and moderated_by = auth.uid());
create policy "community_mutes_mod_delete" on public.community_mutes for delete to authenticated
  using (public.is_admin() or public.has_permission('moderate_community_chat'));

-- --- community_messages ---
drop policy if exists "community_select_eligible" on public.community_messages;
drop policy if exists "community_insert_eligible" on public.community_messages;
drop policy if exists "community_update_own_window" on public.community_messages;
drop policy if exists "community_update_admin" on public.community_messages;
drop policy if exists "community_delete_own_or_admin" on public.community_messages;
create policy "community_select_eligible" on public.community_messages for select to authenticated
  using (
    public.has_community_access(auth.uid())
    and (deleted_at is null or public.is_admin() or public.has_permission('moderate_community_chat'))
  );
create policy "community_insert_eligible" on public.community_messages for insert to authenticated
  with check (public.has_community_access(auth.uid()) and sender_id = auth.uid());
create policy "community_update_own_window" on public.community_messages for update to authenticated
  using (
    public.has_community_access(auth.uid())
    and auth.uid() = sender_id
    and deleted_at is null
    and created_at > now() - interval '15 minutes'
  )
  with check (
    public.has_community_access(auth.uid())
    and auth.uid() = sender_id
    and is_pinned = false
    and is_announcement = false
    and deleted_at is null
  );
create policy "community_update_admin" on public.community_messages for update to authenticated
  using (public.is_admin() or public.has_permission('moderate_community_chat'))
  with check (public.is_admin() or public.has_permission('moderate_community_chat'));
create policy "community_delete_own_or_admin" on public.community_messages for delete to authenticated
  using (
    (auth.uid() = sender_id and public.has_community_access(auth.uid()))
    or public.is_admin()
    or public.has_permission('moderate_community_chat')
  );

-- --- community_reports ---
drop policy if exists "community_reports_insert" on public.community_reports;
drop policy if exists "community_reports_admin_all" on public.community_reports;
drop policy if exists "community_reports_select" on public.community_reports;
drop policy if exists "community_reports_mod_update" on public.community_reports;
drop policy if exists "community_reports_admin_delete" on public.community_reports;
create policy "community_reports_select" on public.community_reports for select to authenticated
  using (auth.uid() = reporter_id or public.is_admin() or public.has_permission('moderate_community_chat'));
create policy "community_reports_insert" on public.community_reports for insert to authenticated
  with check (
    public.has_community_access(auth.uid())
    and reporter_id = auth.uid()
    and status = 'OPEN'
    and exists (select 1 from public.community_messages cm where cm.id = message_id and cm.deleted_at is null)
  );
create policy "community_reports_mod_update" on public.community_reports for update to authenticated
  using (public.is_admin() or public.has_permission('moderate_community_chat'))
  with check (public.is_admin() or public.has_permission('moderate_community_chat'));
create policy "community_reports_admin_delete" on public.community_reports for delete to authenticated
  using (public.is_admin());

-- --- community_reads ---
drop policy if exists "community_reads_own" on public.community_reads;
drop policy if exists "community_reads_select_own" on public.community_reads;
drop policy if exists "community_reads_insert_own" on public.community_reads;
drop policy if exists "community_reads_update_own" on public.community_reads;
create policy "community_reads_select_own" on public.community_reads for select to authenticated using (auth.uid() = user_id);
create policy "community_reads_insert_own" on public.community_reads for insert to authenticated with check (auth.uid() = user_id and public.has_community_access(auth.uid()));
create policy "community_reads_update_own" on public.community_reads for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id and public.has_community_access(auth.uid()));

-- --- admin_audit_logs (immutable: SELECT + INSERT only; NO UPDATE/DELETE) ---
drop policy if exists "audit_logs_admin_read" on public.admin_audit_logs;
drop policy if exists "audit_logs_admin_insert" on public.admin_audit_logs;
create policy "audit_logs_admin_read" on public.admin_audit_logs for select to authenticated
  using (public.is_admin() or public.has_permission('view_reports'));
create policy "audit_logs_admin_insert" on public.admin_audit_logs for insert to authenticated
  with check (public.is_active_staff() and actor_id = auth.uid());

-- --- whatsapp_opt_ins ---
drop policy if exists "whatsapp_optin_own" on public.whatsapp_opt_ins;
drop policy if exists "whatsapp_optin_select" on public.whatsapp_opt_ins;
drop policy if exists "whatsapp_optin_insert_own" on public.whatsapp_opt_ins;
drop policy if exists "whatsapp_optin_update_own" on public.whatsapp_opt_ins;
drop policy if exists "whatsapp_optin_delete_own" on public.whatsapp_opt_ins;
create policy "whatsapp_optin_select" on public.whatsapp_opt_ins for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('send_whatsapp_notifications'));
create policy "whatsapp_optin_insert_own" on public.whatsapp_opt_ins for insert to authenticated
  with check (auth.uid() = user_id);
create policy "whatsapp_optin_update_own" on public.whatsapp_opt_ins for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "whatsapp_optin_delete_own" on public.whatsapp_opt_ins for delete to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- --- notification_schedules & notification_logs ---
drop policy if exists "notif_schedules_admin" on public.notification_schedules;
drop policy if exists "notif_schedules_select" on public.notification_schedules;
drop policy if exists "notif_schedules_insert" on public.notification_schedules;
drop policy if exists "notif_schedules_update" on public.notification_schedules;
drop policy if exists "notif_schedules_delete" on public.notification_schedules;
create policy "notif_schedules_select" on public.notification_schedules for select to authenticated
  using (public.is_admin() or public.has_permission('send_whatsapp_notifications'));
create policy "notif_schedules_insert" on public.notification_schedules for insert to authenticated
  with check (public.is_admin() or public.has_permission('send_whatsapp_notifications'));
create policy "notif_schedules_update" on public.notification_schedules for update to authenticated
  using (public.is_admin() or public.has_permission('send_whatsapp_notifications'))
  with check (public.is_admin() or public.has_permission('send_whatsapp_notifications'));
create policy "notif_schedules_delete" on public.notification_schedules for delete to authenticated
  using (public.is_admin());

drop policy if exists "notif_logs_admin" on public.notification_logs;
create policy "notif_logs_admin" on public.notification_logs for select to authenticated
  using (public.is_admin() or public.has_permission('send_whatsapp_notifications'));

-- --- practice_sessions ---
drop policy if exists "practice_own" on public.practice_sessions;
drop policy if exists "practice_select" on public.practice_sessions;
drop policy if exists "practice_insert_own" on public.practice_sessions;
drop policy if exists "practice_update_own" on public.practice_sessions;
drop policy if exists "practice_delete_own" on public.practice_sessions;
create policy "practice_select" on public.practice_sessions for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));
create policy "practice_insert_own" on public.practice_sessions for insert to authenticated
  with check (auth.uid() = user_id);
create policy "practice_update_own" on public.practice_sessions for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "practice_delete_own" on public.practice_sessions for delete to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- --- lesson_progress ---
drop policy if exists "progress_own" on public.lesson_progress;
drop policy if exists "progress_select" on public.lesson_progress;
drop policy if exists "progress_insert_own" on public.lesson_progress;
drop policy if exists "progress_update_own" on public.lesson_progress;
drop policy if exists "progress_delete_own" on public.lesson_progress;
create policy "progress_select" on public.lesson_progress for select to authenticated
  using (auth.uid() = user_id or public.is_admin() or public.has_permission('view_students'));
create policy "progress_insert_own" on public.lesson_progress for insert to authenticated
  with check (auth.uid() = user_id);
create policy "progress_update_own" on public.lesson_progress for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "progress_delete_own" on public.lesson_progress for delete to authenticated
  using (auth.uid() = user_id or public.is_admin());

-- --- contact_inquiries (public insert, admin read/delete only) ---
drop policy if exists "inquiries_admin_read" on public.contact_inquiries;
drop policy if exists "inquiries_public_insert" on public.contact_inquiries;
drop policy if exists "inquiries_admin_delete" on public.contact_inquiries;
create policy "inquiries_admin_read" on public.contact_inquiries for select to authenticated
  using (public.is_admin());
create policy "inquiries_public_insert" on public.contact_inquiries for insert to anon, authenticated
  with check (true);
create policy "inquiries_admin_delete" on public.contact_inquiries for delete to authenticated
  using (public.is_admin());

-- --- webhook_events (server/service_role write ONLY; SUPER_ADMIN read) ---
drop policy if exists "webhook_events_admin_read" on public.webhook_events;
create policy "webhook_events_admin_read" on public.webhook_events for select to authenticated
  using (public.is_super_admin());

-- --- website_settings (strict public flag + secret-key name block) ---
drop policy if exists "website_settings_read_anon" on public.website_settings;
drop policy if exists "website_settings_public_read" on public.website_settings;
drop policy if exists "website_settings_admin_write" on public.website_settings;
drop policy if exists "website_settings_super_insert" on public.website_settings;
drop policy if exists "website_settings_super_update" on public.website_settings;
drop policy if exists "website_settings_super_delete" on public.website_settings;
create policy "website_settings_read_anon" on public.website_settings for select to anon
  using (
    is_public = true
    and key !~* '(secret|token|password|api_?key|service_?role|webhook|credential|private|smtp|zoom_client|razorpay_key_secret)'
  );
create policy "website_settings_public_read" on public.website_settings for select to authenticated
  using (
    public.is_admin()
    or (
      is_public = true
      and key !~* '(secret|token|password|api_?key|service_?role|webhook|credential|private|smtp|zoom_client|razorpay_key_secret)'
    )
  );
create policy "website_settings_super_insert" on public.website_settings for insert to authenticated
  with check (public.is_super_admin());
create policy "website_settings_super_update" on public.website_settings for update to authenticated
  using (public.is_super_admin()) with check (public.is_super_admin());
create policy "website_settings_super_delete" on public.website_settings for delete to authenticated
  using (public.is_super_admin());

-- --- email_notifications (server/service_role write ONLY; admin read) ---
drop policy if exists "email_logs_admin_read" on public.email_notifications;
create policy "email_logs_admin_read" on public.email_notifications for select to authenticated
  using (public.is_admin());

-- =====================================================================
-- ONE-TIME OWNER BOOTSTRAP (Run MANUALLY after owner signs up in Auth)
-- Do NOT uncomment before replacing <OWNER_AUTH_USER_UUID>.
-- =====================================================================
-- insert into public.staff_accounts (user_id, full_name, email, role, status, permissions)
-- values (
--   '<OWNER_AUTH_USER_UUID>',
--   'Guitarverse Owner',
--   'dasguptakoushik682@gmail.com',
--   'SUPER_ADMIN',
--   'ACTIVE',
--   array[
--     'view_students','manage_students','view_courses','create_courses','edit_courses','delete_courses',
--     'upload_videos','publish_videos','delete_videos','record_songs','publish_songs',
--     'schedule_live_classes','start_live_classes','manage_zoom_meetings',
--     'send_whatsapp_notifications','moderate_community_chat','view_reports','manage_coupons','view_payments'
--   ]
-- )
-- on conflict (user_id) do update set role = 'SUPER_ADMIN', status = 'ACTIVE', updated_at = now();
