import { packager } from "@electron/packager";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const stage = ".cache/bundle";
const meta = JSON.parse(readFileSync("package.json"));
const version = JSON.parse(readFileSync("node_modules/electron/package.json")).version;
mkdirSync(stage, { recursive: true });
cpSync("desktop", stage + "/desktop", { recursive: true });
writeFileSync(
  stage + "/package.json",
  JSON.stringify({ name: meta.name, version: meta.version, main: meta.main }),
);
execFileSync(
  ".venv/bin/python",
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
    "--collect-all",
    "espeakng_loader",
    "--collect-all",
    "websockets",
    "--add-data",
    resolve("dist") + ":dist",
    "--add-data",
    resolve("backend/defaults.json") + ":backend",
    "--add-data",
    resolve(".cache/assets") + ":.cache/assets",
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
    download: { cacheRoot: resolve(".cache/electron") },
    asar: false,
    extraResource: [resolve(".cache/frozen/service")],
  }),
);
