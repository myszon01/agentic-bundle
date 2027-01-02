# Changelog

Release notes for each version are also published with its GitHub release. Versions are bumped in a separate
release pull request (see [README → Releasing](README.md#releasing)).

## Unreleased

## 0.3.3

0.3.0, 0.3.1 and 0.3.2 were never published to npm: each release tag was created before main had that version, so
the Release workflow stopped at its version check. 0.3.3 is the first release on npm since 0.2.2 and carries the
0.3.0 changes below; nothing else changed.

## 0.3.0

### Added
- A public library API: `import { loadBundle, validateBundle, render, TARGETS, SESSION_TARGETS } from
  '@myszon01/agentic-bundle'` (a new `exports` entry, `lib/index.js`). `render(bundle, target, { dir, instructions })`
  returns the files for one agent session's folder, as whole files, without writing anything or reading environment
  variables: a Claude Code plugin for `--plugin-dir`, an OpenCode config folder for `OPENCODE_CONFIG_DIR`, or pi
  skills and prompts for `--skill` and `--prompt-template`. `instructions: 'omit'` leaves AGENTS.md (and, for Claude
  Code, its `SessionStart` hook) out, so the caller can pass the instructions itself. Codex has no session folder, so
  `render` throws for it. See [docs/targets.md](docs/targets.md). Imports from `lib/` still resolve, but anything
  there besides `lib/index.js` is internal and may change in any release.

### Fixed
- Release workflow: an `npm stage list` error (a package's first release, or a dry run with no token) now
  counts as nothing staged. npm prints a JSON error object on failure, so the old `|| echo '[]'` fallback
  only worked because parsing the combined output then threw.

## 0.2.2

0.2.1 was never published to npm, so 0.2.2 is the first release on npm since 0.2.0 and carries the 0.2.1 changes too.

### Added
- Agents can name the skills they use: `skills: [<skill>, …]` in `harness/agents/*.md` (#11, #12). Each agent's
  prompt now starts with a line naming the `SKILL.md` that this install wrote, for Claude Code, OpenCode and Codex.
  The path is relative to the project root for a project install (and the line says so), absolute for a user
  install, and `${CLAUDE_PLUGIN_ROOT}/…` in the Claude Code plugin. On Claude Code the names also go into the
  subagent's `skills:` field, which preloads the skill. Subagents spawned through Claude Code's Agent tool have no
  Skill tool when their `tools` list leaves it out, and in the hangar-crew trial they searched the whole disk for
  the file.
- `validate` errors on an agent that names a skill the bundle doesn't have.
- `validate` warns about any command or agent tool name that Claude Code doesn't have (Claude Code drops those
  silently; for example `LS`, or `TaskOutput`, which was removed in 2.1.277). It checks against the tool list in
  Claude Code's docs. MCP tools (`mcp__…`), rules such as `Agent(worker)`, and `Task`/`Task(...)` (Agent's name
  before 2.1.63, still an alias) pass.
- `validate` warns about Claude Code agents that list `bash` with `grep`/`glob`/`list`: on macOS, Linux and WSL
  such a subagent gets no Grep or Glob tool and searches through Bash instead
  ([docs](https://code.claude.com/docs/en/tools-reference#glob-tool-behavior)).
- `validate` warns about OpenCode agents that name skills but have no `read` tool. With `bash`, they can still
  reach the skill through it.
- Adapters can provide `check(bundle)`, which returns validation warnings only that target knows how to make.
  Like all validation warnings, they also print on `build` and `install`.

## 0.2.1 (not published to npm)

**Safer install and uninstall on repositories that already have agent setups** (#8).

### Fixed
- Claude Code: canonical `list` maps to `Glob` (Claude Code has no `LS` tool), and `todo` maps to `TaskCreate`,
  `TaskGet`, `TaskList`, `TaskUpdate` and `TodoWrite`. 0.2.0 wrote `LS` and `TodoWrite`, which Claude Code drops.
- `uninstall` never deletes files, MCP server entries or text you already had, and gives `CLAUDE.md` / `AGENTS.md`
  back byte for byte.
- A project install run in your home directory and a `--scope user` install keep separate records and share what
  both write; records written by 0.2.0 are picked up.
- Codex user skills go to `~/.agents/skills`.

### Added
- `bundle.json` `"npm": { "access": "restricted" }` keeps a harness private; the release no longer forces
  `--access public`. See `docs/distribution.md`.
- `npm run init -- --harness-only` for repositories that only share a harness.
- Multi-line and nested frontmatter; new `validate` and `build` warnings (files that would be ignored, an
  `AGENTS.md` over Codex's 32 KiB, secret-looking values in `mcp.json`, `${VAR}` Codex can't expand).
