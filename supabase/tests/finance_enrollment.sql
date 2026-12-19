-- Isolated test project only; all synthetic data is rolled back.
do $test$
declare h uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); x uuid:=gen_random_uuid();
  ea text:='finance-v-'||a||'@example.invalid'; eb text:='finance-t-'||b||'@example.invalid';
begin
 begin
  insert into public.finance_households(id,label) values(h,'Synthetic enrollment rollback fixture');
  insert into finance_private.allowed_members(household_id,member_slot,email) values(h,'v',ea),(h,'t',eb);
  insert into auth.users(id,aud,role,email,is_anonymous) values(a,'authenticated','authenticated',ea,false);
  if exists(select 1 from public.finance_members where user_id=a) then raise exception 'Unconfirmed email enrolled'; end if;
  update auth.users set email_confirmed_at=now() where id=a;
  if not exists(select 1 from public.finance_members where household_id=h and user_id=a and member_slot='v') then raise exception 'Confirmed approved email did not enroll'; end if;
  insert into auth.users(id,aud,role,email,email_confirmed_at,is_anonymous) values(b,'authenticated','authenticated',eb,now(),false);
  if not exists(select 1 from public.finance_members where household_id=h and user_id=b and member_slot='t') then raise exception 'Second approved user did not enroll'; end if;
  insert into auth.users(id,aud,role,email,email_confirmed_at,is_anonymous) values(x,'authenticated','authenticated','finance-x-'||x||'@example.invalid',now(),false);
  if exists(select 1 from public.finance_members where user_id=x) then raise exception 'Unapproved user enrolled'; end if;
  if (select count(*) from finance_private.allowed_members where household_id=h and claimed_user_id is not null)<>2 then raise exception 'Claim states incorrect'; end if;
  if has_schema_privilege('anon','finance_private','USAGE') or has_schema_privilege('authenticated','finance_private','USAGE') or has_function_privilege('authenticated','finance_private.link_confirmed_member()','EXECUTE') then raise exception 'Private enrollment grant'; end if;
  raise exception using errcode='ZX002',message='Rollback successful synthetic test';
 exception when sqlstate 'ZX002' then null;
 end;
 if exists(select 1 from public.finance_households where id=h) or exists(select 1 from auth.users where id in(a,b,x)) then raise exception 'Fixture remained'; end if;
end $test$;
select 'PASS: unverified user blocked, both verified invited users mapped, outsider blocked, private access denied, fixtures rolled back' as result;