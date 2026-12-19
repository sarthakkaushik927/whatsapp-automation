import { test, expect } from '@playwright/test';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

// Regression: a staged update contains resources/app.asar. Electron's patched fs cannot delete it,
// so the updater removes staging folders with original-fs.
test('original-fs removes a staged package that contains app.asar', async () => {
  const dir = await mkdtemp(join(resolve('test-results'), 'asar-'));
  try {
    const electron = (await import('electron')).default as unknown as string;
    const { stdout } = await promisify(execFile)(electron, [resolve('test/ui/electron/asar-cleanup.cjs')], {
      env: { ...process.env, STANDIN_ASAR_TEST_DIR: dir, ELECTRON_ENABLE_LOGGING: '0' }, timeout: 60_000, killSignal: 'SIGKILL',
    });
    expect(stdout).not.toContain('ERROR');
    const results = JSON.parse(/RESULT (.+)/.exec(stdout)?.[1] ?? '{}');
    expect(results.originalFs).toBe('removed');
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
});
