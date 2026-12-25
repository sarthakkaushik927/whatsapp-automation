import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isNewer } from './release.ts';

export const stagePrefix = '.standin-stage-';

/**
 * Update folders beside the installed app that an interrupted update left behind. A folder whose plan
 * names a different install is not ours, so it is skipped.
 */
export async function leftoverStages(parent: string, current: string) {
  const entries = await readdir(parent, { withFileTypes: true }).catch(() => []);
  const stages: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith(stagePrefix)) continue;
    const stage = join(parent, entry.name);
    // The Windows helper renames update.json to claimed.json when it takes over.
    const plan = await readFile(join(stage, 'claimed.json'), 'utf8')
      .catch(() => readFile(join(stage, 'update.json'), 'utf8')).catch(() => null);
    if (plan === null || owner(plan) === current) stages.push(stage);
  }
  return stages;
}

function owner(plan: string): unknown {
  try { return (JSON.parse(plan) as { current?: unknown }).current; } catch { return null; }
}

/**
 * Reads the update helper's result file: "failed <version>" and, on the next line, the reason.
 * The failure no longer matters once that version or a later one is installed.
 */
export function failedUpdate(receipt: string, installed: string) {
  const match = /^failed (\d+\.\d+\.\d+)\s*([^\r\n]*)/.exec(receipt);
  if (!match?.[1] || !isNewer(match[1], installed)) return null;
  return { version: match[1],
    message: 'The update to ' + match[1] + ' failed and the installed version was kept.' + (match[2] ? ' ' + match[2] : '') };
}
