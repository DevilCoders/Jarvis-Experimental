// Terminal privileges live in Electron. Neither the web service nor model replies can open it.
const { app, ipcMain, dialog } = require("electron");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
const fs = require("node:fs");
function installTerminal(win, trusted, projectPath) {
  let current,
    confirming = false;
  const windows = process.platform === "win32";
  const presets = {
    shell: "",
    tests: (windows ? "python" : "python3") + " -m unittest discover -v",
    build: "npm run build",
    node: "npm test",
    status: "git status --short --branch",
    diff: "git diff",
    log: "git log -10 --oneline",
    init: "git init",
    deps: "npm ls --depth=0",
    containers: "docker compose ps",
    docker: "docker ps -a",
    podman: "podman ps -a",
    kubernetes: "kubectl get pods --all-namespaces",
    vm: "virsh list --all",
    services: windows ? "sc.exe query" : "systemctl --failed",
    logs: windows
      ? "wevtutil qe System /c:30 /rd:true /f:text"
      : "journalctl -p warning -n 40 --no-pager",
  };
  function stop() {
    const prior = current;
    current = undefined;
    prior?.term.kill();
  }
  win.on("closed", stop);
  win.webContents.on("did-start-navigation", (_e, _url, inPlace, main) => {
    if (main && !inPlace) stop();
  });
  ipcMain.handle("terminal-open", async (event, name, preset) => {
    if (!trusted(event.senderFrame) || confirming || current || !Object.hasOwn(presets, preset))
      throw Error("Terminal unavailable.");
    const cwd = name ? projectPath(name) : path.join(app.getPath("userData"), "terminal");
    if (!name) fs.mkdirSync(cwd, { recursive: true });
    confirming = true;
    try {
      const command = presets[preset];
      const { response } = await dialog.showMessageBox(win, {
        type: "warning",
        message: "Allow a local terminal session?",
        detail:
          "This shell runs with your user permissions. Commands and project scripts can modify files and use the network.\n\nFolder\n" +
          cwd +
          "\n\nInitial command\n" +
          (command || "Interactive shell"),
        buttons: ["Cancel", "Allow session"],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1 || win.isDestroyed() || !trusted(event.senderFrame)) return null;
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([k]) =>
          /^(PATH|PATHEXT|HOME|USER|USERPROFILE|LANG|LC_ALL|SYSTEMROOT|WINDIR|COMSPEC|TEMP|TMP|APPDATA|LOCALAPPDATA|PROGRAMFILES|PROGRAMDATA|HOMEDRIVE|HOMEPATH|USERNAME|SHELL)$/i.test(
            k,
          ),
        ),
      );
      env.TERM = "xterm-256color";
      const exe = windows ? path.join(process.env.SystemRoot, "System32", "cmd.exe") : "/bin/bash";
      const term = require("@lydell/node-pty").spawn(
        exe,
        windows ? ["/d"] : ["--noprofile", "--norc", "-i"],
        { name: "xterm-256color", cwd, env, cols: 100, rows: 24 },
      );
      const id = randomUUID();
      current = { term, id };
      term.onData((data) => {
        if (current?.id === id && !win.isDestroyed()) win.webContents.send("terminal-data", data);
      });
      term.onExit(() => {
        if (current?.id === id) {
          current = undefined;
          if (!win.isDestroyed()) win.webContents.send("terminal-data", null);
        }
      });
      if (command) term.write(command + "\r");
      return id;
    } finally {
      confirming = false;
    }
  });
  ipcMain.on("terminal-input", (event, id, data) => {
    if (!trusted(event.senderFrame) || !current || id !== current.id) return;
    if (data === null) stop();
    else if (typeof data === "string" && data.length <= 65536) current.term.write(data);
    else if (
      Array.isArray(data) &&
      data.length === 2 &&
      data.every((x) => Number.isInteger(x) && x >= 2 && x <= 600)
    )
      current.term.resize(...data);
  });
}
module.exports = installTerminal;
