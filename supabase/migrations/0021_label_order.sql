-- One insert gave every label of a batch the same created_at, and nothing that
-- reads the queue has a tie-break that follows the label number, so an order
-- printed in random order. Child n now sorts n microseconds after the batch.
set local lock_timeout = '5s';

-- Body of 0020 with created_at set explicitly on each child job.
create or replace function printkit.create_label_batch(
  p_vendor_id uuid, p_source_kit text, p_source_ref text,
  p_payload jsonb, p_labels jsonb, p_location_id uuid,
  p_location_ref text default null
) returns table(id uuid, job_ids uuid[]) language plpgsql security invoker
set search_path = '' as $$
declare b printkit.print_batches; ids uuid[]; template_snapshot jsonb;
begin
  if jsonb_typeof(p_labels) <> 'array' or jsonb_array_length(p_labels) not between 1 and 100 then
    raise check_violation using message = 'Invalid label count';
  end if;
  if p_location_id is not null and not exists (
    select 1 from printkit.print_locations l where l.id = p_location_id and l.vendor_id = p_vendor_id and l.active
  ) then raise check_violation using message = 'Invalid location'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_source_kit || ':' || p_source_ref, 0));
  if exists (select 1 from printkit.print_jobs j where j.source_kit = p_source_kit and j.source_ref = p_source_ref) then
    raise unique_violation using message = 'Legacy print job already exists';
  end if;
  select * into b from printkit.print_batches where source_kit = p_source_kit and source_ref = p_source_ref;
  if found then
    if b.vendor_id <> p_vendor_id or b.payload <> p_payload or b.labels <> p_labels then
      raise check_violation using message = 'Batch differs from original request';
    end if;
  else
    if p_location_id is not null then
      perform pg_advisory_xact_lock(hashtextextended('sticker-template:' || p_location_id::text, 0));
      select design into template_snapshot from printkit.sticker_templates
        where location_id = p_location_id and vendor_id = p_vendor_id and active;
    end if;
    insert into printkit.print_batches(vendor_id, source_kit, source_ref, payload, labels)
      values(p_vendor_id, p_source_kit, p_source_ref, p_payload, p_labels) returning * into b;
    insert into printkit.print_jobs(vendor_id, source_kit, source_ref, payload, location_id, batch_id, location_ref, created_at)
      select p_vendor_id, p_source_kit, b.id::text || ':label:' || n,
        ((p_payload || label) - '_printkit_sticker_template') || jsonb_build_object('_printkit_label_batch', 'v1', 'label_index', n::text, 'label_total', jsonb_array_length(p_labels)::text) ||
          case when template_snapshot is null then '{}'::jsonb else jsonb_build_object('_printkit_sticker_template', template_snapshot) end,
        p_location_id, b.id, p_location_ref, now() + n * interval '1 microsecond'
      from jsonb_array_elements(p_labels) with ordinality as entries(label, n);
  end if;
  select array_agg(j.id order by j.created_at, j.source_ref) into ids from printkit.print_jobs j where j.batch_id = b.id;
  return query select b.id, ids;
end;
$$;
revoke all on function printkit.create_label_batch(uuid, text, text, jsonb, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function printkit.create_label_batch(uuid, text, text, jsonb, jsonb, uuid, text) to service_role;

-- Jobs requeued by one statement share requeued_at; created_at keeps their order.
create or replace function printkit.claim_job(
  p_location_id uuid,
  p_job_id uuid default null
)
returns setof printkit.print_jobs
language sql
security definer
set search_path = printkit, public
as $$
  update printkit.print_jobs
  set status = 'sent', sent_at = now()
  where id = (
    select id from printkit.print_jobs
    where location_id = p_location_id
      and status = 'queued'
      and (p_job_id is null or id = p_job_id)
      and coalesce(requeued_at, created_at) > now() - interval '30 minutes'
    order by coalesce(requeued_at, created_at), created_at
    limit 1
    for update skip locked
  )
  returning *;
$$;

revoke all on function printkit.claim_job(uuid, uuid) from public, anon, authenticated;
grant execute on function printkit.claim_job(uuid, uuid) to service_role;
