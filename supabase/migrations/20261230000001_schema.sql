-- Fitness Warrior CRM: core schema
create extension if not exists btree_gist with schema extensions;

create type public.user_role      as enum ('admin', 'trainer', 'member');
create type public.lead_status    as enum ('new', 'contacted', 'interested', 'trial', 'converted', 'lost');
create type public.payment_method as enum ('cash', 'upi', 'online');
create type public.task_type      as enum ('lead_followup', 'trial_missed', 'inactive_member', 'payment_followup', 'general');
create type public.task_status    as enum ('open', 'done', 'cancelled');
-- 'manual' = waiting for a person to send it through Click-to-WhatsApp.
create type public.message_status as enum
  ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'manual', 'manual_sent', 'skipped', 'cancelled');

-- All business dates are Indian dates, whatever the server timezone is.
create function public.today_ist() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

create table public.roles (
  key     public.user_role primary key,
  name_en text not null,
  name_hi text not null
);

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  role                 public.user_role not null references public.roles (key),
  full_name            text not null,
  phone                text,
  locale               text not null default 'en' check (locale in ('en', 'hi')),
  must_change_password boolean not null default false,
  is_active            boolean not null default true,
  created_at           timestamptz not null default now()
);

create table public.gym_settings (
  id                   smallint primary key default 1 check (id = 1),
  gym_name             text not null default 'Fitness Warrior',
  phone                text default '9617149009',
  address              text default 'Kohka, Bhilai',
  instagram_url        text default 'https://www.instagram.com/fitnesswarriorkohka/' check (instagram_url like 'https://%'),
  upi_id               text,
  upi_payee_name       text,
  app_url              text,
  admin_whatsapp       text check (admin_whatsapp ~ '^[1-9][0-9]{9,14}$'),
  closing_time         time not null default '22:00',
  send_window_start    time not null default '09:00',
  send_window_end      time not null default '20:00',
  daily_message_cap    int  not null default 200 check (daily_message_cap between 0 and 10000),
  max_freeze_days      int  not null default 30 check (max_freeze_days between 0 and 365),
  whatsapp_api_enabled boolean not null default false,
  updated_at           timestamptz not null default now(),
  check (send_window_start < send_window_end)
);

create table public.trainers (
  id             uuid primary key default gen_random_uuid(),
  profile_id     uuid unique references public.profiles (id) on delete set null,
  full_name      text not null check (length(trim(full_name)) >= 2),
  phone          text check (phone ~ '^[1-9][0-9]{9,14}$'),
  specialization text,
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create sequence public.member_code_seq;
create sequence public.receipt_seq;

create function public.next_member_code() returns text
language sql volatile security definer set search_path = public as $$
  select 'FW-' || lpad(v::text, greatest(4, length(v::text)), '0')
  from (select nextval('public.member_code_seq') as v) s
$$;

create function public.next_receipt_no() returns text
language sql volatile security definer set search_path = public as $$
  select 'R-' || lpad(v::text, greatest(6, length(v::text)), '0')
  from (select nextval('public.receipt_seq') as v) s
$$;

create table public.members (
  id                uuid primary key default gen_random_uuid(),
  member_code       text not null unique default public.next_member_code(),
  profile_id        uuid unique references public.profiles (id) on delete set null,
  full_name         text not null check (length(trim(full_name)) >= 2),
  phone             text not null unique check (phone ~ '^[1-9][0-9]{9,14}$'),
  email             text,
  gender            text check (gender in ('male', 'female', 'other')),
  dob               date,
  address           text,
  emergency_contact text,
  trainer_id        uuid references public.trainers (id) on delete set null,
  language          text not null default 'en' check (language in ('en', 'hi')),
  whatsapp_opt_in   boolean not null default false,
  opt_in_at         timestamptz,
  opt_in_source     text,
  joined_on         date not null default public.today_ist(),
  source            text not null default 'manual' check (source in ('manual', 'import', 'lead')),
  referred_by       uuid references public.members (id) on delete set null,
  qr_token          uuid not null unique default gen_random_uuid(),
  -- Maintained by triggers so lists (and trainers) do not need access to money tables.
  last_visit_on     date,
  membership_end    date,
  frozen_until      date,
  archived_at       timestamptz,
  created_at        timestamptz not null default now()
);
create index members_trainer_idx on public.members (trainer_id);
create index members_end_idx on public.members (membership_end) where archived_at is null;
create index members_visit_idx on public.members (last_visit_on);
create index members_referred_idx on public.members (referred_by);

create table public.member_events (
  id        bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  kind      text not null,
  details   jsonb not null default '{}',
  actor     uuid,
  at        timestamptz not null default now()
);
create index member_events_member_idx on public.member_events (member_id, at desc);

create table public.membership_plans (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  duration_months int  not null check (duration_months in (1, 3, 6, 12)),
  price           numeric(10, 2) not null default 0 check (price >= 0),
  description     text,
  active          boolean not null default true,
  created_at      timestamptz not null default now()
);

create table public.memberships (
  id            uuid primary key default gen_random_uuid(),
  member_id     uuid not null references public.members (id) on delete restrict,
  plan_id       uuid not null references public.membership_plans (id) on delete restrict,
  plan_name     text not null,
  start_date    date not null,
  end_date      date not null,
  price         numeric(10, 2) not null check (price >= 0),
  discount      numeric(10, 2) not null default 0 check (discount >= 0),
  total         numeric(10, 2) generated always as (price - discount) stored,
  pay_token     uuid not null unique default gen_random_uuid(),
  cancelled_at  timestamptz,
  cancel_reason text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  check (end_date >= start_date),
  check (discount <= price),
  constraint memberships_no_overlap
    exclude using gist (member_id with =, daterange(start_date, end_date, '[]') with &&)
    where (cancelled_at is null) deferrable initially immediate
);
create index memberships_member_idx on public.memberships (member_id, end_date desc);
create index memberships_plan_idx on public.memberships (plan_id);

create table public.membership_freezes (
  id            uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.memberships (id) on delete cascade,
  member_id     uuid not null references public.members (id) on delete cascade,
  start_date    date not null,
  end_date      date not null,
  days          int  not null check (days > 0),
  reason        text,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  check (end_date = start_date + days - 1)
);
create index freezes_member_idx on public.membership_freezes (member_id, start_date);
create index freezes_membership_idx on public.membership_freezes (membership_id);

create table public.payments (
  id            uuid primary key default gen_random_uuid(),
  receipt_no    text not null unique default public.next_receipt_no(),
  member_id     uuid not null references public.members (id) on delete restrict,
  membership_id uuid not null references public.memberships (id) on delete restrict,
  amount        numeric(10, 2) not null check (amount > 0),
  method        public.payment_method not null,
  reference     text,
  paid_on       date not null default public.today_ist(),
  received_by   uuid,
  created_at    timestamptz not null default now(),
  voided_at     timestamptz,
  voided_by     uuid,
  void_reason   text,
  check (voided_at is null or length(trim(void_reason)) > 0)
);
create index payments_member_idx on public.payments (member_id, paid_on desc);
create index payments_membership_idx on public.payments (membership_id);
create index payments_date_idx on public.payments (paid_on) where voided_at is null;

create table public.leads (
  id                uuid primary key default gen_random_uuid(),
  full_name         text not null check (length(trim(full_name)) >= 2),
  phone             text not null check (phone ~ '^[1-9][0-9]{9,14}$'),
  source            text,
  interest          text,
  status            public.lead_status not null default 'new',
  trainer_id        uuid references public.trainers (id) on delete set null,
  language          text not null default 'en' check (language in ('en', 'hi')),
  whatsapp_opt_in   boolean not null default false,
  trial_date        date,
  trial_attended    boolean,
  next_followup_on  date,
  last_contacted_at timestamptz,
  lost_reason       text,
  referred_by       uuid references public.members (id) on delete set null,
  member_id         uuid references public.members (id) on delete set null,
  converted_at      timestamptz,
  notes             text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index leads_status_idx on public.leads (status, created_at desc);
create index leads_trainer_idx on public.leads (trainer_id);
create index leads_phone_idx on public.leads (phone);

create table public.lead_history (
  id          bigint generated always as identity primary key,
  lead_id     uuid not null references public.leads (id) on delete cascade,
  from_status public.lead_status,
  to_status   public.lead_status not null,
  changed_by  uuid,
  changed_at  timestamptz not null default now()
);
create index lead_history_lead_idx on public.lead_history (lead_id, changed_at);

create table public.referrals (
  id             uuid primary key default gen_random_uuid(),
  referrer_id    uuid not null references public.members (id) on delete cascade,
  referred_name  text not null,
  referred_phone text not null,
  lead_id        uuid references public.leads (id) on delete set null,
  member_id      uuid references public.members (id) on delete set null,
  status         text not null default 'pending' check (status in ('pending', 'converted', 'lost')),
  created_at     timestamptz not null default now(),
  converted_at   timestamptz,
  unique (referrer_id, referred_phone)
);

create table public.attendance (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.members (id) on delete cascade,
  day          date not null default public.today_ist(),
  check_in_at  timestamptz not null default now(),
  check_out_at timestamptz,
  auto_closed  boolean not null default false,
  source       text not null default 'manual' check (source in ('qr', 'manual')),
  marked_by    uuid,
  unique (member_id, day)
);
create index attendance_day_idx on public.attendance (day desc);

create table public.workout_plans (
  id         uuid primary key default gen_random_uuid(),
  member_id  uuid not null references public.members (id) on delete cascade,
  trainer_id uuid references public.trainers (id) on delete set null,
  title      text not null check (length(trim(title)) > 0),
  goal       text,
  days       jsonb not null default '[]' check (jsonb_typeof(days) = 'array'),
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
create index workout_member_idx on public.workout_plans (member_id, created_at desc);

create table public.progress_entries (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members (id) on delete cascade,
  recorded_on date not null default public.today_ist(),
  weight_kg   numeric(5, 2) check (weight_kg between 20 and 400),
  body_fat    numeric(4, 1) check (body_fat between 1 and 80),
  chest_cm    numeric(5, 1),
  waist_cm    numeric(5, 1),
  arm_cm      numeric(5, 1),
  thigh_cm    numeric(5, 1),
  note        text,
  recorded_by uuid,
  created_at  timestamptz not null default now()
);
create index progress_member_idx on public.progress_entries (member_id, recorded_on desc);

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  type         public.task_type not null default 'general',
  title        text not null check (length(trim(title)) > 0),
  details      text,
  due_on       date not null default public.today_ist(),
  status       public.task_status not null default 'open',
  assigned_to  uuid references public.profiles (id) on delete set null,
  member_id    uuid references public.members (id) on delete cascade,
  lead_id      uuid references public.leads (id) on delete cascade,
  dedupe_key   text unique,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index tasks_open_idx on public.tasks (due_on) where status = 'open';
create index tasks_assignee_idx on public.tasks (assigned_to, status);
create index tasks_member_idx on public.tasks (member_id);
create index tasks_lead_idx on public.tasks (lead_id);

create table public.automation_rules (
  key         text primary key,
  enabled     boolean not null default false,
  config      jsonb not null default '{}',
  run_time    time not null default '10:00',
  last_run_on date,
  updated_at  timestamptz not null default now()
);

create table public.message_templates (
  key        text primary key,
  title_en   text not null,
  title_hi   text not null,
  body_en    text not null,
  body_hi    text not null,
  -- Order of these names is the order of {{1}}, {{2}}... in the Meta-approved template.
  variables  text[] not null default '{}',
  wa_name    text,
  wa_lang_en text not null default 'en',
  wa_lang_hi text not null default 'hi',
  category   text not null default 'utility' check (category in ('utility', 'marketing'))
);

create table public.automation_logs (
  id          bigint generated always as identity primary key,
  rule_key    text not null,
  trigger     text not null default 'schedule' check (trigger in ('schedule', 'manual', 'event')),
  started_at  timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  ok          boolean,
  matched     int not null default 0,
  created     int not null default 0,
  error       text
);
create index automation_logs_idx on public.automation_logs (started_at desc);

create table public.message_logs (
  id              uuid primary key default gen_random_uuid(),
  rule_key        text,
  template_key    text not null references public.message_templates (key),
  member_id       uuid references public.members (id) on delete set null,
  lead_id         uuid references public.leads (id) on delete set null,
  membership_id   uuid references public.memberships (id) on delete set null,
  to_phone        text,
  recipient_name  text,
  language        text not null default 'en',
  body            text not null,
  params          jsonb not null default '[]',
  status          public.message_status not null,
  dedupe_key      text not null unique,
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at       timestamptz,
  provider_id     text,
  error           text,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz,
  delivered_at    timestamptz,
  read_at         timestamptz
);
create index message_queue_idx on public.message_logs (next_attempt_at) where status = 'queued';
create index message_created_idx on public.message_logs (created_at desc);
create index message_member_idx on public.message_logs (member_id);
create index message_membership_idx on public.message_logs (membership_id);
create index message_provider_idx on public.message_logs (provider_id);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title_en   text not null,
  title_hi   text not null,
  body_en    text not null,
  body_hi    text not null,
  dedupe_key text not null unique,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_profile_idx on public.notifications (profile_id, created_at desc);

create table public.audit_log (
  id        bigint generated always as identity primary key,
  actor     uuid,
  action    text not null,
  entity    text not null,
  entity_id text,
  details   jsonb not null default '{}',
  at        timestamptz not null default now()
);
create index audit_at_idx on public.audit_log (at desc);
