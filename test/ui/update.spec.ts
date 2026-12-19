import { test, expect } from '@playwright/test';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, copyFile, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { writeJson } from '../../src/core/storage.ts';
import { test as dashboardTest } from './fixtures.ts';

dashboardTest('shows the update action and explains when running from source', async ({ dashboard }) => {
  await dashboard.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(dashboard.getByRole('button', { name: 'Check for updates' })).toBeDisabled();
  await expect(dashboard.getByRole('status', { name: 'Update status' })).toContainText('installed Windows app');
});

for (const succeeds of [true, false]) {
  test('Windows update helper ' + (succeeds ? 'commits when the candidate reports ready' : 'restores the old package when the candidate exits'), async () => {
    test.skip(process.platform !== 'win32', 'Exercises the Windows installer helper.');
    const tests = resolve('test-results');
    await mkdir(tests, { recursive: true });
    const parent = await mkdtemp(join(tests, 'update-helper-'));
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
            if (${succeeds}) {
              fs.writeFileSync(process.env.STANDIN_UPDATE_HEALTH, 'ready');
              setTimeout(() => process.exit(0), 3000);
            } else process.exit(7);
          } else {
            fs.writeFileSync(${JSON.stringify(launched)}, 'old');
            process.exit(0);
          }
        `),
      ]);
      const retired = spawn(process.execPath, ['-e', ''], { windowsHide: true });
      await new Promise<void>((done, reject) => { retired.once('exit', () => done()); retired.once('error', reject); });
      const config = join(stage, 'update.json');
      await writeJson(config, { parent, current, stage, next, entry, health, receipt, version: '0.1.2', pid: retired.pid });
      const script = await readFile('assets/update/windows.ps1', 'utf8');
      const encoded = Buffer.from(script, 'utf16le').toString('base64');
      await promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
        cwd: parent, windowsHide: true, env: { ...process.env, STANDIN_UPDATE_PLAN: config,
          NODE_OPTIONS: '--require "' + fixture.replaceAll('\\', '/') + '"' },
      });
      const result = (await readFile(receipt, 'utf8')).trim();
      expect(result.split(/\r?\n/)[0], result).toBe((succeeds ? 'installed ' : 'failed ') + '0.1.2');
      expect(await readFile(join(current, 'version.txt'), 'utf8')).toBe(succeeds ? 'new' : 'old');
      if (!succeeds) await expect.poll(() => readFile(launched, 'utf8').catch(() => '')).toBe('old');
    } finally {
      await rm(parent, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    }
  });
}
