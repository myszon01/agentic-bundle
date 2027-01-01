// The public library API (`import { … } from '@myszon01/agentic-bundle'`). Everything else under lib/ is internal
// and may change in any release.

import path from 'node:path';
import { TARGETS } from './targets/index.js';

export { loadBundle, validateBundle } from './bundle.js';
export { TARGETS };

const INSTRUCTIONS = ['include', 'omit'];

/** Target ids that can render a session folder. */
export const SESSION_TARGETS = Object.values(TARGETS).filter((t) => t.session).map((t) => t.id);

/**
 * The files for one agent session, to be written by the caller into an empty folder `dir` that it then passes to
 * the tool (Claude Code: --plugin-dir; OpenCode: OPENCODE_CONFIG_DIR; pi: --skill and --prompt-template). Nothing
 * is written and no environment variable is read.
 *
 * - `dir` must be absolute: some tools need absolute paths inside the files (OpenCode's skill paths).
 * - `instructions`: 'include' puts the bundle's AGENTS.md into the folder in the tool's way; 'omit' leaves it out so
 *   the caller can pass `instructions` (returned either way) itself. For Claude Code, 'include' adds a SessionStart
 *   hook that prints AGENTS.md; 'omit' adds no hook.
 * - Every entry is `{ type: 'file', path, content, executable? }`, with `path` relative to `dir`.
 *
 * Throws for a target that can't take a session folder (see SESSION_TARGETS).
 */
export function render(bundle, targetId, { dir, instructions = 'include', warn = () => {} } = {}) {
  const target = TARGETS[targetId];
  if (!target) throw new Error(`Unknown target "${targetId}". Known targets: ${Object.keys(TARGETS).join(', ')}`);
  if (!target.session) throw new Error(`${target.label} can't take a session folder. Targets that can: ${SESSION_TARGETS.join(', ')}`);
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw new Error('render: "dir" must be an absolute path');
  if (!INSTRUCTIONS.includes(instructions)) throw new Error(`render: "instructions" must be one of ${INSTRUCTIONS.join(', ')}`);
  const { entries } = target.session(bundle, { dir: path.resolve(dir), instructions, warn });
  return { entries: entries.map(asFile), instructions: bundle.instructions ?? '' };
}

// A session folder starts empty, so a managed block or a merged JSON file is simply the whole file.
function asFile(e) {
  if (e.type === 'file') return e;
  if (e.type === 'block') return { type: 'file', path: e.path, content: `${e.content}\n` };
  if (e.type === 'json') return { type: 'file', path: e.path, content: `${JSON.stringify(e.value, null, 2)}\n` };
  throw new Error(`render: unexpected entry type "${e.type}" for ${e.path}`);
}
