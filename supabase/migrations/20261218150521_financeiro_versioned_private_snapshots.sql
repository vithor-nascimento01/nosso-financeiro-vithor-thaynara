-- Empty, dedicated Financeiro VT-GI project. No existing records are migrated.
-- Each new revision is immutable; concurrent writes cannot replace a prior revision.
create table public.finance_households (
  id uuid primary key default gen_random_uuid(),
  label text not null check (length(btrim(label)) between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.finance_members (
  household_id uuid not null references public.finance_households(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_slot text not null check (member_slot in ('v','t')),
  created_at timestamptz not null default now(),
  primary key (household_id, user_id),
  unique (household_id, member_slot)
);
create index finance_members_user_id_idx on public.finance_members (user_id, household_id);
create table public.finance_snapshots (
  household_id uuid not null references public.finance_households(id) on delete restrict,
  revision integer not null check (revision > 0),
  parent_revision integer,
  payload jsonb not null,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (household_id, revision),
  foreign key (household_id, parent_revision) references public.finance_snapshots(household_id, revision) on delete restrict,
  check ((revision = 1 and parent_revision is null) or (revision > 1 and parent_revision is not null and parent_revision = revision - 1)),
  check (jsonb_typeof(payload) = 'object' and payload ?& array['version','entries','salaries','targets','chat']
    and payload->'version' = '1'::jsonb
    and jsonb_typeof(payload->'entries') = 'array'
    and jsonb_typeof(payload->'salaries') = 'object'
    and jsonb_typeof(payload->'targets') = 'object'
    and jsonb_typeof(payload->'chat') = 'array'
    and octet_length(payload::text) <= 1048576)
);
alter table public.finance_households enable row level security;
alter table public.finance_members enable row level security;
alter table public.finance_snapshots enable row level security;

revoke all on public.finance_households, public.finance_members, public.finance_snapshots from public, anon, authenticated;
grant select on public.finance_households, public.finance_members, public.finance_snapshots to authenticated;
grant insert (household_id, revision, parent_revision, payload) on public.finance_snapshots to authenticated;

create policy "member_reads_own_membership" on public.finance_members for select to authenticated
using ((select auth.uid()) = user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean), false));

create policy "member_reads_household" on public.finance_households for select to authenticated
using (exists (select 1 from public.finance_members m where m.household_id = finance_households.id and m.user_id = (select auth.uid())));

create policy "member_reads_snapshots" on public.finance_snapshots for select to authenticated
using (exists (select 1 from public.finance_members m where m.household_id = finance_snapshots.household_id and m.user_id = (select auth.uid())));

create policy "member_appends_snapshot" on public.finance_snapshots for insert to authenticated
with check (created_by = (select auth.uid()) and exists (select 1 from public.finance_members m where m.household_id = finance_snapshots.household_id and m.user_id = (select auth.uid())));

-- Household membership is granted explicitly by administrator following identity verification.
-- No signup, enrollment or public read access is granted by this migration.
insert into public.finance_households (label) values ('Nosso Financeiro VT-GI');
