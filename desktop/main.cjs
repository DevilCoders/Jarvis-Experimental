const { app, screen, BrowserWindow, ipcMain, dialog, shell, session } = require("electron");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const fs = require("node:fs");
const { randomBytes } = require("node:crypto");
const sessionKey = randomBytes(32).toString("hex");
let backend,
  win,
  quitting = false;

function projectPath(name) {
  if (typeof name !== "string" || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,55}$/.test(name))
    throw Error("Invalid project");
  const dir = path.join(app.getPath("userData"), "config", "projects", name);
  if (
    !fs.lstatSync(dir).isDirectory() ||
    fs.realpathSync(dir) !== path.join(fs.realpathSync(path.dirname(dir)), name)
  )
    throw Error("Choose a local project first.");
  return dir;
}
function open(origin) {
  win = new BrowserWindow({
    width: 1550,
    height: 940,
    minWidth: 1000,
    minHeight: 660,
    frame: false,
    fullscreen: true,
    backgroundColor: "#00080e",
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: true,
    },
  });
  const trusted = (frame) => frame === win.webContents.mainFrame && frame.url === origin + "/";
  require("./terminal.cjs")(win, trusted, projectPath);
  ipcMain.handle("local-http", async (e, address, method, body) => {
    if (
      !trusted(e.senderFrame) ||
      !["GET", "POST"].includes(method) ||
      typeof body !== "string" ||
      body.length > 20000
    )
      throw Error("Invalid request");
    const url = new URL(address);
    if (
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      url.origin === origin ||
      url.username ||
      url.password
    )
      throw Error("Choose your own loopback HTTP service.");
    const { response } = await dialog.showMessageBox(win, {
      message: "Send this request to a local service?",
      detail: method + " " + url.href + "\n" + (method === "POST" ? body : ""),
      buttons: ["Cancel", "Send"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return "Cancelled";
    const result = await fetch(url, {
      method,
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      ...(method === "POST" ? { body, headers: { "Content-Type": "application/json" } } : {}),
    });
    const decoder = new TextDecoder();
    let output = "HTTP " + result.status + "\n";
    if (result.body)
      for await (const chunk of result.body) {
        output += decoder.decode(chunk, { stream: true });
        if (output.length > 64000) return output.slice(0, 64000) + "\n[truncated]";
      }
    return output + decoder.decode();
  });
  session.defaultSession.webRequest.onBeforeSendHeaders((details, done) => {
    if (details.webContentsId === win.webContents.id && details.url.startsWith(origin + "/api/")) {
      details.requestHeaders["X-Jarvis-Session"] = sessionKey;
    }
    done({ requestHeaders: details.requestHeaders });
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  for (const [name, fn] of Object.entries({
    minimize: () => win.minimize(),
    fullscreen: () => win.setFullScreen(!win.isFullScreen()),
    close: () => win.close(),
  }))
    ipcMain.on(name, (e) => {
      if (trusted(e.senderFrame)) fn();
    });
  ipcMain.on("display", (event, action) => {
    if (!trusted(event.senderFrame)) return;
    if (action === "pin") win.setAlwaysOnTop(!win.isAlwaysOnTop());
    if (action !== "next") return;
    const displays = screen.getAllDisplays();
    if (displays.length < 2) return;
    const idx = displays.findIndex((d) => d.id === screen.getDisplayMatching(win.getBounds()).id);
    const target = displays[(idx + 1) % displays.length].workArea;
    if (win.isFullScreen()) {
      win.once("leave-full-screen", () => win.setBounds(target));
      win.setFullScreen(false);
    } else {
      if (win.isMaximized()) win.unmaximize();
      win.setBounds(target);
    }
  });
  ipcMain.handle("project", async (e, name) => {
    if (!trusted(e.senderFrame)) throw Error("Invalid sender");
    const error = await shell.openPath(projectPath(name));
    if (error) throw Error(error);
  });
  ipcMain.handle("search", async (e, q) => {
    if (
      !trusted(e.senderFrame) ||
      process.env.JARVIS_PRIVATE_ONLY === "1" ||
      typeof q !== "string" ||
      !q.trim() ||
      q.length > 400
    )
      return false;
    const { response } = await dialog.showMessageBox(win, {
      message: "Send these search terms to DuckDuckGo?",
      detail: q,
      buttons: ["Cancel", "Open browser"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return false;
    await shell.openExternal("https://duckduckgo.com/?q=" + encodeURIComponent(q));
    return true;
  });
  ipcMain.handle("browser", async (e) => {
    if (!trusted(e.senderFrame) || process.env.JARVIS_PRIVATE_ONLY === "1") return false;
    const { response } = await dialog.showMessageBox(win, {
      message: "Open the default browser to example.org?",
      buttons: ["Cancel", "Open"],
      defaultId: 0,
      cancelId: 0,
    });
    if (response !== 1) return false;
    await shell.openExternal("https://example.org/");
    return true;
  });
  const marker = path.join(app.getPath("userData"), "microphone-consent");
  session.defaultSession.setPermissionCheckHandler(
    (wc, p, o, d) =>
      wc === win.webContents &&
      p === "media" &&
      o === origin &&
      d.mediaType === "audio" &&
      fs.existsSync(marker),
  );
  session.defaultSession.setPermissionRequestHandler(async (wc, p, allow, d) => {
    if (
      wc !== win.webContents ||
      !trusted(wc.mainFrame) ||
      p !== "media" ||
      d.mediaTypes?.join() !== "audio"
    )
      return allow(false);
    if (!fs.existsSync(marker)) {
      const { response } = await dialog.showMessageBox(win, {
        message: "Allow hands-free microphone access?",
        detail:
          "Recognition runs locally. No recordings are saved. Use the mic control to disconnect.",
        buttons: ["Decline", "Allow"],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1) return allow(false);
      fs.writeFileSync(marker, "allowed");
    }
    allow(true);
  });
  win.on("ready-to-show", () => win.show());
  win.webContents.on("before-input-event", (_, e) => {
    if (e.type === "keyDown" && e.key === "Escape" && win.isFullScreen()) win.setFullScreen(false);
  });
  win.loadURL(origin + "/");
}
function fail(message) {
  if (quitting) return;
  quitting = true;
  dialog.showErrorBox("J.A.R.V.I.S.", message);
  app.quit();
}
app.whenReady().then(() => {
  const root = app.getAppPath();
  const python = path.join(
    root,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  const exe = app.isPackaged
    ? path.join(
        process.resourcesPath,
        "service",
        "service" + (process.platform === "win32" ? ".exe" : ""),
      )
    : python;
  backend = spawn(exe, [...(app.isPackaged ? [] : ["-m", "backend.main"]), "--port", "0"], {
    cwd: root,
    windowsHide: true,
    env: {
      ...process.env,
      JARVIS_SESSION: sessionKey,
      JARVIS_DATA: path.join(app.getPath("userData"), "config"),
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  backend.on("error", (e) => fail(e.message));
  backend.on("exit", () => fail("Local service stopped. Check installation and restart."));
  createInterface({ input: backend.stdout }).on("line", (line) => {
    if (/^READY http:\/\/127\.0\.0\.1:\d+$/.test(line) && !win) open(line.slice(6));
  });
});
app.on("window-all-closed", () => app.quit());
app.on("before-quit", () => {
  quitting = true;
  backend?.kill();
});
