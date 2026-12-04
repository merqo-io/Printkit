-- Receipt jobs: one order is stored as two print_jobs rows (customer copy and
-- kitchen copy), so the job_type check must accept 'receipt' next to 'label'.
alter table printkit.print_jobs
  drop constraint print_jobs_job_type_check,
  add constraint print_jobs_job_type_check check (job_type in ('label', 'receipt'));
