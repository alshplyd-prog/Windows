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

function parseEnvContent(content) {
  const result = {};
  if (!content) return result;
  for (const rawLine of String(content).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) result[key] = val;
  }
  return result;
}

function loadElectronEnv(pathsInfo) {
  const exeDir = process.execPath ? path.dirname(process.execPath) : '';
  const candidateEnvFiles = [
    path.join(process.resourcesPath || '', '.env'),
    path.join(pathsInfo.unpackedBase || '', '.env'),
    path.join(pathsInfo.appPath || '', '.env'),
    path.join(process.cwd(), '.env'),
    exeDir ? path.join(exeDir, '.env') : '',
    path.join(pathsInfo.dataDir || '', '.env'),
  ];
  const merged = {};
  for (const filePath of candidateEnvFiles) {
    try {
      if (filePath && fs.existsSync(filePath)) {
        Object.assign(merged, parseEnvContent(fs.readFileSync(filePath, 'utf-8')));
      }
    } catch {
      // ignore
    }
  }
  return merged;
}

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

function isAlkarrarServerRunning(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(body);
          resolve(Boolean(res.statusCode === 200 && json && json.status === 'ok'));
        } catch {
          resolve(false);
        }
      });
    });
    req.on('error', () => resolve(false));
    req.setTimeout(1200, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function getEphemeralPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      const port = typeof address === 'object' && address ? address.port : 3001;
      srv.close(() => resolve(port));
    });
  });
}

async function choosePort(preferredPort = 3001) {
  if (await checkPortAvailable(preferredPort)) {
    return preferredPort;
  }
  if (preferredPort !== 3000 && await checkPortAvailable(3000)) {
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

  return { isPackaged, appPath, unpackedBase, distDir, publicDir, serverScript, iconPath, dataDir };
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

function startLocalServer(pathsInfo, port, dotEnvVars = {}) {
  const env = {
    ...dotEnvVars,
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
  const dotEnvVars = loadElectronEnv(pathsInfo);
  const preferredPort = Number(dotEnvVars.PORT || process.env.PORT) || 3001;

  let port = preferredPort;
  const alreadyRunning = await isAlkarrarServerRunning(preferredPort);
  if (!alreadyRunning) {
    port = await choosePort(preferredPort);
    startLocalServer(pathsInfo, port, dotEnvVars);
    await waitForServer(port).catch((err) => {
      console.error(err);
    });
  }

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
