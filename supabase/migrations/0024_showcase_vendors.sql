-- Accounts whose booths staff may attach the browser virtual printer to. Rows
-- are added by hand in the SQL editor: app code can only read them, because a
-- virtual printer claims the booth's real labels.
create table printkit.showcase_vendors (
  vendor_id uuid primary key references auth.users(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 128),
  added_at timestamptz not null default now()
);

alter table printkit.showcase_vendors enable row level security;

revoke all on printkit.showcase_vendors from public, anon, authenticated, service_role;
grant select on printkit.showcase_vendors to service_role;
