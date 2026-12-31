# docs

- `DEPLOY.md` - also covers the merqo entitlement rollout order (migration 0017, `MERQO_PROVISION_SECRET`, resync). Supabase/Vercel deployment runbook: migrations by script on staging and SQL Editor on production (never `supabase db push`), the env vars that break things when unset (`MERQO_CUSTOMER_SECRET` also signs the print-failure alert), and Raspberry Pi bridge updates (on the shared merqo
  project), with a Staging section for PrintKit's `Preview` values on the
  shared staging project and the staging-first migration gate, including the
  per-calling-kit callback config migration note (env vars → `kit_api_keys`
  columns) and a note that `NEXT_PUBLIC_QKIT_URL` is optional and only
  drives the Overview's first-run QKit link. Only `main` and `staging` deploy from git (staging via Vercel's git integration on push to `staging`); ad-hoc previews come from the `vercel` CLI. Repo links point at the `merqo-io` GitHub organization.
- `FILE-LAYOUT.md` — source tree map, moved out of `AGENTS.md`, including the `chain/` print chain test.
- `DATA-MODEL.md` — tables, job and batch rules, RLS and the audit trail with the `admin_audit` actions vendors, devices and staff write; keep it in step with `../supabase/migrations/`.
- `meta/` — standing backlog / cross-cutting project-management docs.
- `CONSTITUTION.md` holds the project invariants, `harness.md` describes the hooks and merge gates, and `adr/` holds the decision records.
- `superpowers/` — per-feature specs (`specs/`), implementation plans
  (`plans/`) and manual/hardware test plans (`testing/`). Granular per-task history for the MVP build itself lives at
  `.superpowers/sdd/` (repo root, outside `docs/`).

Living docs here write kit names in PascalCase (QKit, PayKit, PrintKit) and merqo in lowercase; dated specs, plans and audits keep their original wording.

`audits/` records the reviewed application checkpoint and outstanding database, bridge dependency and physical hardware validation.

`DATA-MODEL.md` covers `location_aliases` and `print_jobs.location_ref`, which let a booth the vendor chose once route later orders from the same kit booth id.
