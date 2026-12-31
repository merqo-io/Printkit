# CONSTITUTION.md

## 1. Purpose

This document defines the non-negotiable invariants for **PrintKit**.
It applies to all contributors — human and AI agent alike. When `AGENTS.md`,
Protostar skills, or any other guidance conflicts with this document,
**this document wins**. No PR may be merged that violates these rules without
an explicit `## Human Approval Override` section in the PR description.

## 2. Architecture Invariants

- Authorization lives in Postgres RLS policies, not in app code. Never widen a policy to "fix" a query.
- The service-role client (`createServiceClient`) bypasses RLS: use it only in `src/lib` helpers and Server Actions or Route Handlers that need it, never in client components.
- `admin_audit` is append-only, and `claim_job` is the only path that moves a print job from `queued` to `sent`.
- Every `/admin` page, layout and server action checks access before anything else.

## 3. Security Invariants

- Secrets stay out of code, git, logs and build output. They live in Vercel project environment variables (GitHub Actions secrets for workflows) and in an untracked `.env.local` for local work.
- Routes that read or change user data authenticate before running business logic.
- People sign in with Supabase Auth. Kit API routes call `verifyKitAuth` and bridge-agent routes call `resolveAgent` before any database access.
- No secrets in `NEXT_PUBLIC_*` variables.

## 4. Testing Invariants

**Test-value rule** — the one rule for what to test; skills and `AGENTS.md` point here.

- Test behaviour that can regress. One test per distinct behaviour.
- Parametrize sibling cases (`it.each`, `pytest.mark.parametrize`) instead of copy-pasting them.
- Before adding a test, check whether an existing one already covers the behaviour; extend it.
- No tests that only restate a constant, type or re-export, exercise framework behaviour, or are mocks asserting themselves: they add no coverage or behaviour value. This never excuses skipping tests of real code paths.
- Meet the changed-line coverage gate (80%) with behaviour tests, never by excluding files or adding ignore pragmas.
- Security minimum: an authenticated route keeps one unauthenticated-rejected test. Shared auth guards are tested once, not per route.
- Scaffolded template code ships with its own tests; add tests only for code you add or change.
- CI must stay green — no PR may be merged with failing tests.

## 5. Git & PR Invariants

- Branch from `staging` and open the PR into `staging`. No direct commits to `main` or `staging`.
- Promote `staging` to `main` with a merge commit, never a squash or rebase.

## 6. Agent Governance Rules

### Protected files — human approval required

The following files require explicit human approval, noted in the PR description under
a `## Protected File Changes` heading. Agents edit them only with that approval.

- `AGENTS.md` / `CLAUDE.md` — agent instruction files
- `docs/CONSTITUTION.md` — this document
- `.claude/settings.json` — harness wiring
- `.claude/hooks/*` — enforcement hooks
- `Dockerfile`

### Behavioural rules

- Run the quality gate (`pnpm check && pnpm test`) before declaring any task done.

### Agent working rules

- **Honest completion.** Report only what you did and verified. Name each skipped step. Show output for every check you call passed.
- **Criteria map to named tests.** The final report lists criterion -> test and names criteria with no test.
- **3 failed fixes: stop.** List each hypothesis and what it showed, then ask. No 4th blind try.

## 7. Check Invariants

Apply these whenever you write or change a check, guard, validator, hook or gate script.

- Allow-list what is permitted. A deny-list of bad inputs can never be shown complete.
- Before you write the check, write down what it must stop and the concrete inputs that would get past it. Turn each into a test.
- A wrapper that runs tools accepts a closed list of commands and flags and refuses everything else.
- Fail closed: a check that cannot run, cannot parse its input or gets no output has failed. It never passes.
- Every fix comes with a test that fails when the fix is reverted, plus a clean control input that passes.
- A check that blocks a legitimate action is a defect, as serious as a check that can be bypassed.
