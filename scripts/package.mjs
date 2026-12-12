import { python, windows } from "./platform.mjs";
import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import { cpSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

if (!["linux", "win32"].includes(process.platform) || process.arch !== "x64") {
  throw Error("Supported package targets are Linux x64 and Windows x64.");
}
const stage = mkdtempSync(".cache/bundle-");
// Only distribute files extracted from the pinned speech archive for this build.
const speech = mkdtempSync(".cache/speech-");
execFileSync(python, ["scripts/model.py", "--destination", speech], { stdio: "inherit" });
// Wasmtime loads a platform-specific file via ctypes. PyInstaller's default
// glob for lib*.so skips the leading underscore in _libwasmtime.so.
const vmLibrary = execFileSync(
  python,
  ["-c", "from wasmtime._ffi import filename;print(filename)"],
  { encoding: "utf8" },
).trim();
const meta = JSON.parse(readFileSync("package.json"));
const version = JSON.parse(readFileSync("node_modules/electron/package.json")).version;
mkdirSync(stage + "/desktop");
for (const name of ["main.cjs", "preload.cjs", "terminal.cjs"]) {
  copyFileSync("desktop/" + name, stage + "/desktop/" + name);
}
for (const name of ["node-pty", "node-pty-" + process.platform + "-x64"]) {
  const src = "node_modules/@lydell/" + name;
  cpSync(src, stage + "/" + src, { recursive: true });
}
writeFileSync(
  stage + "/package.json",
  JSON.stringify({ name: meta.name, version: meta.version, main: meta.main }),
);
execFileSync(
  python,
  [
    "-m",
    "PyInstaller",
    "--noconfirm",
    "--clean",
    "--onedir",
    "--specpath",
    ".cache",
    "--paths",
    resolve("."),
    "--distpath",
    ".cache/frozen",
    "--workpath",
    ".cache/pyi",
    "--collect-all",
    "vosk",
    "--add-binary",
    vmLibrary + ":wasmtime/" + process.platform + "-x86_64",
    "--collect-all",
    "espeakng_loader",
    "--collect-all",
    "websockets",
    "--add-data",
    resolve("dist") + ":dist",
    "--add-data",
    resolve("backend/defaults.json") + ":backend",
    "--add-data",
    resolve(speech, "assets/model-en-us") + ":.cache/assets/model-en-us",
    "--name",
    "service",
    "scripts/entry.py",
  ],
  {
    stdio: "inherit",
    env: { ...process.env, PYINSTALLER_CONFIG_DIR: resolve(".cache/pyinstaller") },
  },
);
console.log(
  await packager({
    dir: stage,
    out: "release",
    name: "Jarvis",
    overwrite: true,
    prune: false,
    electronVersion: version,
    // Reuse the locked Electron package's checksum manifest, as its installer
    // does. A valid cached binary then needs no follow-up GitHub request.
    download: {
      cacheRoot: resolve(".cache/electron"),
      checksums: JSON.parse(readFileSync("node_modules/electron/checksums.json")),
    },
    asar: false,
    extraResource: [resolve(".cache/frozen/service")],
  }),
);

if (windows) {
  // npm may have been started from PowerShell 7. Let Windows PowerShell
  // discover its own built-in security modules instead of loading v7 types.
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name.toLowerCase() === "psmodulepath") delete env[name];
  }
  execFileSync("powershell.exe", ["-NoProfile", "-File", "scripts/package-windows.ps1"], {
    stdio: "inherit",
    env,
  });
}
execFileSync(python, ["scripts/distribute.py"], { stdio: "inherit" });
