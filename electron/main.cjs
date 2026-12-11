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
      mainWindow.webContents.send('folio:open-file', payload);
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

function createMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Open File...',
          accelerator: 'CmdOrCtrl+O',
          click: () => openFileDialog(),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'copy' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'togglefullscreen' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 880,
    minWidth: 900,
    minHeight: 620,
    title: 'Folio — PDF, Word & Text Reader',
    backgroundColor: '#F6F7F9',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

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
    ipcMain.handle('folio:consume-pending-files', () => {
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

    createMenu();
    createWindow();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
