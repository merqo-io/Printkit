begin;
select plan(13);

insert into auth.users (id, email) values
  ('f1111111-1111-4111-8111-111111111111', 'showcase@test.dev');
insert into printkit.showcase_vendors (vendor_id, label)
  values ('f1111111-1111-4111-8111-111111111111', 'Demo cart');

select ok((select relrowsecurity from pg_class where oid = 'printkit.showcase_vendors'::regclass), 'RLS on showcase_vendors');
select throws_ok(
  $$ update printkit.showcase_vendors set label = '' $$,
  '23514', null, 'an empty label is refused');

set local role anon;
select throws_ok($$ select * from printkit.showcase_vendors $$, '42501', null, 'anon cannot select');
select throws_ok(
  $$ insert into printkit.showcase_vendors (vendor_id, label) values (gen_random_uuid(), 'x') $$,
  '42501', null, 'anon cannot insert');

set local role authenticated;
set local request.jwt.claims = '{"sub":"f1111111-1111-4111-8111-111111111111"}';
select throws_ok($$ select * from printkit.showcase_vendors $$, '42501', null, 'authenticated cannot select, even a listed account');
select throws_ok(
  $$ insert into printkit.showcase_vendors (vendor_id, label) values (gen_random_uuid(), 'x') $$,
  '42501', null, 'authenticated cannot insert');

set local role service_role;
select results_eq($$ select label from printkit.showcase_vendors $$, $$ values ('Demo cart'::text) $$, 'service_role can select');
select throws_ok(
  $$ insert into printkit.showcase_vendors (vendor_id, label) values (gen_random_uuid(), 'x') $$,
  '42501', null, 'service_role cannot insert');
select throws_ok($$ update printkit.showcase_vendors set label = 'x' $$, '42501', null, 'service_role cannot update');
select throws_ok($$ delete from printkit.showcase_vendors $$, '42501', null, 'service_role cannot delete');
select throws_ok($$ truncate printkit.showcase_vendors $$, '42501', null, 'service_role cannot truncate');

reset role;
delete from auth.users where id = 'f1111111-1111-4111-8111-111111111111';
select is_empty($$ select 1 from printkit.showcase_vendors $$, 'deleting the auth user removes the row');
select is_empty(
  $$ select 1 from pg_policies where schemaname = 'printkit' and tablename = 'showcase_vendors' $$,
  'no policies');

select * from finish();
rollback;
