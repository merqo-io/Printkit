begin;
select plan(11);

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

select throws_ok(
  $$ update printkit.location_aliases set external_ref = 'y' $$,
  '42501',
  null,
  'authenticated cannot update aliases'
);

select throws_ok(
  $$ delete from printkit.location_aliases $$,
  '42501',
  null,
  'authenticated cannot delete aliases'
);

reset role;

select ok(
  has_function_privilege('service_role', 'printkit.create_label_batch(uuid, text, text, jsonb, jsonb, uuid, text)', 'execute'),
  'service_role can execute the 7-arg create_label_batch'
);
select ok(
  not has_function_privilege('anon', 'printkit.create_label_batch(uuid, text, text, jsonb, jsonb, uuid, text)', 'execute'),
  'anon cannot execute the 7-arg create_label_batch'
);
select ok(
  not has_function_privilege('authenticated', 'printkit.create_label_batch(uuid, text, text, jsonb, jsonb, uuid, text)', 'execute'),
  'authenticated cannot execute the 7-arg create_label_batch'
);
select is(
  (select count(*) from pg_proc where proname = 'create_label_batch' and pronamespace = 'printkit'::regnamespace),
  1::bigint,
  'only one create_label_batch overload remains'
);

select * from finish();
rollback;
