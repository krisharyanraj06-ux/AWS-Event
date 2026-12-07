-- ============================================================================
-- Optional Dedicated Event Feedback Table (Private — Write-Only Public Insert)
-- ============================================================================
-- Safe to run multiple times (idempotent). Note: even before running this SQL,
-- the website automatically saves structured feedback privately into the
-- existing public.suggestions table under the same admin-only RLS policies.
-- Running this script enables storing new responses in a dedicated table.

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

-- Least-privilege table grants (NO SELECT/UPDATE/DELETE for anon)
grant insert on public.feedback to anon, authenticated;
grant select, update, delete on public.feedback to authenticated;

-- Row Level Security: public write-only insert, verified admins only read/manage
alter table public.feedback enable row level security;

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
