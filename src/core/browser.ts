import { constants } from 'node:fs';
import { access } from 'node:fs/promises';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import { Browser, ChromeReleaseChannel, computeSystemExecutablePath, getInstalledBrowsers, install, resolveBuildId, detectBrowserPlatform } from '@puppeteer/browsers';
import type { BrowserInfo } from '../shared/types.ts';
import type { BrowserProvider } from './ports.ts';

async function executable(path: string): Promise<boolean> {
  return access(path, constants.X_OK).then(() => true, () => false);
}

export function browserAt(cacheDir: string, override = process.env.PUPPETEER_EXECUTABLE_PATH): BrowserProvider {
  const listeners = new Set<() => void>();
  let state: BrowserInfo = { path: null, source: null, downloadProgress: null, error: null };
  let pending: Promise<string> | null = null;
  function update(patch: Partial<BrowserInfo>) {
    state = { ...state, ...patch };
    listeners.forEach(listener => listener());
  }

  async function detect() {
    if (override && await executable(resolve(override))) {
      update({ path: resolve(override), source: 'env', error: null });
      return state.path;
    }
    const candidates: string[] = [];
    try {
      candidates.push(computeSystemExecutablePath({ browser: Browser.CHROME, channel: ChromeReleaseChannel.STABLE }));
    } catch {
      // Chrome is optional when Edge or Chromium is present.
    }
    if (process.platform === 'win32') {
      for (const dir of [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA]) {
        if (dir) candidates.push(join(dir, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
          join(dir, 'Google', 'Chrome', 'Application', 'chrome.exe'));
      }
    } else if (process.platform === 'darwin') {
      candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        '/Applications/Chromium.app/Contents/MacOS/Chromium');
    } else {
      for (const dir of (process.env.PATH ?? '').split(delimiter).filter(value => isAbsolute(value))) {
        candidates.push(...['chromium', 'chromium-browser', 'google-chrome', 'microsoft-edge'].map(name => join(dir, name)));
      }
    }
    for (const path of candidates) {
      if (await executable(path)) {
        update({ path, source: 'installed', error: null });
        return path;
      }
    }

    const installed = await getInstalledBrowsers({ cacheDir });
    for (const entry of installed.filter(item => item.browser === Browser.CHROME).toReversed()) {
      if (await executable(entry.executablePath)) {
        update({ path: entry.executablePath, source: 'downloaded', error: null });
        return entry.executablePath;
      }
    }
    update({ path: null, source: null, error: override ? 'The configured browser path is unavailable.' : null });
    return null;
  }

  return {
    info: () => state,
    detect,
    download() {
      if (pending) return pending;
      pending = (async () => {
        update({ downloadProgress: 0, error: null });
        try {
          const platform = detectBrowserPlatform();
          if (!platform) throw new Error('Chrome for Testing is unavailable for this platform.');
          const browser = Browser.CHROME;
          const buildId = await resolveBuildId(browser, platform, 'stable');
          const result = await install({ browser, buildId, cacheDir, platform,
            downloadProgressCallback: (received, total) => {
              if (total > 0) {
                const progress = Math.min(1, Math.floor(received / total * 100) / 100);
                if (state.downloadProgress !== progress) update({ downloadProgress: progress });
              }
            },
          });
          if (!await executable(result.executablePath)) throw new Error('The downloaded browser is unavailable.');
          update({ path: result.executablePath, source: 'downloaded' });
          return result.executablePath;
        } catch (error) {
          update({ error: 'Chrome for Testing could not be installed on this machine.' });
          throw new Error('Chrome for Testing could not be installed on this machine.', { cause: error });
        } finally {
          update({ downloadProgress: null });
          pending = null;
        }
      })();
      return pending;
    },
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
