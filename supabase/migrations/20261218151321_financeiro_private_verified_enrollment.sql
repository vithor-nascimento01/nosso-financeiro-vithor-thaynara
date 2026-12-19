-- Private pre-authorization, separate from actual Supabase Auth user enrollment.
-- No email addresses or users belong in this migration.
create schema finance_private;
revoke all on schema finance_private from public, anon, authenticated;
create table finance_private.allowed_members (
  household_id uuid not null references public.finance_households(id) on delete restrict,
  member_slot text not null check (member_slot in ('v','t')),
  email text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
  claimed_user_id uuid,
  claimed_at timestamptz,
  primary key (household_id, member_slot), unique(email),
  check ((claimed_user_id is null) = (claimed_at is null))
);
alter table finance_private.allowed_members enable row level security;
revoke all on finance_private.allowed_members from public, anon, authenticated;

-- Only Supabase's managed Auth user row, once verified, can claim an approved email.
-- Untrusted user_metadata/JWT claims are never used for enrollment.
create function finance_private.link_confirmed_member()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  invite finance_private.allowed_members%rowtype;
begin
  if new.email is null or new.email_confirmed_at is null or coalesce(new.is_anonymous,false) then return new; end if;
  select * into invite from finance_private.allowed_members a
    where a.email = lower(btrim(new.email)) and a.claimed_user_id is null for update;
  if not found then return new; end if;
  insert into public.finance_members(household_id,user_id,member_slot)
    values(invite.household_id,new.id,invite.member_slot)
    on conflict do nothing;
  if exists (select 1 from public.finance_members m where
    m.household_id=invite.household_id and m.user_id=new.id and m.member_slot=invite.member_slot) then
    update finance_private.allowed_members set claimed_user_id=new.id, claimed_at=now()
      where household_id=invite.household_id and member_slot=invite.member_slot and claimed_user_id is null;
  end if;
  return new;
end;
$$;
revoke all on function finance_private.link_confirmed_member() from public, anon, authenticated;
create trigger finance_link_confirmed_member
  after insert or update of email, email_confirmed_at, is_anonymous on auth.users
  for each row execute function finance_private.link_confirmed_member();
