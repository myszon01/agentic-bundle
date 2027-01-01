import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import * as api from '@myszon01/agentic-bundle';
import { TARGETS as internalTargets } from '../lib/targets/index.js';

const { loadBundle, render, SESSION_TARGETS, TARGETS, validateBundle } = api;
const HARNESS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'harness');
const bundle = await loadBundle(HARNESS);
const DIR = path.resolve('/sessions/s1/packs/fixture');
const paths = (r) => r.entries.map((e) => e.path).sort();
const find = (r, p) => r.entries.find((e) => e.path === p);

function withEnv(vars, fn) {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  try {
    return fn();
  } finally {
    for (const [k, v] of Object.entries(saved)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
}

test('the package entry point exports the documented API, and lib/ stays importable', () => {
  assert.deepEqual(Object.keys(api).sort(), ['SESSION_TARGETS', 'TARGETS', 'loadBundle', 'render', 'validateBundle']);
  assert.equal(TARGETS, internalTargets);
  assert.deepEqual(validateBundle(bundle).errors, []);
  assert.deepEqual(SESSION_TARGETS, ['claude', 'opencode', 'pi']);
  for (const t of Object.values(TARGETS)) assert.equal(typeof t.supports, 'object');
});

test('render returns only whole files, relative to dir, and returns the instructions', () => {
  for (const id of SESSION_TARGETS) {
    for (const instructions of ['include', 'omit']) {
      const r = render(bundle, id, { dir: DIR, instructions });
      assert.ok(r.entries.length, id);
      assert.equal(r.instructions, bundle.instructions);
      for (const e of r.entries) {
        assert.equal(e.type, 'file', `${id} ${e.path}`);
        assert.ok(!path.isAbsolute(e.path) && !e.path.split(/[\\/]/).includes('..'), `${id} ${e.path}`);
        assert.ok(typeof e.content === 'string' || Buffer.isBuffer(e.content), `${id} ${e.path}`);
      }
    }
  }
});

test('Claude Code: a session plugin, with the instructions hook only when they are included', () => {
  const omit = render(bundle, 'claude', { dir: DIR, instructions: 'omit' });
  assert.ok(find(omit, '.claude-plugin/plugin.json'));
  assert.ok(!find(omit, '.claude-plugin/marketplace.json'));
  assert.ok(!find(omit, 'AGENTS.md'));
  assert.ok(!find(omit, 'hooks/hooks.json'));
  assert.ok(paths(omit).some((p) => p.startsWith('skills/')));
  const include = render(bundle, 'claude', { dir: DIR, instructions: 'include' });
  assert.ok(find(include, 'AGENTS.md'));
  assert.match(find(include, 'hooks/hooks.json').content, /SessionStart/);
  // The published plugin is unchanged.
  const pkg = TARGETS.claude.package(bundle, { warn: () => {} }).entries.map((e) => e.path);
  assert.ok(pkg.includes('.claude-plugin/marketplace.json') && pkg.includes('hooks/hooks.json'));
});

test('OpenCode: the user layout rooted at dir, with skill paths under dir and no environment read', () => {
  const r = withEnv({ XDG_CONFIG_HOME: '/xdg-should-not-appear', AGENTIC_BUNDLE_HOME: '/home-should-not-appear' }, () =>
    render(bundle, 'opencode', { dir: DIR, instructions: 'omit' }));
  assert.ok(paths(r).some((p) => p.startsWith('skills/')) && paths(r).some((p) => p.startsWith('agents/')));
  assert.ok(!paths(r).some((p) => p.startsWith('.opencode/')));
  assert.ok(!find(r, 'AGENTS.md'));
  assert.ok(!r.entries.map((e) => e.content.toString()).join('\n').includes('should-not-appear'));
  // An agent that names a skill is told its path, under dir.
  const withSkill = { ...bundle, agents: bundle.agents.map((a) => ({ ...a, meta: { ...a.meta, skills: ['code-review'] } })) };
  const agent = find(render(withSkill, 'opencode', { dir: DIR, instructions: 'omit' }), 'agents/researcher.md').content;
  assert.ok(agent.includes(path.join(DIR, 'skills', 'code-review', 'SKILL.md')), agent);
  assert.equal(find(render(bundle, 'opencode', { dir: DIR, instructions: 'include' }), 'AGENTS.md').content, `${bundle.instructions.trim()}\n`);
  assert.ok(JSON.parse(find(r, 'opencode.json').content).mcp, 'MCP servers are written as a whole opencode.json');
});

test('pi: skills and prompts, AGENTS.md only when included, subagents and MCP left out with a warning', () => {
  const warnings = [];
  const omit = render(bundle, 'pi', { dir: DIR, instructions: 'omit', warn: (w) => warnings.push(w) });
  assert.ok(paths(omit).some((p) => p.startsWith('skills/')) && paths(omit).some((p) => p.startsWith('prompts/')));
  assert.ok(!find(omit, 'AGENTS.md') && !find(omit, 'package.json'));
  assert.ok(warnings.some((w) => /agents skipped/.test(w)) && warnings.some((w) => /mcp skipped/.test(w)));
  assert.ok(find(render(bundle, 'pi', { dir: DIR, instructions: 'include' }), 'AGENTS.md'));
});

test('render refuses what it cannot do', () => {
  assert.throws(() => render(bundle, 'codex', { dir: DIR }), /Codex CLI can't take a session folder/);
  assert.throws(() => render(bundle, 'nope', { dir: DIR }), /Unknown target/);
  assert.throws(() => render(bundle, 'claude', { dir: 'relative/dir' }), /absolute/);
  assert.throws(() => render(bundle, 'claude', {}), /absolute/);
  assert.throws(() => render(bundle, 'claude', { dir: DIR, instructions: 'maybe' }), /instructions/);
});
