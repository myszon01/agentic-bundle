// OpenCode — https://opencode.ai/docs
//   project: AGENTS.md, .opencode/{skills,commands,agents}/, opencode.json (mcp)
//   user:    ~/.config/opencode/{AGENTS.md,skills,commands,agents,opencode.json}
//   package: the project layout, ready to copy into a repository

import path from 'node:path';
import { stringifyFrontmatter } from '../frontmatter.js';
import { opencodePermission, rewriteEnvRefs } from '../tools.js';
import { fetchSnippet } from '../npm.js';
import { agentSkills, bodyWithSkills, instructionsBlock, normalizeBody, perTarget, selected, skillFiles, stripInternal, xdgConfig } from './common.js';

const ID = 'opencode';
const SCHEMA = 'https://opencode.ai/config.json';

/** OpenCode model ids are "provider/model-id"; a bare id such as "haiku" is written as-is, with a warning. */
function model(item, file, warn) {
  const id = perTarget(item.meta.model, ID);
  if (typeof id === 'string' && !id.includes('/')) {
    warn(`OpenCode: ${file}: model "${id}" has no provider prefix; OpenCode expects "provider/model-id" `
      + '(use a per-target map with an opencode key, e.g. model: { claude: haiku, opencode: anthropic/<model-id> })');
  }
  return id;
}

function command(cmd, warn) {
  const meta = stripInternal(cmd.meta);
  return stringifyFrontmatter(
    { description: meta.description, agent: perTarget(meta.agent, ID), model: model(cmd, `commands/${cmd.name}.md`, warn) },
    normalizeBody(cmd.body),
  );
}

function agent(a, bundle, skillsDir, warn) {
  const meta = stripInternal(a.meta);
  return stringifyFrontmatter(
    {
      description: meta.description,
      mode: perTarget(meta.mode, ID) ?? 'subagent',
      model: model(a, `agents/${a.name}.md`, warn),
      permission: opencodePermission(meta.tools),
    },
    bodyWithSkills(a, bundle, (n) => `${skillsDir}/${n}/SKILL.md`),
  );
}

/** An agent restricted to tools without `read` can't open the skills its prompt points to, or only through bash. */
function check(bundle) {
  const warnings = [];
  for (const a of selected(bundle.agents, ID)) {
    const tools = a.meta.tools && [a.meta.tools].flat();
    if (!agentSkills(a.meta).length || !tools || tools.includes('read')) continue;
    warnings.push(`OpenCode: agents/${a.name}.md: names skills but has no read tool; `
      + (tools.includes('bash') ? 'it can only reach the skill through bash (add read)' : 'it cannot open them (add read)'));
  }
  return warnings;
}

function mcpServer(server) {
  const s = rewriteEnvRefs(server, (name) => `{env:${name}}`);
  if (s.url) return { type: 'remote', url: s.url, enabled: true, ...(s.headers && { headers: s.headers }) };
  return { type: 'local', command: [s.command, ...(s.args ?? [])], enabled: true, ...(s.env && { environment: s.env }) };
}

function mcpServers(bundle) {
  return Object.fromEntries(selected(bundle.mcp, ID).map((s) => [s.name, mcpServer(s)]));
}

/** `skillsDir` is where an agent finds the skills: relative to the project, or absolute for the user config. */
function layout(bundle, base, instructionsPath, warn, skillsDir = `${base}skills`) {
  const servers = mcpServers(bundle);
  const entries = [
    ...instructionsBlock(bundle, instructionsPath),
    ...skillFiles(bundle, `${base}skills`),
    ...selected(bundle.commands, ID).map((c) => ({ type: 'file', path: `${base}commands/${c.name}.md`, content: command(c, warn) })),
    ...selected(bundle.agents, ID).map((a) => ({ type: 'file', path: `${base}agents/${a.name}.md`, content: agent(a, bundle, skillsDir, warn) })),
  ];
  if (Object.keys(servers).length) {
    entries.push({
      type: 'json',
      path: 'opencode.json',
      value: { $schema: SCHEMA, mcp: servers },
      owns: Object.keys(servers).map((n) => ['mcp', n]),
    });
  }
  return entries;
}

export default {
  id: ID,
  label: 'OpenCode',
  supports: { instructions: true, skills: true, commands: true, agents: true, mcp: true },
  check,

  install(bundle, { scope, dir, warn = () => {} }) {
    if (scope === 'user') {
      const root = path.join(xdgConfig(), 'opencode');
      return { root, entries: layout(bundle, '', 'AGENTS.md', warn, path.join(root, 'skills')) };
    }
    return { root: dir, entries: layout(bundle, '.opencode/', 'AGENTS.md', warn) };
  },

  package(bundle, { warn = () => {} } = {}) {
    return { entries: layout(bundle, '.opencode/', 'AGENTS.md', warn) };
  },

  // One session's config folder, for OPENCODE_CONFIG_DIR: the user layout rooted at `dir`, which must be absolute
  // because agent prompts name their skills by absolute path. Reads no environment variable. With instructions
  // 'omit', the caller lists them itself (for example in the session's OPENCODE_CONFIG `instructions`).
  session(bundle, { dir, instructions, warn = () => {} }) {
    const entries = layout(bundle, '', 'AGENTS.md', warn, path.join(dir, 'skills'));
    return { entries: instructions === 'omit' ? entries.filter((e) => e.path !== 'AGENTS.md') : entries };
  },

  npmUsage({ name, cli }) {
    return `Into a project (run in its root), merging with any existing \`AGENTS.md\` and \`opencode.json\`:

\`\`\`bash
npx -y ${cli} install opencode
\`\`\`

Into your user config: add \`--scope user\`. To copy the files by hand instead (overwrites existing files):

\`\`\`bash
${fetchSnippet(name)}
cp -R package/.opencode package/AGENTS.md package/opencode.json /path/to/project/
\`\`\``;
  },
};
