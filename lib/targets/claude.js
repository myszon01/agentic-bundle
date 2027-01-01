// Claude Code — https://code.claude.com/docs
//   project: CLAUDE.md, .claude/{skills,commands,agents}/, .mcp.json
//   user:    ~/.claude/{CLAUDE.md,skills,commands,agents}/, ~/.claude.json (mcpServers)
//   package: a Claude Code plugin (+ single-plugin marketplace.json)

import { stringifyFrontmatter } from '../frontmatter.js';
import path from 'node:path';
import { isClaudeTool, mapTools, unmappedCanonical } from '../tools.js';
import { fetchSnippet } from '../npm.js';
import { AGENT_FIELDS, agentSkills, bodyWithSkills, homeDir, instructionsBlock, normalizeBody, perTarget, selected, skillFiles, stripInternal } from './common.js';

const ID = 'claude';

function command(cmd) {
  const meta = stripInternal(cmd.meta);
  const tools = mapTools(meta.tools, ID);
  return stringifyFrontmatter(
    {
      description: meta.description,
      'argument-hint': meta['argument-hint'],
      'allowed-tools': tools?.join(', '),
      model: perTarget(meta.model, ID),
    },
    normalizeBody(cmd.body),
  );
}

// Where each layout writes skills, as seen from a session: the project, the user's ~/.claude, or the plugin root
// (Claude Code substitutes ${CLAUDE_PLUGIN_ROOT} in agent bodies).
const SKILL_PATH = {
  project: (n) => `.claude/skills/${n}/SKILL.md`,
  user: (n) => path.join(homeDir(), '.claude', 'skills', n, 'SKILL.md'),
  plugin: (n) => `\${CLAUDE_PLUGIN_ROOT}/skills/${n}/SKILL.md`,
};

function agent(a, bundle, layout, warn) {
  const meta = stripInternal(a.meta);
  const dropped = Object.keys(meta).filter((k) => !AGENT_FIELDS.includes(k));
  if (dropped.length) {
    warn(`Claude Code: agents/${a.name}.md: ${dropped.map((k) => `"${k}"`).join(', ')} not written `
      + '(only name, description, tools, skills and model are carried over to the subagent file)');
  }
  // `skills` preloads each skill's full content into the subagent (code.claude.com/docs/en/sub-agents). A subagent
  // whose tools list lacks Skill can't load one on demand, so the body also says where the file is. In a plugin,
  // every component is namespaced under the plugin name.
  const skills = agentSkills(meta).filter((n) => bundle.skills.some((s) => s.name === n));
  return stringifyFrontmatter(
    {
      name: a.name,
      description: meta.description,
      tools: mapTools(meta.tools, ID)?.join(', '),
      skills: skills.length ? skills.map((n) => (layout === 'plugin' ? `${bundle.name}:${n}` : n)) : undefined,
      model: perTarget(meta.model, ID),
    },
    bodyWithSkills(a, bundle, SKILL_PATH[layout]),
  );
}

/**
 * Validation warnings for Claude Code: tool names it doesn't have (it drops them silently), and Grep/Glob next to
 * Bash. On macOS, Linux and WSL Claude Code leaves Grep and Glob out of the default tool set and searches with
 * find/grep through Bash; a subagent gets them back only when its tools list names them and leaves out Bash
 * (code.claude.com/docs/en/tools-reference#glob-tool-behavior).
 */
function check(bundle) {
  const warnings = [];
  for (const [kind, items] of [['commands', bundle.commands], ['agents', bundle.agents]]) {
    for (const item of selected(items, ID)) {
      const where = `${kind}/${item.name}.md`;
      for (const t of unmappedCanonical(item.meta.tools, ID)) warnings.push(`Claude Code: ${where}: tool "${t}" has no Claude Code equivalent; it is dropped`);
      const mapped = mapTools(item.meta.tools, ID) ?? [];
      for (const t of mapped.filter((n) => !isClaudeTool(n))) {
        warnings.push(`Claude Code: ${where}: "${t}" is not a Claude Code tool, so Claude Code ignores it `
          + '(use a canonical name, a Claude Code tool name or mcp__<server>__<tool>, or leave claude out of "targets")');
      }
      if (kind === 'agents' && mapped.includes('Bash') && mapped.some((n) => n === 'Grep' || n === 'Glob')) {
        warnings.push(`Claude Code: ${where}: lists bash with grep/glob/list. On macOS, Linux and WSL a subagent with Bash `
          + 'gets no Grep or Glob tool and searches with find and grep through Bash instead (seen by hooks and permission rules '
          + 'as Bash calls); leave out bash only if the agent should have Grep and Glob');
      }
    }
  }
  return warnings;
}

export function mcpServer(server) {
  if (server.url) {
    return { type: server.transport ?? 'http', url: server.url, ...(server.headers && { headers: server.headers }) };
  }
  return {
    type: 'stdio',
    command: server.command,
    args: server.args ?? [],
    ...(server.env && { env: server.env }),
  };
}

function mcpServers(bundle) {
  return Object.fromEntries(selected(bundle.mcp, ID).map((s) => [s.name, mcpServer(s)]));
}

function components(bundle, base, layout, warn) {
  return [
    ...skillFiles(bundle, `${base}skills`),
    ...selected(bundle.commands, ID).map((c) => ({ type: 'file', path: `${base}commands/${c.name}.md`, content: command(c) })),
    ...selected(bundle.agents, ID).map((a) => ({ type: 'file', path: `${base}agents/${a.name}.md`, content: agent(a, bundle, layout, warn) })),
  ];
}

/**
 * The plugin layout. `marketplace` adds a single-plugin marketplace.json (for `claude plugin marketplace add`);
 * `instructions: 'omit'` leaves out AGENTS.md and the SessionStart hook that prints it.
 */
function plugin(bundle, { npm, warn, instructions, marketplace }) {
  const { manifest } = bundle;
  const servers = mcpServers(bundle);
  const meta = {
    name: bundle.name,
    version: bundle.version,
    description: manifest.description,
    author: manifest.author,
    homepage: manifest.homepage,
    repository: manifest.repository,
    license: manifest.license,
    keywords: manifest.keywords,
  };
  const entries = [
    { type: 'file', path: '.claude-plugin/plugin.json', content: json(meta) },
    ...(marketplace ? [{
      type: 'file',
      path: '.claude-plugin/marketplace.json',
      content: json({
        name: bundle.name,
        owner: manifest.author ?? { name: bundle.name },
        description: manifest.description,
        plugins: [{
          name: bundle.name,
          // Published to npm, the marketplace is added by URL, where relative sources don't resolve.
          source: npm ? { source: 'npm', package: npm.name, version: bundle.version } : './',
          description: manifest.description,
          version: bundle.version,
        }],
      }),
    }] : []),
    ...components(bundle, '', 'plugin', warn),
  ];
  if (Object.keys(servers).length) entries.push({ type: 'file', path: '.mcp.json', content: json({ mcpServers: servers }) });
  if (bundle.instructions && instructions !== 'omit') {
    // Plugins cannot ship CLAUDE.md, so inject the shared instructions at session start.
    entries.push({ type: 'file', path: 'AGENTS.md', content: bundle.instructions });
    entries.push({
      type: 'file',
      path: 'hooks/hooks.json',
      content: json({
        description: `Load ${bundle.name} instructions into context`,
        hooks: {
          SessionStart: [{ hooks: [{ type: 'command', command: 'cat "${CLAUDE_PLUGIN_ROOT}/AGENTS.md"' }] }],
        },
      }),
    });
  }
  return entries;
}

export default {
  id: ID,
  label: 'Claude Code',
  supports: { instructions: true, skills: true, commands: true, agents: true, mcp: true },
  check,

  install(bundle, { scope, dir, warn = () => {} }) {
    const user = scope === 'user';
    const servers = mcpServers(bundle);
    const entries = [
      ...instructionsBlock(bundle, user ? '.claude/CLAUDE.md' : 'CLAUDE.md'),
      ...components(bundle, '.claude/', user ? 'user' : 'project', warn),
    ];
    if (Object.keys(servers).length) {
      entries.push({
        type: 'json',
        path: user ? '.claude.json' : '.mcp.json',
        value: { mcpServers: servers },
        owns: Object.keys(servers).map((n) => ['mcpServers', n]),
      });
    }
    return { root: user ? homeDir() : dir, entries };
  },

  package(bundle, { npm, warn = () => {} } = {}) {
    return { entries: plugin(bundle, { npm, warn, instructions: 'include', marketplace: true }) };
  },

  // One session's plugin, for `claude --plugin-dir <dir>` (loaded for that session only). Skills are reached
  // through ${CLAUDE_PLUGIN_ROOT}, so the folder can live anywhere. With instructions 'omit', the caller passes
  // them itself (for example with --append-system-prompt-file).
  session(bundle, { instructions, warn = () => {} }) {
    return { entries: plugin(bundle, { warn, instructions, marketplace: false }) };
  },

  npmUsage({ name, cli, bundle }) {
    return `Into your user config, without cloning anything:

\`\`\`bash
npx -y ${cli} install claude --scope user
\`\`\`

Or as a Claude Code plugin. This package is a plugin whose marketplace entry installs it from npm:

\`\`\`bash
${fetchSnippet(name)}
claude plugin marketplace add ./package
claude plugin install ${bundle.name}@${bundle.name}
\`\`\``;
  },
};

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;
