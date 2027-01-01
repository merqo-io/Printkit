# .github

## Purpose

GitHub-specific configuration: CI/CD workflows and automated dependency updates.

## Contents

- `dependabot.yml` — configures Dependabot for two ecosystems (`npm` at `/`, `github-actions` at `/`), both on a weekly schedule with a 7-day cooldown and `open-pull-requests-limit: 0`. That limit deliberately disables routine version-update PRs (dropped as noise for a solo, direct-to-main project) while leaving Dependabot's security-advisory PRs (which ignore the limit) active.
- `workflows/` — the GitHub Actions pipeline definitions (`ci.yml`, `security.yml`, `staging-sync.yml`).

## Workflows

### ci.yml

Runs the `.claude/ci-gates.sh` gates, the bridge agent build and the `db`, `e2e`, `mutation` and
`changelog`, `readme-freshness` and `comment-hygiene` jobs; see `workflows/README.md`.

### security.yml

Runs on push to `main`, on every pull request, and on a weekly schedule (Monday 06:00 UTC for CodeQL).

- `gitleaks` job — installs the pinned release binary, verifies its SHA-256 and scans the PR commits or pushed range. Disabled on scheduled runs.
- `audit` job: `.claude/ci-gates.sh deps`, the same fail-closed dependency gate `ci.yml` runs. Disabled on scheduled runs.
- `codeql` job — GitHub's semantic code scanning (javascript-typescript, security-extended queries). **Dormant on this private repo** (code scanning requires GitHub Advanced Security or a public repo); self-enables if the repo is ever made public. Runs on the weekly schedule; push/PR runs are skipped via the `if: github.event.repository.private == false` condition.

## Connectivity

`workflows/` holds the GitHub Actions pipelines that run on push/PR and schedule; `dependabot.yml` configures automated security-advisory PRs, independent of those workflows. Together they're this repo's whole CI/security surface — referenced from `AGENTS.md`'s "AI Harness" section (security scanning via `.github/workflows/security.yml` and `.github/dependabot.yml`).

## Parent

[PrintKit](../README.md)
