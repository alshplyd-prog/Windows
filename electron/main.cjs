const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const net = require('net');
const http = require('http');
const { spawn } = require('child_process');

let mainWindow = null;
let serverProcess = null;

// Single-instance lock so double-clicking desktop shortcut focuses the open window
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

function checkPortAvailable(port) {
  return new Promise((resolve) => {
    const tester = net.createServer()
      .once('error', () => resolve(false))
      .once('listening', () => {
        tester.once('close', () => resolve(true)).close();
      })
      .listen(port, '127.0.0.1');
  });
}

function getEphemeralPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

async function choosePort() {
  if (await checkPortAvailable(3000)) {
    return 3000;
  }
  return await getEphemeralPort();
}

function resolveAppPaths() {
  const isPackaged = app.isPackaged;
  const appPath = app.getAppPath();
  const unpackedBase = appPath.replace(/app\.asar$/, 'app.asar.unpacked');

  const candidates = (subPath) => [
    path.join(process.resourcesPath || '', subPath),
    path.join(unpackedBase, subPath),
    path.join(appPath, subPath),
    path.join(process.cwd(), subPath),
  ];

  const firstExisting = (pathsList, fallback) => {
    for (const p of pathsList) {
      if (p && fs.existsSync(p)) return p;
    }
    return fallback;
  };

  const distDir = firstExisting(candidates('dist'), path.join(appPath, 'dist'));
  const publicDir = firstExisting(candidates('public'), path.join(appPath, 'public'));
  const serverElectronScript = path.join(distDir, 'server-electron.cjs');
  const serverScript = fs.existsSync(serverElectronScript)
    ? serverElectronScript
    : path.join(distDir, 'server.cjs');
  const iconPath = firstExisting(
    [
      path.join(publicDir, 'icon.png'),
      path.join(publicDir, 'pwa-512x512.png'),
      path.join(distDir, 'icon.png'),
    ],
    path.join(publicDir, 'icon.png')
  );
  const dataDir = path.join(app.getPath('userData'), 'data');

  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  return { isPackaged, distDir, publicDir, serverScript, iconPath, dataDir };
}

function waitForServer(port, timeoutMs = 25000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`http://127.0.0.1:${port}/`, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1500, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Local server timed out starting up.'));
        return;
      }
      setTimeout(attempt, 250);
    };

    attempt();
  });
}

function startLocalServer(pathsInfo, port) {
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    ALKARRAR_DATA_DIR: pathsInfo.dataDir,
    ALKARRAR_PUBLIC_DIR: pathsInfo.publicDir,
    ALKARRAR_DIST_DIR: pathsInfo.distDir,
  };

  serverProcess = spawn(process.execPath, [pathsInfo.serverScript], {
    env,
    cwd: pathsInfo.isPackaged ? pathsInfo.dataDir : process.cwd(),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  serverProcess.stdout?.on('data', (chunk) => {
    console.log('[LocalServer]', String(chunk).trim());
  });
  serverProcess.stderr?.on('data', (chunk) => {
    console.error('[LocalServer Err]', String(chunk).trim());
  });
}

function stopLocalServer() {
  if (serverProcess && !serverProcess.killed) {
    try {
      serverProcess.kill();
    } catch {
      // ignore
    }
    serverProcess = null;
  }
}

async function createWindow() {
  const pathsInfo = resolveAppPaths();
  const port = await choosePort();

  startLocalServer(pathsInfo, port);
  await waitForServer(port).catch((err) => {
    console.error(err);
  });

  mainWindow = new BrowserWindow({
    width: 1366,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    icon: fs.existsSync(pathsInfo.iconPath) ? pathsInfo.iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return;
    mainWindow.maximize();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.focus();
  });

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow) return;
    mainWindow.webContents.focus();
  });

  // Open external links (WhatsApp, Google Maps, etc.) in the default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      const localPrefix = `http://127.0.0.1:${port}`;
      if (!url.startsWith(localPrefix)) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
    }
    return { action: 'allow' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(`http://127.0.0.1:${port}`);
}

app.whenReady().then(createWindow);

app.on('before-quit', () => {
  stopLocalServer();
});

app.on('window-all-closed', () => {
  stopLocalServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
