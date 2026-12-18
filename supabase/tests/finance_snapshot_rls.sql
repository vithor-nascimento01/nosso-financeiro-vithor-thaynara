-- Execute only in an isolated test database/project. The transaction fixture is rolled back.
do $test$
declare
 h uuid := gen_random_uuid();
 a uuid := gen_random_uuid();
 b uuid := gen_random_uuid();
 x uuid := gen_random_uuid();
 p jsonb := '{"version":1,"entries":[],"salaries":{},"targets":{},"chat":[]}'::jsonb;
 n bigint;
begin
 begin
   insert into auth.users (id,aud,role,email) values
      (a,'authenticated','authenticated','synthetic-v-'||a||'@example.invalid'),
      (b,'authenticated','authenticated','synthetic-t-'||b||'@example.invalid'),
      (x,'authenticated','authenticated','synthetic-x-'||x||'@example.invalid');
   insert into public.finance_households(id,label) values (h,'Synthetic rollback fixture');
   insert into public.finance_members(household_id,user_id,member_slot) values (h,a,'v'),(h,b,'t');
   perform set_config('request.jwt.claim.sub',a::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',a::text,'role','authenticated','is_anonymous',false)::text,true);
   execute 'set local role authenticated';
   select count(*) into n from public.finance_members; if n <> 1 then raise exception 'Member isolation failed'; end if;
   insert into public.finance_snapshots(household_id,revision,parent_revision,payload) values (h,1,null,p);
   begin
     insert into public.finance_snapshots(household_id,revision,parent_revision,payload) values (h,1,null,p);
     raise exception 'Duplicate revision was accepted';
   exception when unique_violation then null; end;
   begin
     update public.finance_snapshots set payload = p where household_id=h and revision=1;
     raise exception 'Update was accepted';
   exception when insufficient_privilege then null; end;
   begin
     delete from public.finance_snapshots where household_id=h and revision=1;
     raise exception 'Delete was accepted';
   exception when insufficient_privilege then null; end;
   perform set_config('request.jwt.claim.sub',b::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',b::text,'role','authenticated','is_anonymous',false)::text,true);
   select count(*) into n from public.finance_snapshots where household_id=h;
   if n <> 1 then raise exception 'Couple sharing failed'; end if;
   insert into public.finance_snapshots(household_id,revision,parent_revision,payload) values (h,2,1,p);
   begin
     insert into public.finance_snapshots(household_id,revision,parent_revision,payload) values (h,4,3,p);
     raise exception 'Revision gap was accepted';
   exception when foreign_key_violation then null; end;
   perform set_config('request.jwt.claim.sub',x::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',x::text,'role','authenticated','is_anonymous',false)::text,true);
   select count(*) into n from public.finance_snapshots; if n <> 0 then raise exception 'Unauthorized read'; end if;
   begin
     insert into public.finance_snapshots(household_id,revision,parent_revision,payload) values (h,3,2,p);
     raise exception 'Unauthorized append';
   exception when insufficient_privilege then null; end;
   perform set_config('request.jwt.claim.sub',a::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',a::text,'role','authenticated','is_anonymous',true)::text,true);
   select count(*) into n from public.finance_snapshots; if n <> 0 then raise exception 'Anonymous auth read'; end if;
   execute 'reset role';
   raise exception using errcode='ZX001',message='Tests passed; roll back synthetic fixtures';
 exception when sqlstate 'ZX001' then
   raise notice 'All eight checks passed; synthetic fixtures rolled back';
 end;
 if exists (select 1 from public.finance_households where id=h) or exists (select 1 from auth.users where id in (a,b,x)) then raise exception 'Test fixture not rolled back'; end if;
end $test$;
select 'PASS: member isolation, couple sharing, unique revision, no update/delete, no gaps, outsider blocked, anonymous blocked, fixture rollback' as result;