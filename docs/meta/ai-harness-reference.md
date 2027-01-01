# AI harness reference

Hook-by-hook and CI detail moved out of `AGENTS.md`. The enforcement points an
agent must obey stay summarised in `AGENTS.md`.

PreToolUse(Read|Edit|Write): normalize Windows and relative paths; hard-block
secret-file reads and writes (environment files except the blank templates,
secret directories and certificate/credential files). Governance and CI/CD
writes require human approval; their reads are allowed. Ordinary application
code, skills and specifications remain unrestricted. The Bash guard continues
to block hook bypasses, protected-branch force pushes and destructive guard edits.
UserPromptSubmit: credential-shaped input is blocked; injection-phrase matches
produce advisory context so quoted security research can proceed.
PreToolUse(Bash) also blocks reading environment files.
PostToolUse: comment-hygiene feedback after every Edit/Write (never blocks).
Stop: typechecks and tests uncommitted changes; exit 2 feeds failures back, at
most three times, then reports `UNVERIFIED:`.
SessionStart (startup|resume|clear|compact): re-injects the always-on invariants
(`AGENTS.md` is already loaded through the `CLAUDE.md` import).
`permissions`: max-privilege, bare-tool `allow` (Bash/Read/Edit/Write/web/Skill/
Task) so common work doesn't prompt; `deny` covers secret reads/edits
(`.env.local` and other `.env.<env>` variants, `./secrets/**`; `.env.example`
is the one whitelisted env file), irreversible ops (`rm -rf`, `git push
--force`/`-f`, `git reset --hard`, `git clean -fd/-fx`, `git filter-branch`,
ref-delete), bare shells and `eval`. `ask` gates `curl`, `wget` and
`Edit(...)` (covers Edit and Write) on `AGENTS.md`, `CLAUDE.md`,
`docs/CONSTITUTION.md`, `.claude/harness.json`, `.claude/settings.json` and the
per-user settings.local.json. Deny always wins; it's a guardrail, not a
sandbox.
Git hooks (lefthook, `lefthook.yml`): pre-commit lints and formats staged
files, scans them with gitleaks when installed and runs the gate scripts;
commit-msg enforces Conventional Commits; pre-push runs the harness check,
`pnpm check`, tests and the merge gates in `.claude/gates.txt`. A clone with
`core.hooksPath` still set to the old husky folder needs
`git config --unset core.hooksPath`, then `pnpm exec lefthook install`. See
`docs/harness.md`.
CI (GitHub Actions): `ci.yml` runs the `.claude/ci-gates.sh` gates
(changed-line coverage 80% or more, changelog, comments, dependency audit,
secrets, dead code, bundle budget, smoke and the rest of
`.claude/gates.txt`), a README-freshness check, harness integrity, the `db`
(pgTAP RLS), `e2e` and advisory `mutation` jobs. `security.yml` adds a
full-history gitleaks scan, the dependency gate and CodeQL. The dependency gate
is `.claude/ci-gates.sh deps`: it fails closed on any advisory, of any
severity, in production or dev dependencies, on a missing tool, no network or
an unparseable report. The only suppression path is
`.claude/dep-audit-allow.txt` (`<id> <YYYY-MM-DD> <reason>`, entries expire and
may not be more than 90 days out; `protect-files.sh` asks before edits to it).
Findings that predate a gate are recorded in `.claude/gate-baseline.txt`; only
new ones fail.
RLS isolation: `supabase/tests/rls.test.sql` via `supabase test db`.
Project skills (directory form, `<name>/SKILL.md`): `.claude/skills/` | Agent:
`.claude/agents/code-reviewer.md` | Manifest: `.claude/harness.json`.

## Project-specific notes

- This repo is a fresh harness seeded from the sibling project `paykit`
  (same templateCentral-adjacent Supabase variant, same shared Supabase
  project, different schema) — same seeding precedent paykit itself used
  from qkit.
- Design: `docs/superpowers/specs/2026-08-21-printkit-v0.1-design.md`. Plan
  of record (this file's task set): `docs/superpowers/plans/2026-08-21-
printkit-v0.1-plan1-scaffold-data-model.md`.
