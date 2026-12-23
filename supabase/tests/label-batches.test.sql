begin;
select plan(24);

insert into auth.users (id, email) values
  ('11111111-1111-4111-8111-111111111111', 'batch-a@test.dev'),
  ('22222222-2222-4222-8222-222222222222', 'batch-b@test.dev');
insert into printkit.print_locations (id, vendor_id, source_kit, source_ref, label) values
  ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'qkit', 'batch-booth', 'Cart');

create temp table batch as
  select * from printkit.create_label_batch(
    '11111111-1111-4111-8111-111111111111', 'qkit', 'order',
    '{"customer_name":"Ann","order_number":"007"}',
    (select jsonb_agg(jsonb_build_object('item_name', 'Kopi ' || n)) from generate_series(1, 12) n),
    '33333333-3333-4333-8333-333333333333');
grant select on batch to service_role;

-- Claims without a job id until the queue is empty, returning label numbers in claim order.
create function pg_temp.drain() returns int[] language plpgsql as $$
declare seen int[] := '{}'; job printkit.print_jobs;
begin
  loop
    select * into job from printkit.claim_job('33333333-3333-4333-8333-333333333333');
    exit when not found;
    seen := seen || (job.payload->>'label_index')::int;
  end loop;
  return seen;
end $$;

-- Rewrites the rows last label first, so an unordered read would return them in
-- reverse and cannot pass for label order. The status change forces new index
-- entries too.
create function pg_temp.requeue_reversed(p_requeued_at timestamptz) returns void language plpgsql as $$
begin
  for n in reverse 12..1 loop
    update printkit.print_jobs set status = 'failed'
      where batch_id = (select id from batch) and payload->>'label_index' = n::text;
    update printkit.print_jobs set status = 'queued', requeued_at = p_requeued_at
      where batch_id = (select id from batch) and payload->>'label_index' = n::text;
  end loop;
end $$;

select is(
  (select array_agg((j.payload->>'label_index')::int order by u.ord)
     from batch, unnest(batch.job_ids) with ordinality u(id, ord)
     join printkit.print_jobs j on j.id = u.id),
  array(select generate_series(1, 12)),
  'job_ids are in label order');
select is(
  (select count(distinct created_at)::int from printkit.print_jobs where batch_id = (select id from batch)),
  12, 'every label has its own created_at');

set role service_role;
select pg_temp.requeue_reversed(null);
select is(pg_temp.drain(), array(select generate_series(1, 12)), 'labels are claimed in label order');
select pg_temp.requeue_reversed(now());
select is(pg_temp.drain(), array(select generate_series(1, 12)), 'a fully requeued batch keeps label order');
select is(
  (select count(*)::int from printkit.claim_job('33333333-3333-4333-8333-333333333333', (select job_ids[1] from batch))),
  0, 'a sent label cannot be claimed again');

select is(
  (select r.job_ids from printkit.create_label_batch(
    '11111111-1111-4111-8111-111111111111', 'qkit', 'order',
    '{"customer_name":"Ann","order_number":"007"}',
    (select jsonb_agg(jsonb_build_object('item_name', 'Kopi ' || n)) from generate_series(1, 12) n),
    null) r),
  (select job_ids from batch), 'a retry returns the same jobs in the same order');

-- label_batch_status
update printkit.print_jobs set status = 'queued' where batch_id = (select id from batch);
update printkit.print_jobs set status = 'printed' where id = (select job_ids[1] from batch);
select is((select status from printkit.label_batch_status((select id from batch))), 'queued',
  'one printed label does not complete the order');
update printkit.print_jobs set status = 'failed' where id = (select job_ids[2] from batch);
create temp table failed_status as select * from printkit.label_batch_status((select id from batch));
select is((select status from failed_status), 'failed', 'a partial failure fails the batch');
update printkit.print_jobs set status = 'printed' where id = (select job_ids[3] from batch);
select is((select status from printkit.label_batch_status((select id from batch))), 'failed',
  'a later success cannot mask a failed sibling');
update printkit.print_jobs set status = 'queued' where id = (select job_ids[2] from batch);
select is((select status from printkit.label_batch_status((select id from batch))), 'queued',
  'a requeued label puts the batch back in the queue');
update printkit.print_jobs set status = 'printed' where batch_id = (select id from batch);
create temp table printed_status as select * from printkit.label_batch_status((select id from batch));
select is((select status from printed_status), 'printed', 'all labels printed');
select ok((select p.updated_at > f.updated_at from printed_status p, failed_status f),
  'each status change carries a newer revision');

select throws_ok(
  $$ select printkit.create_label_batch('11111111-1111-4111-8111-111111111111','qkit','order','{}','[{"item_name":"Changed"}]',null) $$,
  '23514', 'Batch differs from original request', 'a changed payload is rejected');
select throws_ok(
  $$ insert into printkit.print_jobs(vendor_id,source_kit,source_ref,payload) values('11111111-1111-4111-8111-111111111111','qkit','order','{}') $$,
  '23505', 'Print batch already exists', 'a single job cannot duplicate a batch order');
insert into printkit.print_jobs (vendor_id, source_kit, source_ref, payload)
  values ('11111111-1111-4111-8111-111111111111', 'qkit', 'legacy', '{}');
select throws_ok(
  $$ select printkit.create_label_batch('11111111-1111-4111-8111-111111111111','qkit','legacy','{}','[{"item_name":"Kopi"}]',null) $$,
  '23505', 'Legacy print job already exists', 'a single job order cannot become a batch');
select throws_ok(
  $$ select printkit.create_label_batch('22222222-2222-4222-8222-222222222222','qkit','wrong-location','{}','[{"item_name":"Kopi"}]','33333333-3333-4333-8333-333333333333') $$,
  '23514', 'Invalid location', 'another vendor''s location is rejected');
select throws_ok(
  $$ select printkit.create_label_batch('11111111-1111-4111-8111-111111111111','qkit','empty','{}','[]',null) $$,
  '23514', 'Invalid label count', 'an empty batch is rejected');
reset role;

create function pg_temp.reject_label() returns trigger language plpgsql as $$
begin
  if new.payload->>'item_name' = 'Break' then raise check_violation; end if;
  return new;
end $$;
create trigger reject_test_label before insert on printkit.print_jobs
  for each row execute function pg_temp.reject_label();
set role service_role;
select throws_ok(
  $$ select printkit.create_label_batch('11111111-1111-4111-8111-111111111111','qkit','atomic-failure','{}','[{"item_name":"Kopi"},{"item_name":"Break"}]',null) $$,
  '23514', null, 'a rejected child fails the whole batch');
reset role;

select is(
  (select count(*)::int from printkit.print_batches where source_ref in ('legacy','wrong-location','empty','atomic-failure')),
  0, 'a failed call leaves no partial batch');

set local role authenticated;
set local request.jwt.claim.sub = '22222222-2222-4222-8222-222222222222';
select is((select count(*)::int from printkit.print_batches), 0, 'RLS hides other vendors'' batches');
reset role;

select ok(not has_function_privilege('authenticated', 'printkit.create_label_batch(uuid,text,text,jsonb,jsonb,uuid,text)', 'execute'),
  'authenticated cannot create batches');
select ok(not has_function_privilege('authenticated', 'printkit.claim_job(uuid,uuid)', 'execute'),
  'authenticated cannot claim jobs');
select ok(not has_function_privilege('anon', 'printkit.label_batch_status(uuid)', 'execute'),
  'anon cannot read batch status');
select has_index('printkit', 'print_jobs', 'print_jobs_driver_ref_idx', 'print_jobs.driver_ref is indexed');

select * from finish();
rollback;
