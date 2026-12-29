# workflows

## Purpose

GitHub Actions CI pipelines: `ci.yml` (harness integrity, check, unit tests,
coverage gate, build, e2e public smoke, mutation, db migrations + RLS, changelog gate,
README-freshness gate, comment-hygiene gate) and `security.yml` (gitleaks
secret scan, dependency audit).

## Contents

- `ci.yml` — triggers on push to `main` and on every PR. Jobs: `test`
  ("check + unit" — harness-integrity check, `pnpm check`, `pnpm exec vitest --run --coverage`,
  a changed-line coverage gate via `diff-cover` against the PR's base branch
  (`origin/main` on pushes), failing under 80%, then an install and build of
  the Raspberry Pi agent in `bridge-agent/`); `db` ("db (migrations + pgTAP
  RLS)" — `supabase start`, the pgTAP suite, then the print chain test
  `pnpm test:chain` (see `chain/README.md`) against the same local stack,
  with its keys held in that one step); `build` ("build
  (next build)" — `pnpm build` with dummy Supabase env vars); `mutation`
  ("mutation (changed lib)" — Stryker against changed `src/lib` files, ignoring deleted ones);
  `changelog` (PR-only — if `src/` changed, `CHANGELOG.md` must also be in
  the PR diff; skippable via `skip-changelog`); `readme-freshness` (PR-only
  — if a folder's files changed, that folder's `README.md` must also be in
  the PR diff; skippable via `skip-readme-check`); `comment-hygiene`
  (PR-only — hard-fails on change-narration comments in _added_ lines only,
  via the keyword patterns in `.claude/comment-hygiene-patterns.txt`;
  skippable via `skip-comment-check`).
  `mutation` skips staging -> main promote PRs (each change was mutation-tested on its own PR into staging); on feature PRs the Stryker step is capped at 25 minutes and only warns if it runs over, since the check is advisory.
  The three skip labels are read live from the PR at run time, so adding a label and rerunning the failed job is enough (the job token has `pull-requests: read`).
  Also `e2e` ("e2e (public smoke)": installs Chromium and runs the Playwright specs in `e2e/` against `pnpm dev` with dummy Supabase values).
- `security.yml` — gitleaks secret scan + the fail-closed `.claude/deps-gate.sh` dependency audit, triggered on push to
  `main`, every PR, and a weekly cron.
  The gitleaks job installs the pinned release binary and checks its SHA-256, because gitleaks-action needs a paid license on organization-owned repos. It scans the PR commits, or the pushed range on `main`.

- `staging-sync.yml`: on every push to `main` (a staging -> main promotion, a
  direct merge to main, or a manual run), keeps `staging` from falling behind.
  If `staging` already contains `main` it does nothing; if `staging` is an
  ancestor of `main` it fast-forwards it; if the two have diverged it opens (or
  updates) a `main` -> `staging` PR titled "chore: sync main into staging" so the
  drift surfaces immediately instead of as a CHANGELOG conflict at promote time.
  It never force-pushes. Staging itself deploys via Vercel's git integration on
  pushes to `staging`. The push uses a `merqo-staging-sync` GitHub App token (org
  secrets `STAGING_SYNC_APP_ID` and `STAGING_SYNC_APP_PRIVATE_KEY`) because a
  ruleset limits pushes to `staging` to that app. The sync PR uses a second
  token from the same app with `pull-requests: write` (the app needs that
  permission), so CI runs on it; the job itself only has `contents: read`.

## Connectivity

`ci.yml`'s `test` job depends on `.claude/verify-harness.sh` and
`.claude/harness.json` (see `.claude/README.md`) staying in sync.
`security.yml` is what husky's `pre-commit` gitleaks step mirrors locally.

The `readme-freshness` gate skips `.claude/.harness-base/`, a snapshot of seeded harness files with no READMEs of its own. It also exempts bookkeeping files that are not folder content: root `CHANGELOG.md`, `package.json`, `pnpm-lock.yaml` and `.claude/harness.json`.

## Timeouts and concurrency

Every job in `ci.yml` and `security.yml` sets `timeout-minutes` (twice the slowest recent successful run, minimum 10; CodeQL 30; `db` 20 because it boots a local Supabase stack and runs two suites on it; `mutation` 35 because a large lib diff legitimately runs long) so a hung job cannot burn runner minutes. Both files also share a workflow-level `concurrency` group keyed on the PR number or ref: a new push to a PR cancels its in-flight run, while pushes to `main` and `staging` and scheduled runs always finish.

## Parent

[.github](../README.md)

The unit suite runs once with coverage. Vitest enforces at least 80% statements, branches, functions and lines over production source; any existing changed-line coverage gate remains in place.

The three PR-only gates in `ci.yml` (changelog, README freshness, comment hygiene) fail when `origin/<base>` is missing, and read the base branch from `env`.
