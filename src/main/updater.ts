import { execFile, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { constants, createWriteStream } from 'node:fs';
import { access, chmod, copyFile, mkdir, mkdtemp, readFile, realpath, rm, rmdir, stat, writeFile } from 'node:fs/promises';
// Electron's patched fs treats app.asar as a folder and keeps it open, so deleting a staged package
// with it fails (EBUSY). original-fs is Node's unpatched fs.
import { promises as plainFs } from 'original-fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import type { ReadableStream } from 'node:stream/web';
import { promisify } from 'node:util';
import type { UpdateInfo } from '../shared/types.ts';
import { writeJson } from '../core/storage.ts';
import { failedUpdate, leftoverStages, stagePrefix } from './leftovers.ts';
import { findReleaseUpdate, releaseApi, updateAssets } from './release.ts';
import type { ReleaseUpdate } from './release.ts';

type Platform = keyof typeof updateAssets;
interface InstallPlan {
  parent: string;
  current: string;
  stage: string;
  next: string;
  entry: string;
  health: string;
  receipt: string;
  version: string;
  pid: number;
}

const run = promisify(execFile);
const requestHeaders = {
  Accept: 'application/vnd.github+json', 'User-Agent': 'Stand-In Desktop', 'X-GitHub-Api-Version': '2022-11-28',
};

function platformName(platform: string): platform is Platform {
  return Object.hasOwn(updateAssets, platform);
}

async function download(update: ReleaseUpdate, path: string, progress: (percent: number) => void, signal: AbortSignal) {
  const response = await fetch(update.url, { signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]) });
  if (!response.ok || !response.body || !response.url.startsWith('https://')) throw new Error('The package could not be downloaded.');
  let received = 0;
  const hash = createHash('sha256');
  const count = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      received += chunk.length;
      if (received > update.size) {
        callback(new Error('The update download exceeded the published size.'));
        return;
      }
      hash.update(chunk);
      progress(Math.floor(received / update.size * 100));
      callback(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body as ReadableStream<Uint8Array>), count,
    createWriteStream(path, { flags: 'wx', mode: 0o600 }), { signal });
  if (received !== update.size || hash.digest('hex') !== update.sha256) throw new Error('The update failed its integrity check.');
}

async function target(platform: Platform, execPath: string, appImage?: string) {
  if (platform === 'linux' && (!appImage || !isAbsolute(appImage))) return null;
  const executable = await realpath(platform === 'linux' ? appImage ?? '' : execPath);
  if (platform === 'linux') {
    if (!basename(executable).toLowerCase().endsWith('.appimage')) return null;
    return { current: executable, entry: '' };
  }
  const current = platform === 'win32' ? dirname(executable) : resolve(dirname(executable), '..', '..');
  if (platform === 'win32') {
    // Only replace NSIS installations. Source runs and unpacked test bundles have no uninstaller.
    const uninstaller = join(current, 'Uninstall Stand-In.exe');
    if (!await access(uninstaller, constants.F_OK).then(() => true, () => false)) return null;
  } else if (!current.endsWith('.app') || !executable.startsWith(join(current, 'Contents', 'MacOS') + '/')) {
    return null;
  }
  return { current, entry: relative(current, executable) };
}

async function stageUpdate(platform: Platform, install: { current: string; entry: string },
  update: ReleaseUpdate, dataDir: string, progress: (percent: number) => void, signal: AbortSignal): Promise<InstallPlan> {
  const { current, entry } = install;
  const parent = dirname(current);
  if (dirname(parent) === parent || current === parent) throw new Error('The install location cannot be updated.');
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const stage = await mkdtemp(join(parent, stagePrefix));
  const next = join(stage, 'next');
  try {
    const asset = platform === 'linux' ? next : join(stage, update.name);
    await download(update, asset, progress, signal);
    if (platform === 'linux') {
      await chmod(next, 0o755);
    } else if (platform === 'win32') {
      await mkdir(next);
      await run(join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'),
        ['-xf', asset, '-C', next], { timeout: 120_000, windowsHide: true, signal });
      await copyFile(join(current, 'Uninstall Stand-In.exe'), join(next, 'Uninstall Stand-In.exe'));
    } else {
      const archive = join(stage, 'bundle');
      await run('/usr/bin/ditto', ['-x', '-k', asset, archive], { timeout: 120_000, signal });
      const candidate = join(archive, 'Stand-In.app');
      await run('/usr/bin/ditto', [candidate, next], { timeout: 120_000, signal });
      const existingSignature = await run('/usr/bin/codesign', ['--verify', '--strict', current], { timeout: 30_000 }).then(() => true, () => false);
      if (existingSignature) await run('/usr/bin/codesign', ['--verify', '--strict', next], { timeout: 30_000 });
    }
    const executable = entry ? join(next, entry) : next;
    const newFile = await stat(executable);
    if (!newFile.isFile() || !newFile.size) throw new Error('The downloaded update is incomplete.');
    return { current, parent, stage, next, entry, health: join(dataDir, 'ready-' + randomUUID()),
      receipt: join(dataDir, 'last-result'), version: update.version, pid: process.pid };
  } catch (error) {
    await removeStage(stage);
    throw error;
  }
}

async function removeStage(stage: string) {
  await plainFs.rm(stage, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
}

/**
 * Setup keeps a full copy of itself for differential updates, which Stand-In does not use.
 * The folder name is electron-builder's: the package name plus "-updater".
 */
async function removeCachedSetup() {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return;
  const folder = join(process.env.LOCALAPPDATA, 'stand-in-updater');
  await rm(join(folder, 'installer.exe'), { force: true }).then(() => rmdir(folder)).catch(() => {});
}

/** Waits for the Windows helper to take the plan. Withdraws it if the helper never starts. */
async function waitForClaim(config: string) {
  for (let i = 0; i < 100; i++) {
    if (!await access(config).then(() => true, () => false)) return;
    await sleep(200);
  }
  // Deleting the plan fails if the helper takes it at this moment, and then the update goes ahead.
  if (await rm(config).then(() => true, () => false)) throw new Error('Windows did not start the update helper.');
}

async function handoff(platform: Platform, plan: InstallPlan, assetsDir: string) {
  const env = { ...process.env };
  for (const key of ['APPIMAGE', 'APPDIR', 'OWD', 'ARGV0', 'ELECTRON_RUN_AS_NODE', 'STANDIN_UPDATE_HEALTH']) delete env[key];
  const output = { detached: true, stdio: 'ignore' as const, windowsHide: true, cwd: plan.parent, env };
  let child;
  let config = '';
  if (platform === 'win32') {
    config = join(plan.stage, 'update.json');
    await writeJson(config, plan);
    env.STANDIN_UPDATE_PLAN = config;
    const script = join(plan.stage, 'update.ps1');
    await copyFile(join(assetsDir, 'windows.ps1'), script);
    const system = join(process.env.SystemRoot || 'C:\\Windows', 'System32');
    // A PowerShell child spawned directly is killed when Electron exits, before it can swap the app.
    // `start` launches it outside Stand-In's process tree so it survives the quit.
    child = spawn(join(system, 'cmd.exe'), ['/d', '/c', 'start', '""', '/b',
      join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script], output);
  } else {
    child = spawn('/bin/sh', [join(assetsDir, 'unix.sh'), String(plan.pid), plan.current, plan.stage, plan.entry,
      plan.health, plan.receipt, plan.version], output);
  }
  await new Promise<void>((resolveSpawn, reject) => {
    child.once('error', reject);
    child.once('spawn', resolveSpawn);
  });
  child.unref();
  if (config) await waitForClaim(config);
}

export async function createUpdater(options: {
  version: string; packaged: boolean; dataDir: string; assetsDir: string; changed: () => void; quit: () => void;
}) {
  const platform = platformName(process.platform) ? process.platform : null;
  const install = platform && options.packaged
    ? await target(platform, process.execPath, process.env.APPIMAGE).catch(() => null)
    : null;
  const lastResult = await readFile(join(options.dataDir, 'last-result'), 'utf8').catch(() => '');
  const failed = failedUpdate(lastResult, options.version);
  // Until the helper confirms this start, it may still have to restore the previous version.
  const unconfirmed = Boolean(process.env.STANDIN_UPDATE_HEALTH);
  // Listed before this run can stage anything, so an update prepared now is never on the list.
  const leftovers = install ? await leftoverStages(dirname(install.current), install.current) : [];
  let state: UpdateInfo = {
    status: install ? failed ? 'error' : 'idle' : 'unsupported', version: failed?.version ?? null, progress: null,
    message: install
      ? failed?.message ?? null
      : 'Updates are available from an installed Windows app, a macOS app bundle, or a Linux AppImage.',
  };
  let available: ReleaseUpdate | null = null;
  let plan: InstallPlan | null = null;
  let checkInFlight: Promise<void> | null = null;
  let stageInFlight: Promise<void> | null = null;
  const cancel = new AbortController();

  function update(patch: Partial<UpdateInfo>) {
    state = { ...state, ...patch };
    options.changed();
  }

  function check() {
    if (!install || !platform || plan || stageInFlight || cancel.signal.aborted) return Promise.resolve();
    if (checkInFlight) return checkInFlight;
    update({ status: 'checking', version: null, message: null });
    available = null;
    checkInFlight = (async () => {
      try {
        const response = await fetch(releaseApi, { headers: requestHeaders,
          signal: AbortSignal.any([cancel.signal, AbortSignal.timeout(8000)]) });
        if (response.status === 404) {
          update({ status: 'current', message: 'No release has been published yet.' });
          return;
        }
        if (!response.ok) throw new Error('GitHub updates are temporarily unavailable.');
        available = findReleaseUpdate(await response.json(), options.version, platform);
        update({ status: available ? 'available' : 'current', version: available?.version ?? null });
      } catch (error) {
        available = null;
        update({ status: 'error', message: error instanceof Error ? error.message : 'Could not check for a new release.' });
      } finally {
        checkInFlight = null;
      }
    })();
    return checkInFlight;
  }

  function prepare() {
    if (stageInFlight) return stageInFlight;
    if (!available || !install || !platform || plan || cancel.signal.aborted) return Promise.resolve();
    const release = available;
    update({ status: 'downloading', progress: 0, message: null });
    stageInFlight = (async () => {
      try {
        plan = await stageUpdate(platform, install, release, options.dataDir, progress => {
          if (state.progress !== progress) update({ progress });
        }, cancel.signal);
        update({ status: 'ready', progress: null });
      } catch (error) {
        update({ status: 'error', progress: null,
          message: error instanceof Error ? 'Could not prepare the update. ' + error.message : 'Could not prepare the update.' });
      } finally {
        stageInFlight = null;
      }
    })();
    return stageInFlight;
  }

  return {
    info: () => state,
    async automatic() {
      if (!install) return;
      await check();
      if (available?.version && available.version === failed?.version) {
        update({ status: 'error', message: failed.message });
        return;
      }
      if (available) await prepare();
    },
    check,
    async install() {
      if (!plan) await prepare();
      if (plan) options.quit();
    },
    /** Returns false if the update could not be handed over, so the caller must restart this version. */
    async apply() {
      if (!plan || !platform) return false;
      try {
        await handoff(platform, plan, options.assetsDir);
        return true;
      } catch (error) {
        await writeFile(plan.receipt, 'failed ' + plan.version + '\n' + (error instanceof Error ? error.message : '')).catch(() => {});
        await removeStage(plan.stage);
        return false;
      }
    },
    /** Call only once the dashboard has loaded: it proves that the installed copy works without its backup. */
    async removeOldCopies() {
      if (!install) return;
      if (unconfirmed) {
        const result = await readFile(join(options.dataDir, 'last-result'), 'utf8').catch(() => '');
        if (result.trim() !== 'installed ' + options.version) return;
      }
      await removeCachedSetup();
      for (const stage of leftovers) await removeStage(stage);
    },
    async discard() {
      cancel.abort();
      await stageInFlight;
      if (plan) await removeStage(plan.stage);
    },
    get ready() { return plan !== null; },
  };
}

export async function reportUpdateReady() {
  const path = process.env.STANDIN_UPDATE_HEALTH;
  if (!path || !isAbsolute(path) || !/^ready-[a-f0-9-]{36}$/.test(basename(path))) return;
  delete process.env.STANDIN_UPDATE_HEALTH;
  await writeFile(path, 'ready', { flag: 'wx', mode: 0o600 }).catch(() => {});
}
