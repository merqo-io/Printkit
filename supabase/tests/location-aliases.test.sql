begin;
select plan(5);

select has_table('printkit', 'location_aliases', 'location_aliases table exists');

select is(
  (select relrowsecurity from pg_class where oid = 'printkit.location_aliases'::regclass),
  true,
  'location_aliases has RLS enabled'
);

insert into auth.users (id, email) values
  ('44444444-4444-4444-4444-444444444444', 'alias-a@test.dev'),
  ('55555555-5555-5555-5555-555555555555', 'alias-b@test.dev');
insert into printkit.print_locations (id, vendor_id, source_kit, source_ref, label) values
  ('66666666-6666-4666-8666-666666666666', '44444444-4444-4444-4444-444444444444', 'qkit', 'alias-loc', 'Booth');
insert into printkit.location_aliases (vendor_id, source_kit, external_ref, location_id) values
  ('44444444-4444-4444-4444-444444444444', 'qkit', 'booth-1', '66666666-6666-4666-8666-666666666666');

set local role authenticated;
set local request.jwt.claims = '{"sub": "44444444-4444-4444-4444-444444444444"}';
select results_eq(
  $$ select count(*) from printkit.location_aliases $$,
  $$ values (1::bigint) $$,
  'vendor sees their own alias'
);

set local request.jwt.claims = '{"sub": "55555555-5555-5555-5555-555555555555"}';
select results_eq(
  $$ select count(*) from printkit.location_aliases $$,
  $$ values (0::bigint) $$,
  'another vendor does not see the alias'
);

select throws_ok(
  $$ insert into printkit.location_aliases (vendor_id, source_kit, external_ref, location_id)
     values ('55555555-5555-5555-5555-555555555555', 'qkit', 'x', '66666666-6666-4666-8666-666666666666') $$,
  '42501',
  null,
  'authenticated cannot insert aliases'
);

select * from finish();
rollback;
