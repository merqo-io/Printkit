# .claude

## Purpose

Claude Code harness for printkit: hook scripts that enforce guardrails at
tool-call/session boundaries, project skills, the harness integrity manifest,
and its verifier.

## Contents

- `harness.json` — harness manifest: Protostar version/stack/route metadata, plus `seeded_files` — the enforcement-layer file list (path + sha256 `origin_hash`) that `verify-harness.sh` compares against committed HEAD blobs. Of the workflow files, only `ci.yml` is listed, so any change to it, such as to its token `permissions`, needs a human `regen-harness.sh` run after that change is committed (it hashes `HEAD`), with the new `origin_hash` committed in the same PR or `verify-harness.sh` fails; `security.yml` needs neither.
- `ci-gates.sh` + `gates.txt`: the merge gates CI runs, and the list of which gates must run where
- `dep-audit-allow.txt`: expiring advisory allowlist for `ci-gates.sh deps`
- `gate-baseline.txt`: findings that predate the gates; only new ones fail
- `allowed-licences.txt`, `licence-exceptions.txt`, `registry-hosts.txt`, `release-age-exclude.txt`, `change-size-exclude.txt`, `bundle-budget.txt`, `test-count.txt`: the gates' allow-lists and budgets
- `review-checklist.txt`, `review-checklist-stack.txt`, `agents/code-reviewer.md`: the pre-merge review
- `harness-reviewed.txt`, `seeded-paths.txt`: which seeded files are kept local, and what the refresh seeded
- `deps-gate.sh`: unused; removed together with `.husky/`
- `comment-hygiene-patterns.txt`: the shared change-narration pattern list read by `hooks/post-edit-comment-check.sh` and `scripts/check-comments.sh`
- `hooks/`: the lifecycle scripts `settings.json` wires up (`hooks/README.md`)
- `regen-harness.sh`: human-run only; rewrites `origin_hash` values in `harness.json` to bless an intentional harness edit
- `settings.json` — wires each script in `hooks/` to a Claude Code lifecycle event (PreToolUse, PostToolUse, Stop, SessionStart, UserPromptSubmit) and sets tool `permissions` (allow/deny/ask) and skill overrides
- `skills/` — project skills (`next-verify`, `skill-audit`, `supabase-migrate`, `test-consolidate`)
- `verify-harness.sh`: harness integrity and gate-wiring check; read-only; run by CI and the `pre-push` hook

`.harness-base/` retains the historical upstream comparison snapshot. It is not an active runtime guard.

## Connectivity

`settings.json` is the wiring diagram: it maps each Claude Code lifecycle
event to a script in `hooks/` (e.g. `PreToolUse` → `protect-files.sh` and
`block-no-verify.sh`, `Stop` → `stop-checks.sh`), so a hook script does
nothing until `settings.json` references it. `harness.json`'s `seeded_files`
list is the source of truth for which of those hook scripts (plus
`settings.json` itself, the git-hook, gitleaks and CI config) count as
"enforcement layer" — `verify-harness.sh` hashes each listed path and fails
if it drifts from the recorded `origin_hash`, catching silent edits or
accidental reverts. `skills/` holds project skills invoked on-demand;
`skill-usage-log.sh` appends a line to `.claude/skill-usage.log` on every
skill invocation.

`.harness-base/` mirrors the seeded harness files and holds no READMEs; the CI README-freshness gate skips it.

The plugin version is `protostar_version` in `harness.json`; line 1 of `AGENTS.md` carries the harness schema marker.

`AGENTS.md` is kept short because it is always loaded; reference material it points to lives in `docs/FILE-LAYOUT.md`, `docs/DATA-MODEL.md` and `docs/meta/templatecentral-adoption-log.md`; the hook-by-hook and CI detail is in `docs/meta/ai-harness-reference.md`.

## Parent

[printkit](../README.md)
