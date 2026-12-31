// Loads the canonical harness source (see docs/authoring.md for the format).

import { existsSync } from 'node:fs';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { parseFrontmatter } from './frontmatter.js';
import { ACCESS, SCOPE } from './npm.js';
import { PROJECT_DOC_MAX_BYTES as CODEX_DOC_MAX_BYTES } from './targets/codex.js';
import { agentSkills } from './targets/common.js';
import { REMOVED_TARGETS, TARGETS } from './targets/index.js';
import { CANONICAL_TOOLS, envRefs } from './tools.js';

export async function loadBundle(dir) {
  const root = path.resolve(dir);
  const manifestPath = path.join(root, 'bundle.json');
  if (!existsSync(manifestPath)) throw new Error(`No bundle.json found in ${root}`);
  const manifest = await readJson(manifestPath);

  const instructionsPath = path.join(root, 'AGENTS.md');
  const instructions = existsSync(instructionsPath) ? await readText(instructionsPath) : null;

  return {
    root,
    manifest,
    name: manifest.name,
    version: manifest.version ?? '0.0.0',
    instructions,
    skills: await loadSkills(path.join(root, 'skills')),
    commands: await loadMarkdownDir(path.join(root, 'commands')),
    agents: await loadMarkdownDir(path.join(root, 'agents')),
    mcp: await loadMcp(path.join(root, 'mcp.json')),
    misplaced: await findMisplaced(root),
  };
}

async function loadSkills(dir) {
  if (!existsSync(dir)) return [];
  const skills = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(byName)) {
    if (!entry.isDirectory()) continue;
    const skillDir = path.join(dir, entry.name);
    const skillFile = path.join(skillDir, 'SKILL.md');
    if (!existsSync(skillFile)) continue;
    const { data } = await readMarkdown(skillFile);
    skills.push({ name: entry.name, meta: data, files: await readTree(skillDir) });
  }
  return skills;
}

async function loadMarkdownDir(dir) {
  if (!existsSync(dir)) return [];
  const items = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(byName)) {
    if (!entry.isFile() || !entry.name.endsWith('.md') || entry.name.toLowerCase() === 'readme.md') continue;
    const { data, body } = await readMarkdown(path.join(dir, entry.name));
    items.push({ name: data.name ?? entry.name.slice(0, -3), meta: data, body });
  }
  return items;
}

/** Files the loaders skip because they sit a level too deep, e.g. commands/git/commit.md. */
async function findMisplaced(root) {
  const out = [];
  for (const kind of ['commands', 'agents']) {
    const dir = path.join(root, kind);
    if (!existsSync(dir)) continue;
    const nested = (rel) => rel.split('/').length > 2 && rel.endsWith('.md') && !/\/readme\.md$/i.test(rel);
    out.push(...(await listFiles(dir, kind)).filter(nested));
  }
  const skills = path.join(root, 'skills');
  if (existsSync(skills)) {
    for (const entry of (await readdir(skills, { withFileTypes: true })).sort(byName)) {
      const dir = path.join(skills, entry.name);
      if (!entry.isDirectory() || existsSync(path.join(dir, 'SKILL.md'))) continue;
      // A nested skill owns everything below it, so report only the shallowest SKILL.md on each path.
      const found = (await listFiles(dir, `skills/${entry.name}`)).filter((rel) => rel.endsWith('/SKILL.md'));
      out.push(...found.filter((rel) => !found.some((o) => o !== rel && rel.startsWith(o.slice(0, -'SKILL.md'.length)))));
    }
  }
  return out;
}

async function listFiles(dir, prefix) {
  const out = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(byName)) {
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) out.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

async function loadMcp(file) {
  if (!existsSync(file)) return [];
  const json = await readJson(file);
  return Object.entries(json.servers ?? json.mcpServers ?? {}).map(([name, cfg]) => ({ name, ...cfg }));
}

// Every parse error names the file it came from. A leading UTF-8 byte order mark is ignored.

async function readText(file) {
  return (await readFile(file, 'utf8')).replace(/^\uFEFF/, '');
}

async function parsing(file, parse) {
  const text = await readText(file);
  try {
    return parse(text);
  } catch (err) {
    const rel = path.relative(process.cwd(), file);
    const where = rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : file;
    throw new Error(`${where}: ${err.message}`, { cause: err });
  }
}

const readJson = (file) => parsing(file, JSON.parse);
const readMarkdown = (file) => parsing(file, parseFrontmatter);

async function readTree(dir, prefix = '') {
  const out = [];
  for (const entry of (await readdir(dir, { withFileTypes: true })).sort(byName)) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await readTree(abs, rel)));
    else if (entry.isFile()) out.push({ rel, content: await readFile(abs), mode: (await stat(abs)).mode });
  }
  return out;
}

const byName = (a, b) => a.name.localeCompare(b.name);

// Kept here for compatibility; they live with the adapters so that targets never import the loader.
export { appliesTo, perTarget } from './targets/common.js';

// ---------------------------------------------------------------- validation

const SKILL_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Well-known token formats. A value written as ${VAR} never matches: only literals are checked.
const SECRET = [
  /\bgh[opsu]_[A-Za-z0-9]{16,}/, /\bgithub_pat_[A-Za-z0-9_]{16,}/, /\bsk-(ant-)?[A-Za-z0-9_-]{16,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/, /\bAKIA[0-9A-Z]{16}\b/, /\bAIza[0-9A-Za-z_-]{35}/, /\bglpat-[A-Za-z0-9_-]{16,}/,
  /\bnpm_[A-Za-z0-9]{36}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /^(Bearer|Basic) +[\w.~+/-]{8,}=*$/,
];
const PLACEHOLDER = /x{4,}|<[^>]+>|your[-_]|changeme|example/i;

const looksSecret = (v) => typeof v === 'string' && !envRefs(v).length && !PLACEHOLDER.test(v) && SECRET.some((re) => re.test(v));

/** Per-item `targets` must name known targets; a typo would silently drop the item everywhere. */
function checkTargets(where, targets, errors, warnings) {
  if (targets === undefined || targets === null) return;
  const known = Object.keys(TARGETS);
  for (const id of Array.isArray(targets) ? targets : [targets]) {
    if (Object.hasOwn(REMOVED_TARGETS, id)) warnings.push(`${where}: target "${id}" is no longer supported; it is ignored`);
    else if (id === 'all') errors.push(`${where}: "all" is not allowed in "targets"; omit "targets" to include every target`);
    else if (!known.includes(id)) errors.push(`${where}: unknown target "${id}" in "targets" (known targets: ${known.join(', ')})`);
  }
}

export function validateBundle(bundle) {
  const errors = [];
  const warnings = [];
  const { manifest } = bundle;

  if (!manifest.name || !SKILL_NAME.test(manifest.name)) {
    errors.push('bundle.json: "name" is required and must be kebab-case (lowercase letters, digits, hyphens)');
  }
  if (manifest.version && !/^\d+\.\d+\.\d+/.test(manifest.version)) {
    errors.push(`bundle.json: "version" must be semver, got "${manifest.version}"`);
  }
  if (manifest.npm?.scope && !SCOPE.test(manifest.npm.scope)) {
    errors.push(`bundle.json: "npm.scope" must look like "@name", got "${manifest.npm.scope}"`);
  }
  const access = manifest.npm?.access;
  if (access !== undefined && !ACCESS.includes(access)) {
    errors.push(`bundle.json: "npm.access" must be ${ACCESS.map((a) => `"${a}"`).join(' or ')}, got ${JSON.stringify(access)}`);
  }
  // "restricted" without npm.scope is checked by `build --npm` instead, where --npm-scope can supply the scope.
  for (const id of [manifest.targets ?? []].flat()) {
    if (id !== 'all' && !Object.hasOwn(TARGETS, id) && !Object.hasOwn(REMOVED_TARGETS, id)) {
      errors.push(`bundle.json: unknown target "${id}" in "targets" (known targets: ${Object.keys(TARGETS).join(', ')})`);
    }
  }
  if (!bundle.instructions) warnings.push('AGENTS.md is missing: no shared instructions will be installed');
  const targets = [manifest.targets ?? 'all'].flat();
  const size = Buffer.byteLength(bundle.instructions ?? '');
  if ((targets.includes('all') || targets.includes('codex')) && size > CODEX_DOC_MAX_BYTES) {
    warnings.push(`AGENTS.md is ${size} bytes: Codex reads only the first ${CODEX_DOC_MAX_BYTES / 1024} KiB by default `
      + '(project_doc_max_bytes) and silently cuts the rest; move details into skills');
  }

  for (const rel of bundle.misplaced ?? []) {
    const [kind, ...rest] = rel.split('/');
    if (kind === 'skills') {
      const dir = rest.slice(0, -1).join('/');
      warnings.push(`${rel} is ignored: skills/${rest[0]}/ has no SKILL.md, and skills are not looked for further down; `
        + `move skills/${dir}/ up to skills/${rest.at(-2)}/`);
    } else {
      warnings.push(`${rel} is ignored: ${kind} must sit directly in ${kind}/; flatten it, e.g. ${kind}/${rest.join('-')}`);
    }
  }

  for (const skill of bundle.skills) {
    const where = `skills/${skill.name}/SKILL.md`;
    if (!SKILL_NAME.test(skill.name) || skill.name.length > 64) {
      errors.push(`${where}: directory name must be kebab-case and at most 64 characters`);
    }
    if (skill.meta.name !== skill.name) errors.push(`${where}: frontmatter "name" must equal the directory name "${skill.name}"`);
    if (!skill.meta.description) errors.push(`${where}: frontmatter "description" is required`);
    else if (String(skill.meta.description).length > 1024) errors.push(`${where}: "description" must be at most 1024 characters`);
  }

  for (const [kind, items] of [['commands', bundle.commands], ['agents', bundle.agents]]) {
    const seen = new Set();
    for (const item of items) {
      const where = `${kind}/${item.name}.md`;
      if (!SKILL_NAME.test(item.name)) errors.push(`${where}: name must be kebab-case`);
      if (seen.has(item.name)) errors.push(`${where}: duplicate name "${item.name}"`);
      seen.add(item.name);
      if (!item.meta.description) errors.push(`${where}: frontmatter "description" is required`);
      if (!item.body.trim()) errors.push(`${where}: body (the prompt) is empty`);
      checkTargets(where, item.meta.targets, errors, warnings);
      for (const tool of item.meta.tools ?? []) {
        if (!CANONICAL_TOOLS.includes(tool)) {
          warnings.push(`${where}: tool "${tool}" is not canonical (${CANONICAL_TOOLS.join(', ')}); it is passed through unchanged`);
        }
      }
      if (kind === 'agents') {
        const skills = item.meta.skills;
        if (skills !== undefined && skills !== null && ![skills].flat().every((s) => typeof s === 'string')) {
          errors.push(`${where}: "skills" must be a list of skill names`);
        }
        for (const name of agentSkills(item.meta)) {
          if (!bundle.skills.some((s) => s.name === name)) {
            const known = bundle.skills.map((s) => s.name).join(', ') || 'none';
            errors.push(`${where}: unknown skill "${name}" in "skills" (skills in this bundle: ${known})`);
          }
        }
      }
    }
  }

  // Checks only a target knows how to make, e.g. tool names it would ignore. Run for the bundle's targets.
  for (const target of Object.values(TARGETS)) {
    if (target.check && (targets.includes('all') || targets.includes(target.id))) warnings.push(...target.check(bundle));
  }

  for (const server of bundle.mcp) {
    const where = `mcp.json: server "${server.name}"`;
    if (!server.command && !server.url) errors.push(`${where} needs either "command" (stdio) or "url" (remote)`);
    if (server.command && server.url) errors.push(`${where} must not set both "command" and "url"`);
    if (server.args && !Array.isArray(server.args)) errors.push(`${where}: "args" must be an array`);
    checkTargets(where, server.targets, errors, warnings);
    // Name the key only: the value itself must never end up in a log.
    for (const [field, label] of [['env', 'env'], ['headers', 'header']]) {
      for (const [k, v] of Object.entries(server[field] ?? {})) {
        if (looksSecret(v)) warnings.push(`${where}: ${label} "${k}" looks like a secret written literally; use \${VAR} and set it in the environment`);
      }
    }
  }

  return { errors, warnings };
}
