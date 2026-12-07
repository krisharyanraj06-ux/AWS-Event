-- ============================================================================
-- AWS Student Builder Group — Supabase PostgreSQL Schema, RLS & Realtime
-- ============================================================================
-- Safe to run multiple times (idempotent). Paste into Supabase SQL Editor and
-- click "Run" to create all tables, indexes, triggers, RLS policies, and
-- Realtime publications. Never expose service_role / sb_secret_* keys in UI.

create extension if not exists "pgcrypto";

-- Helper function for updated_at triggers
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 1. Profiles (extends auth.users; role cannot be self-assigned to admin)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  display_name text not null default '',
  title text not null default '',
  photo_url text not null default '',
  role text not null default 'participant' check (role in ('participant', 'admin')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper predicate to check verified administrator role securely (RLS-safe)
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin'
  ) or exists (
    select 1 from auth.users
    where id = auth.uid()
      and lower(coalesce(email, '')) = 'krisharyanraj06@gmail.com'
      and email_confirmed_at is not null
  );
$$;

-- Automatically create a profile row whenever a new user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  initial_role text;
begin
  if lower(coalesce(new.email, '')) = 'krisharyanraj06@gmail.com'
     and new.email_confirmed_at is not null then
    initial_role := 'admin';
  else
    initial_role := 'participant';
  end if;

  insert into public.profiles (id, email, display_name, title, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(
      nullif(new.raw_user_meta_data ->> 'full_name', ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ),
    case when initial_role = 'admin' then 'Event Administrator' else 'Participant' end,
    initial_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for any auth.users created before this migration ran
insert into public.profiles (id, email, display_name, title, role)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(nullif(u.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(u.email, ''), '@', 1)),
  case
    when lower(coalesce(u.email, '')) = 'krisharyanraj06@gmail.com' and u.email_confirmed_at is not null
      then 'Event Administrator'
    else 'Participant'
  end,
  case
    when lower(coalesce(u.email, '')) = 'krisharyanraj06@gmail.com' and u.email_confirmed_at is not null
      then 'admin'
    else 'participant'
  end
from auth.users u
on conflict (id) do nothing;

-- 2. Events
create table if not exists public.events (
  id text primary key default 'main',
  title text not null,
  tagline text not null default '',
  headline text not null,
  description text not null default '',
  event_date timestamptz,
  end_date timestamptz,
  venue text not null default '',
  venue_details text not null default '',
  status text not null default 'live' check (status in ('upcoming', 'live', 'judging', 'completed')),
  countdown_enabled boolean not null default true,
  countdown_target timestamptz,
  countdown_label text not null default 'Submission deadline',
  winners_published boolean not null default false,
  winner_announcement_date timestamptz,
  winner_intro text not null default '',
  highlights jsonb not null default '[]'::jsonb,
  contact_email text not null default '',
  contact_phone text not null default '',
  social_github text not null default '',
  social_linkedin text not null default '',
  social_discord text not null default '',
  social_instagram text not null default '',
  social_youtube text not null default '',
  social_builder_center text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.events add column if not exists social_youtube text not null default '';
alter table public.events add column if not exists social_builder_center text not null default '';

drop trigger if exists trg_events_updated_at on public.events;
create trigger trg_events_updated_at
  before update on public.events
  for each row execute function public.set_updated_at();

-- 3. Teams
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  team_code text not null unique check (team_code ~ '^[A-Za-z0-9_-]{2,24}$'),
  name text not null check (char_length(name) between 2 and 100),
  track text not null check (char_length(track) between 2 and 60),
  leader_name text not null check (char_length(leader_name) between 2 and 100),
  project_title text not null default '',
  description text not null default '',
  logo_url text not null default '',
  featured boolean not null default false,
  published boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_teams_published_track on public.teams (published, track);

drop trigger if exists trg_teams_updated_at on public.teams;
create trigger trg_teams_updated_at
  before update on public.teams
  for each row execute function public.set_updated_at();

-- 4. Team Members
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 100),
  role_title text not null default 'Builder',
  is_leader boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_team_members_team_id on public.team_members (team_id);

-- 5. Leaderboard
create table if not exists public.leaderboard (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null unique references public.teams (id) on delete cascade,
  innovation_score numeric(6, 2) not null default 0 check (innovation_score >= 0 and innovation_score <= 1000),
  architecture_score numeric(6, 2) not null default 0 check (architecture_score >= 0 and architecture_score <= 1000),
  execution_score numeric(6, 2) not null default 0 check (execution_score >= 0 and execution_score <= 1000),
  bonus_points numeric(6, 2) not null default 0 check (bonus_points >= 0 and bonus_points <= 2000),
  total_score numeric(8, 2) generated always as (innovation_score + architecture_score + execution_score + bonus_points) stored,
  last_delta numeric(7, 2) not null default 0,
  trend text not null default 'steady' check (trend in ('up', 'down', 'steady')),
  published boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_leaderboard_score on public.leaderboard (published, total_score desc);

drop trigger if exists trg_leaderboard_updated_at on public.leaderboard;
create trigger trg_leaderboard_updated_at
  before update on public.leaderboard
  for each row execute function public.set_updated_at();

-- 6. Winners
create table if not exists public.winners (
  id uuid primary key default gen_random_uuid(),
  position smallint not null unique check (position in (1, 2, 3)),
  team_id uuid not null references public.teams (id) on delete cascade,
  score numeric(8, 2) not null default 0 check (score >= 0),
  prize text not null default '',
  description text not null default '',
  announced_date timestamptz,
  published boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_winners_updated_at on public.winners;
create trigger trg_winners_updated_at
  before update on public.winners
  for each row execute function public.set_updated_at();

-- 7. Suggestions (private — public insert only, admin read/manage)
create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  name text not null default '' check (char_length(name) <= 100),
  team_name text not null default '' check (char_length(team_name) <= 100),
  category text not null check (category in (
    'Event Experience',
    'Workshops & Sessions',
    'Judging & Leaderboard',
    'Venue & Logistics',
    'Technical Support',
    'Other'
  )),
  message text not null check (char_length(message) between 10 and 1500),
  status text not null default 'new' check (status in ('new', 'reviewed', 'archived')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 500),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_suggestions_status_created on public.suggestions (status, created_at desc);

drop trigger if exists trg_suggestions_updated_at on public.suggestions;
create trigger trg_suggestions_updated_at
  before update on public.suggestions
  for each row execute function public.set_updated_at();

-- 7b. Event Feedback (private — public insert only, admin read/manage)
create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  overall_rating smallint not null check (overall_rating between 1 and 5),
  organization_rating smallint not null check (organization_rating between 1 and 5),
  learning_rating smallint not null check (learning_rating between 1 and 5),
  liked_most text not null check (char_length(liked_most) between 5 and 400),
  should_improve text not null check (char_length(should_improve) between 5 and 400),
  additional_suggestions text not null default '' check (char_length(additional_suggestions) <= 400),
  is_anonymous boolean not null default false,
  name text not null default '' check (char_length(name) <= 100),
  team_name text not null default '' check (char_length(team_name) <= 100),
  status text not null default 'new' check (status in ('new', 'reviewed', 'archived')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 500),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_feedback_status_created on public.feedback (status, created_at desc);
create index if not exists idx_feedback_overall_rating on public.feedback (overall_rating desc);

drop trigger if exists trg_feedback_updated_at on public.feedback;
create trigger trg_feedback_updated_at
  before update on public.feedback
  for each row execute function public.set_updated_at();

-- 8. Services / Activities
create table if not exists public.services (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 120),
  category text not null check (category in (
    'Workshop',
    'Competition',
    'Learning Session',
    'Cloud Activity',
    'Special Activity'
  )),
  description text not null check (char_length(description) between 5 and 1200),
  schedule text not null default '',
  location text not null default '',
  speaker text not null default '',
  icon_name text not null default 'cloud',
  image_url text not null default '',
  capacity text not null default '',
  published boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_services_published_order on public.services (published, display_order asc);

drop trigger if exists trg_services_updated_at on public.services;
create trigger trg_services_updated_at
  before update on public.services
  for each row execute function public.set_updated_at();

-- 9. Announcements
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 140),
  body text not null check (char_length(body) between 5 and 1200),
  category text not null default 'General' check (category in ('General', 'Schedule', 'Judging', 'Challenge', 'Urgent')),
  pinned boolean not null default false,
  published boolean not null default true,
  author_name text not null default 'Event Organizers',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_announcements_published on public.announcements (published, pinned desc, created_at desc);

drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

-- 10. Activity Logs (Admin audit trail — admin only)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  action text not null check (char_length(action) between 1 and 120),
  entity_type text not null check (char_length(entity_type) between 1 and 50),
  entity_title text not null default '' check (char_length(entity_title) <= 160),
  actor_email text not null default '' check (char_length(actor_email) <= 160),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_activity_logs_created on public.activity_logs (created_at desc);

-- ============================================================================
-- Schema & Table Grants (least privilege, enforced alongside RLS below)
-- ============================================================================
grant usage on schema public to anon, authenticated;

grant select on public.events, public.teams, public.team_members, public.leaderboard, public.winners, public.services, public.announcements to anon, authenticated;
grant insert on public.suggestions, public.feedback to anon, authenticated;

grant select, update, delete on public.suggestions, public.feedback to authenticated;
grant insert, update, delete on public.events, public.teams, public.team_members, public.leaderboard, public.winners, public.services, public.announcements to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert on public.activity_logs to authenticated;

-- ============================================================================
-- Row Level Security (RLS) Policies
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.leaderboard enable row level security;
alter table public.winners enable row level security;
alter table public.suggestions enable row level security;
alter table public.feedback enable row level security;
alter table public.services enable row level security;
alter table public.announcements enable row level security;
alter table public.activity_logs enable row level security;

-- Profiles
drop policy if exists "Users view own profile or admin" on public.profiles;
create policy "Users view own profile or admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "Users insert own participant profile" on public.profiles;
create policy "Users insert own participant profile"
  on public.profiles for insert
  with check (auth.uid() = id and (role = 'participant' or public.is_admin()));

drop policy if exists "Users update own profile without escalating role" on public.profiles;
create policy "Users update own profile without escalating role"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and (
      role = (select p.role from public.profiles p where p.id = auth.uid())
      or public.is_admin()
    )
  );

drop policy if exists "Admins manage all profiles" on public.profiles;
create policy "Admins manage all profiles"
  on public.profiles for all
  using (public.is_admin())
  with check (public.is_admin());

-- Events
drop policy if exists "Public reads events" on public.events;
create policy "Public reads events"
  on public.events for select
  using (true);

drop policy if exists "Admins manage events" on public.events;
create policy "Admins manage events"
  on public.events for all
  using (public.is_admin())
  with check (public.is_admin());

-- Teams
drop policy if exists "Public reads published teams" on public.teams;
create policy "Public reads published teams"
  on public.teams for select
  using (published = true or public.is_admin());

drop policy if exists "Admins manage teams" on public.teams;
create policy "Admins manage teams"
  on public.teams for all
  using (public.is_admin())
  with check (public.is_admin());

-- Team Members
drop policy if exists "Public reads members of published teams" on public.team_members;
create policy "Public reads members of published teams"
  on public.team_members for select
  using (
    exists (
      select 1 from public.teams t
      where t.id = team_members.team_id and (t.published = true or public.is_admin())
    )
  );

drop policy if exists "Admins manage team members" on public.team_members;
create policy "Admins manage team members"
  on public.team_members for all
  using (public.is_admin())
  with check (public.is_admin());

-- Leaderboard
drop policy if exists "Public reads published leaderboard" on public.leaderboard;
create policy "Public reads published leaderboard"
  on public.leaderboard for select
  using (published = true or public.is_admin());

drop policy if exists "Admins manage leaderboard" on public.leaderboard;
create policy "Admins manage leaderboard"
  on public.leaderboard for all
  using (public.is_admin())
  with check (public.is_admin());

-- Winners
drop policy if exists "Public reads published winners" on public.winners;
create policy "Public reads published winners"
  on public.winners for select
  using (published = true or public.is_admin());

drop policy if exists "Admins manage winners" on public.winners;
create policy "Admins manage winners"
  on public.winners for all
  using (public.is_admin())
  with check (public.is_admin());

-- Suggestions (PRIVATE — public insert only, NO public SELECT/UPDATE/DELETE)
drop policy if exists "Public submits new suggestions" on public.suggestions;
create policy "Public submits new suggestions"
  on public.suggestions for insert
  to anon, authenticated
  with check (status = 'new' and admin_notes = '');

drop policy if exists "Admins view and manage suggestions" on public.suggestions;
create policy "Admins view and manage suggestions"
  on public.suggestions for select
  using (public.is_admin());

drop policy if exists "Admins update suggestions" on public.suggestions;
create policy "Admins update suggestions"
  on public.suggestions for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete suggestions" on public.suggestions;
create policy "Admins delete suggestions"
  on public.suggestions for delete
  using (public.is_admin());

-- Event Feedback (PRIVATE — public insert only, NO public SELECT/UPDATE/DELETE)
drop policy if exists "Public submits new event feedback" on public.feedback;
create policy "Public submits new event feedback"
  on public.feedback for insert
  to anon, authenticated
  with check (
    status = 'new'
    and admin_notes = ''
    and (is_anonymous = false or (name = '' and team_name = ''))
  );

drop policy if exists "Admins view event feedback" on public.feedback;
create policy "Admins view event feedback"
  on public.feedback for select
  using (public.is_admin());

drop policy if exists "Admins update event feedback" on public.feedback;
create policy "Admins update event feedback"
  on public.feedback for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins delete event feedback" on public.feedback;
create policy "Admins delete event feedback"
  on public.feedback for delete
  using (public.is_admin());

-- Services
drop policy if exists "Public reads published services" on public.services;
create policy "Public reads published services"
  on public.services for select
  using (published = true or public.is_admin());

drop policy if exists "Admins manage services" on public.services;
create policy "Admins manage services"
  on public.services for all
  using (public.is_admin())
  with check (public.is_admin());

-- Announcements
drop policy if exists "Public reads published announcements" on public.announcements;
create policy "Public reads published announcements"
  on public.announcements for select
  using (published = true or public.is_admin());

drop policy if exists "Admins manage announcements" on public.announcements;
create policy "Admins manage announcements"
  on public.announcements for all
  using (public.is_admin())
  with check (public.is_admin());

-- Activity Logs (Admin-only)
drop policy if exists "Admins read activity logs" on public.activity_logs;
create policy "Admins read activity logs"
  on public.activity_logs for select
  using (public.is_admin());

drop policy if exists "Admins insert activity logs" on public.activity_logs;
create policy "Admins insert activity logs"
  on public.activity_logs for insert
  with check (public.is_admin());

-- ============================================================================
-- Realtime Publication (safe to re-run)
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array['events', 'teams', 'leaderboard', 'winners', 'announcements', 'services']
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
