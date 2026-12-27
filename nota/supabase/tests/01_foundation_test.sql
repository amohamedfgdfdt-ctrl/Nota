\set ON_ERROR_STOP on
\set QUIET on
create function public.ok(cond boolean, label text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'pass: %', label;
end $$;
create function public.denied(stmt text, label text) returns void language plpgsql as $$
begin
  begin execute stmt;
  exception when others then
    if sqlstate in ('42501','P0001') then raise notice 'pass: %', label; return; end if;
    raise;
  end;
  raise exception 'FAIL: % (statement was allowed)', label;
end $$;
create function public.affected(stmt text) returns bigint language plpgsql as $$
declare n bigint; begin execute stmt; get diagnostics n = row_count; return n; end $$;

insert into auth.users values
 ('00000000-0000-0000-0000-00000000000a','amal@example.test','{"display_name":"Amal","account_type":"individual","locale":"ar"}'),
 ('00000000-0000-0000-0000-00000000000b','biz@example.test','{"display_name":"Basem","account_type":"business","organization_name":"Test Org"}'),
 ('00000000-0000-0000-0000-00000000000c','pro@example.test','{"display_name":"Test Workshop","account_type":"provider","provider_kind":"workshop","status":"verified"}'),
 ('00000000-0000-0000-0000-00000000000d','evil@example.test','{"account_type":"admin","provider_kind":"x","display_name":"   "}');

select ok((select count(*)=4 from profiles), 'every account gets a profile');
select ok((select account_type='individual' and display_name='evil' from profiles where id::text like '%d'), 'hostile metadata falls back safely');
select ok((select count(*)=0 from platform_admins), 'sign-up cannot create an admin');
select ok((select status='unverified' from providers), 'sign-up cannot create a verified provider');
select ok((select role='owner' from organization_members), 'business sign-up creates an owned organization');

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select ok((select count(*)=1 from profiles), 'user sees only own profile');
select ok((select count(*)=0 from organizations), 'non-member sees no organization');
select ok((select count(*)=0 from organization_members), 'non-member sees no members');
select ok((select count(*)=0 from providers), 'other users see no provider row yet');
select ok((select count(*)=0 from audit_logs), 'non-admin sees no audit entries');
select ok(affected($$update profiles set display_name='x' where id::text like '%b'$$)=0, 'cannot edit another profile');
select ok(affected($$update profiles set display_name='Amal H' where id=auth.uid()$$)=1, 'can edit own name');
select denied($$update profiles set account_type='business'$$, 'cannot change account type');
select denied($$insert into platform_admins(user_id) values (auth.uid())$$, 'cannot become admin');
select denied($$select * from platform_admins$$, 'cannot list admins');
select denied($$insert into organization_members(organization_id,user_id,role) values (gen_random_uuid(), auth.uid(), 'owner')$$, 'cannot join an organization');
select denied($$insert into audit_logs(action,entity_type) values ('x','y')$$, 'cannot forge audit entries');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select denied($$update providers set status='verified'$$, 'provider cannot verify itself');
select denied($$insert into providers(owner_user_id,display_name,status) values (auth.uid(),'x','verified')$$, 'cannot insert a provider row');
select ok(affected($$update providers set display_name='Renamed'$$)=1, 'unverified provider can rename');
reset role;
update providers set status='verified';
set role authenticated;
select ok(affected($$update providers set display_name='Someone Else'$$)=0, 'verified provider cannot rename');

set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select ok((select count(*)=1 from organizations), 'owner sees the organization');
select ok(affected($$update organizations set name='New Name'$$)=1, 'owner can rename it');
reset role;
insert into organization_members select id, '00000000-0000-0000-0000-00000000000a', 'member' from organizations;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select ok(affected($$update organizations set name='Hijack'$$)=0, 'plain member cannot rename');

set role anon;
select denied($$select * from profiles$$, 'anonymous cannot read profiles');
select denied($$select * from providers$$, 'anonymous cannot read providers');

set role service_role;
select denied($$update audit_logs set action='x'$$, 'server role cannot edit audit entries');
select denied($$delete from audit_logs$$, 'server role cannot delete audit entries');
select denied($$truncate audit_logs$$, 'server role cannot truncate audit entries');
reset role;
delete from auth.users where id::text like '%a';
select ok((select count(*)=0 from profiles where id::text like '%a'), 'account deletion removes the profile');
select ok((select count(*)>0 from audit_logs where action='delete'), 'deletion stays in the audit log');
