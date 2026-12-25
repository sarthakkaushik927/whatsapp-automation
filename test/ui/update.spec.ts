import { test, expect } from '@playwright/test';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { promisify } from 'node:util';
import { access, copyFile, mkdir, mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writeJson } from '../../src/core/storage.ts';
import { test as dashboardTest } from './fixtures.ts';

dashboardTest('shows the update action and explains when running from source', async ({ dashboard }) => {
  await dashboard.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(dashboard.getByRole('button', { name: 'Check for updates' })).toBeDisabled();
  await expect(dashboard.getByRole('status', { name: 'Update status' })).toContainText('installed Windows app');
});

const scenarios = [
  { name: 'commits when the candidate reports ready', result: 'installed' },
  { name: 'restores the old package when the candidate exits', result: 'failed', reason: 'exited with code 7', brokenUpdate: true },
  // Regression: the helper gave up here without installing the update or starting Stand-In again.
  { name: 'closes an old process that never exits and commits', result: 'installed', stuckProcess: true },
  { name: 'starts the old version again when its folder stays in use', result: 'failed', reason: 'folder in use', heldFolder: true },
];

for (const { name, result, reason, brokenUpdate, stuckProcess, heldFolder } of scenarios) {
  test('Windows update helper ' + name, async () => {
    test.skip(process.platform !== 'win32', 'Exercises the Windows installer helper.');
    test.setTimeout(120_000);
    const tests = resolve('test-results');
    await mkdir(tests, { recursive: true });
    const parent = await mkdtemp(join(tests, 'update-helper-'));
    const installed = result === 'installed';
    let old: ReturnType<typeof spawn> | undefined;
    let held: Awaited<ReturnType<typeof open>> | undefined;
    try {
      const stage = await mkdtemp(join(parent, '.standin-stage-'));
      const current = join(parent, 'installed');
      const next = join(stage, 'next');
      await Promise.all([mkdir(current), mkdir(next)]);
      const entry = 'fixture.exe';
      await Promise.all([copyFile(process.execPath, join(current, entry)), copyFile(process.execPath, join(next, entry))]);
      const fixture = join(parent, 'entry.cjs');
      const health = join(parent, 'ready');
      const receipt = join(parent, 'last-result');
      const launched = join(parent, 'launched');
      await Promise.all([
        writeFile(join(current, 'version.txt'), 'old'), writeFile(join(next, 'version.txt'), 'new'),
        writeFile(fixture, `const fs = require('node:fs');
          const build = fs.readFileSync('version.txt', 'utf8');
          if (build === 'new' && process.env.STANDIN_UPDATE_HEALTH) {
            if (${!brokenUpdate}) {
              fs.writeFileSync(process.env.STANDIN_UPDATE_HEALTH, 'ready');
              setTimeout(() => process.exit(0), 3000);
            } else process.exit(7);
          } else {
            fs.writeFileSync(${JSON.stringify(launched)}, 'old');
            process.exit(0);
          }
        `),
      ]);
      old = spawn(join(current, entry), ['-e', stuckProcess ? 'setInterval(() => {}, 1000)' : ''], { windowsHide: true, stdio: 'ignore' });
      const oldExit = once(old, 'exit');
      if (!stuckProcess) await oldExit;
      if (heldFolder) held = await open(join(current, 'version.txt'));
      const config = join(stage, 'update.json');
      await writeJson(config, { parent, current, stage, next, entry, health, receipt, version: '0.1.2', pid: old.pid });
      await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
        '-File', resolve('assets/update/windows.ps1')], {
        cwd: parent, windowsHide: true, env: { ...process.env, STANDIN_UPDATE_PLAN: config,
          NODE_OPTIONS: '--require "' + fixture.replaceAll('\\', '/') + '"' },
      });
      await oldExit;
      const text = (await readFile(receipt, 'utf8')).trim();
      expect(text.split('\n')[0], text).toBe(result + ' 0.1.2');
      if (reason) expect(text.split('\n')[1]).toContain(reason);
      expect(await readFile(join(current, 'version.txt'), 'utf8')).toBe(installed ? 'new' : 'old');
      if (!installed) await expect.poll(() => readFile(launched, 'utf8').catch(() => '')).toBe('old');
      // Neither outcome may leave a second copy of the app behind.
      await expect(access(stage)).rejects.toThrow();
    } finally {
      await held?.close();
      old?.kill();
      await rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
  });
}

test('Windows update helper does nothing once Stand-In has withdrawn the plan', async () => {
  test.skip(process.platform !== 'win32', 'Exercises the Windows installer helper.');
  const stage = await mkdtemp(join(resolve('test-results'), 'update-withdrawn-'));
  try {
    await expect(promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', resolve('assets/update/windows.ps1')], {
      windowsHide: true, env: { ...process.env, STANDIN_UPDATE_PLAN: join(stage, 'update.json') },
    })).rejects.toThrow();
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
});
