// Runs inside Electron on Windows. Launches a helper the way the updater does (cmd start), then quits
// at once. The helper must outlive Electron and write its file, as the real update swap must.
const { app } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');

app.whenReady().then(() => {
  const dir = process.env.STANDIN_HELPER_TEST_DIR;
  const script = path.join(dir, 'helper.ps1');
  require('node:fs').writeFileSync(script, "Start-Sleep -Seconds 3\nSet-Content -LiteralPath (Join-Path $env:STANDIN_HELPER_TEST_DIR 'survived.txt') -Value ok\n");
  const system = path.join(process.env.SystemRoot, 'System32');
  const child = spawn(path.join(system, 'cmd.exe'), ['/d', '/c', 'start', '""', '/b',
    path.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
  { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env } });
  child.once('spawn', () => { child.unref(); app.exit(0); });
  child.once('error', () => app.exit(1));
});
