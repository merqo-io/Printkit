-- Erasing a vendor account (PDPA) failed once the account had audit rows:
-- admin_id referenced auth.users with no delete action. Cascading or nulling
-- would rewrite an append-only trail, so the reference goes and the id stays.
--
-- Dropping a foreign key briefly takes an exclusive lock on both tables,
-- auth.users included; give up rather than queue sign-ins behind a long
-- transaction. Re-run if it times out.
set local lock_timeout = '5s';

alter table printkit.admin_audit drop constraint if exists admin_audit_admin_id_fkey;
