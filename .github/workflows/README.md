# workflows

## Purpose

GitHub Actions CI pipelines: `ci.yml` (harness integrity, merge gates, check,
unit tests, build, e2e public smoke, db migrations + RLS, mutation, README-freshness,
changelog and comment gates) and `security.yml` (gitleaks secret scan, dependency audit, CodeQL).

## Contents

- `ci.yml` — triggers on push to `main` or `staging` and on every PR. Workflow-level
  `permissions: contents: read` gives every job a read-only token. Jobs: `test`
  ("check + unit": `pnpm install --frozen-lockfile`, `.claude/verify-harness.sh`,
  the `.claude/ci-gates.sh` gates, `pnpm check`, `pnpm test:ci`, then an install and
  build of the Raspberry Pi agent in `bridge-agent/`; the PR-only gates, including
  changelog, comments and changed-line coverage, compare with the PR base branch and
  honour the `skip-changelog`, `skip-comment-check` and `allow-gate-change` labels;
  change size is skipped on a `staging` to `main` promote); `db` ("db (migrations +
  pgTAP RLS)": `supabase start`, the pgTAP suite, then the print chain test
  `pnpm test:chain` (see `chain/README.md`) against the same local stack, with its
  keys held in that one step); `build` ("build (next build)": builds with dummy
  Supabase values and a fixed, fake Server Actions key so the bundle size is stable,
  checks the bundle budget, then smoke-tests the built app); `mutation` ("mutation
  (changed lib)", PR-only, advisory, skipped on `staging` promotes); `readme-freshness`
  (PR-only: a changed folder needs its `README.md` in the diff, skippable via
  `skip-readme-check`); `changelog` and `comment-hygiene`
  (PR-only: the `changelog` and `comments` gates of `.claude/ci-gates.sh` as their own
  checks, because the `staging` ruleset requires those names); `e2e` ("e2e (public smoke)": the Playwright specs in `e2e/`).
- `security.yml` — gitleaks secret scan + the fail-closed `.claude/ci-gates.sh deps` dependency audit, triggered on push to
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
`security.yml` is what the `secret-scan` step in `lefthook.yml` mirrors locally.

The `readme-freshness` gate skips `.claude/.harness-base/`, a snapshot of seeded harness files with no READMEs of its own. It also exempts bookkeeping files that are not folder content: root `CHANGELOG.md`, `package.json`, `pnpm-lock.yaml` and `.claude/harness.json`.

## Timeouts and concurrency

Every job in `ci.yml` and `security.yml` sets `timeout-minutes` (twice the slowest recent successful run, minimum 10; CodeQL 30; `db` 20 because it boots a local Supabase stack and runs two suites on it; `mutation` 35 because a large lib diff legitimately runs long) so a hung job cannot burn runner minutes. Both files also share a workflow-level `concurrency` group keyed on the PR number or ref: a new push to a PR cancels its in-flight run, while pushes to `main` and `staging` and scheduled runs always finish.

## Parent

[.github](../README.md)

The unit suite runs once with coverage. Vitest enforces at least 80% statements, branches, functions and lines over production source; any existing changed-line coverage gate remains in place.

The PR-only gates in `ci.yml` fail when `origin/<base>` is missing and read the base branch from `env`.
