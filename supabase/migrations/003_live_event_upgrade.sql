-- ============================================================================
-- AWS Student Builder Group — PromptPixel 2.0
-- Migration 003: Live Event Management System Upgrade (Non-Destructive)
-- ============================================================================
-- Safe to run multiple times (idempotent). Preserves all existing tables and
-- data without dropping anything. Paste into Supabase SQL Editor and click Run.
--
-- IMPORTANT — CONFIGURING YOUR 3 AUTHORIZED ADMIN ACCOUNTS:
--   Slot 1 is pre-assigned to krisharyanraj06@gmail.com.
--   After running this script, assign Slots 2 and 3 (or manage them inside
--   Admin Dashboard -> Admin Settings):
--
--     update public.admin_allowlist
--       set email = 'second-admin@example.com', display_name = 'Co-Organizer 1', is_active = true
--       where slot = 2;
--     update public.admin_allowlist
--       set email = 'third-admin@example.com', display_name = 'Co-Organizer 2', is_active = true
--       where slot = 3;
--
--   Then create their login accounts in Supabase Dashboard -> Authentication
--   -> Users (Add User, confirm email) and disable public signups under
--   Authentication -> Providers -> Email -> Allow new users to sign up (OFF).
-- ============================================================================

create extension if not exists "pgcrypto";

-- Ensure updated_at helper exists
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 0. Ensure social columns on events & dedicated private feedback table exist
-- ----------------------------------------------------------------------------
alter table public.events add column if not exists social_youtube text not null default '';
alter table public.events add column if not exists social_builder_center text not null default '';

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

-- ----------------------------------------------------------------------------
-- 1. Strict 3-Account Server-Side Admin Allowlist
-- ----------------------------------------------------------------------------
create table if not exists public.admin_allowlist (
  slot smallint primary key check (slot in (1, 2, 3)),
  email text unique check (
    email is null
    or (
      char_length(email) between 5 and 160
      and email = lower(email)
      and position('@' in email) > 1
    )
  ),
  display_name text not null default '' check (char_length(display_name) <= 100),
  is_active boolean not null default false,
  added_by text not null default 'system' check (char_length(added_by) <= 160),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint chk_admin_allowlist_active_has_email check (is_active = false or email is not null)
);

-- Seed the 3 fixed slots idempotently (Slot 1 = primary owner; Slots 2 & 3 = unassigned)
insert into public.admin_allowlist (slot, email, display_name, is_active, added_by)
values
  (1, 'krisharyanraj06@gmail.com', 'Primary Organizer', true, 'bootstrap'),
  (2, null, '', false, 'bootstrap'),
  (3, null, '', false, 'bootstrap')
on conflict (slot) do nothing;

-- Normalize email casing & protect against removing the very last active admin
create or replace function public.guard_admin_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  remaining_active integer;
begin
  if tg_op = 'DELETE' then
    raise exception 'Fixed 3-slot admin allowlist rows cannot be deleted. Clear the slot email instead.';
  end if;

  if new.email is not null then
    new.email := nullif(lower(btrim(new.email)), '');
  end if;

  if new.email is null then
    new.is_active := false;
  end if;

  if tg_op = 'UPDATE' and old.is_active = true and new.is_active = false then
    select count(*) into remaining_active
    from public.admin_allowlist
    where slot <> old.slot and is_active = true and email is not null;

    if remaining_active = 0 then
      raise exception 'At least one active administrator account must remain in the allowlist.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_admin_allowlist_guard on public.admin_allowlist;
create trigger trg_admin_allowlist_guard
  before insert or update or delete on public.admin_allowlist
  for each row execute function public.guard_admin_allowlist();

drop trigger if exists trg_admin_allowlist_updated_at on public.admin_allowlist;
create trigger trg_admin_allowlist_updated_at
  before update on public.admin_allowlist
  for each row execute function public.set_updated_at();

-- Keep public.profiles.role synchronized when allowlist slots change
create or replace function public.sync_profile_roles_from_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.email is not null and (new.email is distinct from old.email or new.is_active = false) then
    update public.profiles
    set role = 'participant', title = 'Participant'
    where lower(email) = lower(old.email)
      and not exists (
        select 1 from public.admin_allowlist a
        where a.is_active = true and a.email is not null and lower(a.email) = lower(old.email)
      );
  end if;

  if new.email is not null and new.is_active = true then
    update public.profiles
    set role = 'admin',
        title = case when coalesce(title, '') in ('', 'Participant') then 'Event Administrator' else title end
    where lower(email) = lower(new.email);
  end if;

  return new;
end;
$$;

drop trigger if exists trg_admin_allowlist_sync_profiles on public.admin_allowlist;
create trigger trg_admin_allowlist_sync_profiles
  after update on public.admin_allowlist
  for each row execute function public.sync_profile_roles_from_allowlist();

-- Authoritative server-side predicate: ONLY confirmed auth users in the active 3-slot allowlist
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from auth.users u
    join public.admin_allowlist a
      on a.slot in (1, 2, 3)
     and a.is_active = true
     and a.email is not null
     and lower(a.email) = lower(coalesce(u.email, ''))
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
  );
$$;

-- Safe RPC for authenticated client sessions to verify their own server-side admin status
create or replace function public.verify_admin_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  v_slot smallint;
  v_display text;
begin
  if v_uid is null then
    return jsonb_build_object('is_admin', false, 'slot', null, 'max_admins', 3);
  end if;

  select u.email, u.email_confirmed_at
    into v_email, v_confirmed
  from auth.users u
  where u.id = v_uid;

  if v_email is null or v_confirmed is null then
    return jsonb_build_object(
      'is_admin', false,
      'slot', null,
      'email_confirmed', false,
      'max_admins', 3
    );
  end if;

  select a.slot, a.display_name
    into v_slot, v_display
  from public.admin_allowlist a
  where a.slot in (1, 2, 3)
    and a.is_active = true
    and a.email is not null
    and lower(a.email) = lower(v_email)
  limit 1;

  return jsonb_build_object(
    'is_admin', v_slot is not null,
    'slot', v_slot,
    'display_name', coalesce(v_display, ''),
    'email', v_email,
    'email_confirmed', true,
    'max_admins', 3
  );
end;
$$;

revoke all on function public.verify_admin_access() from public;
grant execute on function public.verify_admin_access() to authenticated;

-- Prevent anyone from setting profiles.role = 'admin' outside the 3-slot allowlist
create or replace function public.enforce_profile_admin_allowlist()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role = 'admin' then
    if not exists (
      select 1 from public.admin_allowlist a
      where a.slot in (1, 2, 3)
        and a.is_active = true
        and a.email is not null
        and lower(a.email) = lower(coalesce(new.email, ''))
    ) then
      raise exception 'Only the 3 pre-approved accounts in admin_allowlist may hold the admin role.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_enforce_admin_allowlist on public.profiles;
create trigger trg_profiles_enforce_admin_allowlist
  before insert or update on public.profiles
  for each row execute function public.enforce_profile_admin_allowlist();

-- Update new-user signup trigger to respect the strict 3-slot allowlist
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_allowed boolean := false;
  initial_role text := 'participant';
begin
  if new.email is not null and new.email_confirmed_at is not null then
    select exists (
      select 1 from public.admin_allowlist a
      where a.slot in (1, 2, 3)
        and a.is_active = true
        and a.email is not null
        and lower(a.email) = lower(new.email)
    ) into is_allowed;
  end if;

  if is_allowed then
    initial_role := 'admin';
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

-- Demote any existing profile accidentally marked admin if not in active allowlist
update public.profiles p
set role = 'participant', title = 'Participant'
where p.role = 'admin'
  and not exists (
    select 1 from public.admin_allowlist a
    where a.slot in (1, 2, 3)
      and a.is_active = true
      and a.email is not null
      and lower(a.email) = lower(coalesce(p.email, ''))
  );

-- ----------------------------------------------------------------------------
-- 2. Teams Approval Workflow & Current Round Metadata (Non-Destructive)
-- ----------------------------------------------------------------------------
alter table public.teams
  add column if not exists approval_status text not null default 'approved'
  check (approval_status in ('pending', 'approved', 'rejected'));

alter table public.teams
  add column if not exists current_round integer not null default 1
  check (current_round between 1 and 20);

alter table public.teams
  add column if not exists competition_status text not null default 'in_progress'
  check (competition_status in ('in_progress', 'qualified', 'eliminated', 'finalist'));

create index if not exists idx_teams_approval_published
  on public.teams (approval_status, published, team_code);

-- Store private team registrant contact email in a separate admin-only table
-- so direct anon REST queries to public.teams can NEVER leak registrant emails.
create table if not exists public.team_contacts (
  team_id uuid primary key references public.teams (id) on delete cascade,
  contact_email text not null check (char_length(contact_email) between 5 and 160),
  institution text not null default '' check (char_length(institution) <= 140),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_team_contacts_updated_at on public.team_contacts;
create trigger trg_team_contacts_updated_at
  before update on public.team_contacts
  for each row execute function public.set_updated_at();

-- Safe public team registration RPC (creates a PENDING unpublished team + roster + private contact)
create or replace function public.register_team_public(
  p_team_code text,
  p_name text,
  p_track text,
  p_leader_name text,
  p_members text[],
  p_project_title text default '',
  p_description text default '',
  p_contact_email text default '',
  p_institution text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text := upper(btrim(coalesce(p_team_code, '')));
  v_name text := btrim(coalesce(p_name, ''));
  v_track text := btrim(coalesce(p_track, ''));
  v_leader text := btrim(coalesce(p_leader_name, ''));
  v_project text := left(btrim(coalesce(p_project_title, '')), 140);
  v_desc text := left(btrim(coalesce(p_description, '')), 1000);
  v_email text := lower(btrim(coalesce(p_contact_email, '')));
  v_inst text := left(btrim(coalesce(p_institution, '')), 140);
  v_team_id uuid;
  v_member text;
  v_clean_members text[] := array[]::text[];
  v_added_count integer := 0;
begin
  if v_code !~ '^[A-Za-z0-9_-]{2,24}$' then
    raise exception 'Team ID must be 2-24 characters using letters, numbers, hyphens, or underscores.'
      using errcode = '22023';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 100 then
    raise exception 'Team name must be between 2 and 100 characters.'
      using errcode = '22023';
  end if;
  if char_length(v_track) < 2 or char_length(v_track) > 60 then
    raise exception 'Track must be between 2 and 60 characters.'
      using errcode = '22023';
  end if;
  if char_length(v_leader) < 2 or char_length(v_leader) > 100 then
    raise exception 'Team leader name must be between 2 and 100 characters.'
      using errcode = '22023';
  end if;
  if char_length(v_email) < 5 or char_length(v_email) > 160 or position('@' in v_email) <= 1 then
    raise exception 'Please provide a valid contact email address.'
      using errcode = '22023';
  end if;

  -- Deduplicate and trim up to 8 members
  if p_members is not null then
    foreach v_member in array p_members loop
      v_member := left(btrim(coalesce(v_member, '')), 100);
      if char_length(v_member) > 0 and not (lower(v_member) = any (select lower(x) from unnest(v_clean_members) x)) then
        v_clean_members := array_append(v_clean_members, v_member);
        v_added_count := v_added_count + 1;
        exit when v_added_count >= 8;
      end if;
    end loop;
  end if;

  if array_length(v_clean_members, 1) is null then
    v_clean_members := array[v_leader];
  elsif not (lower(v_leader) = any (select lower(x) from unnest(v_clean_members) x)) and array_length(v_clean_members, 1) < 8 then
    v_clean_members := array_prepend(v_leader, v_clean_members);
  end if;

  insert into public.teams (
    team_code,
    name,
    track,
    leader_name,
    project_title,
    description,
    logo_url,
    featured,
    published,
    approval_status,
    current_round,
    competition_status
  ) values (
    v_code,
    v_name,
    v_track,
    v_leader,
    v_project,
    v_desc,
    '',
    false,
    false,
    'pending',
    1,
    'in_progress'
  )
  returning id into v_team_id;

  foreach v_member in array v_clean_members loop
    insert into public.team_members (team_id, full_name, role_title, is_leader)
    values (
      v_team_id,
      v_member,
      case when lower(v_member) = lower(v_leader) then 'Team Lead' else 'Builder' end,
      lower(v_member) = lower(v_leader)
    );
  end loop;

  insert into public.team_contacts (team_id, contact_email, institution)
  values (v_team_id, v_email, v_inst);

  return v_team_id;
end;
$$;

revoke all on function public.register_team_public(text, text, text, text, text[], text, text, text, text) from public;
grant execute on function public.register_team_public(text, text, text, text, text[], text, text, text, text) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Multi-Round Competition Management & Team Round History
-- ----------------------------------------------------------------------------
create table if not exists public.competition_rounds (
  id uuid primary key default gen_random_uuid(),
  round_number integer not null unique check (round_number between 1 and 20),
  name text not null check (char_length(name) between 2 and 100),
  day_label text not null default 'Day 1' check (char_length(day_label) <= 40),
  description text not null default '' check (char_length(description) <= 400),
  status text not null default 'upcoming' check (status in ('upcoming', 'active', 'completed')),
  is_finale boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_competition_rounds_updated_at on public.competition_rounds;
create trigger trg_competition_rounds_updated_at
  before update on public.competition_rounds
  for each row execute function public.set_updated_at();

-- Seed default 3 PromptPixel 2.0 rounds idempotently
insert into public.competition_rounds (round_number, name, day_label, description, status, is_finale)
values
  (1, 'Prompt-post', 'Day 1', 'Creative prompt engineering and rapid visual-narrative ideation.', 'completed', false),
  (2, 'Hack-the-logo', 'Day 1', 'Precision design logic, brand deconstruction, and iterative prompt refinement.', 'completed', false),
  (3, 'Web Command', 'Day 2 · Finale', 'Rigorous full-fledged hackathon-style Grand Finale solving real-world problem statements.', 'active', true)
on conflict (round_number) do nothing;

create table if not exists public.team_round_progress (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  round_id uuid not null references public.competition_rounds (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'in_progress', 'qualified', 'eliminated', 'finalist')),
  score numeric(6, 2) not null default 0 check (score >= 0 and score <= 1000),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (team_id, round_id)
);

create index if not exists idx_team_round_progress_team on public.team_round_progress (team_id);
create index if not exists idx_team_round_progress_round on public.team_round_progress (round_id);

drop trigger if exists trg_team_round_progress_updated_at on public.team_round_progress;
create trigger trg_team_round_progress_updated_at
  before update on public.team_round_progress
  for each row execute function public.set_updated_at();

-- Immutable competition history log (admin-only direct table access to protect actor_email & notes)
create table if not exists public.team_round_history (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams (id) on delete cascade,
  round_id uuid references public.competition_rounds (id) on delete set null,
  round_number integer not null default 1,
  round_name text not null default '' check (char_length(round_name) <= 100),
  previous_status text not null default 'pending' check (char_length(previous_status) <= 30),
  new_status text not null check (char_length(new_status) <= 30),
  previous_score numeric(6, 2) not null default 0,
  new_score numeric(6, 2) not null default 0,
  note text not null default '' check (char_length(note) <= 240),
  actor_email text not null default '' check (char_length(actor_email) <= 160),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_team_round_history_team_created
  on public.team_round_history (team_id, created_at desc);

-- Sanitized public RPC returning competition history for an approved+published team (no admin emails/notes)
create or replace function public.get_public_team_history(p_team_id uuid)
returns table (
  id uuid,
  round_number integer,
  round_name text,
  previous_status text,
  new_status text,
  new_score numeric,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    h.id,
    h.round_number,
    h.round_name,
    h.previous_status,
    h.new_status,
    h.new_score,
    h.created_at
  from public.team_round_history h
  join public.teams t on t.id = h.team_id
  where h.team_id = p_team_id
    and t.published = true
    and t.approval_status = 'approved'
  order by h.created_at desc
  limit 40;
$$;

revoke all on function public.get_public_team_history(uuid) from public;
grant execute on function public.get_public_team_history(uuid) to anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Advanced Leaderboard: Explicit Numeric Score + Manual Ranking Overrides
-- ----------------------------------------------------------------------------
alter table public.leaderboard
  add column if not exists numeric_score numeric(8, 2) not null default 0
  check (numeric_score >= 0 and numeric_score <= 10000);

alter table public.leaderboard
  add column if not exists manual_rank integer
  check (manual_rank is null or (manual_rank >= 1 and manual_rank <= 500));

alter table public.leaderboard
  add column if not exists manual_override boolean not null default false;

alter table public.leaderboard
  add column if not exists override_reason text not null default ''
  check (char_length(override_reason) <= 240);

alter table public.leaderboard
  add column if not exists override_updated_by text not null default ''
  check (char_length(override_updated_by) <= 160);

alter table public.leaderboard
  add column if not exists override_updated_at timestamptz;

-- Immutable ranking change audit trail (admin-only)
create table if not exists public.ranking_audit_logs (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references public.teams (id) on delete set null,
  team_name text not null check (char_length(team_name) between 1 and 120),
  previous_rank integer not null check (previous_rank >= 0),
  new_rank integer not null check (new_rank >= 0),
  change_type text not null check (change_type in (
    'manual_override',
    'move_up',
    'move_down',
    'clear_override',
    'clear_all',
    'auto_recalc'
  )),
  reason text not null default '' check (char_length(reason) <= 240),
  actor_email text not null default '' check (char_length(actor_email) <= 160),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_ranking_audit_logs_created
  on public.ranking_audit_logs (created_at desc);

-- ----------------------------------------------------------------------------
-- 5. Suggestion Box Status Upgrade (Pending / Reviewed / Implemented)
-- ----------------------------------------------------------------------------
do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.suggestions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.suggestions drop constraint if exists %I', c_name);
  end loop;
end $$;

alter table public.suggestions
  add constraint suggestions_status_check
  check (status in ('pending', 'new', 'reviewed', 'implemented', 'archived'));

alter table public.suggestions
  alter column status set default 'pending';

-- Non-destructively normalize legacy 'new' suggestion rows to 'pending'
update public.suggestions
set status = 'pending'
where status = 'new';

-- ----------------------------------------------------------------------------
-- 6. Least-Privilege Grants & Row Level Security (RLS)
-- ----------------------------------------------------------------------------
grant select on public.competition_rounds, public.team_round_progress to anon, authenticated;
grant insert on public.feedback to anon, authenticated;

grant select, update, delete on public.feedback to authenticated;
grant insert, update, delete on public.competition_rounds, public.team_round_progress to authenticated;
grant select, insert on public.team_round_history, public.ranking_audit_logs to authenticated;
grant select, insert, update, delete on public.team_contacts to authenticated;
grant select, insert, update on public.admin_allowlist to authenticated;

alter table public.feedback enable row level security;
alter table public.admin_allowlist enable row level security;
alter table public.team_contacts enable row level security;
alter table public.competition_rounds enable row level security;
alter table public.team_round_progress enable row level security;
alter table public.team_round_history enable row level security;
alter table public.ranking_audit_logs enable row level security;

-- Admin allowlist: verified admins only
drop policy if exists "Admins view allowlist" on public.admin_allowlist;
create policy "Admins view allowlist"
  on public.admin_allowlist for select
  using (public.is_admin());

drop policy if exists "Admins update allowlist" on public.admin_allowlist;
create policy "Admins update allowlist"
  on public.admin_allowlist for update
  using (public.is_admin())
  with check (public.is_admin() and slot in (1, 2, 3));

-- Private team contacts: verified admins only
drop policy if exists "Admins manage team contacts" on public.team_contacts;
create policy "Admins manage team contacts"
  on public.team_contacts for all
  using (public.is_admin())
  with check (public.is_admin());

-- Tighten public Teams read to approved + published teams only
drop policy if exists "Public reads published teams" on public.teams;
create policy "Public reads published teams"
  on public.teams for select
  using ((published = true and approval_status = 'approved') or public.is_admin());

-- Tighten public Team Members read to approved + published teams only
drop policy if exists "Public reads members of published teams" on public.team_members;
create policy "Public reads members of published teams"
  on public.team_members for select
  using (
    exists (
      select 1 from public.teams t
      where t.id = team_members.team_id
        and ((t.published = true and t.approval_status = 'approved') or public.is_admin())
    )
  );

-- Competition rounds: public read, admin write
drop policy if exists "Public reads competition rounds" on public.competition_rounds;
create policy "Public reads competition rounds"
  on public.competition_rounds for select
  using (true);

drop policy if exists "Admins manage competition rounds" on public.competition_rounds;
create policy "Admins manage competition rounds"
  on public.competition_rounds for all
  using (public.is_admin())
  with check (public.is_admin());

-- Team round progress: public reads approved+published teams, admin writes
drop policy if exists "Public reads approved team round progress" on public.team_round_progress;
create policy "Public reads approved team round progress"
  on public.team_round_progress for select
  using (
    exists (
      select 1 from public.teams t
      where t.id = team_round_progress.team_id
        and ((t.published = true and t.approval_status = 'approved') or public.is_admin())
    )
  );

drop policy if exists "Admins manage team round progress" on public.team_round_progress;
create policy "Admins manage team round progress"
  on public.team_round_progress for all
  using (public.is_admin())
  with check (public.is_admin());

-- Team round history: admin-only direct access (public reads sanitized subset via get_public_team_history RPC)
drop policy if exists "Admins read team round history" on public.team_round_history;
create policy "Admins read team round history"
  on public.team_round_history for select
  using (public.is_admin());

drop policy if exists "Admins insert team round history" on public.team_round_history;
create policy "Admins insert team round history"
  on public.team_round_history for insert
  with check (public.is_admin());

-- Ranking audit logs: immutable admin-only trail
drop policy if exists "Admins read ranking audit logs" on public.ranking_audit_logs;
create policy "Admins read ranking audit logs"
  on public.ranking_audit_logs for select
  using (public.is_admin());

drop policy if exists "Admins insert ranking audit logs" on public.ranking_audit_logs;
create policy "Admins insert ranking audit logs"
  on public.ranking_audit_logs for insert
  with check (public.is_admin());

-- Suggestions: accept both 'pending' and legacy 'new' on write-only public insert
drop policy if exists "Public submits new suggestions" on public.suggestions;
create policy "Public submits new suggestions"
  on public.suggestions for insert
  to anon, authenticated
  with check (status in ('pending', 'new') and admin_notes = '');

-- Event Feedback policies (idempotent)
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

-- ----------------------------------------------------------------------------
-- 7. Supabase Realtime Publication (PUBLIC non-sensitive tables ONLY)
-- Private tables (suggestions, feedback, admin_allowlist, team_contacts,
-- activity_logs, ranking_audit_logs, team_round_history) are intentionally EXCLUDED.
-- ----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'events',
    'teams',
    'team_members',
    'leaderboard',
    'winners',
    'announcements',
    'services',
    'competition_rounds',
    'team_round_progress'
  ]
  loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
