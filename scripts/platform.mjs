import { resolve } from "node:path";

export const windows = process.platform === "win32";
export const python = resolve(windows ? ".venv/Scripts/python.exe" : ".venv/bin/python");
