# Changelog

Release notes for each version are also published with its GitHub release. Versions are bumped in a separate
release pull request (see [README → Releasing](README.md#releasing)).

## Unreleased

### Added
- Agents can name the skills they use: `skills: [<skill>, …]` in `harness/agents/*.md`. Each agent's prompt now
  starts with a line naming the `SKILL.md` that this install wrote (project-relative, absolute for user installs,
  `${CLAUDE_PLUGIN_ROOT}/…` in the Claude Code plugin), for Claude Code, OpenCode and Codex. On Claude Code the
  names also go into the subagent's `skills:` field, which preloads the skill. Subagents spawned through
  Claude Code's Agent tool have no Skill tool when their `tools` list leaves it out, and in the hangar-crew trial
  they searched the whole disk for the file.
- `validate` errors on an agent that names a skill the bundle doesn't have.
- `validate` warns about any command or agent tool name that Claude Code doesn't have (Claude Code drops those
  silently; for example `LS`, or `TaskOutput`, which was removed in 2.1.277). It checks against the tool list in
  Claude Code's docs, and lets MCP tools (`mcp__…`) and rules such as `Agent(worker)` through.
- `validate` warns about Claude Code agents that list `bash` with `grep`/`glob`/`list`: on macOS, Linux and WSL
  such a subagent gets no Grep or Glob tool and searches through Bash instead
  ([docs](https://code.claude.com/docs/en/tools-reference#glob-tool-behavior)).
- `validate` warns about OpenCode agents that name skills but don't have `read`.
- The generated skills line says when its paths are relative to the project root.
- `Task` and `Task(...)` (Agent's name before Claude Code 2.1.63, still accepted as an alias) no longer get the
  unknown-tool warning. The OpenCode warning for agents without `read` now says they can still reach the skill
  through `bash` when they have it.
- Adapters can provide `check(bundle)`, which returns validation warnings only that target knows how to make.
  Like all validation warnings, they also print on `build` and `install`.
