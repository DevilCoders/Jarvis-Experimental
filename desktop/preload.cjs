const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  localHttp: (url, method, body) => ipcRenderer.invoke("local-http", url, method, body),
  terminal: {
    start: (name, preset) => ipcRenderer.invoke("terminal-open", name, preset),
    input: (id, data) => ipcRenderer.send("terminal-input", id, data),
    listen: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on("terminal-data", handler);
      return () => ipcRenderer.removeListener("terminal-data", handler);
    },
  },
  display: (action) => ipcRenderer.send("display", action),
  search: (q) => ipcRenderer.invoke("search", q),
  minimize: () => ipcRenderer.send("minimize"),
  fullscreen: () => ipcRenderer.send("fullscreen"),
  close: () => ipcRenderer.send("close"),
  browser: () => ipcRenderer.invoke("browser"),
  project: (name) => ipcRenderer.invoke("project", name),
});
