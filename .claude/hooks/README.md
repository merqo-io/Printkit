# hooks

## Purpose

The scripts `.claude/settings.json` wires to Claude Code lifecycle events —
the actual guardrail logic (secret/CI protection, commit hygiene, type
feedback, prompt-injection screening, skill-usage logging) behind the
harness.

## Contents

- `block-no-verify.sh` — PreToolUse(Bash): blocks `--no-verify`/`-n` on
  `git commit`, `HUSKY=`/`LEFTHOOK=0`/`LEFTHOOK_SKIP`/`GIT_CONFIG_*`/`core.hooksPath` bypasses,
  direct commits to `main`, force-push to a protected branch,
  `git checkout/restore` on guard-layer files, and recursive-force `rm` on
  source directories; exit 2 blocks. A strict `&&` chain
  (`cd <repo> && git commit`) is judged only by the directories git runs in,
  so it passes from a `main` checkout when the `cd` lands on a feature branch;
  anything looser keeps the starting directory as a candidate.
  `block-no-verify.test.sh` is its regression suite.
- `block-env-access.sh`: PreToolUse(Bash): blocks commands that read or copy
  environment files.
- `post-edit-comment-check.sh` — PostToolUse(Edit|Write), `.ts`/`.tsx`/`.js`/
  `.jsx`/`.mjs`/`.cjs` files: flags change-narration comments (patterns from
  `../comment-hygiene-patterns.txt`, e.g. a comment starting "Changed" or
  "Added") and oversized comment blocks (>5 consecutive `//` lines) via
  `hookSpecificOutput.additionalContext`; feedback-only, never blocks.
- `protect-files.sh` — PreToolUse(Read|Edit|Write): normalizes Windows paths and
  denies reads/writes of secret environment files (except blank templates),
  secret directories and credentials. Governance and CI/CD writes require
  approval; governance reads are permitted.
- `session-context.sh` — SessionStart(startup|resume|clear|compact):
  re-injects a fixed list of always-on invariants (`AGENTS.md` is already
  loaded through the `CLAUDE.md` import) (secrets guard, quality gate, feature-branch rule,
  protected files, architecture boundaries).
- `skill-usage-log.sh` — PostToolUse(`Skill`): appends a
  `timestamp\tskill-name` line to `.claude/skill-usage.log`; always exits 0;
  the data source for a future skill-usage audit.
- `stop-checks.sh`: Stop: typechecks and runs the tests of uncommitted
  changes within `STOP_GATE_LIMIT` seconds; exit 2 forces a fix, at most three
  times, then it reports `UNVERIFIED:`.
- `lib-stdin.sh`, `lib-json.sh`: bounded stdin read and JSON parsing shared by
  the hooks.
- `user-prompt-guard.cjs`: UserPromptSubmit: injection phrases emit advisory
  context; detected credentials or unreadable input block the prompt with exit 2.

## Connectivity

Every script here is inert on its own — `.claude/settings.json` is what
binds a script to a lifecycle event (matcher + command), and that binding
is what makes it a "hook" rather than a loose shell script. Most scripts
read the tool-call JSON from stdin (via an inline Node one-liner) to pull
`tool_input.file_path`/`command`/`prompt`; exit code conventions are
consistent across the set — `exit 2` blocks/forces a fix (stderr surfaces
to the model), a `permissionDecision: "ask"` JSON payload on stdout with
`exit 0` requires human approval, plain `exit 0` allows. `verify-harness.sh`
(one level up, in `.claude/`) treats every script in this folder as part of
the integrity-checked enforcement layer.

## Parent

[.claude](../README.md)
