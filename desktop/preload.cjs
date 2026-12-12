const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  minimize: () => ipcRenderer.send("minimize"),
  fullscreen: () => ipcRenderer.send("fullscreen"),
  close: () => ipcRenderer.send("close"),
  browser: () => ipcRenderer.invoke("browser"),
  project: (name) => ipcRenderer.invoke("project", name),
});
