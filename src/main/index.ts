import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, safeStorage, shell, Tray } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { browserAt } from '../core/browser.ts';
import { createBot } from '../core/bot.ts';
import type { Bot } from '../core/ports.ts';
import { fileDataStore, fileSecretStore } from '../core/storage.ts';
import { IPC_OPEN_EXTERNAL, IPC_RPC, IPC_STATE_CHANGED, PRODUCT_NAME } from '../shared/api.ts';
import { invoke } from '../shared/rpc.ts';
import { createUpdater, reportUpdateReady } from './updater.ts';

let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let bot: Bot | null = null;
let quit = false;
let cleaned = false;
let hideOnClose = false;
let loginOnStart: boolean | null = null;
let updater: Awaited<ReturnType<typeof createUpdater>> | null = null;
let autoUpdates = false;
let manualUpdate = false;
let updateTimer: NodeJS.Timeout | undefined;
let cleanupTimer: NodeJS.Timeout | undefined;

const root = app.getAppPath();
const renderer = join(__dirname, '..', 'renderer', 'index.html');
const rendererUrl = pathToFileURL(renderer).href;
// One logo everywhere: window/taskbar, tray and installer. Windows prefers the multi-size .ico.
const appIcon = join(root, 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png');

function notify() {
  if (window && !window.isDestroyed()) window.webContents.send(IPC_STATE_CHANGED);
}

// An update helper waits for this process to end, so a stuck window or handle must not keep it alive.
function exitWithin(ms: number) {
  setTimeout(() => app.exit(0), ms).unref();
}

function showWindow() {
  if (window && !window.isDestroyed()) {
    window.show();
    window.focus();
    return;
  }

  const view = new BrowserWindow({
    title: PRODUCT_NAME, width: 1190, height: 850, minWidth: 600, minHeight: 530, show: false,
    backgroundColor: '#f3f8f2', icon: appIcon,
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'index.cjs'), contextIsolation: true,
      nodeIntegration: false, sandbox: true, webSecurity: true,
    },
  });
  window = view;
  view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  view.webContents.on('will-navigate', event => event.preventDefault());
  view.webContents.on('will-attach-webview', event => event.preventDefault());
  view.webContents.session.setPermissionRequestHandler((_contents, _permission, cb) => cb(false));
  view.on('close', event => {
    if (!quit && tray && hideOnClose) {
      event.preventDefault();
      view.hide();
    }
  });
  view.once('ready-to-show', () => view.show());
  view.on('closed', () => { if (window === view) window = null; });
  void view.loadFile(renderer).catch(() => {
    dialog.showErrorBox(PRODUCT_NAME, 'The built dashboard could not be opened.');
    app.quit();
  });
}

function trusted(event: IpcMainInvokeEvent) {
  if (!window || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame?.url !== rendererUrl) throw new Error('Invalid dashboard sender.');
}

async function syncPreferences() {
  if (!bot || quit) return;
  const { settings } = await bot.api.getState();
  hideOnClose = settings.closeToTray;
  if (settings.autoUpdate !== autoUpdates) {
    autoUpdates = settings.autoUpdate;
    clearInterval(updateTimer);
    if (autoUpdates) {
      const check = () => { if (!quit) void updater?.automatic(); };
      check();
      updateTimer = setInterval(check, 6 * 60 * 60 * 1000);
      updateTimer.unref();
    }
  }
  if (process.platform !== 'linux' && loginOnStart !== settings.launchOnLogin && app.isPackaged) {
    loginOnStart = settings.launchOnLogin;
    app.setLoginItemSettings({ openAtLogin: settings.launchOnLogin });
  }
  if (hideOnClose && !tray) {
    try {
      const icon = nativeImage.createFromPath(appIcon).resize({ width: 16, height: 16, quality: 'best' });
      const menu = Menu.buildFromTemplate([
        { label: 'Open Stand-In', click: showWindow },
        { label: 'Quit', click: () => app.quit() },
      ]);
      const localTray = new Tray(icon);
      localTray.setToolTip(PRODUCT_NAME);
      localTray.setContextMenu(menu);
      localTray.on('click', showWindow);
      tray = localTray;
    } catch {
      hideOnClose = false;
    }
  } else if (!hideOnClose && tray) {
    tray.destroy();
    tray = null;
  }
}

async function start() {
  const directory = app.getPath('userData');
  // Headless Linux CI has no keyring. Only unpackaged test runs may opt in to Electron's basic backend;
  // a packaged app always refuses to store keys without real OS encryption.
  const plainKeyringForTests = !app.isPackaged && process.env.STANDIN_TEST_MODE === '1' && process.env.STANDIN_TEST_PLAIN_KEYRING === '1';
  const secrets = fileSecretStore(join(directory, 'keys.json'), async value => {
    if (!await safeStorage.isAsyncEncryptionAvailable() || (process.platform === 'linux' && !plainKeyringForTests &&
        safeStorage.getSelectedStorageBackend() === 'basic_text')) {
      throw new Error('The OS credential store is unavailable. Unlock it before saving a provider key.');
    }
    return (await safeStorage.encryptStringAsync(value)).toString('base64');
  }, async value => (await safeStorage.decryptStringAsync(Buffer.from(value, 'base64'))).result);
  const localBot = await createBot({
    appInfo: { name: PRODUCT_NAME, version: app.getVersion(), platform: process.platform, mode: 'desktop' },
    store: fileDataStore(directory), secrets, browser: browserAt(join(directory, 'browsers')),
    personas: { builtinDir: join(root, 'personas'), extraDirs: app.isPackaged ? [] : [join(root, 'personas', 'local')],
      writableDir: join(directory, 'personas') },
    session: { kind: 'local', dataPath: join(directory, 'session') },
    disableWhatsApp: !app.isPackaged && process.env.STANDIN_TEST_MODE === '1',
  });
  bot = localBot;
  await localBot.start();
  updater = await createUpdater({
    version: app.getVersion(), packaged: app.isPackaged, dataDir: join(directory, 'updates'),
    assetsDir: app.isPackaged ? join(process.resourcesPath, 'update') : join(root, 'assets', 'update'),
    changed: notify, quit: () => { manualUpdate = true; app.quit(); },
  });
  const desktopUpdater = updater;
  const desktopApi = {
    ...localBot.api,
    async getState() { return { ...await localBot.api.getState(), update: desktopUpdater.info() }; },
    checkForUpdates: desktopUpdater.check,
    installUpdate: desktopUpdater.install,
  };
  await syncPreferences();
  localBot.onChange(notify);
  ipcMain.handle(IPC_RPC, async (event, method: unknown, args: unknown) => {
    trusted(event);
    const result = await invoke(desktopApi, method, args);
    if (method === 'updateSettings') await syncPreferences();
    if (method === 'getState') {
      void reportUpdateReady();
      // Give a helper that has just started this version time to finish before clearing up after it.
      cleanupTimer ??= setTimeout(() => { if (!quit) void desktopUpdater.removeOldCopies(); }, 30_000).unref();
    }
    return result;
  });
  ipcMain.handle(IPC_OPEN_EXTERNAL, async (event, url: unknown) => {
    trusted(event);
    if (url !== 'https://github.com/sarthakkaushik927/whatsapp-automation') throw new Error('Unrecognized external link.');
    await shell.openExternal(url);
  });
  showWindow();
}

app.setName(PRODUCT_NAME);
if (!app.isPackaged && process.env.STANDIN_TEST_MODE === '1' && process.env.STANDIN_TEST_DATA_DIR) {
  app.setPath('userData', resolve(process.env.STANDIN_TEST_DATA_DIR));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.setAppUserModelId('io.github.sarthakkaushik927.standin');
  app.on('second-instance', () => { if (bot && !quit) showWindow(); });
  app.on('activate', () => { if (bot && !quit) showWindow(); });
  app.on('window-all-closed', () => { if (!tray && process.platform !== 'darwin') app.quit(); });
  process.once('SIGINT', () => app.quit());
  if (process.platform !== 'win32') process.once('SIGTERM', () => app.quit());
  app.on('before-quit', event => {
    if (cleaned) return;
    event.preventDefault();
    if (quit) return;
    quit = true;
    clearInterval(updateTimer);
    exitWithin(60_000);
    void (bot?.shutdown() ?? Promise.resolve()).then(async () => {
      if ((autoUpdates || manualUpdate) && updater?.ready) {
        // Without a helper nothing else would bring Stand-In back.
        if (!await updater.apply()) app.relaunch(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {});
      } else {
        await updater?.discard();
      }
    }).finally(() => {
      tray?.destroy();
      tray = null;
      cleaned = true;
      app.quit();
      exitWithin(5000);
    });
  });
  void app.whenReady().then(start).catch(error => {
    dialog.showErrorBox(PRODUCT_NAME, error instanceof Error ? error.message : 'The app could not start.');
    app.quit();
  });
}
