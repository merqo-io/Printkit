# PrintKit — Deploy Notes

PrintKit runs on the shared merqo Supabase project in its own `printkit`
schema (it calls `merqo.*` RPCs there), Vercel-deployed from
`github.com/merqo-io/Printkit`.

## First deploy

1. PrintKit uses the shared merqo Supabase project: do not create a new one,
   and never run `supabase db push` against it (every kit shares one migration
   history table and reuses the same version numbers). Validate new files in
   `supabase/migrations/` against a disposable local database first, then apply
   them in order:
   - Staging: `scripts/staging-migrate.sh` (commands in
     [Staging](#staging) below).
   - Production: run each file in the Supabase SQL Editor.
2. Set Vercel env vars. `.env.example` is the authoritative list. These break
   things when missing:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
     `SUPABASE_SECRET_KEY`: the shared merqo project's values (the staging
     project's on Preview).
   - `MERQO_BASE_URL`: defaults to `https://www.merqo.io`, so a Preview left
     unset talks to production merqo.
   - `MERQO_CUSTOMER_SECRET`: unset, vendors are bounced to the terms page and
     cannot accept there (a current acceptance cached in the last 24 hours may
     still let one through). It also signs the print-failure alert to merqo,
     which is skipped when unset.
   - `MERQO_METRICS_SECRET`: unset, merqo's calls to `/api/merqo/*` metrics and
     activity routes get 401.
   - `MERQO_PROVISION_SECRET`: see
     [merqo entitlements](#merqo-entitlements-label-gate).
   - `PRINTKIT_PUBLIC_URL`: the origin that printers and Feie call back on.
     Unset, Vercel's own URL variables are used; with neither, CloudPRNT printer
     setup fails.
   - `FEIE_USER`, `FEIE_UKEY`: without both, Feie printers do not work.
     `FEIE_CALLBACK_PUBLIC_KEY`: unset, Feie's print-result callbacks are
     rejected. `FEIE_API_BASE` is optional.
   - `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN`: set to `.merqo.io` in Production
     only, plus Preview for Git branch `staging` (see Staging). Leave it
     unset on other previews: they don't run on merqo.io, so setting it
     there breaks login instead of just failing to share it.
3. Mint QKit's inbound bearer secret AND its outbound callback config in one
   call: pipe the callback secret from your secret manager into
   `node scripts/create-kit-key.mjs qkit --callback-url https://qkit.merqo.io/api/printkit/print-status --callback-secret-stdin`
   (needs `NEXT_PUBLIC_SUPABASE_URL`/`SUPABASE_SECRET_KEY` in the shell env).
   The printed inbound secret goes into QKit's `PRINTKIT_KIT_SECRET` (raw,
   no `kit_slug:` prefix — QKit's own client code adds that); the
   callback secret supplied through standard input must equal QKit's own
   `PRINTKIT_CALLBACK_SECRET`. Both the inbound secret and the outbound
   callback config now live in `kit_api_keys` — there is no PrintKit-side
   env var for either anymore.
4. On QKit's side, set `NEXT_PUBLIC_PRINTKIT_URL` to this deployment's URL.

## Staging

Only `main` and `staging` deploy from git (`vercel.json` `git.deploymentEnabled`,
using `**` because `*` does not match branch names containing `/`), so PRs get no
automatic preview and the Hobby daily deployment cap is not spent on feature
branch pushes. Staging deploys when a PR merges into `staging`. For an ad-hoc
preview run the `vercel` CLI.

Vercel `Preview` deployments (the staging branch and CLI previews) use the
shared staging Supabase project (`merqo-staging`), not production. The `staging` branch, kept on `main` by
the `staging sync` workflow, is served at `printkit-staging.merqo.io`. Full
setup, the env model and the rollout checklist live in merqo's
`docs/STAGING.md`. PrintKit's `Preview` values:

- `NEXT_PUBLIC_SUPABASE_URL` (team shared), `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
  `SUPABASE_SECRET_KEY`: the staging project.
- `MERQO_BASE_URL` (`https://staging.merqo.io`) and `MERQO_CUSTOMER_SECRET`:
  the team shared Preview copies, which hold staging values.
- `NEXT_PUBLIC_AUTH_COOKIE_DOMAIN`: `.merqo.io` for Git branch `staging` only,
  so one sign-in covers the staging hosts. Never on other previews, where the
  browser rejects the cookie and sign-in breaks.
- `PRINTKIT_PUBLIC_URL`: `https://printkit-staging.merqo.io` for Git branch
  `staging` only. CLI previews fall back to their own deployment URL.
- QKit's staging caller row in `printkit.kit_api_keys` comes from
  `supabase/seed/staging-kit-keys.sql` (run in the staging SQL Editor), not
  from `scripts/create-kit-key.mjs`. Its two secrets must equal QKit's
  Preview `PRINTKIT_KIT_SECRET` and `PRINTKIT_CALLBACK_SECRET`.

Vercel Deployment Protection must be off on this project (it still challenges
a branch-assigned domain). After a `staging` -> `main` promotion the sync
workflow only fast-forwards `staging` to `main`; Vercel may skip that build
because it already built the commit for production.

Load the `printkit` schema on staging with `scripts/staging-migrate.sh`, after
merqo's and QKit's, not with `supabase db push`: every kit shares one
migration history table and reuses the same version numbers.

### Migration-bearing PRs: staging first

Before merging a PR that adds a file under `supabase/migrations/`:

1. Apply only the new file(s) to staging, from the PR branch checkout, with
   `STAGING_DB_URL` set to the staging session pooler URI (merqo's
   `docs/STAGING.md`, setup step 2):
   `docker run --rm -e STAGING_DB_URL -v "${PWD}:/repo:ro" postgres:17.6-alpine sh /repo/scripts/staging-migrate.sh supabase/migrations/<new-file>.sql`
2. Check the change end to end on a `vercel` CLI preview (PRs get no automatic
   preview). It already uses the staging database and the other apps' staging
   hosts.
3. Merge the PR.
4. Apply the same file to production the usual way (Supabase SQL Editor).

## Raspberry Pi bridge updates

A change under `bridge-agent/` does not reach installed Pis through a Vercel
deploy. Each owner runs, in their cloned `Printkit` folder:

```sh
git pull
cd bridge-agent
sudo ./install.sh
```

See [`bridge-agent/README.md`](../bridge-agent/README.md#updating).

## merqo entitlements (label gate)

Label print jobs are blocked for any vendor without a live paid entitlement or
a running event pass. Until merqo pushes, every vendor has no
`vendor_entitlements` row, so labels are blocked. Roll out in this order:

1. Apply migration `0017_vendor_entitlements.sql`.
2. Set `MERQO_PROVISION_SECRET` in Vercel (same value as merqo's
   `MERQO_PROVISION_SECRET`). Unset, every push gets 401.
3. Deploy PrintKit.
4. In merqo, add the `printkit` products row, then trigger a resync push so
   existing paying vendors get their row. Check one vendor can print before
   announcing.

Vendors already printing live lose label access between step 3 and the
resync in step 4, so run the resync immediately after the deploy.

## Notes

- The QKit↔PrintKit cross-kit integration (order-placed job creation,
  print-status callback, manual reprint) is fully built — Plans 1-4 are
  complete. The only remaining v0.1 step is the manual hands-on hardware
  test with a real NIIMBOT B1.
- Two independent secret pairs, do not mix up: `PRINTKIT_KIT_SECRET`
  (QKit→PrintKit, "create a job") is unrelated to the `kit_api_keys.
callback_secret` row this deployment presents back to QKit's own
  `PRINTKIT_CALLBACK_SECRET` ("job printed/failed").
- **Migration note for an already-deployed PrintKit**: the outbound
  callback used to read `QKIT_CALLBACK_SECRET`/`NEXT_PUBLIC_QKIT_URL` from
  env vars; both are now ignored for callbacks (`src/lib/kit-callback.ts` reads
  `kit_api_keys.callback_url`/`callback_secret` instead). Run step 3's
  command against the live project before or immediately after this ships,
  or job-status callbacks to QKit silently stop until you do (fails open,
  logged, never breaks order/print flow itself).
- `NEXT_PUBLIC_QKIT_URL` is optional again, for a different job: it makes the
  "turn on printing" step on the Overview's first-run panel a link to QKit.
  Unset leaves that step as plain text. Next.js inlines `NEXT_PUBLIC_*` values
  at build time, so set it before building; changing it needs a redeploy.
