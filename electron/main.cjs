const { app, BrowserWindow, ipcMain, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_CLOUDFLARE_URL = 'https://2kcom-erp.hunglaptop-2kcom.workers.dev';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

let staticServer = null;
let mainWindow = null;
let updateState = {
  state: 'idle',
  currentVersion: app.getVersion(),
};

function publishUpdateState(nextState) {
  updateState = { ...updateState, ...nextState, currentVersion: app.getVersion() };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('app-updates:status', updateState);
  }
}

async function checkForUpdates() {
  if (!app.isPackaged) {
    publishUpdateState({ state: 'unsupported' });
    return updateState;
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    publishUpdateState({
      state: 'error',
      message: error instanceof Error ? error.message : 'Không thể kiểm tra cập nhật.',
    });
  }
  return updateState;
}

function configureAutoUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowPrerelease = false;

  autoUpdater.on('checking-for-update', () => {
    publishUpdateState({ state: 'checking' });
  });
  autoUpdater.on('update-available', (info) => {
    publishUpdateState({ state: 'available', version: info.version });
  });
  autoUpdater.on('update-not-available', (info) => {
    publishUpdateState({ state: 'up-to-date', version: info.version });
  });
  autoUpdater.on('download-progress', (progress) => {
    publishUpdateState({
      state: 'downloading',
      percent: Math.round(progress.percent),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    publishUpdateState({ state: 'downloaded', version: info.version });
  });
  autoUpdater.on('error', (error) => {
    publishUpdateState({
      state: 'error',
      message: error instanceof Error ? error.message : 'Lỗi cập nhật ứng dụng.',
    });
  });

  ipcMain.handle('app-updates:get-status', () => updateState);
  ipcMain.handle('app-updates:check', () => checkForUpdates());
  ipcMain.handle('app-updates:install', () => {
    if (updateState.state !== 'downloaded') return false;
    autoUpdater.quitAndInstall(false, true);
    return true;
  });
}

function startDistServer(distDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const safeRel = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
      let filePath = path.join(distDir, safeRel === '/' || safeRel === '\\' ? 'index.html' : safeRel);

      if (!filePath.startsWith(distDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      staticServer = server;
      resolve(`http://127.0.0.1:${addr.port}`);
    });
  });
}

async function createMainWindow() {
  const win = new BrowserWindow({
    width: 1366,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: '2KCom ERP',
    backgroundColor: '#0b111b',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const urlArg = process.argv.find((a) => a.startsWith('--url='));
  const defaultUrl = app.isPackaged ? DEFAULT_CLOUDFLARE_URL : '';
  const remoteUrl = (
    urlArg ? urlArg.slice(6) : process.env.ELECTRON_START_URL || defaultUrl
  ).trim();

  if (remoteUrl) {
    await win.loadURL(remoteUrl);
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const localUrl = await startDistServer(distDir);
    await win.loadURL(localUrl);
  }
}

app.whenReady().then(async () => {
  configureAutoUpdater();
  await createMainWindow();
  if (app.isPackaged) {
    setTimeout(() => void checkForUpdates(), 5000);
    setInterval(() => void checkForUpdates(), 6 * 60 * 60 * 1000);
  }
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    staticServer.close();
    staticServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
