# Data model

Moved out of `AGENTS.md` to keep the always-loaded context small.

- `print_jobs`: core table, also the vendor-facing job/transaction history.
  `job_type` (`'label'` or `'receipt'`; a receipt order is two jobs,
  `<source_ref>:customer` and `<source_ref>:kitchen`),
  `status` (`queued`→`sent`→`printed`|`failed`), `source_kit`/`source_ref`
  identify the calling kit's order. RLS: vendor reads (not writes) only their
  own rows; writes are service-role + bearer-secret, server-only.
  `claim_job` is the only path from `queued` to `sent`, oldest
  `requeued_at`/`created_at` first. `driver_ref` is the vendor cloud's job id.
  Payloads are cleared after 90 days (`purge_retention`).
- `print_batches`: one row per multi-label order, parent of one `print_jobs`
  row per label (`batch_id`); children's `created_at` follows label order.
  Created by `create_label_batch`; `label_batch_status` rolls the children up.
  RLS: vendor read-only own rows, writes service-role.
- `sticker_templates`: versioned label design per booth, one active; jobs keep
  their own snapshot. Vendor reads own rows, writes through
  `save_sticker_template`. Logos live in the private `sticker-logos` bucket.
- `vendor_entitlements`: cache of merqo's per-vendor plan and event-pass push;
  `vendor_has_label_access` reads it. Vendor reads own row, writes service-role.
- `ops_events`: append-only failure log, service-role only, kept 30 days.
- `rate_limits` (`check_rate_limit`) and `legal_check_state` (terms-acceptance
  cache): service-role only.
- `print_locations`: one row per `(source_kit, source_ref)` — a calling
  kit's own opaque location id (e.g. QKit's `booths.id`), never
  interpreted by PrintKit itself. Lets a vendor pair a separate physical
  bridge to each location instead of one shared bridge per vendor.
  `print_jobs.location_id` (nullable) references it; RLS: vendor
  read-only own rows, writes service-role + bearer-secret.
- `location_aliases`: `(vendor_id, source_kit, external_ref)` to a
  `print_locations` row, learned when a vendor assigns an unrouted job to a
  booth. `print_jobs.location_ref` keeps the ref the kit sent so the alias
  can be learned and applied. RLS: vendor read-only own rows, writes
  service-role.
- `printers` (one per location, connector + driver + catalog id +
  `last_seen_at`), `device_credentials` (SHA-256 hashes only: CloudPRNT URL
  tokens, Pi agent tokens) and `bridge_pairing_codes` (8 chars, 10 minutes,
  single use). Vendor reads own `printers`; the other two are service-role
  only.
- `kit_api_keys`: one hashed bearer secret per calling kit, service-role only.
- `admins`/`is_admin(uid)`/`admin_audit`: internal platform-operator
  allow-list + immutable audit trail (service-role insert/select only, no
  update/delete grant ever issued, RLS admin-read-only). `admin_id` is a bare
  id, not a foreign key, so erasing an account leaves its audit rows. It holds
  the acting vendor or staff member, or for a device event the printer's
  vendor. Actions written:
  - vendor: `printer_paired`, `bridge_disconnected`, `test_print_sent`,
    `manual_reprint_triggered`, `manual_reprint_all`, `printer_removed`;
  - device: `cloudprnt_mac_mismatch` (once per distinct mismatch);
  - staff: `bench_booth_created`, `bench_booth_renamed`,
    `bench_booth_deleted`, `virtual_printer_started`.

  Staff read the trail on the `/admin/activity` page.
