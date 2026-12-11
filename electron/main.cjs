const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('fs');
const path = require('path');

const SUPPORTED_EXTS = new Set([
  '.pdf',
  '.docx',
  '.txt',
  '.md',
  '.markdown',
  '.csv',
  '.tsv',
  '.json',
  '.rtf',
  '.html',
  '.htm',
  '.xml',
  '.log',
]);

let mainWindow = null;
const pendingFilePaths = [];

function extractSupportedFilesFromArgv(argv) {
  const found = [];
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith('-')) continue;
    const resolved = path.resolve(arg);
    const ext = path.extname(resolved).toLowerCase();
    if (SUPPORTED_EXTS.has(ext) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      found.push(resolved);
    }
  }
  return found;
}

function readFilePayload(filePath) {
  const stats = fs.statSync(filePath);
  const buffer = fs.readFileSync(filePath);
  return {
    name: path.basename(filePath),
    sizeBytes: stats.size,
    data: new Uint8Array(buffer),
  };
}

function dispatchFilePathsToWindow(paths) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    pendingFilePaths.push(...paths);
    return;
  }

  for (const filePath of paths) {
    try {
      const payload = readFilePayload(filePath);
      mainWindow.webContents.send('readmyfile:open-file', payload);
    } catch {
      // Ignore unreadable file path
    }
  }
}

async function openFileDialog() {
  if (!mainWindow) return;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Open Document',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Supported Documents',
        extensions: ['pdf', 'docx', 'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'rtf', 'html', 'htm', 'xml', 'log'],
      },
      { name: 'PDF Documents', extensions: ['pdf'] },
      { name: 'Word Documents', extensions: ['docx'] },
      { name: 'Text & Data Files', extensions: ['txt', 'md', 'csv', 'tsv', 'json', 'rtf', 'log'] },
    ],
  });

  if (!result.canceled && result.filePaths.length > 0) {
    dispatchFilePathsToWindow(result.filePaths);
  }
}

function createWindow() {
  const windowIconPath = path.join(__dirname, '../dist/logo.png');

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    title: 'ReadMyFile — PDF, Word & Text Reader',
    icon: fs.existsSync(windowIconPath) ? windowIconPath : undefined,
    backgroundColor: '#F6F7F9',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.removeMenu();

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();

function getCacheDir() {
  const dir = path.join(app.getPath('userData'), 'cached-documents');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getCacheManifestPath() {
  return path.join(getCacheDir(), 'manifest.json');
}

function readCacheManifest() {
  const manifestPath = getCacheManifestPath();
  if (!fs.existsSync(manifestPath)) return [];
  try {
    const raw = fs.readFileSync(manifestPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeCacheManifest(entries) {
  fs.writeFileSync(getCacheManifestPath(), JSON.stringify(entries, null, 2), 'utf-8');
}

function isSafeCacheId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

if (!gotLock) {
  app.quit();
} else {
  pendingFilePaths.push(...extractSupportedFilesFromArgv(process.argv));

  app.on('second-instance', (_event, argv) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    const files = extractSupportedFilesFromArgv(argv);
    if (files.length > 0) {
      dispatchFilePathsToWindow(files);
    }
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);

    ipcMain.handle('readmyfile:consume-pending-files', () => {
      const files = pendingFilePaths.splice(0, pendingFilePaths.length);
      const payloads = [];
      for (const filePath of files) {
        try {
          payloads.push(readFilePayload(filePath));
        } catch {
          // Ignore unreadable file
        }
      }
      return payloads;
    });

    ipcMain.handle('readmyfile:open-dialog', () => {
      return openFileDialog();
    });

    ipcMain.handle('readmyfile:cache-load-all', () => {
      const cacheDir = getCacheDir();
      const manifest = readCacheManifest();
      const items = [];
      for (const entry of manifest) {
        if (!entry || !isSafeCacheId(entry.id)) continue;
        const binPath = path.join(cacheDir, `${entry.id}.bin`);
        if (!fs.existsSync(binPath)) continue;
        try {
          const buf = fs.readFileSync(binPath);
          items.push({
            id: entry.id,
            name: entry.name,
            format: entry.format,
            sizeBytes: entry.sizeBytes,
            addedAt: entry.addedAt,
            numPages: entry.numPages,
            data: new Uint8Array(buf),
          });
        } catch {
          // Skip unreadable cached entry
        }
      }
      return items;
    });

    ipcMain.handle('readmyfile:cache-save', (_event, item) => {
      if (!item || !isSafeCacheId(item.id) || !item.data) return false;
      const cacheDir = getCacheDir();
      const binPath = path.join(cacheDir, `${item.id}.bin`);
      const bytes = item.data instanceof Uint8Array ? item.data : new Uint8Array(item.data);
      fs.writeFileSync(binPath, bytes);

      const manifest = readCacheManifest().filter((e) => e && e.id !== item.id);
      manifest.unshift({
        id: item.id,
        name: String(item.name || 'Document'),
        format: String(item.format || 'TXT'),
        sizeBytes: Number(item.sizeBytes || bytes.byteLength),
        addedAt: String(item.addedAt || ''),
        numPages: typeof item.numPages === 'number' ? item.numPages : undefined,
      });
      writeCacheManifest(manifest);
      return true;
    });

    ipcMain.handle('readmyfile:cache-delete', (_event, id) => {
      if (!isSafeCacheId(id)) return false;
      const cacheDir = getCacheDir();
      const binPath = path.join(cacheDir, `${id}.bin`);
      if (fs.existsSync(binPath)) {
        try {
          fs.unlinkSync(binPath);
        } catch {
          // ignore
        }
      }
      const manifest = readCacheManifest().filter((e) => e && e.id !== id);
      writeCacheManifest(manifest);
      return true;
    });

    ipcMain.handle('readmyfile:cache-clear', () => {
      const cacheDir = getCacheDir();
      const manifest = readCacheManifest();
      for (const entry of manifest) {
        if (!entry || !isSafeCacheId(entry.id)) continue;
        const binPath = path.join(cacheDir, `${entry.id}.bin`);
        if (fs.existsSync(binPath)) {
          try {
            fs.unlinkSync(binPath);
          } catch {
            // ignore
          }
        }
      }
      writeCacheManifest([]);
      return true;
    });

    createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
