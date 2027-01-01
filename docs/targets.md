# Targets

Where each part of the harness goes. Paths are relative to the project directory (`--scope project`)
or the tool's user config directory (`--scope user`).

These tools change quickly. If a path drifts, the fix is usually a one-line change in `lib/targets/<id>.js`.

## Claude Code (`claude`)

| harness       | project                          | user                       | package (`dist/claude`) |
|---------------|----------------------------------|----------------------------|-------------------------|
| AGENTS.md     | `CLAUDE.md` (managed block)      | `~/.claude/CLAUDE.md`      | `AGENTS.md` + `SessionStart` hook that prints it |
| skills        | `.claude/skills/<name>/`         | `~/.claude/skills/`        | `skills/` |
| commands      | `.claude/commands/<name>.md`     | `~/.claude/commands/`      | `commands/` |
| agents        | `.claude/agents/<name>.md`       | `~/.claude/agents/`        | `agents/` |
| MCP           | `.mcp.json` → `mcpServers`       | `~/.claude.json` → `mcpServers` | `.mcp.json` |

Canonical tool names become `allowed-tools` (commands) and `tools` (agents). Claude Code has no `LS` tool, so
`list` becomes `Glob`, and `todo` becomes `TaskCreate`, `TaskGet`, `TaskList`, `TaskUpdate` plus `TodoWrite`
(off by default since the Task tools replaced it). See [authoring.md](authoring.md#canonical-tool-names).
`validate` warns about any name Claude Code doesn't have (it drops those silently), and about agents that list
`bash` with `grep`/`glob`: on macOS, Linux and WSL such a subagent gets no Grep or Glob tool.

An agent's `skills` become Claude Code's `skills:` field (preloaded into the subagent), namespaced as
`<bundle>:<skill>` in the plugin. The prompt also starts with a line naming each skill's `SKILL.md`:
`.claude/skills/<name>/SKILL.md` (project), `~/.claude/skills/<name>/SKILL.md` as an absolute path (user), or
`${CLAUDE_PLUGIN_ROOT}/skills/<name>/SKILL.md` (plugin).

A project install run in your home directory and the user install both write `~/.claude/{skills,commands,agents}`.
They keep separate records (`~/.agentic-bundle/<bundle>.claude.json` and `<bundle>.claude.user.json`), and a shared
file stays until both are uninstalled. Version 0.2.0 named both records `<bundle>.claude.json`. Such a record is
treated as the user install's unless it lists `CLAUDE.md` or `.mcp.json` (whatever the harness has today), and it
is renamed the first time either scope runs. A record that can't be read stops the command with its path, rather
than risk deleting a file it lists; fix it, or delete it and install again.

The package is a Claude Code **plugin** with its own single-plugin `marketplace.json`:

```
/plugin marketplace add ./dist/claude
/plugin install agentic-bundle@agentic-bundle
```

**Session folder** (`render(bundle, 'claude', { dir, instructions })`, see [the library API](../README.md#library-api)):
the plugin without `marketplace.json`, for `claude --plugin-dir <dir>`, which loads it for that session only. With
`instructions: 'omit'` it has no `AGENTS.md` and no `SessionStart` hook; pass the instructions with
`--append-system-prompt-file` instead.

## OpenCode (`opencode`)

| harness   | project                         | user (`~/.config/opencode`) |
|-----------|---------------------------------|-----------------------------|
| AGENTS.md | `AGENTS.md` (managed block)     | `AGENTS.md`                 |
| skills    | `.opencode/skills/<name>/`      | `skills/`                   |
| commands  | `.opencode/commands/<name>.md`  | `commands/`                 |
| agents    | `.opencode/agents/<name>.md` (`mode: subagent`, tools as a `permission` map: `"*": deny` plus the listed tools) | `agents/` |
| MCP       | `opencode.json` → `mcp` (`local` / `remote`) | `opencode.json` |

The package is the project layout; copy `dist/opencode/.` into a repository.

An agent's `skills` are named at the top of its prompt with the path this install wrote: `.opencode/skills/<name>/SKILL.md`
(project and package), or the absolute path under `~/.config/opencode/skills/` (user).

MCP servers are merged into `opencode.json` only. If that file isn't plain JSON (for example, it has comments),
it is left unchanged and the installer prints the keys to add by hand. An `opencode.jsonc` is never read or
changed: the servers go into an `opencode.json` next to it, and OpenCode loads and merges both files.

OpenCode also loads `~/.claude/skills` and `~/.agents/skills` by default (`OPENCODE_DISABLE_EXTERNAL_SKILLS=1`
turns that off), so skills installed for other tools can show up twice.

**Session folder** (`render(bundle, 'opencode', { dir, instructions })`): the user layout rooted at `dir` (`skills/`,
`commands/`, `agents/`, `opencode.json` for MCP, and `AGENTS.md` unless `instructions: 'omit'`), for
`OPENCODE_CONFIG_DIR=<dir>`. Agent prompts name their skills by absolute path under `dir`, so `dir` must be where the
folder is used. No environment variable is read.

## pi (`pi`)

| harness   | project                       | user (`~/.pi/agent`) |
|-----------|-------------------------------|----------------------|
| AGENTS.md | `AGENTS.md` (managed block)   | `AGENTS.md`          |
| skills    | `.pi/skills/<name>/`          | `skills/`            |
| commands  | `.pi/prompts/<name>.md` (`$ARGUMENTS` supported natively) | `prompts/` |
| agents    | not built in (skipped with a warning; see `examples/extensions/subagent` in pi-mono) | |
| MCP       | not supported by design (skipped with a warning; write a pi extension if you need it) | |

The package is a **pi package** (`package.json` with a `pi` manifest):

```
pi install ./dist/pi
```

`PI_CODING_AGENT_DIR` overrides the user directory.

**Session folder** (`render(bundle, 'pi', { dir, instructions })`): `skills/` and `prompts/`, for
`pi --skill <dir>/skills --prompt-template <dir>/prompts`, plus `AGENTS.md` unless `instructions: 'omit'`, for
`--append-system-prompt <dir>/AGENTS.md`. Agents and MCP servers are skipped with a warning, as everywhere for pi.

## Codex CLI (`codex`)

| harness   | project                           | user (`~/.codex`, or `$CODEX_HOME`) |
|-----------|-----------------------------------|-------------------------------------|
| AGENTS.md | `AGENTS.md` (managed block)       | `AGENTS.md`                         |
| skills    | `.agents/skills/<name>/`          | `~/.agents/skills/<name>/` (not under `$CODEX_HOME`) |
| commands  | not available per project (warning) | `prompts/<name>.md` (deprecated by Codex in favour of skills; `model` dropped with a warning) |
| agents    | `.codex/agents/<name>.toml` (`developer_instructions`; `tools` dropped, `model` only from a `codex` key) | `agents/` |
| MCP       | `.codex/config.toml` (managed block) | `config.toml` (managed block)    |

An agent's `skills` are named at the top of its `developer_instructions`: `.agents/skills/<name>/SKILL.md` (project),
the absolute path under `~/.agents/skills/` (user), or `~/.agents/skills/<name>/SKILL.md` (package).

Codex only reads a project's `.codex/config.toml` once that project is **trusted**, either by accepting
the trust prompt or with `[projects."<path>"] trust_level = "trusted"` in `~/.codex/config.toml`.
The package mirrors `~/.codex`, except that its `skills/` belongs in `~/.agents/skills`. Copy it in and append
`config.toml` to your existing one.

Codex reads user skills from `~/.agents/skills`; `$CODEX_HOME/skills` (`~/.codex/skills`) still works but is
deprecated. Earlier versions of agentic-bundle installed user skills there. Installing again moves them, and
`uninstall` removes them from either place. The user install keeps its records in `~/.codex/.agentic-bundle/` and
`~/.agents/.agentic-bundle/` (`<bundle>.codex.user.json`). A project install run in your home directory writes some
of the same files (`~/.codex/agents/`, the `~/.codex/config.toml` block, `~/.agents/skills/`); they stay until both
are uninstalled. OpenCode also loads `~/.agents/skills` (see above).

Codex expands `${VAR}` only through `env_vars`, `env_http_headers` and `bearer_token_env_var`. A reference in an
MCP server's `command`, `args`, `url` or `cwd` is written as literal text, so `build` and `install` warn about it.
Codex also reads only the first 32 KiB of `AGENTS.md` by default (`project_doc_max_bytes`); `validate` warns
when the harness's `AGENTS.md` is longer.

**Session folder:** none. Codex has no flag or setting that adds a skills folder for one session, and `$CODEX_HOME`
replaces `~/.codex` (sign-in included), so `render(bundle, 'codex', …)` throws.

## Adding a target

1. Create `lib/targets/<id>.js` that exports `{ id, label, supports, install(bundle, ctx), package(bundle, ctx), npmUsage({ name, cli, bundle }) }`.
   `npmUsage` returns the Markdown install steps for the README of the tool's npm package. An optional
   `check(bundle)` returns validation warnings only this tool knows how to make (e.g. tool names it would ignore);
   `validate` runs it when the tool is among the bundle's targets. Every command validates the harness first, so
   these warnings also print on `build` and `install`. That is on purpose: a pack installed with
   `npx … install` is often never validated by the person installing it.
   Both functions return entries (`file`, `block` or `json`, see `lib/targets/common.js`). The writer handles
   merging, manifests and uninstalling. When a tool reads files from more than one directory, `install` can
   return a list of `{ root, entries }`; each root gets its own manifest per scope.
2. Register it in `lib/targets/index.js`, and add tool names to `lib/tools.js` if the tool supports subagents.
3. Add a test in `test/targets.test.js` and a section to this file. CI and the release workflow pick up the
   new target automatically (`scripts/packages.js`).
