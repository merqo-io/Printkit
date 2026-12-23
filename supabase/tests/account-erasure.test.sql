begin;
select plan(8);

insert into auth.users (id, email) values
  ('99999999-9999-4999-8999-999999999999', 'erase@test.dev');
insert into printkit.print_locations (id, vendor_id, source_kit, source_ref, label) values
  ('88888888-8888-4888-8888-888888888888', '99999999-9999-4999-8999-999999999999', 'qkit', 'erase-booth', 'Booth');
insert into printkit.printers (id, vendor_id, location_id, catalog_id, connector, driver, display_name, label_width_mm, label_height_mm)
  values ('77777777-7777-4777-8777-777777777777', '99999999-9999-4999-8999-999999999999', '88888888-8888-4888-8888-888888888888', 'x', 'bridge', 'x', 'Printer', 50, 30);
insert into printkit.print_jobs (vendor_id, source_kit, source_ref, payload, location_id)
  values ('99999999-9999-4999-8999-999999999999', 'qkit', 'erase-job', '{}', '88888888-8888-4888-8888-888888888888');
select printkit.create_label_batch('99999999-9999-4999-8999-999999999999', 'qkit', 'erase-batch', '{}', '[{"item_name":"Kopi"}]', '88888888-8888-4888-8888-888888888888');
insert into printkit.location_aliases (vendor_id, source_kit, external_ref, location_id)
  values ('99999999-9999-4999-8999-999999999999', 'qkit', 'ext', '88888888-8888-4888-8888-888888888888');
insert into printkit.sticker_templates (location_id, vendor_id, version, design)
  values ('88888888-8888-4888-8888-888888888888', '99999999-9999-4999-8999-999999999999', 1, '{}');
insert into printkit.vendor_entitlements (vendor_id, tier, issued_at)
  values ('99999999-9999-4999-8999-999999999999', 'paid', now());
insert into printkit.ops_events (vendor_id, kind, ref, code)
  values ('99999999-9999-4999-8999-999999999999', 'print_failed', 'r', 'c');
insert into printkit.admin_audit (admin_id, action)
  values ('99999999-9999-4999-8999-999999999999', 'printer_paired');

select lives_ok(
  $$ delete from auth.users where id = '99999999-9999-4999-8999-999999999999' $$,
  'a vendor with data in every table and audit rows can be erased');
select is(
  (select count(*)::int from printkit.admin_audit
    where admin_id = '99999999-9999-4999-8999-999999999999' and action = 'printer_paired'),
  1, 'the audit row remains, id unchanged');
select is(
  (select (select count(*) from printkit.print_jobs where vendor_id = v.id)
        + (select count(*) from printkit.print_batches where vendor_id = v.id)
        + (select count(*) from printkit.print_locations where vendor_id = v.id)
        + (select count(*) from printkit.printers where vendor_id = v.id)
     from (values ('99999999-9999-4999-8999-999999999999'::uuid)) v(id))::int,
  0, 'the vendor''s rows are gone');

select ok(not has_table_privilege('service_role', 'printkit.admin_audit', 'update'),
  'service_role has no update grant on admin_audit');
set role service_role;
select throws_ok($$ update printkit.admin_audit set action = 'x' $$, '42501', null,
  'service_role cannot update admin_audit');
select throws_ok($$ delete from printkit.admin_audit $$, '42501', null,
  'service_role cannot delete from admin_audit');
reset role;
set role authenticated;
select throws_ok($$ update printkit.admin_audit set action = 'x' $$, '42501', null,
  'authenticated cannot update admin_audit');
select throws_ok($$ delete from printkit.admin_audit $$, '42501', null,
  'authenticated cannot delete from admin_audit');
reset role;

select * from finish();
rollback;
