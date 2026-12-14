// Replaces ONLY Electron (windows, dialogs and IPC) so the real main process,
// the real preload and the real screens can run together in one Node process.
// vitest.config.js points `import ... from 'electron'` to this file.
import { createRequire } from 'node:module';

const handlers = new Map();
const appEvents = {};

// Values the tests can read or change.
export const electronState = {
  userData: '',
  quitCalls: 0,
  openWindows: [],
  // What the "save file" dialog answers. Without a filePath the user cancelled.
  saveDialogAnswer: {},
  printError: null,
  lastReportHtml: '',
};

export const app = {
  isPackaged: false,
  getAppPath: () => process.cwd(),
  getPath: () => electronState.userData,
  whenReady: () => Promise.resolve(),
  on: (event, callback) => { appEvents[event] = callback; },
  quit: () => { electronState.quitCalls += 1; },
};

export class BrowserWindow {
  constructor(options) {
    this.options = options;
    this.webContents = {
      openDevTools: () => { this.devToolsOpen = true; },
      printToPDF: async () => {
        if (electronState.printError) throw electronState.printError;
        return Buffer.from('%PDF-test');
      },
    };
    electronState.openWindows.push(this);
  }

  async loadURL(url) {
    this.url = url;
    const prefix = 'data:text/html;charset=utf-8,';
    if (url.startsWith(prefix)) {
      electronState.lastReportHtml = decodeURIComponent(url.slice(prefix.length));
    }
  }

  async loadFile(file) {
    this.file = file;
  }

  close() {
    electronState.openWindows = electronState.openWindows.filter((win) => win !== this);
  }

  static getAllWindows() {
    return electronState.openWindows;
  }

  static fromWebContents(webContents) {
    return electronState.openWindows.find((win) => win.webContents === webContents);
  }
}

export const dialog = {
  showSaveDialog: async () => electronState.saveDialogAnswer,
};

export const ipcMain = {
  handle: (channel, handler) => handlers.set(channel, handler),
};

// Like the real IPC: data is copied, and errors arrive with a technical prefix.
export const ipcRenderer = {
  invoke: async (channel, ...args) => {
    const event = { sender: electronState.openWindows[0]?.webContents };
    try {
      return structuredClone(await handlers.get(channel)(event, ...structuredClone(args)));
    } catch (error) {
      throw new Error(`Error invoking remote method '${channel}': ${error}`);
    }
  },
};

export const contextBridge = {
  exposeInMainWorld: (name, api) => { globalThis[name] = api; },
};

export function registeredChannels() {
  return [...handlers.keys()];
}

export function emitAppEvent(event) {
  appEvents[event]();
}

// preload.js uses require('electron'), which ignores the alias, so the fake
// is also placed in Node's require cache.
const require = createRequire(import.meta.url);
const electronPath = require.resolve('electron');
require.cache[electronPath] = {
  id: electronPath,
  filename: electronPath,
  loaded: true,
  exports: { contextBridge, ipcRenderer },
};
