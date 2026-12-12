import { windows } from "../scripts/platform.mjs";
import { _electron as electron } from "playwright-core";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
const dir = await mkdtemp(path.join(os.tmpdir(), "jarvis-desktop-"));
const binary = process.env.JARVIS_BINARY;
let app;
try {
  app = await electron.launch({
    executablePath:
      binary || path.resolve("node_modules/electron/dist", windows ? "electron.exe" : "electron"),
    chromiumSandbox: true,
    args: [
      ...(binary ? [] : ["."]),
      ...(windows ? [] : ["--ozone-platform=headless"]),
      "--disable-gpu",
      "--use-fake-device-for-media-stream",
      "--user-data-dir=" + dir,
    ],
    env: { ...process.env, XDG_CONFIG_HOME: dir, XDG_CACHE_HOME: dir },
    timeout: 15000,
  });
  // Decline the fake microphone and check the keyboard-only local path.
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
  });
  const page = await app.firstWindow({ timeout: 15000 });
  await page.locator("[data-state=STANDBY]").waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => typeof window.desktop?.close), "function");
  await page.getByLabel("Command", { exact: true }).fill("what time is it");
  await page.getByLabel("Command", { exact: true }).press("Enter");
  await page
    .locator(".chat")
    .getByText(/The time is/)
    .waitFor({ timeout: 6000 });
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
  await page.getByRole("button", { name: "Microphone", exact: true }).click();
  await page.getByText("Mic connected").waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "Microphone", exact: true }).click();
  await page.getByText("Mic offline").waitFor({ timeout: 5000 });
  console.log("PASS desktop microphone consent and disconnect on a simulated device");
  console.log(
    "PASS isolated Electron window, service connection, microphone decline and time query",
  );
} finally {
  await app?.close();
  await rm(dir, { recursive: true, force: true, maxRetries: 5 });
}
