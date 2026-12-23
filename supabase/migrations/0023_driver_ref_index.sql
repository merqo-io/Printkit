-- The Feie callback finds its job by driver_ref. Not built concurrently because
-- migrations run in a transaction; print_jobs is small, and writes to it wait
-- only for the build.
set local lock_timeout = '5s';

create index if not exists print_jobs_driver_ref_idx
  on printkit.print_jobs (driver_ref)
  where driver_ref is not null;
